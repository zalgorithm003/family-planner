import fs from 'node:fs';
import path from 'node:path';
import { newId } from '../lib/ids.js';
import { badRequest } from '../lib/errors.js';

const SIGNATURES: { ext: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: 'png',
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: 'webp',
    test: (b) =>
      b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  { ext: 'gif', test: (b) => b.subarray(0, 3).toString('ascii') === 'GIF' },
];

export const uploadsDir = (dataDir: string) => path.join(dataDir, 'uploads');

/** Persists an image after verifying its magic bytes (the client-supplied MIME type is not trusted). */
export function saveImage(dataDir: string, bytes: Buffer): string {
  const sig = SIGNATURES.find((s) => s.test(bytes));
  if (!sig) throw badRequest('invalid_image');
  fs.mkdirSync(uploadsDir(dataDir), { recursive: true });
  const filename = `${newId('img')}.${sig.ext}`;
  fs.writeFileSync(path.join(uploadsDir(dataDir), filename), bytes);
  return `/uploads/${filename}`;
}
