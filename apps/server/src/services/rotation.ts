import { addDays, WEEK_START_TO_WEEKDAY, weekdayOf, type DashboardRotationDTO } from '@planner/shared';
import type { AppContext } from '../context.js';
import { getSettings, today as todayKey } from './settings.js';

interface RotationRow {
  id: string;
  profile_id: string;
  title_ar: string;
  title_de: string;
  icon: string;
  rotation_pool: string;
}

function nextRotationDate(ctx: AppContext): string {
  const today = todayKey(ctx);
  const target = WEEK_START_TO_WEEKDAY[getSettings(ctx).choreRotationDay];
  const distance = (target - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, distance);
}

export function dashboardRotations(ctx: AppContext): DashboardRotationDTO[] {
  const rows = ctx.db
    .prepare("SELECT id, profile_id, title_ar, title_de, icon, rotation_pool FROM tasks WHERE kind = 'chore' ORDER BY profile_id, sort, rowid")
    .all() as RotationRow[];
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return [];
  const assignments = ctx.db
    .prepare(`SELECT task_id, profile_id FROM task_assignees WHERE task_id IN (${ids.map(() => '?').join(',')}) ORDER BY profile_id`)
    .all(...ids) as { task_id: string; profile_id: string }[];
  const byTask = new Map<string, string[]>();
  for (const assignment of assignments) {
    const current = byTask.get(assignment.task_id) ?? [];
    current.push(assignment.profile_id);
    byTask.set(assignment.task_id, current);
  }
  const profiles = new Set(
    (ctx.db.prepare('SELECT id FROM profiles').all() as { id: string }[]).map((profile) => profile.id),
  );
  const nextDate = nextRotationDate(ctx);

  return rows.flatMap((row) => {
    const rotationPool = (JSON.parse(row.rotation_pool) as string[]).filter((id) => profiles.has(id));
    if (rotationPool.length < 2) return [];
    const currentProfileId = byTask.get(row.id)?.[0] ?? null;
    const currentIndex = rotationPool.indexOf(currentProfileId ?? '');
    const nextProfileId = rotationPool[(currentIndex + 1 + rotationPool.length) % rotationPool.length]!;
    return [
      {
        taskId: row.id,
        profileId: row.profile_id,
        title: { ar: row.title_ar, de: row.title_de },
        icon: row.icon,
        currentProfileId,
        nextProfileId,
        rotationPool,
        nextRotationDate: nextDate,
      },
    ];
  });
}