import { describe, expect, it } from 'vitest';
import { makeCtx } from './helpers.js';
import { dashboardRotations } from '../src/services/rotation.js';
import { deleteProfile, listProfiles } from '../src/services/profiles.js';
import { tick } from '../src/services/engine.js';
import { listTasks, updateTask } from '../src/services/tasks.js';

describe('household chore rotation', () => {
  it('shows current and next assignees and predicts the next engine rotation', () => {
    const { ctx } = makeCtx('2026-09-19T10:00:00Z');
    const members = listProfiles(ctx).filter((profile) => profile.role === 'member');
    const task = listTasks(ctx, members[0]!.id).find((item) => item.kind === 'chore')!;
    updateTask(ctx, task.id, {
      rotationPool: [members[0]!.id, members[1]!.id],
      assigneeIds: [members[0]!.id],
    });

    const before = dashboardRotations(ctx).find((entry) => entry.taskId === task.id)!;
    expect(before.currentProfileId).toBe(members[0]!.id);
    expect(before.nextProfileId).toBe(members[1]!.id);
    expect(before.nextRotationDate).toBe('2026-09-26');

    tick(ctx);
    const after = dashboardRotations(ctx).find((entry) => entry.taskId === task.id)!;
    expect(after.currentProfileId).toBe(members[1]!.id);
    expect(after.nextProfileId).toBe(members[0]!.id);
  });

  it('does not display chores without at least two eligible people', () => {
    const { ctx } = makeCtx();
    expect(dashboardRotations(ctx)).toEqual([]);
  });

  it('rejects unknown pool members and cleans deleted profiles from rotation pools', () => {
    const { ctx } = makeCtx();
    const members = listProfiles(ctx).filter((profile) => profile.role === 'member');
    const task = listTasks(ctx, members[0]!.id).find((item) => item.kind === 'chore')!;
    updateTask(ctx, task.id, { rotationPool: [members[0]!.id, members[1]!.id] });
    expect(() => updateTask(ctx, task.id, { rotationPool: ['missing-profile'] })).toThrow(
      /invalid_rotation_pool/,
    );

    deleteProfile(ctx, members[1]!.id);
    const row = ctx.db.prepare('SELECT rotation_pool FROM tasks WHERE id = ?').get(task.id) as {
      rotation_pool: string;
    };
    expect(JSON.parse(row.rotation_pool)).toEqual([members[0]!.id]);
    expect(() => tick(ctx)).not.toThrow();
    expect(dashboardRotations(ctx)).toEqual([]);
  });
});