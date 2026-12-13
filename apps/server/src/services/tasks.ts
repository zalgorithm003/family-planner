import type {
  BadgeDefinition,
  Recurrence,
  TaskCreateInput,
  TaskDTO,
  TaskKind,
  TaskUpdateInput,
} from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { afterChange } from './activity.js';
import { award, balance, revoke } from './ledger.js';
import { runTaskPlugin } from './plugins.js';
import { datesInPeriod, firstWeekday, isDoneInPeriod, loadCompletions, taskStreaks } from './progress.js';
import { today as todayKey } from './settings.js';

interface TaskRow {
  id: string;
  profile_id: string;
  kind: TaskKind;
  time_label: string;
  title_ar: string;
  title_de: string;
  icon: string;
  recurrence: Recurrence;
  star_reward: number;
  coin_reward: number;
  claimable: number;
  plugin_id: string | null;
  photo: string | null;
  source: 'native' | 'donetick';
  external_id: string | null;
  ms_task_id: string | null;
  rotation_pool: string;
  last_rotation_week: string | null;
  created_on: string;
  sort: number;
}

const COLUMNS = '*';

function assigneeMap(ctx: AppContext, taskIds: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (taskIds.length === 0) return map;
  const rows = ctx.db
    .prepare(
      `SELECT task_id, profile_id FROM task_assignees WHERE task_id IN (${taskIds.map(() => '?').join(',')})`,
    )
    .all(...taskIds) as { task_id: string; profile_id: string }[];
  for (const r of rows) {
    const list = map.get(r.task_id);
    if (list) list.push(r.profile_id);
    else map.set(r.task_id, [r.profile_id]);
  }
  return map;
}

function toDto(
  row: TaskRow,
  assignees: string[],
  completions: string[],
  today: string,
  weekday: number,
): TaskDTO {
  const { streak, best } = taskStreaks(row.recurrence, completions, today);
  return {
    id: row.id,
    profileId: row.profile_id,
    kind: row.kind,
    time: row.time_label,
    title: { ar: row.title_ar, de: row.title_de },
    icon: row.icon,
    recurrence: row.recurrence,
    starReward: row.star_reward,
    coinReward: row.coin_reward,
    done: isDoneInPeriod(row.recurrence, completions, today, weekday),
    streak,
    bestStreak: best,
    photo: row.photo,
    claimable: row.claimable === 1,
    pluginId: row.plugin_id,
    source: row.source,
    externalId: row.external_id,
    assigneeIds: assignees,
    rotationPool: JSON.parse(row.rotation_pool) as string[],
    sort: row.sort,
  };
}

export function listTasks(ctx: AppContext, profileId: string): TaskDTO[] {
  const today = todayKey(ctx);
  const weekday = firstWeekday(ctx);
  const rows = ctx.db
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE profile_id = ? ORDER BY sort, rowid`)
    .all(profileId) as TaskRow[];
  const assignees = assigneeMap(
    ctx,
    rows.map((r) => r.id),
  );
  const completions = loadCompletions(ctx, profileId, today);
  return rows.map((r) => toDto(r, assignees.get(r.id) ?? [], completions.get(r.id) ?? [], today, weekday));
}

function getRow(ctx: AppContext, id: string): TaskRow {
  const row = ctx.db.prepare(`SELECT ${COLUMNS} FROM tasks WHERE id = ?`).get(id) as TaskRow | undefined;
  if (!row) throw notFound('task_not_found');
  return row;
}

export function getTask(ctx: AppContext, id: string): TaskDTO {
  const row = getRow(ctx, id);
  const today = todayKey(ctx);
  const completions = loadCompletions(ctx, row.profile_id, today);
  return toDto(
    row,
    assigneeMap(ctx, [id]).get(id) ?? [],
    completions.get(id) ?? [],
    today,
    firstWeekday(ctx),
  );
}

function setAssignees(ctx: AppContext, taskId: string, ids: string[]): void {
  ctx.db.prepare('DELETE FROM task_assignees WHERE task_id = ?').run(taskId);
  const insert = ctx.db.prepare(
    'INSERT OR IGNORE INTO task_assignees (task_id, profile_id) SELECT ?, id FROM profiles WHERE id = ?',
  );
  for (const id of new Set(ids)) insert.run(taskId, id);
}

export function createTask(
  ctx: AppContext,
  input: TaskCreateInput,
  extra: { source?: 'native' | 'donetick'; externalId?: string } = {},
): TaskDTO {
  const id = newId('task');
  const sort = (
    ctx.db
      .prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM tasks WHERE profile_id = ?')
      .get(input.profileId) as { n: number }
  ).n;
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        `INSERT INTO tasks (id, profile_id, kind, time_label, title_ar, title_de, icon, recurrence, star_reward, coin_reward, claimable, plugin_id, source, external_id, created_on, sort)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.profileId,
        input.kind,
        input.time,
        input.title.ar,
        input.title.de,
        input.icon,
        input.recurrence,
        input.starReward ?? 1,
        input.coinReward ?? 0,
        input.claimable ? 1 : 0,
        input.pluginId ?? null,
        extra.source ?? 'native',
        extra.externalId ?? null,
        todayKey(ctx),
        sort,
      );
    setAssignees(ctx, id, input.assigneeIds ?? [input.profileId]);
  })();
  afterChange(ctx, input.profileId, 'tasks');
  return getTask(ctx, id);
}

