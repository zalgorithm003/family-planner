import { pluginInput } from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { deletePlugin, listAdminPlugins, listPlugins, savePlugin } from '../../services/plugins.js';
import { parse, requireAdmin } from '../guards.js';

export function pluginRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/plugins', () => listPlugins(ctx));

  app.get('/api/admin/plugins', async (req) => {
    requireAdmin(ctx, req);
    return listAdminPlugins(ctx);
  });

  app.post('/api/admin/plugins', async (req, reply) => {
    requireAdmin(ctx, req);
    return reply.status(201).send(await savePlugin(ctx, parse(pluginInput, req.body)));
  });

  app.put<{ Params: { id: string } }>('/api/admin/plugins/:id', async (req) => {
    requireAdmin(ctx, req);
    return savePlugin(ctx, parse(pluginInput, req.body), req.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/admin/plugins/:id', async (req) => {
    requireAdmin(ctx, req);
    deletePlugin(ctx, req.params.id);
    return { ok: true };
  });
}
