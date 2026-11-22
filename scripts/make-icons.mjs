// Generates the small PNG icons the PWA manifest needs without an image
// dependency. Run with `node scripts/make-icons.mjs` after changing the design.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, pixel) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y, width, height);
      const at = row + 1 + x * 4;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
      raw[at + 3] = a;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TEAL = [15, 118, 110, 255];
const WHITE = [255, 255, 255, 255];
const SLATE = [148, 163, 184, 255];

// All coordinates are fractions of the icon so it scales cleanly.
function rect(x, y, w, h, x0, y0, x1, y1) {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

function iconPixel(x, y, size) {
  const fx = x / size;
  const fy = y / size;
  if (!rect(fx, fy, size, size, 0.28, 0.16, 0.72, 0.84)) return TEAL;
  // Receipt body (rounded corners approximated by clipping small squares).
  const inBody =
    fx >= 0.28 && fx <= 0.72 && fy >= 0.16 && fy <= 0.84 &&
    !(
      (fx < 0.32 && fy < 0.20) ||
      (fx > 0.68 && fy < 0.20) ||
      (fx < 0.32 && fy > 0.80) ||
      (fx > 0.68 && fy > 0.80)
    );
  if (!inBody) return TEAL;
  if (rect(fx, fy, size, size, 0.36, 0.30, 0.64, 0.34)) return SLATE;
  if (rect(fx, fy, size, size, 0.36, 0.39, 0.64, 0.43)) return SLATE;
  if (rect(fx, fy, size, size, 0.36, 0.48, 0.55, 0.52)) return SLATE;
  if (rect(fx, fy, size, size, 0.36, 0.61, 0.64, 0.67)) return TEAL;
  return WHITE;
}

const dir = resolve(root, 'public/icons');
mkdirSync(dir, { recursive: true });
for (const size of [192, 512]) {
  const out = resolve(dir, `icon-${size}.png`);
  writeFileSync(out, png(size, size, (x, y) => iconPixel(x, y, size)));
  console.log(`Wrote ${out}`);
}
