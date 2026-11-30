// Gera os ícones PNG do PWA a partir do desenho de public/favicon.svg, sem dependências
// (rasterização própria com antialiasing + encoder PNG via zlib).
//
// Uso: node scripts/generate-pwa-icons.mjs
//
// Desenho (viewBox 64x64): quadrado arredondado #4f46e5 (rx 14) e três barras brancas
// com pontas arredondadas (stroke 5): x=20 y16→48, x=32 y16→36, x=44 y16→42.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve('public/icons');
const BG = [0x4f, 0x46, 0xe5];
const FG = [0xff, 0xff, 0xff];
const BARS = [
  [20, 16, 48],
  [32, 16, 36],
  [44, 16, 42],
];
const STROKE = 5;
const SAMPLES = 4; // supersampling 4x4 por pixel

/** Distância até um segmento vertical (cápsula = stroke com pontas redondas). */
function inBar(x, y) {
  for (const [bx, y1, y2] of BARS) {
    const cy = Math.min(Math.max(y, y1), y2);
    if ((x - bx) ** 2 + (y - cy) ** 2 <= (STROKE / 2) ** 2) return true;
  }
  return false;
}

function inRoundedRect(x, y, size, r) {
  if (x < 0 || y < 0 || x > size || y > size) return false;
  const cx = Math.min(Math.max(x, r), size - r);
  const cy = Math.min(Math.max(y, r), size - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * @param size     lado da imagem em px
 * @param opts.fullBleed  fundo ocupando toda a imagem (maskable / Apple) em vez do quadrado arredondado
 * @param opts.glyphScale fração do lado ocupada pelo desenho de 64 unidades (maskable usa menos: zona segura)
 */
function render(size, { fullBleed = false, glyphScale = 1 } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const unit = (size * glyphScale) / 64; // px por unidade do viewBox
  const offset = (size - 64 * unit) / 2;
  const radius = 14 * unit;

  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let bgCov = 0;
      let fgCov = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = pxl + (sx + 0.5) / SAMPLES;
          const y = py + (sy + 0.5) / SAMPLES;
          const inBg = fullBleed || inRoundedRect(x - offset, y - offset, 64 * unit, radius);
          if (!inBg) continue;
          bgCov++;
          if (inBar((x - offset) / unit, (y - offset) / unit)) fgCov++;
        }
      }
      const total = SAMPLES * SAMPLES;
      const i = (py * size + pxl) * 4;
      const alpha = bgCov / total;
      const f = bgCov ? fgCov / bgCov : 0;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(BG[c] * (1 - f) + FG[c] * f);
      px[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, size, px);
}

// --- Encoder PNG (RGBA 8 bits) ---

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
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

function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filtro "none"
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const ICONS = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  // Maskable: fundo cheio; o Android recorta em círculo/squircle — desenho dentro da zona segura (80%)
  { file: 'icon-maskable-512.png', size: 512, opts: { fullBleed: true, glyphScale: 0.8 } },
  // iOS arredonda sozinho e não aceita transparência
  { file: 'apple-touch-icon.png', size: 180, opts: { fullBleed: true } },
];

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const { file, size, opts } of ICONS) {
  fs.writeFileSync(path.join(OUT_DIR, file), render(size, opts));
  console.log(`✓ public/icons/${file} (${size}x${size})`);
}
