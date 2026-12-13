import {
  DEFAULT_CHORES,
  DEFAULT_HABITS,
  DEFAULT_TIMELINE,
  defaultModules,
  type PlanModules,
  type ProfileDTO,
  type ProfileInput,
  type ProfileUpdateInput,
} from '@planner/shared';
import type { AppContext } from '../context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { earnedBadges } from './badges.js';
import { snapshotProfile } from './history.js';
import { balances } from './ledger.js';
import { seedModules } from './modules.js';
import { maxStreak, todayProgress } from './progress.js';
import { today as todayKey } from './settings.js';

interface ProfileRow {
  id: string;
  name_ar: string;
  name_de: string;
  role: ProfileDTO['role'];
  icon: string;
  theme: ProfileDTO['theme'];
  avatar: string | null;
  star_target: number;
  allowance_amount: number;
  allowance_auto: number;
}

export function listProfiles(ctx: AppContext): ProfileDTO[] {
  const today = todayKey(ctx);
  const rows = ctx.db.prepare('SELECT * FROM profiles ORDER BY sort, created_at').all() as ProfileRow[];
  const bal = balances(ctx);
  return rows.map((r) => ({
    id: r.id,
    name: { ar: r.name_ar, de: r.name_de },
    role: r.role,
    icon: r.icon,
    theme: r.theme,
    avatar: r.avatar,
    stars: bal.get(r.id)?.stars ?? 0,
    coins: bal.get(r.id)?.coins ?? 0,
    starTarget: r.star_target,
    allowance: { weeklyAmount: r.allowance_amount, autoGrant: r.allowance_auto === 1 },
    badges: earnedBadges(ctx, r.id),
    today: todayProgress(ctx, r.id, today),
    streak: maxStreak(ctx, r.id, today),
  }));
}

export function getProfile(ctx: AppContext, id: string): ProfileDTO {
  const found = listProfiles(ctx).find((p) => p.id === id);
  if (!found) throw notFound('profile_not_found');
  return found;
}

export function profileExists(ctx: AppContext, id: string): boolean {
  return ctx.db.prepare('SELECT 1 FROM profiles WHERE id = ?').get(id) !== undefined;
}

export function getRole(ctx: AppContext, id: string): ProfileDTO['role'] | null {
  const row = ctx.db.prepare('SELECT role FROM profiles WHERE id = ?').get(id) as
    { role: ProfileDTO['role'] } | undefined;
  return row?.role ?? null;
}

/** Creates a profile together with its starter plan (timeline, chores, habits, module content). */
export function createProfile(
  ctx: AppContext,
  input: ProfileInput,
  opts: { id?: string; starter?: boolean; modules?: Partial<PlanModules> } = {},
): ProfileDTO {
  const id = opts.id ?? newId('profile');
  const sort = (
    ctx.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM profiles').get() as { n: number }
  ).n;
  const today = todayKey(ctx);
  ctx.db.transaction(() => {
    ctx.db
      .prepare(
        'INSERT INTO profiles (id, name_ar, name_de, role, icon, theme, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        id,
        input.name.ar,
        input.name.de,
        input.role,
        input.icon,
        input.theme,
        sort,
        ctx.clock.now().toISOString(),
      );
    seedModules(ctx, id, opts.modules ?? { ...defaultModules() });
    if (opts.starter !== false) {
      const insertTask = ctx.db.prepare(
        `INSERT INTO tasks (id, profile_id, kind, time_label, title_ar, title_de, icon, recurrence, created_on, sort) VALUES (?, ?, ?, ?, ?, ?, ?, 'daily', ?, ?)`,
      );
      const assign = ctx.db.prepare('INSERT INTO task_assignees (task_id, profile_id) VALUES (?, ?)');
      DEFAULT_TIMELINE.forEach((t, i) => {
        const tid = newId('task');
        insertTask.run(tid, id, 'timeline', t.time, t.ar, t.de, t.icon, today, i);
        assign.run(tid, id);
      });
      DEFAULT_CHORES.forEach((c, i) => {
        const tid = newId('task');
        insertTask.run(tid, id, 'chore', '', c.ar, c.de, c.icon, today, i);
        assign.run(tid, id);
      });
      const insertHabit = ctx.db.prepare(
        'INSERT INTO habits (id, profile_id, name_ar, name_de, icon, sort) VALUES (?, ?, ?, ?, ?, ?)',
      );
      DEFAULT_HABITS.forEach((h, i) => insertHabit.run(newId('habit'), id, h.ar, h.de, h.icon, i));
    }
  })();
  snapshotProfile(ctx, id);
  ctx.bus.emit('profiles');
  return getProfile(ctx, id);
}

export function updateProfile(ctx: AppContext, id: string, patch: ProfileUpdateInput): ProfileDTO {
  const current = getProfile(ctx, id);
  if (patch.role && patch.role !== 'admin' && current.role === 'admin') {
    const admins = (
      ctx.db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE role = 'admin'").get() as { n: number }
    ).n;
    if (admins <= 1) throw badRequest('last_admin');
  }
  ctx.db
    .prepare('UPDATE profiles SET name_ar = ?, name_de = ?, role = ?, icon = ?, theme = ? WHERE id = ?')
    .run(
      patch.name?.ar ?? current.name.ar,
      patch.name?.de ?? current.name.de,
      patch.role ?? current.role,
      patch.icon ?? current.icon,
      patch.theme ?? current.theme,
      id,
    );
  ctx.bus.emit('profiles');
  return getProfile(ctx, id);
}

export function setAvatar(ctx: AppContext, id: string, avatar: string | null): void {
  getProfile(ctx, id);
  ctx.db.prepare('UPDATE profiles SET avatar = ? WHERE id = ?').run(avatar, id);
  ctx.bus.emit('profiles');
}

export function deleteProfile(ctx: AppContext, id: string): void {
  const current = getProfile(ctx, id);
  const count = (ctx.db.prepare('SELECT COUNT(*) AS n FROM profiles').get() as { n: number }).n;
  if (count <= 1) throw badRequest('last_profile');
  if (current.role === 'admin') {
    const admins = (
      ctx.db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE role = 'admin'").get() as { n: number }
    ).n;
    if (admins <= 1) throw badRequest('last_admin');
  }
  const chores = ctx.db
    .prepare("SELECT id, rotation_pool FROM tasks WHERE kind = 'chore' AND rotation_pool != '[]'")
    .all() as { id: string; rotation_pool: string }[];
  const updatePool = ctx.db.prepare('UPDATE tasks SET rotation_pool = ? WHERE id = ?');
  ctx.db.transaction(() => {
    for (const chore of chores) {
      const pool = JSON.parse(chore.rotation_pool) as string[];
      if (pool.includes(id)) updatePool.run(JSON.stringify(pool.filter((profileId) => profileId !== id)), chore.id);
    }
    ctx.db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
  })();
  ctx.bus.emit('profiles');
}

export function setAllowance(ctx: AppContext, id: string, weeklyAmount: number, autoGrant: boolean): void {
  getProfile(ctx, id);
  ctx.db
    .prepare('UPDATE profiles SET allowance_amount = ?, allowance_auto = ? WHERE id = ?')
    .run(weeklyAmount, autoGrant ? 1 : 0, id);
  ctx.bus.emit('profiles');
}
