import { msConfigInput, settingsUpdateSchema } from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { badRequest } from '../../lib/errors.js';
import { completeInDonetick, syncDonetick } from '../../services/donetick.js';
import {
  authorizeUrl,
  completeAuthorization,
  linkedProfiles,
  syncProfile,
} from '../../services/microsoft.js';
import { getSettings, updateSettings } from '../../services/settings.js';
import { getTask } from '../../services/tasks.js';
import { parse, requireAdmin, requireManager } from '../guards.js';

const profileBody = z.object({ profileId: z.string().min(1) });

export function integrationRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/integrations/donetick/sync', async (req) => {
    requireManager(ctx, req);
    return syncDonetick(ctx, parse(profileBody, req.body).profileId);
  });

  app.post<{ Params: { taskId: string } }>('/api/integrations/donetick/complete/:taskId', async (req) => {
    requireManager(ctx, req);
    const task = getTask(ctx, req.params.taskId);
    if (task.source !== 'donetick' || !task.externalId) throw badRequest('not_a_donetick_task');
    await completeInDonetick(ctx, task.externalId);
    return { ok: true };
  });

  /* Microsoft To Do (OAuth authorization-code flow) */
  app.get('/api/integrations/microsoft/status', async (req) => {
    requireAdmin(ctx, req);
    const s = getSettings(ctx).microsoft;
    return { configured: !!(s.clientId && s.redirectUri), linkedProfiles: linkedProfiles(ctx) };
  });

  app.put('/api/integrations/microsoft/config', async (req) => {
    requireAdmin(ctx, req);
    const input = parse(msConfigInput, req.body);
    updateSettings(ctx, parse(settingsUpdateSchema, { microsoft: input }));
    return { ok: true };
  });

  app.get<{ Querystring: { profileId?: string } }>(
    '/api/integrations/microsoft/login',
    async (req, reply) => {
      const { profileId } = parse(profileBody, req.query);
      return reply.redirect(authorizeUrl(ctx, profileId));
    },
  );

  app.get<{ Querystring: { code?: string; state?: string } }>(
    '/api/integrations/microsoft/callback',
    async (req, reply) => {
      const { code, state } = parse(
        z.object({ code: z.string().min(1), state: z.string().min(1) }),
        req.query,
      );
      await completeAuthorization(ctx, state, code);
      return reply
        .type('text/html; charset=utf-8')
        .send(
          '<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>✅ Microsoft To Do connected</h2><p>You can close this tab.</p>',
        );
    },
  );

  app.post('/api/integrations/microsoft/sync', async (req) => {
    requireAdmin(ctx, req);
    return syncProfile(ctx, parse(profileBody, req.body).profileId);
  });
}
