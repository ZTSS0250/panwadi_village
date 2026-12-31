// Noise, colours and PNG files for the textures drawn in this folder.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const scale = (c, f) => c.map(v => v * f);
export const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that repeats every `period` cells, so the textures tile. u and v run 0-1. */
export function noise(u, v, period, seed) {
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i, j) => hash(((i % period) + period) % period, ((j % period) + period) % period, seed);
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
  const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
  return top + (bottom - top) * sy;
}

export function fbm(u, v, period, seed, octaves = 4) {
  let sum = 0, weight = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, period *= 2, weight /= 2) {
    sum += noise(u, v, period, seed + o) * weight;
    total += weight;
  }
  return sum / total;
}

/** Distance to the border between irregular cells, 0 on the border. Repeats like noise(). */
export function cells(u, v, period, seed) {
  const x = u * period, y = v * period, xi = Math.floor(x), yi = Math.floor(y);
  let first = 9, second = 9;
  for (let j = yi - 1; j <= yi + 1; j++) {
    for (let i = xi - 1; i <= xi + 1; i++) {
      const a = ((i % period) + period) % period, b = ((j % period) + period) % period;
      const d = Math.hypot(i + hash(a, b, seed) - x, j + hash(a, b, seed + 1) - y);
      if (d < first) [first, second] = [d, first];
      else if (d < second) second = d;
    }
  }
  return second - first;
}

/** Thin, crooked cracks that only show in some places, 0 to 1. */
export function cracks(u, v, period, seed) {
  const bend = 0.35 / period;
  const line = cells(u + (fbm(u, v, period * 3, seed + 2, 3) - 0.5) * bend, v + (fbm(u, v, period * 3, seed + 5, 3) - 0.5) * bend, period, seed);
  return smooth(0.03, 0.006, line) * smooth(0.52, 0.66, fbm(u, v, 4, seed + 8, 3));
}

// ---------------------------------------------------------------- PNG files

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** shade(x, y) returns [r, g, b] or [r, g, b, a], each 0-255. */
export function writePng(file, width, height, shade) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const colour = shade(x, y);
      const i = y * stride + 1 + x * 4;
      for (let k = 0; k < 4; k++) raw[i + k] = clamp(k === 3 && colour.length < 4 ? 255 : colour[k], 0, 255);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0)),
  ]));
}
