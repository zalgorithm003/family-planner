import type { AdminPluginDTO, PluginDTO, PluginInput } from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, HttpError, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';

interface PluginRow {
  id: string;
  name: string;
  source: string;
  created_at: string;
}

const toDto = (row: PluginRow): PluginDTO => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at,
});

async function workerRequest<T>(ctx: AppContext, endpoint: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ctx.config.pluginWorkerUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw new HttpError(503, 'plugin_worker_unavailable');
  }
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw badRequest('plugin_invalid', result.error);
  return result as T;
}

export function listPlugins(ctx: AppContext): PluginDTO[] {
  return (ctx.db.prepare('SELECT * FROM plugins ORDER BY name').all() as PluginRow[]).map(toDto);
}

export function listAdminPlugins(ctx: AppContext): AdminPluginDTO[] {
  return (ctx.db.prepare('SELECT * FROM plugins ORDER BY name').all() as PluginRow[]).map((row) => ({
    ...toDto(row),
    source: row.source,
  }));
}

export async function savePlugin(ctx: AppContext, input: PluginInput, id?: string): Promise<PluginDTO> {
  await workerRequest(ctx, '/validate', { source: input.source });
  const now = ctx.clock.now().toISOString();
  if (id) {
    const result = ctx.db
      .prepare('UPDATE plugins SET name = ?, source = ? WHERE id = ?')
      .run(input.name, input.source, id);
    if (result.changes === 0) throw notFound('plugin_not_found');
    ctx.bus.emit('plugins');
    return toDto(ctx.db.prepare('SELECT * FROM plugins WHERE id = ?').get(id) as PluginRow);
  }
  const pluginId = newId('plugin');
  ctx.db
    .prepare('INSERT INTO plugins (id, name, source, created_at) VALUES (?, ?, ?, ?)')
    .run(pluginId, input.name, input.source, now);
  ctx.bus.emit('plugins');
  return toDto(ctx.db.prepare('SELECT * FROM plugins WHERE id = ?').get(pluginId) as PluginRow);
}

export function deletePlugin(ctx: AppContext, id: string): void {
  if (ctx.db.prepare('DELETE FROM plugins WHERE id = ?').run(id).changes === 0)
    throw notFound('plugin_not_found');
  ctx.bus.emit('plugins');
}

export async function runTaskPlugin(
  ctx: AppContext,
  id: string,
  context: Record<string, unknown>,
): Promise<{ stars: number; coins: number }> {
  const plugin = ctx.db.prepare('SELECT source FROM plugins WHERE id = ?').get(id) as
    { source: string } | undefined;
  if (!plugin) throw notFound('plugin_not_found');
  const result = await workerRequest<{ stars?: unknown; coins?: unknown }>(ctx, '/run', {
    source: plugin.source,
    context,
  });
  const stars = result.stars ?? 0;
  const coins = result.coins ?? 0;
  if (
    !Number.isInteger(stars) ||
    (stars as number) < 0 ||
    (stars as number) > 1000 ||
    !Number.isInteger(coins) ||
    (coins as number) < 0 ||
    (coins as number) > 100000
  )
    throw badRequest('plugin_invalid_result');
  return { stars: stars as number, coins: coins as number };
}
