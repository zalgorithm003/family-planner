import type { FastifyRequest } from 'fastify';
import type { Role } from '@planner/shared';
import type { ZodType } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, forbidden, unauthorized } from '../lib/errors.js';
import { isValidSession } from '../services/auth.js';
import { getRole } from '../services/profiles.js';

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw badRequest('validation_error', issue ? `${issue.path.join('.')}: ${issue.message}` : undefined);
  }
  return result.data;
}

export function adminToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

export function isAdmin(ctx: AppContext, req: FastifyRequest): boolean {
  return isValidSession(ctx, adminToken(req));
}

export function requireAdmin(ctx: AppContext, req: FastifyRequest): void {
  if (!adminToken(req)) throw unauthorized('admin_required');
  if (!isAdmin(ctx, req)) throw unauthorized('session_expired');
}

/**
 * The kiosk is a trusted-LAN device: any client may pick which family member it acts as
 * (`x-actor-profile`). That claim gates role-based rules (member vs. manager); the admin PIN
 * session gates everything privileged.
 */
export interface Actor {
  id: string;
  role: Role;
}

export function actor(ctx: AppContext, req: FastifyRequest): Actor | null {
  const raw = req.headers['x-actor-profile'];
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id) return null;
  const role = getRole(ctx, id);
  return role ? { id, role } : null;
}

export function requireManager(ctx: AppContext, req: FastifyRequest): Actor | null {
  if (isAdmin(ctx, req)) return actor(ctx, req);
  const a = actor(ctx, req);
  if (!a || a.role === 'member') throw forbidden('manager_required');
  return a;
}

/** Managers/admins may act for anyone; a member only for themselves (or tasks assigned to them). */
export function requireSelfOrManager(
  ctx: AppContext,
  req: FastifyRequest,
  profileId: string,
  alsoAllowed: string[] = [],
): Actor | null {
  if (isAdmin(ctx, req)) return actor(ctx, req);
  const a = actor(ctx, req);
  if (!a) throw forbidden('actor_required');
  if (a.role !== 'member' || a.id === profileId || alsoAllowed.includes(a.id)) return a;
  throw forbidden('not_allowed');
}
