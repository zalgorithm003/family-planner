import { makeCtx } from './helpers.js';
import { describe, expect, it } from 'vitest';
import { balance } from '../src/services/ledger.js';
import { listProfiles } from '../src/services/profiles.js';
import {
  createTask,
  deleteTask,
  listTasks,
  reorderTasks,
  restoreTask,
  setTaskState,
  type DeletedTaskPayload,
} from '../src/services/tasks.js';

function firstProfile(ctx: ReturnType<typeof makeCtx>['ctx']) {
  return listProfiles(ctx)[2]!; // a member
}

describe('task completion', () => {
  it('reorders timeline tasks without accepting missing or foreign task ids', () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const before = listTasks(ctx, p.id).filter((task) => task.kind === 'timeline');
    const reversed = [...before].reverse().map((task) => task.id);
    reorderTasks(ctx, p.id, reversed);
    expect(listTasks(ctx, p.id).filter((task) => task.kind === 'timeline').map((task) => task.id)).toEqual(
      reversed,
    );
    expect(() => reorderTasks(ctx, p.id, reversed.slice(1))).toThrow(/invalid_task_order/);
  });

  it('restores older deleted-task audit payloads with default rewards', () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const task = listTasks(ctx, p.id)[0]!;
    const deleted = deleteTask(ctx, task.id).payload;
    const legacy = structuredClone(deleted) as unknown as {
      row: Record<string, unknown>;
      assignees: string[];
    };
    delete legacy.row.star_reward;
    delete legacy.row.coin_reward;
    delete legacy.row.plugin_id;
    restoreTask(ctx, legacy as unknown as DeletedTaskPayload);
    const restored = listTasks(ctx, p.id).find((item) => item.id === task.id)!;
    expect(restored.starReward).toBe(1);
    expect(restored.coinReward).toBe(0);
    expect(restored.pluginId).toBeNull();
  });

  it('awards exactly one star per completion and is idempotent', async () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const task = listTasks(ctx, p.id).find((t) => t.kind === 'timeline')!;
    const before = balance(ctx, p.id, 'star');
    await setTaskState(ctx, task.id, true, p.id);
    await setTaskState(ctx, task.id, true, p.id);
    expect(balance(ctx, p.id, 'star')).toBe(before + 1);
    expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(true);
  });

  it('applies configured star and coin completion rewards and reverses them on uncheck', async () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const task = createTask(ctx, {
      profileId: p.id,
      kind: 'timeline',
      time: '',
      title: { ar: 'مهمة', de: 'Aufgabe' },
      icon: '✅',
      recurrence: 'daily',
      starReward: 3,
      coinReward: 2,
      claimable: false,
    });
    const stars = balance(ctx, p.id, 'star');
    const coins = balance(ctx, p.id, 'coin');
    await setTaskState(ctx, task.id, true, p.id);
    expect(balance(ctx, p.id, 'star')).toBe(stars + 3);
    expect(balance(ctx, p.id, 'coin')).toBe(coins + 2);
    await setTaskState(ctx, task.id, false, p.id);
    expect(balance(ctx, p.id, 'star')).toBe(stars);
    expect(balance(ctx, p.id, 'coin')).toBe(coins);
  });

  it('does not uncheck a task when its earned coins have already been spent', async () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const task = createTask(ctx, {
      profileId: p.id,
      kind: 'timeline',
      time: '',
      title: { ar: 'مهمة', de: 'Aufgabe' },
      icon: '✅',
      recurrence: 'daily',
      starReward: 1,
      coinReward: 2,
      claimable: false,
    });
    await setTaskState(ctx, task.id, true, p.id);
    balance(ctx, p.id, 'coin');
    ctx.db
      .prepare("INSERT INTO ledger (profile_id, kind, amount, reason, ref, created_at) VALUES (?, 'coin', -2, 'spend', 'test-spend', ?)")
      .run(p.id, ctx.clock.now().toISOString());

    await expect(setTaskState(ctx, task.id, false, p.id)).rejects.toThrow(/task_reward_spent/);
    expect(listTasks(ctx, p.id).find((item) => item.id === task.id)?.done).toBe(true);
  });

  it('revokes the star when un-completing, so toggling cannot farm stars', async () => {
    const { ctx } = makeCtx();
    const p = firstProfile(ctx);
    const task = listTasks(ctx, p.id)[0]!;
    const before = balance(ctx, p.id, 'star');
    for (let i = 0; i < 5; i++) {
      await setTaskState(ctx, task.id, true, p.id);
      await setTaskState(ctx, task.id, false, p.id);
    }
    expect(balance(ctx, p.id, 'star')).toBe(before);
    expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(false);
  });

  it('resets a daily task on the next day and builds a streak', async () => {
    const { ctx, clock } = makeCtx('2026-09-17T10:00:00Z');
    const p = firstProfile(ctx);
    const task = listTasks(ctx, p.id)[0]!;
    for (const day of ['2026-09-17', '2026-09-18', '2026-09-19']) {
      clock.set(`${day}T10:00:00Z`);
      expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(false);
      await setTaskState(ctx, task.id, true, p.id);
    }
    const t = listTasks(ctx, p.id).find((x) => x.id === task.id)!;
    expect(t.streak).toBe(3);
    expect(t.bestStreak).toBe(3);
    clock.set('2026-09-20T10:00:00Z');
    expect(listTasks(ctx, p.id).find((x) => x.id === task.id)!.done).toBe(false);
  });

  it('treats a weekly task as done for the whole week', async () => {
    const { ctx, clock } = makeCtx('2026-09-14T10:00:00Z'); // Monday; weeks start Saturday
    const p = firstProfile(ctx);
    const task = createTask(ctx, {
      profileId: p.id,
      kind: 'chore',
      time: '',
      title: { ar: 'x', de: 'Bad putzen' },
      icon: '🛁',
      recurrence: 'weekly',
      starReward: 1,
      coinReward: 0,
      claimable: false,
    });
    await setTaskState(ctx, task.id, true, p.id);
    clock.set('2026-09-18T10:00:00Z'); // Friday, same Sat–Fri week
    expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(true);
    clock.set('2026-09-19T10:00:00Z'); // next Saturday → new week
    expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(false);
  });

  it('uses the household time zone for day boundaries', async () => {
    const { ctx, clock } = makeCtx('2026-09-19T21:30:00Z'); // 23:30 in Berlin (CEST)
    const p = firstProfile(ctx);
    const task = listTasks(ctx, p.id)[0]!;
    await setTaskState(ctx, task.id, true, p.id);
    clock.set('2026-09-19T22:30:00Z'); // 00:30 Berlin → already the next day
    expect(listTasks(ctx, p.id).find((t) => t.id === task.id)!.done).toBe(false);
  });
});
