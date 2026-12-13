import fs from 'node:fs';
import {
  changePinInput,
  loginInput,
  profileInput,
  profileUpdateInput,
  settingsUpdateSchema,
  type ProfileDTO,
} from '@planner/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { badRequest, notFound, unauthorized } from '../../lib/errors.js';
import { changePin, isValidSession, login, logout, mustChangePin } from '../../services/auth.js';
import { list as listAudit, record, takePayload } from '../../services/audit.js';
import { backupPath, createBackup, listBackups, restoreBackup } from '../../services/backup.js';
import { restoreHabit, type DeletedHabitPayload } from '../../services/habits.js';
import { createProfile, deleteProfile, setAvatar, updateProfile } from '../../services/profiles.js';
import { getSettings, toPublicSettings, updateSettings } from '../../services/settings.js';
import { restoreTask, type DeletedTaskPayload } from '../../services/tasks.js';
import { saveImage } from '../../services/uploads.js';
import { adminToken, parse, requireAdmin } from '../guards.js';

export function adminRoutes(app: FastifyInstance, ctx: AppContext): void {
  /* -------------------------------- session -------------------------------- */
  app.post('/api/admin/login', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req) => {
    const { pin } = parse(loginInput, req.body);
    const token = login(ctx, pin);
    if (!token) {
      record(ctx, req.ip, 'login-failed', 'Wrong admin PIN');
      throw unauthorized('wrong_pin');
    }
    return { token, mustChangePin: mustChangePin(ctx) };
  });

  app.get('/api/admin/session', async (req) => ({
    valid: isValidSession(ctx, adminToken(req)),
    mustChangePin: mustChangePin(ctx),
  }));

  app.post('/api/admin/logout', async (req) => {
    const token = adminToken(req);
    if (token) logout(ctx, token);
    return { ok: true };
  });

  app.post('/api/admin/pin', async (req) => {
    requireAdmin(ctx, req);
    changePin(ctx, parse(changePinInput, req.body).newPin);
    record(ctx, 'admin', 'pin-changed', 'Admin PIN changed');
    return { ok: true };
  });

  /* -------------------------------- profiles -------------------------------- */
  app.post('/api/admin/profiles', async (req, reply) => {
    requireAdmin(ctx, req);
    const profile: ProfileDTO = createProfile(ctx, parse(profileInput, req.body));
    record(ctx, 'admin', 'profile-created', `Profile created: ${profile.name.de}`);
    return reply.status(201).send(profile);
  });

  app.patch<{ Params: { id: string } }>('/api/admin/profiles/:id', async (req) => {
    requireAdmin(ctx, req);
    return updateProfile(ctx, req.params.id, parse(profileUpdateInput, req.body));
  });

  app.delete<{ Params: { id: string } }>('/api/admin/profiles/:id', async (req) => {
    requireAdmin(ctx, req);
    deleteProfile(ctx, req.params.id);
    record(ctx, 'admin', 'profile-deleted', `Profile deleted: ${req.params.id}`);
    return { ok: true };
  });

  app.put<{ Params: { id: string } }>('/api/admin/profiles/:id/avatar', async (req) => {
    requireAdmin(ctx, req);
    const file = await req.file();
    if (!file) throw badRequest('file_required');
    const url = saveImage(ctx.config.dataDir, await file.toBuffer());
    setAvatar(ctx, req.params.id, url);
    return { url };
  });

  /* -------------------------------- settings -------------------------------- */
  app.get('/api/admin/settings', async (req) => {
    requireAdmin(ctx, req);
    return toPublicSettings(getSettings(ctx));
  });
  app.put('/api/admin/settings', async (req) => {
    requireAdmin(ctx, req);
    return toPublicSettings(updateSettings(ctx, parse(settingsUpdateSchema, req.body)));
  });

  /* --------------------------------- backups --------------------------------- */
  app.get('/api/admin/backups', async (req) => {
    requireAdmin(ctx, req);
    return listBackups(ctx);
  });
  app.post('/api/admin/backups', async (req, reply) => {
    requireAdmin(ctx, req);
    return reply
      .status(201)
      .send(createBackup(ctx, `planner-manual-${ctx.clock.now().toISOString().replace(/[:.]/g, '-')}.json`));
  });
  app.get<{ Params: { filename: string } }>('/api/admin/backups/:filename', async (req, reply) => {
    requireAdmin(ctx, req);
    const file = backupPath(ctx, req.params.filename);
    return reply
      .header('content-type', 'application/json')
      .header('content-disposition', `attachment; filename="${req.params.filename}"`)
      .send(fs.createReadStream(file));
  });
  app.post('/api/admin/backups/restore', async (req) => {
    requireAdmin(ctx, req);
    const { filename } = parse(z.object({ filename: z.string().min(1).max(200) }), req.body);
    restoreBackup(ctx, filename);
    record(ctx, 'admin', 'restore', `Restored ${filename}`);
    return { ok: true };
  });

  /* ---------------------------------- audit ---------------------------------- */
  app.get('/api/admin/audit', async (req) => {
    requireAdmin(ctx, req);
    return listAudit(ctx);
  });
  app.post<{ Params: { id: string } }>('/api/admin/audit/:id/undo', async (req) => {
    requireAdmin(ctx, req);
    const entry = takePayload<unknown>(ctx, req.params.id);
    if (!entry) throw notFound('nothing_to_undo');
    if (entry.type === 'delete-task') restoreTask(ctx, entry.payload as DeletedTaskPayload);
    else if (entry.type === 'delete-habit') restoreHabit(ctx, entry.payload as DeletedHabitPayload);
    else throw badRequest('not_undoable');
    return { ok: true };
  });
}
