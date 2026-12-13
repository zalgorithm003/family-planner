import { DEFAULT_ADMIN_PIN } from '@planner/shared';
import type { AppContext } from '../context.js';
import { hashPin, newToken, sha256, verifyPin } from '../lib/security.js';

const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const KEY = 'admin';

interface AdminRecord {
  pinHash: string;
  mustChange: boolean;
}

function read(ctx: AppContext): AdminRecord | null {
  const row = ctx.db.prepare('SELECT value FROM kv WHERE key = ?').get(KEY) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as AdminRecord) : null;
}
function write(ctx: AppContext, rec: AdminRecord): void {
  ctx.db
    .prepare(
      'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(KEY, JSON.stringify(rec));
}

/** Creates the PIN record on first boot. The stock default forces a change on first admin login. */
export function ensureAdmin(ctx: AppContext): void {
  if (read(ctx)) return;
  const pin = ctx.config.initialAdminPin;
  write(ctx, { pinHash: hashPin(pin), mustChange: pin === DEFAULT_ADMIN_PIN });
}

export function mustChangePin(ctx: AppContext): boolean {
  return read(ctx)?.mustChange ?? false;
}

export function login(ctx: AppContext, pin: string): string | null {
  const rec = read(ctx);
  if (!rec) return null;
  const { ok, legacy } = verifyPin(pin, rec.pinHash);
  if (!ok) return null;
  if (legacy) write(ctx, { ...rec, pinHash: hashPin(pin) }); // transparently upgrade imported SHA-256 hashes
  const token = newToken();
  const now = Date.now();
  ctx.db
    .prepare('INSERT INTO admin_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), now, now + SESSION_TTL_MS);
  return token;
}

export function isValidSession(ctx: AppContext, token: string | null): boolean {
  if (!token) return false;
  const row = ctx.db
    .prepare('SELECT expires_at FROM admin_sessions WHERE token_hash = ?')
    .get(sha256(token)) as { expires_at: number } | undefined;
  return !!row && row.expires_at > Date.now();
}

export function logout(ctx: AppContext, token: string): void {
  ctx.db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(token));
}

export function changePin(ctx: AppContext, newPin: string): void {
  write(ctx, { pinHash: hashPin(newPin), mustChange: false });
  ctx.db.prepare('DELETE FROM admin_sessions').run(); // force re-login everywhere
}

export function purgeExpiredSessions(ctx: AppContext): void {
  ctx.db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(Date.now());
}
