import {
  MODULE_KEYS,
  checkInput,
  dateKeySchema,
  habitCheckInput,
  habitInput,
  taskClaimInput,
  taskCreateInput,
  taskOrderInput,
  taskStateInput,
  taskUpdateInput,
  type ModuleKey,
} from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { record } from '../../services/audit.js';
import { createHabit, deleteHabit, habitOwner, setHabitCheck, updateHabit } from '../../services/habits.js';
import { putModule, setCheck } from '../../services/modules.js';
import { profileExists } from '../../services/profiles.js';
import {
  claimTask,
  createTask,
  deleteTask,
  reorderTasks,
  setTaskPhoto,
  setTaskState,
  taskAssignees,
  updateTask,
} from '../../services/tasks.js';
import { saveImage } from '../../services/uploads.js';
import { actor, isAdmin, parse, requireManager, requireSelfOrManager } from '../guards.js';

const actorName = (ctx: AppContext, id: string | undefined): string => id ?? 'kiosk';

export function planRoutes(app: FastifyInstance, ctx: AppContext): void {
  /* -------------------------------- tasks -------------------------------- */
  app.post('/api/tasks', async (req, reply) => {
    const input = parse(taskCreateInput, req.body);
    requireManager(ctx, req);
    if (!profileExists(ctx, input.profileId)) throw notFound('profile_not_found');
    return reply.status(201).send(createTask(ctx, input));
  });

  app.patch<{ Params: { id: string } }>('/api/tasks/:id', async (req) => {
    requireManager(ctx, req);
    return updateTask(ctx, req.params.id, parse(taskUpdateInput, req.body));
  });

  app.put<{ Params: { id: string } }>('/api/profiles/:id/tasks/order', async (req) => {
    requireManager(ctx, req);
    if (!profileExists(ctx, req.params.id)) throw notFound('profile_not_found');
    const { taskIds } = parse(taskOrderInput, req.body);
    reorderTasks(ctx, req.params.id, taskIds);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/tasks/:id', async (req) => {
    const a = requireManager(ctx, req);
    const removed = deleteTask(ctx, req.params.id);
    record(ctx, actorName(ctx, a?.id), 'delete-task', `Task deleted: ${removed.title}`, removed.payload);
    return { ok: true };
  });

  /** Idempotent: sets the completion state instead of toggling, so offline replays are safe. */
  app.put<{ Params: { id: string } }>('/api/tasks/:id/state', async (req) => {
    const body = parse(taskStateInput, req.body);
    const { profileId, assigneeIds } = taskAssignees(ctx, req.params.id);
    const a = requireSelfOrManager(ctx, req, profileId, assigneeIds);
    const { task, badges } = await setTaskState(ctx, req.params.id, body.done, a?.id ?? null, body.photo);
    return { task, badges };
  });

  app.post<{ Params: { id: string } }>('/api/tasks/:id/claim', async (req) => {
    const { profileId } = parse(taskClaimInput, req.body);
    const a = actor(ctx, req);
    if (!isAdmin(ctx, req) && (!a || (a.role === 'member' && a.id !== profileId)))
      throw forbidden('not_allowed');
    if (!profileExists(ctx, profileId)) throw notFound('profile_not_found');
    return claimTask(ctx, req.params.id, profileId);
  });

  app.post<{ Params: { id: string } }>('/api/tasks/:id/photo', async (req) => {
    const { profileId, assigneeIds } = taskAssignees(ctx, req.params.id);
    requireSelfOrManager(ctx, req, profileId, assigneeIds);
    const file = await req.file();
    if (!file) throw badRequest('file_required');
    const url = saveImage(ctx.config.dataDir, await file.toBuffer());
    return setTaskPhoto(ctx, req.params.id, url);
  });

  /* -------------------------------- habits -------------------------------- */
  app.post<{ Params: { id: string } }>('/api/profiles/:id/habits', async (req, reply) => {
    requireManager(ctx, req);
    if (!profileExists(ctx, req.params.id)) throw notFound('profile_not_found');
    return reply.status(201).send(createHabit(ctx, req.params.id, parse(habitInput, req.body)));
  });

  app.patch<{ Params: { id: string } }>('/api/habits/:id', async (req) => {
    requireManager(ctx, req);
    updateHabit(ctx, req.params.id, parse(habitInput, req.body));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/habits/:id', async (req) => {
    const a = requireManager(ctx, req);
    const removed = deleteHabit(ctx, req.params.id);
    record(ctx, actorName(ctx, a?.id), 'delete-habit', `Habit deleted: ${removed.title}`, removed.payload);
    return { ok: true };
  });

  app.put<{ Params: { id: string; date: string } }>('/api/habits/:id/checks/:date', async (req) => {
    const { checked } = parse(habitCheckInput, req.body);
    requireSelfOrManager(ctx, req, habitOwner(ctx, req.params.id));
    return setHabitCheck(ctx, req.params.id, parse(dateKeySchema, req.params.date), checked);
  });

  /* ------------------------- modules and their checks ------------------------- */
  app.put<{ Params: { id: string; module: string } }>('/api/profiles/:id/modules/:module', async (req) => {
    requireManager(ctx, req);
    if (!profileExists(ctx, req.params.id)) throw notFound('profile_not_found');
    if (!MODULE_KEYS.includes(req.params.module as ModuleKey)) throw notFound('unknown_module');
    putModule(ctx, req.params.id, req.params.module as ModuleKey, req.body);
    return { ok: true };
  });

  app.put<{ Params: { id: string } }>('/api/profiles/:id/checks', async (req) => {
    requireSelfOrManager(ctx, req, req.params.id);
    if (!profileExists(ctx, req.params.id)) throw notFound('profile_not_found');
    return { badges: setCheck(ctx, req.params.id, parse(checkInput, req.body)) };
  });
}
