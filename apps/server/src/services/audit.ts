import type { AuditEntryDTO } from '@planner/shared';
import type { AppContext } from '../context.js';
import { newId } from '../lib/ids.js';

export function record(
  ctx: AppContext,
  actor: string,
  type: string,
  summary: string,
  payload?: unknown,
): void {
  ctx.db
    .prepare('INSERT INTO audit_log (id, at, actor, type, summary, payload) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      newId('aud'),
      ctx.clock.now().toISOString(),
      actor,
      type,
      summary,
      payload === undefined ? null : JSON.stringify(payload),
    );
  // Keep the log bounded.
  ctx.db
    .prepare('DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY at DESC LIMIT 500)')
    .run();
}

export function list(ctx: AppContext, limit = 100): AuditEntryDTO[] {
  const rows = ctx.db
    .prepare('SELECT id, at, actor, type, summary, payload FROM audit_log ORDER BY at DESC LIMIT ?')
    .all(limit) as {
    id: string;
    at: string;
    actor: string;
    type: string;
    summary: string;
    payload: string | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    at: r.at,
    actor: r.actor,
    type: r.type,
    summary: r.summary,
    undoable: r.payload !== null && r.type.startsWith('delete-'),
  }));
}

export function takePayload<T>(ctx: AppContext, id: string): { type: string; payload: T } | null {
  const row = ctx.db.prepare('SELECT type, payload FROM audit_log WHERE id = ?').get(id) as
    { type: string; payload: string | null } | undefined;
  if (!row || row.payload === null) return null;
  ctx.db.prepare('UPDATE audit_log SET payload = NULL WHERE id = ?').run(id);
  return { type: row.type, payload: JSON.parse(row.payload) as T };
}
