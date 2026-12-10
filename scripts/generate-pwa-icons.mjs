/**
 * Generates the PWA icons in public/icons with no external dependencies.
 *
 * The mark is a geometric "N" (three strokes) on the brand's dark surface,
 * drawn at 4x and box-downsampled for clean edges. Run with:
 *   node scripts/generate-pwa-icons.mjs
 *
 * Icons are committed; this script exists so they can be regenerated if the
 * brand colours change.
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");

const BACKGROUND = [11, 18, 32, 255]; // #0b1220
const MARK = [52, 211, 153, 255]; // #34d399
const WHITE = [248, 250, 252, 255]; // #f8fafc

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "latin1");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Renders one icon. `contentScale` keeps the mark inside the maskable safe zone. */
function render(size, { rounded, background, mark, contentScale = 1 } = {}) {
  const scale = 4;
  const big = size * scale;
  const pixels = Buffer.alloc(big * big * 4);

  const radius = rounded ? big * 0.22 : 0;

  // Content box: the N geometry is described in a 0..1 square, centred and
  // scaled down for maskable icons (safe zone is the middle 80%).
  const box = big * contentScale;
  const offset = (big - box) / 2;

  // Stroke rectangles in normalized content coordinates.
  const strokes = [
    // left vertical
    { x0: 0.3, y0: 0.28, x1: 0.385, y1: 0.72 },
    // diagonal
    { x0: 0.3, y0: 0.28, x1: 0.7, y1: 0.72 },
    // right vertical
    { x0: 0.615, y0: 0.28, x1: 0.7, y1: 0.72 },
  ];

  const inRoundedRect = (x, y) => {
    if (!rounded) return true;
    const cx = Math.min(Math.max(x, radius), big - radius);
    const cy = Math.min(Math.max(y, radius), big - radius);
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2 || (x >= radius && x <= big - radius) || (y >= radius && y <= big - radius);
  };

  const distanceToSegment = (px, py, { x0, y0, x1, y1 }) => {
    // Convert normalized stroke coordinates to big-pixel space.
    const ax = offset + x0 * box;
    const ay = offset + y0 * box;
    const bx = offset + x1 * box;
    const by = offset + y1 * box;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    return Math.hypot(px - cx, py - cy);
  };

  const strokeWidth = box * 0.085;

  for (let y = 0; y < big; y += 1) {
    for (let x = 0; x < big; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const index = (y * big + x) * 4;

      let color = null;
      if (background && inRoundedRect(px, py)) color = background;
      if (mark) {
        const onStroke = strokes.some((stroke) => distanceToSegment(px, py, stroke) <= strokeWidth / 2);
        if (onStroke) color = mark;
      }
      if (color) {
        pixels[index] = color[0];
        pixels[index + 1] = color[1];
        pixels[index + 2] = color[2];
        pixels[index + 3] = color[3];
      }
    }
  }

  // Box downsample.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const i = ((y * scale + sy) * big + (x * scale + sx)) * 4;
          const alpha = pixels[i + 3] / 255;
          r += pixels[i] * alpha;
          g += pixels[i + 1] * alpha;
          b += pixels[i + 2] * alpha;
          a += pixels[i + 3];
        }
      }
      const samples = scale * scale;
      const alpha = a / samples;
      const weight = a / 255 || 1;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / weight);
      out[o + 1] = Math.round(g / weight);
      out[o + 2] = Math.round(b / weight);
      out[o + 3] = Math.round(alpha);
    }
  }
  return encodePng(size, size, out);
}

mkdirSync(OUT_DIR, { recursive: true });

const icons = [
  ["icon-192.png", 192, { rounded: true, background: BACKGROUND, mark: MARK }],
  ["icon-512.png", 512, { rounded: true, background: BACKGROUND, mark: MARK }],
  ["icon-maskable-512.png", 512, { rounded: false, background: BACKGROUND, mark: MARK, contentScale: 0.66 }],
  ["apple-touch-icon.png", 180, { rounded: false, background: BACKGROUND, mark: MARK, contentScale: 0.78 }],
  ["badge-72.png", 72, { rounded: false, background: null, mark: WHITE, contentScale: 0.82 }],
];

for (const [name, size, options] of icons) {
  writeFileSync(resolve(OUT_DIR, name), render(size, options));
  console.log("wrote", resolve(OUT_DIR, name));
}
