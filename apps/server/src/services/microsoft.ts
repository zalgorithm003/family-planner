import type { AppContext } from '../context.js';
import { badRequest } from '../lib/errors.js';
import { getSettings } from './settings.js';
import { listTasks } from './tasks.js';

const SCOPE = 'offline_access Tasks.ReadWrite';

interface TokenRow {
  profile_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  list_id: string | null;
}
interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error_description?: string;
}

function cfg(ctx: AppContext) {
  const { microsoft } = getSettings(ctx);
  if (!microsoft.clientId || !microsoft.redirectUri) throw badRequest('microsoft_not_configured');
  return microsoft;
}

export function authorizeUrl(ctx: AppContext, profileId: string): string {
  const c = cfg(ctx);
  const params = new URLSearchParams({
    client_id: c.clientId,
    response_type: 'code',
    redirect_uri: c.redirectUri,
    response_mode: 'query',
    scope: SCOPE,
    state: profileId,
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/authorize?${params}`;
}

async function tokenRequest(ctx: AppContext, params: Record<string, string>): Promise<TokenResponse> {
  const c = cfg(ctx);
  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.clientId,
        client_secret: c.clientSecret,
        scope: SCOPE,
        ...params,
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  return (await res.json()) as TokenResponse;
}

export async function completeAuthorization(ctx: AppContext, profileId: string, code: string): Promise<void> {
  const tok = await tokenRequest(ctx, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg(ctx).redirectUri,
  });
  if (!tok.access_token || !tok.refresh_token)
    throw badRequest('token_exchange_failed', tok.error_description);
  ctx.db
    .prepare(
      `INSERT INTO ms_tokens (profile_id, access_token, refresh_token, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(profile_id) DO UPDATE SET access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at`,
    )
    .run(profileId, tok.access_token, tok.refresh_token, Date.now() + (tok.expires_in ?? 3600) * 1000);
}

export function linkedProfiles(ctx: AppContext): string[] {
  return (ctx.db.prepare('SELECT profile_id FROM ms_tokens').all() as { profile_id: string }[]).map(
    (r) => r.profile_id,
  );
}

async function accessToken(
  ctx: AppContext,
  profileId: string,
): Promise<{ token: string; row: TokenRow } | null> {
  const row = ctx.db.prepare('SELECT * FROM ms_tokens WHERE profile_id = ?').get(profileId) as
    TokenRow | undefined;
  if (!row) return null;
  if (row.expires_at > Date.now() + 60_000) return { token: row.access_token, row };
  const fresh = await tokenRequest(ctx, { grant_type: 'refresh_token', refresh_token: row.refresh_token });
  if (!fresh.access_token) return null;
  const updated = {
    ...row,
    access_token: fresh.access_token,
    refresh_token: fresh.refresh_token ?? row.refresh_token,
    expires_at: Date.now() + (fresh.expires_in ?? 3600) * 1000,
  };
  ctx.db
    .prepare('UPDATE ms_tokens SET access_token = ?, refresh_token = ?, expires_at = ? WHERE profile_id = ?')
    .run(updated.access_token, updated.refresh_token, updated.expires_at, profileId);
  return { token: updated.access_token, row: updated };
}

async function graph<T>(token: string, method: string, apiPath: string, body?: unknown): Promise<T | null> {
  const res = await fetch(`https://graph.microsoft.com/v1.0${apiPath}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Graph HTTP ${res.status}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

/** Pushes a profile's timeline to a Microsoft To Do list (create or update completion state). */
export async function syncProfile(ctx: AppContext, profileId: string): Promise<{ synced: number }> {
  const auth = await accessToken(ctx, profileId);
  if (!auth) throw badRequest('not_linked');
  const name =
    (
      ctx.db.prepare('SELECT name_de FROM profiles WHERE id = ?').get(profileId) as
        { name_de: string } | undefined
    )?.name_de ?? profileId;

  let listId = auth.row.list_id;
  if (!listId) {
    const list = await graph<{ id: string }>(auth.token, 'POST', '/me/todo/lists', {
      displayName: `Family Planner - ${name}`,
    });
    listId = list?.id ?? null;
    if (!listId) throw badRequest('list_creation_failed');
    ctx.db.prepare('UPDATE ms_tokens SET list_id = ? WHERE profile_id = ?').run(listId, profileId);
  }

  let synced = 0;
  for (const task of listTasks(ctx, profileId).filter((t) => t.kind === 'timeline')) {
    const status = task.done ? 'completed' : 'notStarted';
    const existing = ctx.db.prepare('SELECT ms_task_id FROM tasks WHERE id = ?').get(task.id) as {
      ms_task_id: string | null;
    };
    if (existing.ms_task_id) {
      await graph(auth.token, 'PATCH', `/me/todo/lists/${listId}/tasks/${existing.ms_task_id}`, { status });
    } else {
      const created = await graph<{ id: string }>(auth.token, 'POST', `/me/todo/lists/${listId}/tasks`, {
        title: task.title.de || task.title.ar,
        status,
      });
      if (created?.id)
        ctx.db.prepare('UPDATE tasks SET ms_task_id = ? WHERE id = ?').run(created.id, task.id);
    }
    synced++;
  }
  return { synced };
}
