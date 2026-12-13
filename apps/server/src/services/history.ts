import { addDays, type DateKey, type HistoryPointDTO, type WeeklyReportRow } from '@planner/shared';
import type { AppContext } from '../context.js';
import { earnedBadges } from './badges.js';
import { balances } from './ledger.js';
import { habitWeekPct, todayProgress } from './progress.js';
import { today as todayKey } from './settings.js';

export function snapshotProfile(ctx: AppContext, profileId: string, date: DateKey = todayKey(ctx)): void {
  const p = todayProgress(ctx, profileId, date);
  ctx.db
    .prepare(
      `INSERT INTO daily_snapshots (date, profile_id, done, total, pct, habit_pct) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(date, profile_id) DO UPDATE SET done = excluded.done, total = excluded.total, pct = excluded.pct, habit_pct = excluded.habit_pct`,
    )
    .run(date, profileId, p.done, p.total, p.pct, habitWeekPct(ctx, profileId, date));
}

export function snapshotAll(ctx: AppContext): void {
  const ids = ctx.db.prepare('SELECT id FROM profiles').all() as { id: string }[];
  for (const { id } of ids) snapshotProfile(ctx, id);
}

export function getHistory(ctx: AppContext, days: number): HistoryPointDTO[] {
  const today = todayKey(ctx);
  const rows = ctx.db
    .prepare(
      'SELECT date, profile_id, done, total, pct, habit_pct FROM daily_snapshots WHERE date BETWEEN ? AND ? ORDER BY date',
    )
    .all(addDays(today, -(days - 1)), today) as {
    date: string;
    profile_id: string;
    done: number;
    total: number;
    pct: number;
    habit_pct: number;
  }[];
  return rows.map((r) => ({
    date: r.date,
    profileId: r.profile_id,
    done: r.done,
    total: r.total,
    pct: r.pct,
    habitPct: r.habit_pct,
  }));
}

export function weeklyReport(ctx: AppContext): WeeklyReportRow[] {
  const today = todayKey(ctx);
  const from = addDays(today, -6);
  const bal = balances(ctx);
  const profiles = ctx.db.prepare('SELECT id FROM profiles ORDER BY sort, created_at').all() as {
    id: string;
  }[];
  return profiles.map(({ id }) => {
    const snaps = ctx.db
      .prepare('SELECT pct FROM daily_snapshots WHERE profile_id = ? AND date BETWEEN ? AND ?')
      .all(id, from, today) as { pct: number }[];
    const redemptions = (
      ctx.db
        .prepare(
          "SELECT COUNT(*) AS n FROM redemptions WHERE profile_id = ? AND status = 'approved' AND substr(decided_at, 1, 10) >= ?",
        )
        .get(id, from) as { n: number }
    ).n;
    return {
      profileId: id,
      avgCompletionPct: snaps.length ? Math.round(snaps.reduce((a, s) => a + s.pct, 0) / snaps.length) : 0,
      daysCounted: snaps.length,
      stars: bal.get(id)?.stars ?? 0,
      coins: bal.get(id)?.coins ?? 0,
      redemptions,
      badges: earnedBadges(ctx, id),
    };
  });
}
