import { addDays, type BadgeDefinition, type DateKey, type HabitDTO, type HabitInput } from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { afterChange } from './activity.js';
import { award, revoke } from './ledger.js';
import { loadHabitChecks } from './progress.js';
import { today as todayKey } from './settings.js';
import { bestStreak, currentStreak } from './streaks.js';

interface HabitRow {
  id: string;
  profile_id: string;
  name_ar: string;
  name_de: string;
  icon: string;
  sort: number;
}

export function listHabits(ctx: AppContext, profileId: string, weekDates: DateKey[]): HabitDTO[] {
  const today = todayKey(ctx);
  const rows = ctx.db
    .prepare('SELECT * FROM habits WHERE profile_id = ? ORDER BY sort, rowid')
    .all(profileId) as HabitRow[];
  const checks = loadHabitChecks(ctx, profileId, today);
  const week = new Set(weekDates);
  return rows.map((r) => {
    const dates = checks.get(r.id) ?? [];
    return {
      id: r.id,
      profileId,
      name: { ar: r.name_ar, de: r.name_de },
      icon: r.icon,
      streak: currentStreak(new Set(dates), today),
      bestStreak: bestStreak(dates),
      checkedDates: dates.filter((d) => week.has(d)),
    };
  });
}

function getRow(ctx: AppContext, id: string): HabitRow {
  const row = ctx.db.prepare('SELECT * FROM habits WHERE id = ?').get(id) as HabitRow | undefined;
  if (!row) throw notFound('habit_not_found');
  return row;
}

export function habitOwner(ctx: AppContext, id: string): string {
  return getRow(ctx, id).profile_id;
}

export function createHabit(ctx: AppContext, profileId: string, input: HabitInput): HabitDTO {
  const id = newId('habit');
  const sort = (
    ctx.db
      .prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM habits WHERE profile_id = ?')
      .get(profileId) as { n: number }
  ).n;
  ctx.db
    .prepare('INSERT INTO habits (id, profile_id, name_ar, name_de, icon, sort) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, profileId, input.name.ar, input.name.de, input.icon, sort);
  afterChange(ctx, profileId, 'habits');
  return listHabits(ctx, profileId, []).find((h) => h.id === id) as HabitDTO;
}

export function updateHabit(ctx: AppContext, id: string, input: HabitInput): void {
  getRow(ctx, id);
  ctx.db
    .prepare('UPDATE habits SET name_ar = ?, name_de = ?, icon = ? WHERE id = ?')
    .run(input.name.ar, input.name.de, input.icon, id);
  ctx.bus.emit('habits');
}

export interface DeletedHabitPayload {
  row: HabitRow;
  dates: string[];
}

export function deleteHabit(
  ctx: AppContext,
  id: string,
): { profileId: string; title: string; payload: DeletedHabitPayload } {
  const row = getRow(ctx, id);
  const dates = (
    ctx.db.prepare('SELECT date FROM habit_checks WHERE habit_id = ?').all(id) as { date: string }[]
  ).map((r) => r.date);
  ctx.db.transaction(() => {
    for (const d of dates) revoke(ctx, row.profile_id, 'star', `habit:${id}:${d}`);
    ctx.db.prepare('DELETE FROM habits WHERE id = ?').run(id);
  })();
  afterChange(ctx, row.profile_id, 'habits');
  return { profileId: row.profile_id, title: row.name_de || row.name_ar, payload: { row, dates } };
}

export function restoreHabit(ctx: AppContext, payload: DeletedHabitPayload): void {
  const { row, dates } = payload;
  if (!ctx.db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(row.profile_id))
    throw notFound('profile_not_found');
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        'INSERT OR REPLACE INTO habits (id, profile_id, name_ar, name_de, icon, sort) VALUES (@id, @profile_id, @name_ar, @name_de, @icon, @sort)',
      )
      .run(row);
    for (const d of dates) {
      ctx.db.prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)').run(row.id, d);
      award(ctx, row.profile_id, 'star', 1, `habit:${row.name_de}`, `habit:${row.id}:${d}`);
    }
  })();
  afterChange(ctx, row.profile_id, 'habits');
}

/** Idempotent: sets the checked state of a habit on a date. Only past/present days may be edited. */
export function setHabitCheck(
  ctx: AppContext,
  id: string,
  date: DateKey,
  checked: boolean,
): { badges: BadgeDefinition[]; profileId: string } {
  const row = getRow(ctx, id);
  const today = todayKey(ctx);
  if (date > today) throw badRequest('future_date');
  if (date < addDays(today, -60)) throw badRequest('date_too_old');
  ctx.db.transaction(() => {
    if (checked) {
      const res = ctx.db
        .prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)')
        .run(id, date);
      if (res.changes > 0)
        award(ctx, row.profile_id, 'star', 1, `habit:${row.name_de}`, `habit:${id}:${date}`);
    } else {
      ctx.db.prepare('DELETE FROM habit_checks WHERE habit_id = ? AND date = ?').run(id, date);
      revoke(ctx, row.profile_id, 'star', `habit:${id}:${date}`);
    }
  })();
  return { badges: afterChange(ctx, row.profile_id, 'habits'), profileId: row.profile_id };
}
