import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { createTask, listTasks } from './tasks.js';
import { getSettings } from './settings.js';

interface DonetickTask {
  id: number | string;
  name?: string;
  title?: string;
  isCompleted?: boolean;
  is_completed?: boolean;
}

function config(ctx: AppContext): { url: string; token: string } {
  const { donetick } = getSettings(ctx);
  if (!donetick.url || !donetick.apiToken) throw badRequest('donetick_not_configured');
  return { url: donetick.url.replace(/\/+$/, ''), token: donetick.apiToken };
}

async function call(url: string, token: string, method: 'GET' | 'POST', apiPath: string): Promise<unknown> {
  const res = await fetch(`${url}${apiPath}`, {
    method,
    headers: {
      secretkey: token,
      accept: 'application/json',
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
    },
    body: method === 'POST' ? '{}' : undefined,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Donetick HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** Imports open Donetick tasks into a profile's timeline (once per Donetick id). */
export async function syncDonetick(
  ctx: AppContext,
  profileId: string,
): Promise<{ added: number; open: number }> {
  const { url, token } = config(ctx);
  const raw = (await call(url, token, 'GET', '/api/v1/tasks?limit=50')) as
    { res?: DonetickTask[] } | DonetickTask[];
  const list = Array.isArray(raw) ? raw : (raw.res ?? []);
  const open = list.filter((t) => !t.isCompleted && !t.is_completed);
  const known = new Set(
    listTasks(ctx, profileId)
      .map((t) => t.externalId)
      .filter(Boolean),
  );
  let added = 0;
  for (const t of open) {
    const externalId = String(t.id);
    if (known.has(externalId)) continue;
    const name = t.name ?? t.title ?? 'Donetick';
    createTask(
      ctx,
      {
        profileId,
        kind: 'timeline',
        time: '',
        title: { ar: name, de: name },
        icon: '✅',
        recurrence: 'none',
        starReward: 1,
        coinReward: 0,
        claimable: false,
      },
      { source: 'donetick', externalId },
    );
    added++;
  }
  return { added, open: open.length };
}

export async function completeInDonetick(ctx: AppContext, externalId: string): Promise<void> {
  const { url, token } = config(ctx);
  if (!/^\w+$/.test(externalId)) throw notFound('invalid_external_id');
  await call(url, token, 'POST', `/api/v1/tasks/${externalId}/do`);
}
