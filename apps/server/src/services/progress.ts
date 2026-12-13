import {
  WEEK_START_TO_WEEKDAY,
  addDays,
  monthOf,
  startOfWeek,
  type DateKey,
  type Recurrence,
} from '@planner/shared';
import type { AppContext } from '../context.js';
import { getSettings } from './settings.js';
import { bestStreak, currentStreak } from './streaks.js';

/** How far back completion history is loaded when computing streaks. */
export const STREAK_WINDOW_DAYS = 400;

export function firstWeekday(ctx: AppContext): number {
  return WEEK_START_TO_WEEKDAY[getSettings(ctx).weekStart];
}

/** A task counts as done for the current period of its recurrence. */
export function isDoneInPeriod(
  recurrence: Recurrence,
  dates: readonly DateKey[],
  today: DateKey,
  weekday: number,
): boolean {
  switch (recurrence) {
    case 'daily':
      return dates.includes(today);
    case 'weekly': {
      const week = startOfWeek(today, weekday);
      return dates.some((d) => startOfWeek(d, weekday) === week);
    }
    case 'monthly':
      return dates.some((d) => monthOf(d) === monthOf(today));
    case 'none':
      return dates.length > 0;
  }
}

/** Completion dates within the current period — used to undo a completion. */
export function datesInPeriod(
  recurrence: Recurrence,
  dates: readonly DateKey[],
  today: DateKey,
  weekday: number,
): DateKey[] {
  switch (recurrence) {
    case 'daily':
      return dates.filter((d) => d === today);
    case 'weekly': {
      const week = startOfWeek(today, weekday);
      return dates.filter((d) => startOfWeek(d, weekday) === week);
    }
    case 'monthly':
      return dates.filter((d) => monthOf(d) === monthOf(today));
    case 'none':
      return [...dates];
  }
}

export function loadCompletions(ctx: AppContext, profileId: string, today: DateKey): Map<string, DateKey[]> {
  const since = addDays(today, -STREAK_WINDOW_DAYS);
  const rows = ctx.db
    .prepare(
      `SELECT c.task_id, c.date FROM task_completions c
       JOIN tasks t ON t.id = c.task_id
       WHERE t.profile_id = ? AND (c.date >= ? OR t.recurrence = 'none')`,
    )
    .all(profileId, since) as { task_id: string; date: string }[];
  const map = new Map<string, DateKey[]>();
  for (const r of rows) {
    const list = map.get(r.task_id);
    if (list) list.push(r.date);
    else map.set(r.task_id, [r.date]);
  }
  return map;
}

export function taskStreaks(
  recurrence: Recurrence,
  dates: readonly DateKey[],
  today: DateKey,
): { streak: number; best: number } {
  if (recurrence !== 'daily') return { streak: 0, best: 0 };
  return { streak: currentStreak(new Set(dates), today), best: bestStreak(dates) };
}

export function loadHabitChecks(ctx: AppContext, profileId: string, today: DateKey): Map<string, DateKey[]> {
  const since = addDays(today, -STREAK_WINDOW_DAYS);
  const rows = ctx.db
    .prepare(
      'SELECT h.id AS habit_id, c.date FROM habit_checks c JOIN habits h ON h.id = c.habit_id WHERE h.profile_id = ? AND c.date >= ?',
    )
    .all(profileId, since) as { habit_id: string; date: string }[];
  const map = new Map<string, DateKey[]>();
  for (const r of rows) {
    const list = map.get(r.habit_id);
    if (list) list.push(r.date);
    else map.set(r.habit_id, [r.date]);
  }
  return map;
}

interface TaskRow {
  id: string;
  recurrence: Recurrence;
}

export function todayProgress(
  ctx: AppContext,
  profileId: string,
  today: DateKey,
): { done: number; total: number; pct: number } {
  const tasks = ctx.db
    .prepare("SELECT id, recurrence FROM tasks WHERE profile_id = ? AND kind = 'timeline'")
    .all(profileId) as TaskRow[];
  const completions = loadCompletions(ctx, profileId, today);
  const weekday = firstWeekday(ctx);
  const done = tasks.filter((t) =>
    isDoneInPeriod(t.recurrence, completions.get(t.id) ?? [], today, weekday),
  ).length;
  const total = tasks.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

/** Longest currently running streak across all of a profile's tasks and habits. */
export function maxStreak(ctx: AppContext, profileId: string, today: DateKey): number {
  let max = 0;
  const tasks = ctx.db
    .prepare('SELECT id, recurrence FROM tasks WHERE profile_id = ?')
    .all(profileId) as TaskRow[];
  const completions = loadCompletions(ctx, profileId, today);
  for (const t of tasks)
    max = Math.max(max, taskStreaks(t.recurrence, completions.get(t.id) ?? [], today).streak);
  for (const dates of loadHabitChecks(ctx, profileId, today).values())
    max = Math.max(max, currentStreak(new Set(dates), today));
  return max;
}

/** Share of habit-days checked over the trailing seven days. */
export function habitWeekPct(ctx: AppContext, profileId: string, today: DateKey): number {
  const habits = (
    ctx.db.prepare('SELECT COUNT(*) AS n FROM habits WHERE profile_id = ?').get(profileId) as { n: number }
  ).n;
  if (habits === 0) return 0;
  const from = addDays(today, -6);
  const checked = (
    ctx.db
      .prepare(
        'SELECT COUNT(*) AS n FROM habit_checks c JOIN habits h ON h.id = c.habit_id WHERE h.profile_id = ? AND c.date BETWEEN ? AND ?',
      )
      .get(profileId, from, today) as { n: number }
  ).n;
  return Math.round((checked / (habits * 7)) * 100);
}