export function updateTask(ctx: AppContext, id: string, patch: TaskUpdateInput): TaskDTO {
  const row = getRow(ctx, id);
  if (patch.rotationPool) {
    const uniqueIds = new Set(patch.rotationPool);
    const found = uniqueIds.size
      ? (ctx.db
          .prepare(`SELECT COUNT(*) AS n FROM profiles WHERE id IN (${[...uniqueIds].map(() => '?').join(',')})`)
          .get(...uniqueIds) as { n: number }).n
      : 0;
    if (found !== uniqueIds.size || uniqueIds.size !== patch.rotationPool.length)
      throw badRequest('invalid_rotation_pool');
  }
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        'UPDATE tasks SET time_label = ?, title_ar = ?, title_de = ?, icon = ?, recurrence = ?, star_reward = ?, coin_reward = ?, claimable = ?, plugin_id = ?, rotation_pool = ? WHERE id = ?',
      )
      .run(
        patch.time ?? row.time_label,
        patch.title?.ar ?? row.title_ar,
        patch.title?.de ?? row.title_de,
        patch.icon ?? row.icon,
        patch.recurrence ?? row.recurrence,
        patch.starReward ?? row.star_reward,
        patch.coinReward ?? row.coin_reward,
        patch.claimable === undefined ? row.claimable : patch.claimable ? 1 : 0,
        patch.pluginId === undefined ? row.plugin_id : patch.pluginId,
        patch.rotationPool ? JSON.stringify(patch.rotationPool) : row.rotation_pool,
        id,
      );
    if (patch.assigneeIds) setAssignees(ctx, id, patch.assigneeIds);
  })();
  afterChange(ctx, row.profile_id, 'tasks');
  return getTask(ctx, id);
}

export function reorderTasks(ctx: AppContext, profileId: string, taskIds: string[]): void {
  const current = ctx.db
    .prepare("SELECT id FROM tasks WHERE profile_id = ? AND kind = 'timeline' ORDER BY sort, rowid")
    .all(profileId) as { id: string }[];
  const expected = new Set(current.map((task) => task.id));
  if (
    taskIds.length !== current.length ||
    new Set(taskIds).size !== taskIds.length ||
    taskIds.some((id) => !expected.has(id))
  )
    throw badRequest('invalid_task_order');

  const update = ctx.db.prepare('UPDATE tasks SET sort = ? WHERE id = ? AND profile_id = ?');
  ctx.db.transaction(() => taskIds.forEach((id, sort) => update.run(sort, id, profileId)))();
  afterChange(ctx, profileId, 'tasks');
}

export interface DeletedTaskPayload {
  row: TaskRow;
  assignees: string[];
}

export function deleteTask(
  ctx: AppContext,
  id: string,
): { profileId: string; title: string; payload: DeletedTaskPayload } {
  const row = getRow(ctx, id);
  const assignees = assigneeMap(ctx, [id]).get(id) ?? [];
  ctx.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  afterChange(ctx, row.profile_id, 'tasks');
  return { profileId: row.profile_id, title: row.title_de || row.title_ar, payload: { row, assignees } };
}

export function restoreTask(ctx: AppContext, payload: DeletedTaskPayload): void {
  const { row, assignees } = payload;
  const exists = ctx.db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(row.profile_id);
  if (!exists) throw notFound('profile_not_found');
  const pluginExists = row.plugin_id
    ? ctx.db.prepare('SELECT 1 FROM plugins WHERE id = ?').get(row.plugin_id)
    : null;
  const restoredRow = {
    ...row,
    star_reward: row.star_reward ?? 1,
    coin_reward: row.coin_reward ?? 0,
    plugin_id: pluginExists ? row.plugin_id : null,
  };
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        `INSERT OR REPLACE INTO tasks (id, profile_id, kind, time_label, title_ar, title_de, icon, recurrence, star_reward, coin_reward, claimable, plugin_id, photo, source, external_id, ms_task_id, rotation_pool, last_rotation_week, created_on, sort)
         VALUES (@id, @profile_id, @kind, @time_label, @title_ar, @title_de, @icon, @recurrence, @star_reward, @coin_reward, @claimable, @plugin_id, @photo, @source, @external_id, @ms_task_id, @rotation_pool, @last_rotation_week, @created_on, @sort)`,
      )
      .run(restoredRow);
    setAssignees(ctx, row.id, assignees);
  })();
  afterChange(ctx, row.profile_id, 'tasks');
}

