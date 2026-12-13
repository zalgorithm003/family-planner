import { afterEach, describe, expect, it, vi } from 'vitest';
import { notify } from '../src/services/notify.js';
import { updateSettings } from '../src/services/settings.js';
import { makeCtx } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

describe('notifications', () => {
  it('sends a Gotify-compatible payload while retaining generic webhook text', async () => {
    const { ctx } = makeCtx();
    updateSettings(ctx, { notifications: { webhookUrl: 'https://gotify.example/message?token=test' } });
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await notify(ctx, 'Your Family Planner event');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, request] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(request!.body as string)).toEqual({
      title: 'Family Planner',
      message: 'Your Family Planner event',
      priority: 5,
      text: 'Your Family Planner event',
    });
  });
});