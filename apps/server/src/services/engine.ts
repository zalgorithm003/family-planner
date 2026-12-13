import { WEEK_START_TO_WEEKDAY, startOfWeek, weekdayOf } from '@planner/shared';
import type { AppContext } from '../context.js';
import { purgeExpiredSessions } from './auth.js';
import { evaluate } from './badges.js';
import { createDailyBackup } from './backup.js';
import { snapshotAll } from './history.js';
import { award } from './ledger.js';
import { getSettings, today as todayKey } from './settings.js';

/**
 * Periodic housekeeping. Every step is idempotent, so running it at startup and every minute is safe:
 * weekly chore rotation, weekly allowance, day-start snapshots, badge sweep, session expiry, daily backup.
 */
export function tick(ctx: AppContext): void {
  const settings = getSettings(ctx);
  const today = todayKey(ctx);
  const weekKey = startOfWeek(today, WEEK_START_TO_WEEKDAY[settings.weekStart]);
  let changed = false;

  // Weekly chore rotation on the configured day.
  if (weekdayOf(today) === WEEK_START_TO_WEEKDAY[settings.choreRotationDay]) {
    const chores = ctx.db
      .prepare(
        "SELECT id, rotation_pool FROM tasks WHERE kind = 'chore' AND rotation_pool != '[]' AND (last_rotation_week IS NULL OR last_rotation_week != ?)",
      )
      .all(weekKey) as { id: string; rotation_pool: string }[];
    for (const chore of chores) {
      const pool = JSON.parse(chore.rotation_pool) as string[];
      if (pool.length < 2) continue;
      const current = (
        ctx.db.prepare('SELECT profile_id FROM task_assignees WHERE task_id = ? LIMIT 1').get(chore.id) as
          { profile_id: string } | undefined
      )?.profile_id;
      const next = pool[(pool.indexOf(current ?? '') + 1) % pool.length] as string;
      ctx.db.transaction(() => {
        ctx.db.prepare('DELETE FROM task_assignees WHERE task_id = ?').run(chore.id);
        ctx.db.prepare('INSERT INTO task_assignees (task_id, profile_id) VALUES (?, ?)').run(chore.id, next);
        ctx.db.prepare('UPDATE tasks SET last_rotation_week = ? WHERE id = ?').run(weekKey, chore.id);
      })();
      changed = true;
    }
  }

  // Weekly allowance — the unique ledger ref makes this once-per-week per profile.
  const payees = ctx.db
    .prepare('SELECT id, allowance_amount FROM profiles WHERE allowance_auto = 1 AND allowance_amount > 0')
    .all() as { id: string; allowance_amount: number }[];
  for (const p of payees)
    if (award(ctx, p.id, 'coin', p.allowance_amount, 'allowance', `allowance:${weekKey}`)) changed = true;

  snapshotAll(ctx);
  for (const { id } of ctx.db.prepare('SELECT id FROM profiles').all() as { id: string }[])
    if (evaluate(ctx, id).length > 0) changed = true;
  purgeExpiredSessions(ctx);
  createDailyBackup(ctx);
  if (changed) ctx.bus.emit('engine');
}

export function startEngine(ctx: AppContext, intervalMs = 60_000): () => void {
  const run = () => {
    try {
      tick(ctx);
    } catch (err) {
      ctx.log.error({ err: String(err) }, 'engine tick failed');
    }
  };
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