export async function setTaskState(
  ctx: AppContext,
  id: string,
  done: boolean,
  actorId: string | null,
  photo?: string | null,
): Promise<{ task: TaskDTO; badges: BadgeDefinition[]; changed: boolean }> {
  const row = getRow(ctx, id);
  const today = todayKey(ctx);
  const weekday = firstWeekday(ctx);
  const completions = (loadCompletions(ctx, row.profile_id, today).get(id) ?? []) as string[];
  const wasDone = isDoneInPeriod(row.recurrence, completions, today, weekday);
  const pluginReward = done && !wasDone && row.plugin_id
    ? await runTaskPlugin(ctx, row.plugin_id, {
        profileId: row.profile_id,
        date: today,
        task: { id: row.id, kind: row.kind, title: { ar: row.title_ar, de: row.title_de } },
        baseReward: { stars: row.star_reward, coins: row.coin_reward },
      })
    : { stars: 0, coins: 0 };
  let changed = false;

  ctx.db.transaction(() => {
    if (photo !== undefined) ctx.db.prepare('UPDATE tasks SET photo = ? WHERE id = ?').run(photo, id);
    if (done && !wasDone) {
      const assignees = assigneeMap(ctx, [id]).get(id) ?? [];
      const beneficiary = actorId && assignees.includes(actorId) ? actorId : row.profile_id;
      ctx.db
        .prepare('INSERT OR IGNORE INTO task_completions (task_id, date, completed_by) VALUES (?, ?, ?)')
        .run(id, today, beneficiary);
      const stars = row.star_reward + pluginReward.stars;
      const coins = row.coin_reward + pluginReward.coins;
      if (stars > 0) award(ctx, beneficiary, 'star', stars, `task:${row.title_de}`, `task:${id}:${today}`);
      if (coins > 0) award(ctx, beneficiary, 'coin', coins, `task:${row.title_de}`, `task:${id}:${today}`);
      changed = true;
    } else if (!done && wasDone) {
      for (const date of datesInPeriod(row.recurrence, completions, today, weekday)) {
        const rec = ctx.db
          .prepare('SELECT completed_by FROM task_completions WHERE task_id = ? AND date = ?')
          .get(id, date) as { completed_by: string | null } | undefined;
        const beneficiary = rec?.completed_by ?? row.profile_id;
        const coinAward = ctx.db
          .prepare('SELECT amount FROM ledger WHERE profile_id = ? AND kind = ? AND ref = ?')
          .get(beneficiary, 'coin', `task:${id}:${date}`) as { amount: number } | undefined;
        if (coinAward && balance(ctx, beneficiary, 'coin') < coinAward.amount)
          throw badRequest('task_reward_spent');
        revoke(ctx, beneficiary, 'star', `task:${id}:${date}`);
        revoke(ctx, beneficiary, 'coin', `task:${id}:${date}`);
        ctx.db.prepare('DELETE FROM task_completions WHERE task_id = ? AND date = ?').run(id, date);
      }
      changed = true;
    }
  })();

  const badges = afterChange(ctx, row.profile_id, 'tasks');
  return { task: getTask(ctx, id), badges, changed };
}

export function claimTask(ctx: AppContext, id: string, profileId: string): TaskDTO {
  const row = getRow(ctx, id);
  if (row.claimable !== 1) throw notFound('not_claimable');
  ctx.db.transaction(() => {
    setAssignees(ctx, id, [profileId]);
    ctx.db.prepare('UPDATE tasks SET claimable = 0 WHERE id = ?').run(id);
  })();
  afterChange(ctx, row.profile_id, 'tasks');
  return getTask(ctx, id);
}

export function taskAssignees(ctx: AppContext, id: string): { profileId: string; assigneeIds: string[] } {
  const row = getRow(ctx, id);
  return { profileId: row.profile_id, assigneeIds: assigneeMap(ctx, [id]).get(id) ?? [] };
}

export function setTaskPhoto(ctx: AppContext, id: string, url: string): TaskDTO {
  getRow(ctx, id);
  ctx.db.prepare('UPDATE tasks SET photo = ? WHERE id = ?').run(url, id);
  ctx.bus.emit('tasks');
  return getTask(ctx, id);
}
