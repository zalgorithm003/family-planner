// Dependency-free PNG icon generator (rasterises the same design as public/icon.svg).
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, draw) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = draw((x / size) * 512, (y / size) * 512);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const inRR = (x, y, rx, ry, w, h, r) => {
  if (x < rx || x > rx + w || y < ry || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r),
    cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const distSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax,
    dy = by - ay,
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
function draw(x, y) {
  if (!inRR(x, y, 0, 0, 512, 512, 112)) return [0, 0, 0, 0];
  let c = [15, 23, 42, 255];
  if (inRR(x, y, 96, 120, 320, 292, 40)) c = [248, 250, 252, 255];
  if (inRR(x, y, 96, 120, 320, 86, 40) || (x >= 96 && x <= 416 && y >= 160 && y <= 206))
    c = [56, 189, 248, 255];
  if (inRR(x, y, 164, 84, 28, 70, 14) || inRR(x, y, 320, 84, 28, 70, 14)) c = [248, 250, 252, 255];
  if (distSeg(x, y, 190, 316, 236, 362) <= 17 || distSeg(x, y, 236, 362, 328, 258) <= 17)
    c = [22, 163, 74, 255];
  return c;
}
writeFileSync(new URL('../public/icon-192.png', import.meta.url), png(192, draw));
writeFileSync(new URL('../public/icon-512.png', import.meta.url), png(512, draw));
console.log('icons written');
