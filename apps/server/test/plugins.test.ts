import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from './helpers.js';
import { balance } from '../src/services/ledger.js';
import { deletePlugin, savePlugin } from '../src/services/plugins.js';
import { listProfiles } from '../src/services/profiles.js';
import { createTask, listTasks, setTaskState } from '../src/services/tasks.js';

afterEach(() => vi.unstubAllGlobals());

describe('Python task plugins', () => {
  it('applies bounded plugin completion rewards and reverses them on uncheck', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const endpoint = new URL(String(input)).pathname;
        return new Response(
          JSON.stringify(endpoint === '/validate' ? { valid: true } : { stars: 2, coins: 4 }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }),
    );
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    const plugin = await savePlugin(ctx, {
      name: 'Completion bonus',
      source: 'def on_complete(context):\n    return {"stars": 2, "coins": 4}\n',
    });
    const task = createTask(ctx, {
      profileId: profile.id,
      kind: 'timeline',
      time: '',
      title: { ar: 'مهمة', de: 'Aufgabe' },
      icon: '✅',
      recurrence: 'daily',
      starReward: 1,
      coinReward: 0,
      pluginId: plugin.id,
      claimable: false,
    });
    const starsBefore = balance(ctx, profile.id, 'star');
    await setTaskState(ctx, task.id, true, profile.id);
    expect(balance(ctx, profile.id, 'star')).toBe(starsBefore + 3);
    expect(balance(ctx, profile.id, 'coin')).toBe(4);
    await setTaskState(ctx, task.id, false, profile.id);
    expect(balance(ctx, profile.id, 'star')).toBe(starsBefore);
    expect(balance(ctx, profile.id, 'coin')).toBe(0);
  });

  it('removes a deleted plugin from its task association', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ valid: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    const plugin = await savePlugin(ctx, {
      name: 'Removable',
      source: 'def on_complete(context):\n    return {}\n',
    });
    const task = createTask(ctx, {
      profileId: profile.id,
      kind: 'timeline',
      time: '',
      title: { ar: 'مهمة', de: 'Aufgabe' },
      icon: '✅',
      recurrence: 'daily',
      starReward: 1,
      coinReward: 0,
      pluginId: plugin.id,
      claimable: false,
    });

    deletePlugin(ctx, plugin.id);
    expect(listTasks(ctx, profile.id).find((item) => item.id === task.id)?.pluginId).toBeNull();
  });

  it('rejects values outside the allowed bonus bounds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const endpoint = new URL(String(input)).pathname;
        return new Response(
          JSON.stringify(endpoint === '/validate' ? { valid: true } : { stars: 1001, coins: 0 }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }),
    );
    const { ctx } = makeCtx();
    const profile = listProfiles(ctx).find((item) => item.role === 'member')!;
    const plugin = await savePlugin(ctx, {
      name: 'Out of bounds',
      source: 'def on_complete(context):\n    return {"stars": 1001}\n',
    });
    const task = createTask(ctx, {
      profileId: profile.id,
      kind: 'timeline',
      time: '',
      title: { ar: 'مهمة', de: 'Aufgabe' },
      icon: '✅',
      recurrence: 'daily',
      starReward: 1,
      coinReward: 0,
      pluginId: plugin.id,
      claimable: false,
    });

    await expect(setTaskState(ctx, task.id, true, profile.id)).rejects.toThrow(/plugin_invalid_result/);
    expect(listTasks(ctx, profile.id).find((item) => item.id === task.id)?.done).toBe(false);
  });
});
