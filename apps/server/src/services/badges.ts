import { addDays, type BadgeDefinition, type EarnedBadge } from '@planner/shared';
import type { AppContext } from '../context.js';
import { lifetimeStars } from './ledger.js';
import { today as todayKey } from './settings.js';
import { maxStreak, todayProgress } from './progress.js';

interface BadgeRow {
  id: string;
  name_ar: string;
  name_de: string;
  icon: string;
  rule: BadgeDefinition['rule'];
}

export function listDefinitions(ctx: AppContext): BadgeDefinition[] {
  const rows = ctx.db
    .prepare('SELECT id, name_ar, name_de, icon, rule FROM badge_definitions ORDER BY rowid')
    .all() as BadgeRow[];
  return rows.map((r) => ({ id: r.id, nameAr: r.name_ar, nameDe: r.name_de, icon: r.icon, rule: r.rule }));
}

export function earnedBadges(ctx: AppContext, profileId: string): EarnedBadge[] {
  const rows = ctx.db
    .prepare('SELECT badge_id, earned_at FROM profile_badges WHERE profile_id = ? ORDER BY earned_at')
    .all(profileId) as { badge_id: string; earned_at: string }[];
  return rows.map((r) => ({ id: r.badge_id, earnedAt: r.earned_at }));
}

function perfectWeek(ctx: AppContext, profileId: string, today: string): boolean {
  const from = addDays(today, -6);
  const rows = ctx.db
    .prepare('SELECT date, pct FROM daily_snapshots WHERE profile_id = ? AND date BETWEEN ? AND ?')
    .all(profileId, from, today) as { date: string; pct: number }[];
  return rows.length === 7 && rows.every((r) => r.pct === 100);
}

/** Awards every badge whose rule is now satisfied. Returns the newly earned ones. */
export function evaluate(ctx: AppContext, profileId: string): BadgeDefinition[] {
  const today = todayKey(ctx);
  const have = new Set(earnedBadges(ctx, profileId).map((b) => b.id));
  const defs = listDefinitions(ctx).filter((d) => !have.has(d.id));
  if (defs.length === 0) return [];

  const streak = maxStreak(ctx, profileId, today);
  const stars = lifetimeStars(ctx, profileId);
  const progress = todayProgress(ctx, profileId, today);
  const rules: Record<BadgeDefinition['rule'], () => boolean> = {
    'streak-3': () => streak >= 3,
    'streak-7': () => streak >= 7,
    'streak-30': () => streak >= 30,
    'stars-50': () => stars >= 50,
    'stars-100': () => stars >= 100,
    'perfect-day': () => progress.total > 0 && progress.done === progress.total,
    'perfect-week': () => perfectWeek(ctx, profileId, today),
  };

  const earned: BadgeDefinition[] = [];
  const insert = ctx.db.prepare(
    'INSERT OR IGNORE INTO profile_badges (profile_id, badge_id, earned_at) VALUES (?, ?, ?)',
  );
  for (const def of defs) {
    if (rules[def.rule]?.()) {
      insert.run(profileId, def.id, ctx.clock.now().toISOString());
      earned.push(def);
    }
  }
  return earned;
}
