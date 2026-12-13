import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_PREFIX = 'scrypt$';

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `${SCRYPT_PREFIX}${salt.toString('base64')}$${hash.toString('base64')}`;
}

/** Verifies a PIN against a scrypt hash, or a legacy unsalted SHA-256 hex digest. */
export function verifyPin(pin: string, stored: string): { ok: boolean; legacy: boolean } {
  if (stored.startsWith(SCRYPT_PREFIX)) {
    const [, saltB64, hashB64] = stored.split('$');
    if (!saltB64 || !hashB64) return { ok: false, legacy: false };
    const expected = Buffer.from(hashB64, 'base64');
    const actual = scryptSync(pin, Buffer.from(saltB64, 'base64'), expected.length);
    return { ok: timingSafeEqual(expected, actual), legacy: false };
  }
  const legacy = createHash('sha256').update(pin).digest('hex');
  const a = Buffer.from(legacy);
  const b = Buffer.from(stored);
  return { ok: a.length === b.length && timingSafeEqual(a, b), legacy: true };
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
