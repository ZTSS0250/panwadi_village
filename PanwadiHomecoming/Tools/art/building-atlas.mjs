// Walls, windows, doors and roofs of the houses, all in one picture: building_atlas.png.
//
// 8 x 8 cells of 256 x 256 pixels. Each cell shows 3 m x 3 m.
//   Columns 0-2 and 3-5: 16 looks of walls, two per row, each with a plain wall, a wall with a window and a wall with a door.
//   Columns 6-7: 16 extras, two per row: roofs, foundations, platforms, tanks and so on.
// The three cells of a look continue into each other at the left and right edge, in any order.
//
// Every cell is painted in layers like a real wall: brick or mud first, then plaster, paint, damage, doors and dirt.
// Each layer has a colour and a height. The light and the small shadows come from the heights.
// A real wall is almost even over the width of an arm. It lives from slow changes over a metre and from small, sharp marks.
import { cells, clamp, hash, mix, scale, smooth } from './paint.mjs';

export const AtlasSize = 2048;

const N = 256, Metres = 3, Pixel = Metres / N;
const Dust = [198, 182, 156], Earth = [146, 124, 97], Soot = [84, 80, 73], Cement = [171, 165, 155];

const wrap = (n, count) => ((n % count) + count) % count;

// ---------------------------------------------------------------- clouds

const Directions = Array.from({ length: 64 }, (_, i) => [Math.cos((i * Math.PI) / 32), Math.sin((i * Math.PI) / 32)]);

/** Smooth hills and hollows around 0. They repeat every `across` and `down` steps. */
function hills(x, y, across, down, seed) {
  const column = Math.floor(x), row = Math.floor(y), fx = x - column, fy = y - row;
  const slope = (i, j) => {
    const [cos, sin] = Directions[Math.floor(hash(wrap(column + i, across), wrap(row + j, down), seed) * 64)];
    return cos * (fx - i) + sin * (fy - j);
  };
  const sx = smooth(0, 1, fx), sy = smooth(0, 1, fy);
  const above = slope(0, 0) + (slope(1, 0) - slope(0, 0)) * sx, below = slope(0, 1) + (slope(1, 1) - slope(0, 1)) * sx;
  return above + (below - above) * sy;
}

const tables = new Map();

/** Draws a table once. Its values are spread evenly between 0 and 1, so "above 0.9" is a tenth of the area. */
function table(key, value) {
  if (!tables.has(key)) {
    const raw = Float32Array.from({ length: N * N }, (_, i) => value(i % N, Math.floor(i / N)));
    const order = Uint32Array.from(raw.keys()).sort((a, b) => raw[a] - raw[b]), even = new Float32Array(N * N);
    order.forEach((i, rank) => { even[i] = rank / (N * N); });
    tables.set(key, even);
  }
  return tables.get(key);
}

/** Irregular clouds that tile. rough = how ragged their edges are, 0 to 1. */
const clouds = (across, down, rough) => table(`${across} ${down} ${rough}`, (column, row) => {
  let sum = 0;
  for (let step = 1, weight = 1, seed = across * 7 + down; step === 1 || Math.max(across, down) * step <= N / 3; step *= 2, weight *= rough, seed++) {
    sum += weight * hills((column / N) * across * step, (row / N) * down * step, across * step, down * step, seed);
  }
  return sum;
});

const sand = () => table('sand', (column, row) => {
  let sum = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += hash(wrap(column + i, N), wrap(row + j, N), 3) * (2 - Math.abs(i)) * (2 - Math.abs(j));
  return sum;
});

// ---------------------------------------------------------------- one cell

/** Share of a pixel inside a rectangle. All measures are in metres. */
const box = (x, y, left, right, bottom, top) => clamp(Math.min(x - left, right - x, y - bottom, top - y) / Pixel + 0.5, 0, 1);
const area = (left, right, bottom, top) => (x, y) => box(x, y, left, right, bottom, top);
const ring = (x, y, left, right, bottom, top, width) =>
  box(x, y, left, right, bottom, top) * (1 - box(x, y, left + width, right - width, bottom + width, top - width));
const line = (distance, width) => clamp((width / 2 - Math.abs(distance)) / Pixel + 0.5, 0, 1) * Math.min(1, width / Pixel);
/** Distance to the middle between two of many lines, `step` apart. */
const pitch = (at, step) => wrap(at, step) - step / 2;
/** An uneven colour. Each field is followed by how much it may change the brightness, up and down together. */
const uneven = (colour, ...parts) => (x, y, i) => scale(colour, parts.reduce((sum, [field, amount]) => sum + (field[i] - 0.5) * amount, 1));
/** How far a column of the cell may differ between plain wall, window and door: not at all at the edges. */
const Inside = Float32Array.from({ length: N }, (_, column) => smooth(0.05, 0.3, Math.min(column, N - 1 - column) / N));

class Canvas {
  /** variant 0, 1, 2 = plain, window, door */
  constructor(seed, variant = 0) {
    this.seed = seed;
    this.variant = variant;
    this.colour = new Float32Array(N * N * 3);
    this.height = new Float32Array(N * N); // Centimetres towards the viewer.
    this.open = new Float32Array(N * N); // Share of the light of the room behind the wall that gets out.
    // No edge on a hand-made house is quite straight.
    this.x = this.clouds(1, 4).map((v, i) => ((i % N) + 0.5) * Pixel + (v - 0.5) * 0.008);
    this.y = this.clouds(2, 4).map((v, i) => Metres - (Math.floor(i / N) + 0.5) * Pixel + (v - 0.5) * 0.008);
  }

  /** A table moved to a place of its own. The variants differ in the middle and agree at the left and right edge. */
  place(from, salt) {
    const out = new Float32Array(N * N), shift = variant => [0, 9].map(k => Math.floor(hash(salt, variant + k, this.seed) * N));
    const [ax, ay] = shift(0), [bx, by] = shift(this.variant);
    for (let i = 0; i < N * N; i++) {
      const column = i % N, row = Math.floor(i / N);
      const shared = from[((row + ay) % N) * N + ((column + ax) % N)], own = from[((row + by) % N) * N + ((column + bx) % N)];
      out[i] = shared + (own - shared) * Inside[column];
    }
    return out;
  }

  clouds(salt, across, down = across, rough = 0.5) { return this.place(clouds(across, down, rough), salt); }
  sand(salt) { return this.place(sand(), salt); }

  blend(i, colour, share) {
    for (let k = 0; k < 3; k++) this.colour[i * 3 + k] += (colour[k] - this.colour[i * 3 + k]) * share;
  }

  /** Lays a colour over a part of the cell and, if a height is given, brings the surface there. */
  over(part, colour, height) {
    const share = typeof part === 'function' ? part : () => part, paint = typeof colour === 'function' ? colour : () => colour;
    const level = typeof height === 'function' ? height : () => height;
    for (let i = 0; i < N * N; i++) {
      const x = this.x[i], y = this.y[i], t = share(x, y, i);
      if (t <= 0) continue;
      this.blend(i, paint(x, y, i), t);
      this.open[i] *= 1 - t;
      if (height !== undefined) this.height[i] += (level(x, y, i) - this.height[i]) * t;
    }
  }

  /** Colours the whole cell. paint is asked four times per pixel, so fine patterns stay smooth. */
  finely(paint) {
    for (let i = 0; i < N * N; i++) {
      const sum = [0, 0, 0];
      for (let n = 0; n < 4; n++) paint(this.x[i] + ((n % 2) - 0.5) * 0.5 * Pixel, this.y[i] + ((n >> 1) - 0.5) * 0.5 * Pixel, i).forEach((v, k) => { sum[k] += v / 4; });
      this.blend(i, sum, 1);
    }
  }

  /** Lets the light of the room through a part of the cell, until something else is laid over it. */
  letThrough(part, share = 1) {
    for (let i = 0; i < N * N; i++) this.open[i] = Math.max(this.open[i], share * part(this.x[i], this.y[i], i));
  }

  raise(amount) {
    for (let i = 0; i < N * N; i++) this.height[i] += amount(this.x[i], this.y[i], i);
  }

  /** Less light, 0 to 1. Shade is a little bluer than sun. */
  shade(part) {
    for (let i = 0; i < N * N; i++) {
      const t = part(this.x[i], this.y[i], i);
      if (t > 0) for (let k = 0; k < 3; k++) this.colour[i * 3 + k] *= 1 - t * [1, 0.96, 0.88][k];
    }
  }

  /** Calls draw(x, y, dice) for things strewn over the cell. Those within `reach` of the left and right edge are the same in all variants. */
  scatter(count, salt, reach, draw) {
    const inside = x => x > reach && x < Metres - reach;
    for (let n = 0; n < count; n++) {
      const dice = variant => { let k = 0; return () => hash(n, k++, this.seed * 131 + salt * 17 + variant); };
      const shared = dice(0), own = dice(this.variant), sharedX = shared() * Metres, ownX = own() * Metres;
      if (!inside(sharedX)) draw(sharedX, shared() * Metres, shared);
      else if (inside(ownX)) draw(ownX, own() * Metres, own);
    }
  }

  /** Calls touch(i, dx, dy) for the pixels around a point. What leaves at one side comes in at the other. */
  around(x, y, reach, touch) {
    const px = x / Pixel, py = (Metres - y) / Pixel, far = reach / Pixel + 1;
    for (let row = Math.floor(py - far); row <= py + far; row++) {
      for (let column = Math.floor(px - far); column <= px + far; column++) {
        touch(wrap(row, N) * N + wrap(column, N), (column + 0.5 - px) * Pixel, (py - row - 0.5) * Pixel);
      }
    }
  }

  /** A bar with round ends: a scratch, a straw, a smudge. soft = how far it fades towards its edge, 0 to 1. */
  stroke(x, y, length, width, angle, colour, share, { lift = 0, soft = 0 } = {}) {
    const cos = Math.cos(angle), sin = Math.sin(angle), fade = Math.max(Pixel, (soft * width) / 2), thin = Math.min(1, width / Pixel);
    this.around(x, y, (length + width) / 2, (i, dx, dy) => {
      const beyond = Math.max(0, Math.abs(dx * cos + dy * sin) - length / 2);
      const t = share * thin * smooth(0, 1, (width / 2 - Math.hypot(dy * cos - dx * sin, beyond)) / fade + (soft ? 0 : 0.5));
      if (t <= 0) return;
      this.blend(i, colour, t);
      this.height[i] += lift * t;
    });
  }

  /** Bent strokes of a trowel or a hand. Each leaves a small ridge at one side. */
  sweeps(count, salt, { length, width, tone, ridge }) {
    this.scatter(count, salt, length * 0.7, (x, y, dice) => {
      const long = length * (0.5 + dice() * 0.6), wide = width * (0.7 + dice() * 0.5), radius = long * (0.8 + dice());
      const angle = dice() * 2 * Math.PI, cos = Math.cos(angle), sin = Math.sin(angle), side = dice() < 0.5 ? -tone : tone;
      this.around(x, y, (long + wide) / 2, (i, dx, dy) => {
        const along = dx * cos + dy * sin, across = (dy * cos - dx * sin - (along * along) / (2 * radius)) / wide + 0.5;
        if (across <= 0 || across >= 1) return;
        const t = smooth(1, 0.5, Math.abs(along) / (long / 2)) * smooth(0, 0.15, across);
        for (let k = 0; k < 3; k++) this.colour[i * 3 + k] *= 1 + (across - 0.45) * side * t;
        this.height[i] += (across - 0.5) * ridge * t;
      });
    });
  }

  /** One crack that wanders, forks and ends in nothing. */
  crack(x, y, direction, length, width, colour, share, dice) {
    const step = 0.02;
    let turn = direction, swell = 0.7;
    for (let done = 0; done < length; done += step) {
      const nextX = x + Math.cos(turn) * step, nextY = y + Math.sin(turn) * step;
      swell = clamp(swell + (dice() - 0.5) * 0.7, 0.25, 1.2);
      this.stroke((x + nextX) / 2, (y + nextY) / 2, step, width * swell * smooth(length, length * 0.4, done), turn, colour, share, { lift: -0.25 });
      [x, y] = [nextX, nextY];
      turn += (dice() - 0.5) * 1.5 + (direction - turn) * 0.35;
      if (dice() < 0.04) this.crack(x, y, direction + (dice() < 0.5 ? -1 : 1) * (0.5 + dice() * 0.7), (length - done) * 0.6, width * 0.7, colour, share, dice);
    }
  }

  /** The finished colours: light from above and a little from the left. What sticks out throws a short shadow. stacked = the same cell may stand above this one. */
  light(stacked = true) {
    const { height } = this, out = new Float32Array(N * N * 3), reach = 16, climb = 0.8;
    for (let i = 0; i < N * N; i++) {
      const row = Math.floor(i / N), column = i % N, here = height[i];
      const above = k => height[(stacked ? wrap(row - k, N) : Math.max(0, row - k)) * N + column], beside = k => height[row * N + wrap(column + k, N)];
      const slope = here - above(1) + (here - beside(-1)) * 0.25;
      let deep = 0, narrow = 0;
      for (let k = 1; k <= reach; k++) deep = Math.max(deep, above(k) - here - k * climb);
      for (let k = 1; k <= 3; k++) narrow = Math.max(narrow, beside(k) - here - k * 1.4, beside(-k) - here - k * 1.4);
      const shadow = smooth(0, 1.4, deep) * 0.45 + smooth(0, 4, narrow) * 0.2, facing = slope > 0 ? 1 + 0.26 * (1 - Math.exp(-slope * 1.7)) : 1 - 0.42 * (1 - Math.exp(slope));
      const light = facing * (1 - shadow) * (0.975 + hash(column, row, 5) * 0.05);
      for (let k = 0; k < 3; k++) out[i * 3 + k] = clamp(this.colour[i * 3 + k] * light * (1 + (k - 1) * 0.1 * shadow), 0, 255);
    }
    return out;
  }
}

// ---------------------------------------------------------------- walls

/** A wall smoothed by hand and painted: one colour, a little uneven from brush, sun and dust. tone = slow changes, speckle = small ones, in shares of the brightness. */
function plaster(c, colour, { tone = 0.08, speckle = 0.04, dust = 0.1, bumps = 1 } = {}) {
  const drift = c.clouds(10, 2, 4, 0.3), warm = c.clouds(11, 3, 5, 0.3), brush = c.clouds(12, 30, 5, 0.6), ragged = c.clouds(13, 26, 26, 0.8), grain = c.sand(14), large = c.clouds(15, 6, 7, 0.3);
  c.over(1, (x, y, i) => scale(mix(colour, Dust, warm[i] * dust), 1 + (drift[i] - 0.5) * tone + (ragged[i] - 0.5) * speckle + (brush[i] - 0.5) * 0.022 + (grain[i] - 0.5) * 0.05));
  c.raise((x, y, i) => bumps * (large[i] * 1.2 + ragged[i] * 0.1 + grain[i] * 0.08));
  c.scatter(60, 16, 0.4, (x, y, dice) => c.stroke(x, y, 0.2 + dice() * 0.5, 0.08 + dice() * 0.1, Math.PI / 2 + (dice() - 0.5) * 0.8, scale(colour, dice() < 0.5 ? 0.88 : 1.1), 0.1 + dice() * 0.2, { soft: 1 }));
}

/** What the years leave on a wall: grime where people lean and cattle rub, scratches, chips and dents. */
function traces(c, amount, below) {
  c.scatter(50, 17, 0.5, (x, y, dice) => c.stroke(x, 0.3 + dice(), 0.2 + dice() * 0.4, 0.2 + dice() * 0.3, (dice() - 0.5) * 0.6, [132, 116, 97], amount * 0.08 * dice(), { soft: 1 }));
  c.scatter(130, 18, 0.02, (x, y, dice) => c.stroke(x, y, dice() * 0.01, 0.004 + dice() * 0.008, dice() * 3, [96, 86, 74], amount * (0.15 + dice() * 0.55), { lift: -0.1 }));
  c.scatter(40, 19, 0.15, (x, y, dice) => c.stroke(x, y, 0.03 + 0.25 * dice() ** 2, 0.006, dice() * Math.PI, dice() < 0.6 ? [110, 100, 86] : [236, 230, 218], amount * (0.1 + dice() * 0.25), { lift: -0.05 }));
  c.scatter(50, 21, 0.06, (x, y, dice) => {
    const size = 0.008 + 0.03 * dice() ** 4;
    for (let k = 0; k < 4; k++) c.stroke(x + (dice() - 0.5) * size * 1.8, y + (dice() - 0.5) * size, size * dice(), size * (0.5 + dice() * 0.6), dice() * 3, below, 0.8 * amount, { lift: -0.12 });
  });
}

/** Bare cement plaster: blotchy from the trowel, sandy, with hairline cracks. */
function cement(c, colour, { tone = 0.13, speckle = 0.11, cracks = 7 } = {}) {
  plaster(c, colour, { tone, speckle, dust: 0.2, bumps: 1.3 });
  c.sweeps(70, 22, { length: 0.6, width: 0.16, tone: 0.04, ridge: 0.08 });
  traces(c, 0.8, scale(colour, 0.7));
  c.scatter(cracks, 23, 0.7, (x, y, dice) => c.crack(x, y, (dice() - 0.5) * 2 - Math.PI / 2, 0.25 + dice() * 0.6, 0.008, scale(colour, 0.58), 0.7, dice));
}

/** Mud plaster, wiped smooth by hand and cracked while it dried. The rain has washed out the foot. */
function mud(c, colour) {
  const drift = c.clouds(10, 2, 4, 0.3), warm = c.clouds(11, 4, 6, 0.4), ragged = c.clouds(13, 44, 40, 0.9), grain = c.sand(14), wipe = c.clouds(12, 44, 6, 0.6), large = c.clouds(15, 6, 6, 0.4), lumps = c.clouds(24, 40, 34, 0.8);
  c.over(1, (x, y, i) => scale(mix(colour, Dust, warm[i] * 0.2), 1 + (drift[i] - 0.5) * 0.1 + (ragged[i] - 0.5) * 0.08 + (wipe[i] - 0.5) * 0.04 + (grain[i] - 0.5) * 0.12));
  c.raise((x, y, i) => large[i] * 2 + lumps[i] * (0.2 + smooth(0.8, 0.1, y + (warm[i] - 0.5) * 0.4)) + wipe[i] * 0.12 + grain[i] * 0.2);
  c.sweeps(60, 22, { length: 0.5, width: 0.12, tone: 0.04, ridge: 0.18 });
  c.scatter(900, 25, 0.03, (x, y, dice) => c.stroke(x, y, 0.005 + dice() * 0.03, 0.008, dice() * Math.PI, dice() < 0.6 ? [232, 212, 172] : scale(colour, 0.55), 0.3 + dice() * 0.5));
  c.scatter(260, 29, 0.03, (x, y, dice) => c.stroke(x, y, dice() * 0.015, 0.01 + dice() * 0.014, dice() * Math.PI, scale(colour, 0.6), 0.3 + dice() * 0.5, { lift: -0.4 }));
  const bendX = c.clouds(26, 14, 14, 0.4), bendY = c.clouds(27, 14, 14, 0.4), where = c.clouds(28, 6, 6, 0.4);
  c.over((x, y, i) => {
    const net = cells(x / Metres + (bendX[i] - 0.5) * 0.025, y / Metres + (bendY[i] - 0.5) * 0.025, 10, c.seed), strong = smooth(0.35, 0.95, where[i]);
    return (0.12 + 0.45 * strong) * smooth(0.045, 0.01, net / (0.55 + 0.25 * strong));
  }, scale(colour, 0.52), (x, y, i) => c.height[i] - 0.5);
}

/** Courses of bricks with mortar between them. Every brick has a size, a colour and a depth of its own. pressed = mortar that swells out of the joints. */
function bricks(c, {
  part = 1, count = 13, courses = 34, headers = false, clay, mortar, vary = 0.16,
  joint = 0.013, wander = 0.006, chipped = 0.006, round = 0.01, depth = 0.6, level = 0, pressed = 0,
}) {
  const bend = c.clouds(90, 4), stretch = c.clouds(91, 9), ragged = c.clouds(92, 50, 50, 0.8), loose = c.clouds(93, 18, 18, 0.6), tint = c.clouds(94, 4), grain = c.sand(95);
  const course = Metres / courses, long = Metres / count, solid = new Float32Array(N * N), own = new Float32Array(N * N), swell = new Float32Array(N * N);
  const number = (i, k) => (own[i] * 97.3 * k) % 1;
  for (let i = 0; i < N * N; i++) {
    const up = (c.y[i] + (bend[i] - 0.5) * wander * 2) / course, row = Math.floor(up);
    const length = headers && row % 2 ? long / 2 : long, shift = 0.2 + (row % 2) * 0.5 + hash(row, 1, 91) * 0.1;
    const along = (c.x[i] + (stretch[i] - 0.5) * wander * 4) / length + shift, column = Math.floor(along), middle = (column + 0.5 - shift) * length;
    own[i] = hash(wrap(column, Math.round(Metres / length)), wrap(row, courses), 95 + c.seed + (middle > 0.4 && middle < 2.6 ? c.variant * 7 : 0));
    const gap = k => joint * (0.25 + 0.6 * number(i, k));
    const ex = Math.min((along - column) * length - gap(3), (column + 1 - along) * length - gap(4)), ey = Math.min((up - row) * course - gap(5), (row + 1 - up) * course - gap(6));
    const edge = ex < round && ey < round ? round - Math.hypot(round - ex, round - ey) : Math.min(ex, ey);
    swell[i] = pressed * smooth(0.25, 0.9, loose[i]);
    solid[i] = smooth(-0.006, 0.006, edge - (ragged[i] - 0.5) * chipped * 2 - swell[i] * 0.006);
  }

  c.over(part, (x, y, i) => {
    const burnt = number(i, 1) < 0.04 ? 0.87 : 1, light = 1 + (number(i, 7) - 0.5) * vary + (ragged[i] - 0.5) * 0.09 + (tint[i] - 0.5) * 0.08 + (grain[i] - 0.5) * 0.12;
    const bed = scale(mortar, 1 + (ragged[i] - 0.5) * 0.16 + (grain[i] - 0.5) * 0.12);
    return mix(bed, scale(mix(clay[0], clay[1], number(i, 2)), light * burnt), solid[i]);
  }, (x, y, i) => level - depth + solid[i] * depth * (0.7 + 0.6 * number(i, 8)) + (1 - solid[i]) * swell[i] * (depth + 0.7) + ragged[i] * 0.3);
}

// ---------------------------------------------------------------- damage and dirt

/** Where a layer has come off, in ragged patches. part(x, y) is the share of the wall that is bare there. */
function gone(c, part, { size = 10, salt = 40, soft = 0.015, rough = 0.8 } = {}) {
  const ragged = c.clouds(salt, size, size, rough);
  return (x, y, i) => {
    const share = part(x, y, i);
    return share <= 0 ? 0 : smooth(1 - share - soft, 1 - share + soft, ragged[i]);
  };
}

/** Paint that has come off and shows what is below. */
function flakes(c, part, colour, { depth = 0.25, ...where } = {}) {
  const ragged = c.clouds(47, 40, 40, 0.8);
  c.over(gone(c, part, where), uneven(colour, [ragged, 0.2]), (x, y, i) => c.height[i] - depth);
}

/** Dirt that the rain washes down from an edge: a dark film right under it and thin runs of different length below. */
function rain(c, from, reach, share, { colour = Soot, left = -1, right = 4, salt = 20 } = {}) {
  const long = c.clouds(salt, 28, 28, 0.75), film = c.clouds(salt + 100, 12, 3, 0.7), sway = c.clouds(salt + 200, 5), thin = c.clouds(salt + 300, 80, 4, 0.6), grain = c.sand(salt + 400);
  c.over((x, y, i) => {
    const down = (from - y) / reach;
    if (down < 0 || down > 1) return 0;
    const column = wrap(Math.round((i % N) + (sway[i] - 0.5) * 3), N), end = 0.05 + 0.95 * smooth(0.4, 1.05, long[column]); // One value for a whole column: a run goes straight down.
    const wet = 0.5 * smooth(0.25 + 0.45 * film[i], 0, down) + 0.5 * clamp(1 - down / end, 0, 1);
    return share * wet * (0.5 + 0.6 * thin[i] + 0.25 * grain[i]) * smooth(-0.02, 0.05, Math.min(x - left, right - x));
  }, colour);
}

/** Earth splashed against the lowest part of a wall. */
function foot(c, top, share, colour = Earth) {
  const wave = c.clouds(30, 4, 4, 0.5), ragged = c.clouds(31, 40, 30, 0.85);
  c.over((x, y, i) => share * smooth(1.2, 0, y / top + (wave[i] - 0.5) * 0.5 + (ragged[i] - 0.5) * 0.3) * (0.75 + 0.4 * ragged[i]), uneven(colour, [ragged, 0.12]));
  c.scatter(220, 32, 0.03, (x, y, dice) => c.stroke(x, top * 1.6 * dice() ** 1.6, 0.003, 0.004 + dice() * 0.01, 0, colour, share * dice()));
}

/** A hole or a crack filled with fresh cement by hand. */
function mend(c, x, y, wide, high, colour, share) {
  const ragged = c.clouds(35, 14, 14, 0.7), fine = c.clouds(36, 40, 40, 0.8);
  c.over((px, py, i) => share * smooth(1, 0.9, Math.hypot(pitch(px - x + Metres / 2, Metres) / wide, (py - y) / high) + (ragged[i] - 0.5) * 0.8), uneven(colour, [fine, 0.16]), (px, py, i) => c.height[i] + 0.25);
}

/** Raw concrete, blotchy, with small holes. */
function concrete(c, part, colour = Cement, height = 2) {
  const patch = c.clouds(50, 5, 5, 0.6), ragged = c.clouds(51, 40, 40, 0.85), streak = c.clouds(52, 40, 3, 0.6), grain = c.sand(53);
  c.over(part, uneven(colour, [patch, 0.12], [ragged, 0.1], [streak, 0.08], [grain, 0.08]), (x, y, i) => height + ragged[i] * 0.2 - smooth(0.97, 1, ragged[i]) * 0.4);
}

/** The edge of the concrete slab or beam at the top of a storey. */
const slab = (c, bottom, colour = Cement, out = 2) => concrete(c, area(-1, 4, bottom, 4), colour, out);

// ---------------------------------------------------------------- parts of doors and windows

const BareWood = [148, 138, 124];

/** The dark room behind an opening. */
function hole(c, left, right, bottom, top) {
  c.over(area(left, right, bottom, top), (x, y) => mix([56, 50, 43], [27, 26, 26], (y - bottom) / (top - bottom)), -11);
  c.letThrough(area(left, right, bottom, top));
}

/** Wood with its grain. Where the paint is worn, it is grey. flat = the grain runs sideways. */
function wood(c, part, colour, height, { worn = 0.06, flat = false } = {}) {
  const grain = flat ? c.clouds(63, 3, 64, 0.7) : c.clouds(64, 64, 3, 0.7), ragged = c.clouds(65, 24, 10, 0.8), fine = c.sand(66);
  c.over(part, (x, y, i) => {
    const bare = smooth(1 - worn, 1.1 - worn, grain[i] * 0.55 + ragged[i] * 0.45);
    return scale(mix(colour, BareWood, bare * 0.6), 1 + (grain[i] - 0.5) * 0.22 + (fine[i] - 0.5) * 0.08);
  }, (x, y, i) => height + grain[i] * 0.25);
}

/** Painted iron. */
function iron(c, part, colour, height) {
  const ragged = c.clouds(67, 30, 30, 0.8), run = c.clouds(68, 40, 3, 0.6);
  c.over(part, uneven(colour, [ragged, 0.14], [run, 0.12]), height);
}

const frame = (left, right, bottom, top, width) => (x, y) => ring(x, y, left, right, bottom, top, width);

/** Rust on painted iron. It starts at the edges and at the foot, eats small ragged holes into the paint and runs down from there. */
function rust(c, left, right, bottom, top, amount) {
  const ragged = c.clouds(75, 34, 34, 0.85), patch = c.clouds(76, 5, 5, 0.5), run = c.clouds(77, 50, 4, 0.6), fine = c.sand(78);
  const inside = (x, y) => box(x, y, left, right, bottom, top);
  const level = (x, y, i) => ragged[i] * 0.38 + patch[i] * 0.37 + smooth(0.05, 0, Math.min(x - left, right - x, top - y)) * 0.14 + smooth(0.4, 0, y - bottom) * 0.25 + amount * 0.5 - 1;
  c.over((x, y, i) => inside(x, y) * (0.4 * smooth(-0.2, 0.05, level(x, y, i)) + amount * 0.35 * smooth(0.6, 1, run[i])), [150, 118, 92]);
  c.over((x, y, i) => inside(x, y) * 0.9 * smooth(-0.01, 0.03, level(x, y, i)), (x, y, i) => mix([82, 60, 49], [126, 88, 64], fine[i] * 0.6 + ragged[i] * 0.4), (x, y, i) => c.height[i] - 0.15);
}

/** Dust and sun on a door or a window: pale at the foot, less at the top. */
function bleach(c, left, right, bottom, top, share = 0.2) {
  const patch = c.clouds(88, 5, 5, 0.6), ragged = c.clouds(89, 30, 20, 0.8);
  c.over((x, y, i) => box(x, y, left, right, bottom, top) * (share * (0.3 + 0.7 * patch[i]) + 0.45 * smooth(0.5, 0, y) * ragged[i]), Dust);
}

/** Sliding bolt with a padlock, and the dark traces of many hands. */
function bolt(c, x, y) {
  c.stroke(x, y - 0.02, 0.1, 0.34, 0, [62, 52, 42], 0.25, { soft: 1 });
  c.stroke(x, y + 0.012, 0.2, 0.02, 0, [112, 106, 99], 1, { lift: 1 });
  c.over(area(x - 0.028, x + 0.028, y - 0.082, y - 0.026), [128, 114, 88], (px, py, i) => c.height[i] + 1.4);
}

/** Thin concrete slab over an opening, seen from the front. Its shadow falls on the wall and on the window, so it is painted last. */
function sunshade(c, { bottom = 2.12, colour = Cement, left = 0.78, right = 2.22, reach = 0.33 } = {}) {
  c.shade((x, y) => {
    const down = bottom - y, soft = 0.012 + Math.max(0, down) * 0.12;
    return down < 0 ? 0 : (0.38 * smooth(reach + 0.1, reach - 0.16, down) + 0.12 * smooth(0.1, 0, down)) * smooth(-soft, soft, Math.min(x - left, right - x) - 0.03 - down * 0.06);
  });
  concrete(c, area(left, right, bottom, bottom + 0.08), colour, 3);
  rain(c, bottom + 0.085, 0.3, 0.6, { left, right, salt: 26 });
}

function sill(c, left, right, y, colour = Cement) {
  concrete(c, area(left - 0.07, right + 0.07, y - 0.05, y), scale(colour, 1.04), 2.5);
  rain(c, y - 0.05, 0.75, 0.45, { left: left - 0.05, right: right + 0.05, salt: 84 });
}

/** A painted frame around an opening. */
function surround(c, left, right, bottom, top, width, colour) {
  const worn = gone(c, () => 0.07, { size: 24, salt: 85 }), ragged = c.clouds(86, 30, 30, 0.8), part = area(left - width, right + width, bottom - (bottom > 0 ? width : 0), top + width);
  c.over((x, y, i) => part(x, y) * (1 - 0.7 * worn(x, y, i)), uneven(colour, [ragged, 0.12]), (x, y, i) => c.height[i] + 0.7);
}

// Grilles: the share of a pixel that is covered by a bar. x and y start at the lower left corner of the window.
const upright = (x, y) => Math.max(line(pitch(x, 0.1), 0.014), line(pitch(y + 0.04, 0.36), 0.026));
const lattice = (x, y) => Math.max(line(pitch(x + y, 0.2) * 0.7, 0.014), line(pitch(x - y, 0.2) * 0.7, 0.014));
/** Quarter circles between straight bars, as a village smith bends them. */
const rosettes = (x, y) => {
  const ax = Math.abs(pitch(x, 0.275)), ay = Math.abs(pitch(y, 0.275));
  return Math.max(line(ax, 0.013), line(ay, 0.013), line(Math.hypot(0.1375 - ax, 0.1375 - ay) - 0.131, 0.012), line(Math.hypot(ax, ay), 0.05));
};

/** Window of a newer house, 1.1 m x 1.1 m: panes in a frame, often with a grille in front or a wire mesh behind. */
function glazed(c, colour, { grille, bars = colour, transom = 0, width = 0.05, mesh = false, make = wood } = {}) {
  const left = 0.95, right = 2.05, bottom = 0.95, top = 2.05, inside = (x, y) => box(x, y, left, right, bottom, top), dirt = c.clouds(61, 8, 8, 0.7);
  hole(c, left + 0.02, right - 0.02, bottom + 0.02, top - 0.02);
  c.over(inside, (x, y, i) => {
    const pane = hash(Math.floor((x - left) / 0.55), transom && y > transom ? 1 : 0, c.seed + 60), film = 0.1 + 0.3 * pane + 0.25 * dirt[i] * smooth(0.4, 0, y - bottom);
    return mix([33, 34, 35], [128, 132, 130], film * 0.7);
  }, -9);
  c.letThrough(inside, 0.8);
  if (mesh) c.over((x, y) => 0.4 * inside(x, y) * Math.max(line(pitch(x + y * 0.6, 0.055), 0.01), line(pitch(x - y * 0.6, 0.055), 0.01)), [170, 160, 142]);
  for (const middle of [1.225, 1.775]) make(c, frame(middle - 0.275, middle + 0.275, bottom, top, width + 0.03), scale(colour, 0.92), -7);
  if (transom) make(c, area(left, right, transom, transom + width), colour, -6);
  make(c, frame(left, right, bottom, top, width), colour, -5);
  c.over((x, y) => 0.7 * inside(x, y) * line(x - 1.5, 0.008), [38, 34, 30]);
  if (grille) iron(c, (x, y) => box(x, y, left + 0.02, right - 0.02, bottom + 0.02, top - 0.02) * grille(x - left, y - bottom), bars, -3);
  bleach(c, left, right, bottom, top, 0.1);
  sill(c, left, right, bottom);
}

/** Opening for the door of a newer house, 1 m x 2.1 m, with a frame. leaf(left, right, bottom, top) draws the door in it. */
function doorway(c, colour, leaf, make = wood) {
  hole(c, 1.02, 1.98, -1, 2.08);
  make(c, frame(1, 2, -1, 2.1, 0.06), colour, -4);
  leaf(1.065, 1.935, 0.03, 2.035);
  bleach(c, 1, 2, -1, 2.1);
  concrete(c, area(0.97, 2.03, -1, 0.05), [160, 151, 138], 1);
}

/** A leaf of sheet iron with strips welded on. */
function sheet(c, left, right, bottom, top, colour, { rails = [0, 0.48, 1], rusty = 0.35, strip = 0.045 } = {}) {
  const dents = c.clouds(70, 4, 4, 0.4), patch = c.clouds(71, 6, 6, 0.6), ragged = c.clouds(72, 36, 36, 0.8), run = c.clouds(73, 46, 3, 0.6);
  c.over(area(left, right, bottom, top), uneven(colour, [patch, 0.12], [ragged, 0.08], [run, 0.12]), (x, y, i) => -6 + dents[i] * 3);
  const strips = (x, y) => {
    const across = Math.max(...rails.map(at => line(y - bottom - strip / 2 - at * (top - bottom - strip), strip)));
    return box(x, y, left, right, bottom, top) * Math.max(across, 1 - box(x, y, left + strip, right - strip, -1, 4));
  };
  c.over(strips, uneven(colour, [ragged, 0.1], [run, 0.1]), (x, y, i) => c.height[i] + 1.2);
  rust(c, left, right, bottom, top, rusty);
}

const ironDoor = (c, colour, options) => doorway(c, scale(colour, 0.8), (left, right, bottom, top) => {
  sheet(c, left, right, bottom, top, colour, options);
  bolt(c, 1.24, 1.12);
}, iron);

/** Upright planks, each with its own tone and a dark gap beside it. */
function planks(c, left, right, bottom, top, count, colour, { worn = 0.3, height = -5 } = {}) {
  const wide = (right - left) / count, at = x => (x - left) / wide, gap = x => Math.abs(wrap(at(x) + 0.5, 1) - 0.5) * wide;
  wood(c, area(left, right, bottom, top), colour, height, { worn });
  c.shade((x, y) => box(x, y, left, right, bottom, top) * Math.max(0.22 * hash(Math.floor(at(x)), count, c.seed + 68), 0.75 * smooth(0.009, 0.002, gap(x))));
}

/** A leaf with raised panels. */
function panels(c, left, right, bottom, top, columns, rows, colour, worn) {
  const wide = (right - left) / columns, high = (top - bottom) / rows, edge = (way, size) => Math.min(wrap(way, size), size - wrap(way, size));
  const rim = (x, y) => Math.min(edge(x - left, wide), edge(y - bottom, high));
  wood(c, area(left, right, bottom, top), colour, 0, { worn });
  c.over(area(left, right, bottom, top), (x, y, i) => c.colour.subarray(i * 3, i * 3 + 3), (x, y, i) => c.height[i] - 6 - 1.2 * smooth(0.05, 0.062, rim(x, y)) + 1.4 * smooth(0.07, 0.1, rim(x, y)));
}

function woodenDoor(c, colour, { leaves = 2, rows = 3, worn } = {}) {
  doorway(c, scale(colour, 0.9), (left, right, bottom, top) => {
    panels(c, left, right, bottom, top, leaves, rows, colour, worn);
    if (leaves > 1) c.shade((x, y) => 0.8 * box(x, y, left, right, bottom, top) * line(x - 1.5, 0.012));
    bolt(c, leaves > 1 ? 1.5 : 1.24, 1.12);
  });
}

/** Door of an old low house, 0.85 m x 1.85 m: planks on battens in a heavy frame, a chain at the top to lock it. */
function plankDoor(c, colour, { framing = colour, count = 5, worn = 0.35, lintel = [120, 104, 87], reveal = 0 } = {}) {
  const left = 1.075 + reveal, right = 1.925 - reveal, top = 1.85 - reveal;
  hole(c, left, right, -1, top);
  wood(c, frame(left, right, -1, top, 0.085), framing, -2.5, { worn });
  planks(c, left + 0.085, right - 0.085, 0.05, top - 0.085, count, colour, { worn, height: -6.5 });
  for (const y of [0.32, 0.98, 1.5]) wood(c, area(left + 0.085, right - 0.085, y, y + 0.065), scale(colour, 0.94), -4.8, { worn, flat: true });
  bleach(c, left, right, -1, top, 0.15);
  if (lintel) wood(c, area(0.95, 2.05, 1.85, 1.95), lintel, 2, { flat: true });
  concrete(c, area(left, right, -1, 0.06), [146, 132, 113], 0.5);
  c.stroke(1.5, top - 0.15, 0.14, 0.014, Math.PI / 2, [54, 48, 44], 1, { lift: 1 });
}

// ---------------------------------------------------------------- the 16 looks

const OldWood = [134, 120, 104];
const OldBrick = { count: 15, courses: 43, joint: 0.02, wander: 0.014, chipped: 0.012, round: 0.02, depth: 1.5, vary: 0.26 };

const looks = [
  { // 0 mud plaster
    wall(c) {
      mud(c, [190, 164, 131]);
      foot(c, 0.4, 0.4, [134, 110, 84]);
    },
    window(c) {
      c.raise((x, y) => 1.4 * smooth(0.12, 0.03, Math.hypot(Math.max(0, Math.abs(x - 1.5) - 0.22), Math.max(0, Math.abs(y - 1.44) - 0.24))));
      hole(c, 1.28, 1.72, 1.2, 1.68);
      wood(c, (x, y) => box(x, y, 1.28, 1.72, 1.2, 1.68) * line(pitch(x - 1.28, 0.11), 0.03), OldWood, -4);
      wood(c, area(1.16, 1.84, 1.68, 1.75), [120, 104, 87], 2.5, { flat: true });
      wood(c, area(1.26, 1.74, 1.17, 1.21), OldWood, 2, { flat: true });
      c.over((x, y) => 0.4 * smooth(0.45, 0, Math.hypot((x - 1.5) * 1.3, y - 1.78)) * smooth(1.72, 1.78, y), [66, 54, 44]); // Smoke from the kitchen.
    },
    door(c) { plankDoor(c, OldWood, { framing: [126, 111, 95] }); },
  },
  { // 1 whitewashed mud with a brown band
    wall(c) {
      plaster(c, [217, 211, 201], { tone: 0.09, speckle: 0.05, bumps: 1.1 });
      traces(c, 1, [186, 168, 142]);
      c.scatter(6, 23, 0.7, (x, y, dice) => c.crack(x, y, dice() * 6, 0.2 + dice() * 0.4, 0.008, [150, 134, 112], 0.6, dice));
      const wave = c.clouds(100, 4, 4, 0.5), brush = c.clouds(101, 22, 22, 0.8), ragged = c.clouds(102, 40, 40, 0.8);
      flakes(c, (x, y) => 0.006 + 0.06 * smooth(0.95, 0.5, y), [188, 168, 140], { size: 22, soft: 0.02, rough: 0.95, depth: 0.1 });
      const band = (x, y, i) => 0.95 * smooth(0.014, -0.014, y - 0.5 - (wave[i] - 0.5) * 0.08 - (brush[i] - 0.5) * 0.035);
      c.over(band, uneven([156, 133, 104], [brush, 0.1], [ragged, 0.08], [c.sand(103), 0.16]), (x, y, i) => c.height[i] + ragged[i] * 0.2);
      foot(c, 0.4, 0.35, [134, 112, 86]);
      c.scatter(90, 38, 0.03, (x, y, dice) => c.stroke(x, 0.46 - 0.25 * dice() ** 2, 0.02 * dice(), 0.006 + dice() * 0.012, Math.PI / 2, [214, 207, 195], 0.3 + dice() * 0.5)); // Whitewash dripped on the band.
    },
    window(c) {
      hole(c, 1.18, 1.82, 1.05, 1.8);
      planks(c, 1.23, 1.77, 1.1, 1.75, 4, [122, 144, 160], { worn: 0.4 });
      for (const y of [1.18, 1.6]) wood(c, area(1.23, 1.77, y, y + 0.055), [118, 139, 154], -3.6, { worn: 0.4, flat: true });
      c.shade((x, y) => 0.85 * box(x, y, 1.23, 1.77, 1.1, 1.75) * line(x - 1.5, 0.014));
      wood(c, frame(1.18, 1.82, 1.05, 1.8, 0.055), [118, 134, 146], -2, { worn: 0.35 });
      bleach(c, 1.18, 1.82, 1.05, 1.8);
      rain(c, 1.05, 0.55, 0.4, { colour: Earth, left: 1.2, right: 1.8, salt: 84 });
    },
    door(c) { plankDoor(c, [132, 142, 147], { lintel: [136, 124, 108] }); },
  },
  { // 2 old thin bricks with remains of plaster
    wall(c) {
      bricks(c, { ...OldBrick, clay: [[126, 101, 82], [158, 131, 109]], mortar: [124, 105, 85] });
      const thick = c.clouds(48, 7, 7, 0.75), ragged = c.clouds(49, 34, 34, 0.85), hue = c.clouds(45, 6, 6, 0.6);
      const crust = (x, y, i) => smooth(0.5, 0.72, thick[i] * 0.62 + ragged[i] * 0.2 + smooth(0.15, 1.9, y) * 0.32);
      c.over((x, y, i) => crust(x, y, i) * 0.92, (x, y, i) => scale(mix([184, 170, 148], [198, 192, 182], hue[i]), 0.9 + (ragged[i] - 0.5) * 0.22), (x, y, i) => c.height[i] * 0.45 + ragged[i] * 0.7 + 0.2);
      foot(c, 0.45, 0.4);
    },
    window(c) {
      hole(c, 1.17, 1.83, 1, 1.8);
      planks(c, 1.5, 1.77, 1.06, 1.74, 2, OldWood, { worn: 0.4, height: -7 });
      wood(c, frame(1.17, 1.83, 1, 1.8, 0.065), [140, 125, 109], -1);
      wood(c, area(1.02, 1.98, 1.8, 1.87), [124, 108, 92], 2, { flat: true });
      wood(c, area(1.08, 1.92, 0.94, 1), [142, 127, 111], 2, { flat: true });
    },
    door(c) {
      plankDoor(c, OldWood, { framing: [142, 127, 111], count: 4, worn: 0.5 });
      const patch = (x, y) => box(x, y, 1.49, 1.8, 0.07, 0.72 + (x - 1.49) * 0.5); // Mended with a piece of metal sheet.
      c.over(patch, [164, 157, 146], x => -2.5 + Math.cos(x * 84) * 0.5);
      rust(c, 1.49, 1.8, 0.07, 0.72, 0.75);
    },
  },
  { // 3 pink limewash with a blue-grey band, plaster fallen off at the foot
    wall(c) {
      plaster(c, [228, 210, 199]);
      const ragged = c.clouds(46, 30, 30, 0.8), run = c.clouds(48, 40, 4, 0.6), worn = gone(c, () => 0.12, { size: 14, salt: 44, soft: 0.1, rough: 0.9 });
      flakes(c, (x, y) => 0.005 + 0.04 * smooth(0.9, 0.2, y), [200, 185, 171], { size: 14 });
      c.over((x, y, i) => box(x, y, -1, 4, 2.1, 2.4) * (0.94 - 0.4 * worn(x, y, i)), uneven([148, 156, 157], [ragged, 0.1], [run, 0.08]));
      c.shade((x, y) => 0.16 * (line(y - 2.1, 0.014) + line(y - 2.4, 0.014)));
      traces(c, 0.9, [184, 168, 152]);
      foot(c, 0.6, 0.3, [160, 134, 110]);
      const fallen = more => (x, y) => more * smooth(0.55, 0, y) ** 1.6;
      flakes(c, fallen(0.95), [184, 166, 146], { size: 9, depth: 0.4 });
      bricks(c, { ...OldBrick, part: gone(c, fallen(0.75), { size: 9 }), level: -0.8, clay: [[130, 103, 84], [160, 130, 108]], mortar: [136, 118, 98] });
    },
    window(c) {
      c.over(area(1.17, 1.83, 1, 1.86), [206, 172, 160], -2);
      hole(c, 1.22, 1.78, 1.04, 1.82);
      planks(c, 1.23, 1.77, 1.05, 1.81, 5, [160, 149, 130], { worn: 0.4 });
      rain(c, 1, 0.55, 0.4, { colour: Earth, left: 1.18, right: 1.82, salt: 84 });
    },
    door(c) {
      const ragged = c.clouds(86, 24, 24, 0.8);
      c.over(area(1.075, 1.925, -1, 1.85), uneven([206, 168, 156], [ragged, 0.14]), -2);
      plankDoor(c, [134, 142, 143], { framing: [136, 130, 120], lintel: null, reveal: 0.06 });
    },
  },
  { // 4 new red brick between concrete
    wall(c) {
      bricks(c, { clay: [[140, 94, 75], [170, 120, 98]], mortar: [172, 164, 151], chipped: 0.007 });
      const smear = c.clouds(54, 9, 9, 0.75), ragged = c.clouds(51, 40, 40, 0.8);
      c.over((x, y, i) => 0.1 + 0.55 * smooth(0.8, 0.97, smear[i]), uneven([184, 175, 161], [ragged, 0.16]));
      rain(c, 2.76, 1.5, 0.7, { colour: [198, 191, 180] });
      // The columns were cast against the bricks: slurry ran over their ends.
      const tooth = y => (hash(Math.floor((y / Metres) * 34), 3, 7) - 0.5) * 0.02, inner = (x, y) => Math.min(x, Metres - x) - 0.12 - tooth(y);
      c.over((x, y, i) => 0.6 * smooth(0.09, 0, inner(x, y) + ragged[i] * 0.05), uneven(Cement, [ragged, 0.16]));
      concrete(c, (x, y) => clamp(-inner(x, y) / Pixel + 0.5, 0, 1), Cement, 1);
      slab(c, 2.76, Cement, 1.2);
      foot(c, 0.4, 0.35);
    },
    window(c) {
      concrete(c, area(0.75, 2.25, 2.1, 2.26), Cement, 0.9);
      glazed(c, [106, 101, 96], { grille: upright, width: 0.035, make: iron });
      sunshade(c, { bottom: 2.1 });
    },
    door(c) {
      concrete(c, area(0.75, 2.25, 2.1, 2.26), Cement, 0.9);
      ironDoor(c, [146, 146, 140]);
      sunshade(c, { bottom: 2.1 });
    },
  },
  { // 5 pale new brick without columns, badly pointed
    wall(c) {
      bricks(c, { headers: true, clay: [[172, 126, 100], [198, 154, 126]], mortar: [180, 172, 158], joint: 0.016, wander: 0.008, chipped: 0.008, round: 0.012, depth: 0.4, pressed: 0.35 });
      const smear = c.clouds(56, 7, 9, 0.75), ragged = c.clouds(57, 40, 40, 0.8);
      c.over((x, y, i) => 0.75 * smooth(0.82, 0.97, smear[i]), uneven([182, 174, 160], [ragged, 0.2]), (x, y, i) => c.height[i] * 0.5 + ragged[i] * 0.6);
      concrete(c, area(-1, 4, 2.1, 2.25), Cement, 0.8);
      rain(c, 2.1, 0.9, 0.5, { colour: [200, 192, 178] });
      slab(c, 2.87);
      foot(c, 0.4, 0.35);
    },
    window(c) {
      mendFrame(c, 0.95, 2.05, 0.95, 2.1, [178, 170, 156]);
      hole(c, 0.95, 2.05, 0.95, 2.1);
      iron(c, (x, y) => box(x, y, 0.95, 2.05, 0.95, 2.1) * upright(x - 0.95, y - 0.95), [104, 84, 72], -7);
      rain(c, 0.93, 0.6, 0.4, { left: 0.95, right: 2.05, salt: 84 });
    },
    door(c) {
      mendFrame(c, 1, 2, -1, 2.1, [178, 170, 156]);
      ironDoor(c, [136, 99, 84], { rusty: 0.5 });
    },
  },
  { // 6 grey cement plaster
    wall(c) { cementWall(c); },
    window(c) { glazed(c, [100, 115, 130], { grille: upright, bars: [96, 115, 135], make: iron }); sunshade(c); },
    door(c) { ironDoor(c, [132, 144, 152]); sunshade(c); },
  },
  { // 7 older cement plaster: rain streaks, damp foot, repairs
    wall(c) {
      cement(c, [161, 153, 141], { tone: 0.2, speckle: 0.15, cracks: 12 });
      c.scatter(6, 37, 0.5, (x, y, dice) => mend(c, x, 0.7 + dice() * 1.7, 0.08 + dice() * 0.2, 0.05 + dice() * 0.1, [170, 163, 152], 0.4));
      rain(c, 2.85, 2.2, 0.75, { colour: [76, 72, 65], salt: 21 });
      foot(c, 0.8, 0.5, [112, 100, 84]);
      slab(c, 2.85, [152, 146, 135]);
      rain(c, 3, 0.5, 0.6, { salt: 27 });
    },
    window(c) {
      hole(c, 0.95, 2.05, 0.95, 2.05);
      panels(c, 1.01, 1.99, 1.01, 1.99, 4, 2, [130, 110, 90], 0.4);
      c.shade((x, y) => 0.8 * box(x, y, 1.01, 1.99, 1.01, 1.99) * line(x - 1.5, 0.014));
      wood(c, frame(0.95, 2.05, 0.95, 2.05, 0.065), [124, 105, 87], -3, { worn: 0.35 });
      bleach(c, 0.95, 2.05, 0.95, 2.05);
      sill(c, 0.95, 2.05, 0.95, [148, 141, 130]);
      sunshade(c, { colour: [148, 142, 132] });
    },
    door(c) { woodenDoor(c, [128, 108, 88], { worn: 0.4 }); sunshade(c, { colour: [148, 142, 132] }); },
  },
  { // 8 grey-brown cement plaster with grooves
    wall(c) {
      cement(c, [176, 163, 143], { tone: 0.1, speckle: 0.1, cracks: 0 });
      const fine = c.sand(56);
      c.shade((x, y, i) => 0.17 * fine[i] + 0.05 * hash(Math.floor(y / 0.3), 5, c.seed)); // Rough with sand.
      c.over((x, y) => line(pitch(y + 0.15, 0.3), 0.022) * 0.8, [112, 102, 88], -0.8);
      rain(c, 2.82, 1.3, 0.45);
      foot(c, 0.4, 0.4);
      slab(c, 2.82, [164, 154, 137]);
    },
    window(c) { glazed(c, [116, 88, 67], { transom: 1.62, width: 0.06, mesh: true }); sunshade(c); },
    door(c) { woodenDoor(c, [116, 88, 68], { rows: 4 }); sunshade(c); },
  },
  { // 9 white paint, weathered
    wall(c) { painted(c, [224, 221, 212], { below: [186, 180, 169], wet: 0.65 }); slab(c, 2.86, [212, 208, 198]); rain(c, 3, 0.45, 0.6, { salt: 27 }); },
    window(c) { glazed(c, [104, 122, 138], { grille: upright, bars: [100, 104, 107], transom: 1.62 }); sunshade(c, { colour: [200, 196, 186] }); },
    door(c) { woodenDoor(c, [88, 106, 93], { leaves: 1 }); sunshade(c, { colour: [200, 196, 186] }); },
  },
  { // 10 white above blue-grey
    wall(c) {
      painted(c, [220, 215, 206], { below: [188, 181, 169], wet: 0.5, lower: { top: 1, colour: [154, 160, 162] } });
      slab(c, 2.85, [204, 199, 190]);
    },
    window(c) { glazed(c, [112, 85, 66], { grille: lattice, bars: [112, 100, 90] }); sunshade(c, { colour: [196, 191, 182] }); },
    door(c) { woodenDoor(c, [113, 79, 71]); sunshade(c, { colour: [196, 191, 182] }); },
  },
  { // 11 apricot with pink-red edges
    wall(c) { painted(c, [221, 198, 168], { below: [198, 187, 171], wet: 0.35 }); slab(c, 2.76, [182, 149, 138], 1.2); },
    window(c) { surround(c, 0.95, 2.05, 0.95, 2.05, 0.11, [182, 149, 138]); glazed(c, [206, 202, 192], { grille: upright, make: iron }); sunshade(c, { bottom: 2.16 }); },
    door(c) { surround(c, 1, 2, -1, 2.1, 0.11, [182, 149, 138]); woodenDoor(c, [122, 92, 71], { leaves: 1, rows: 4 }); sunshade(c, { bottom: 2.21 }); },
  },
  { // 12 turquoise
    wall(c) { painted(c, [138, 173, 166], { below: [178, 178, 166], wet: 0.45, soaked: 0.55 }); slab(c, 2.88, [140, 166, 159], 1.5); },
    window(c) { glazed(c, [92, 114, 133], { grille: rosettes, bars: [106, 138, 146], width: 0.045, make: iron }); sunshade(c); },
    door(c) {
      surround(c, 1, 2, -1, 2.1, 0.1, [106, 126, 141]);
      doorway(c, [92, 111, 127], (left, right, bottom, top) => {
        planks(c, left, right, bottom, top, 6, [110, 130, 144]);
        wood(c, area(left, right, 1, 1.08), [106, 125, 139], -3.4, { flat: true });
        bolt(c, 1.5, 1.2);
      });
      sunshade(c, { bottom: 2.2 });
    },
  },
  { // 13 pale dusty pink with white frames
    wall(c) { painted(c, [213, 194, 186], { below: [198, 189, 178], wet: 0.4 }); slab(c, 2.84, [217, 211, 201], 1.8); },
    window(c) {
      surround(c, 0.95, 2.05, 0.95, 2.05, 0.1, [221, 215, 205]);
      glazed(c, [128, 132, 133], { grille: lattice, bars: [142, 144, 142], make: iron });
      sunshade(c, { bottom: 2.15, colour: [212, 206, 196] });
    },
    door(c) {
      surround(c, 1, 2, -1, 2.1, 0.1, [221, 215, 205]);
      ironDoor(c, [122, 137, 148], { rails: [0, 0.33, 0.66, 1] });
      sunshade(c, { bottom: 2.2, colour: [212, 206, 196] });
    },
  },
  { // 14 peach with a dull purple band
    wall(c) {
      painted(c, [218, 192, 169], { below: [196, 185, 172], wet: 0.3, top: 2.62 });
      const ragged = c.clouds(46, 30, 30, 0.8), run = c.clouds(48, 40, 4, 0.6), worn = gone(c, () => 0.07, { size: 16, salt: 44, soft: 0.08, rough: 0.9 });
      c.over((x, y, i) => box(x, y, -1, 4, 2.62, 4) * (0.95 - 0.5 * worn(x, y, i)), uneven([141, 128, 137], [ragged, 0.12], [run, 0.1]));
      slab(c, 2.87, [151, 139, 146]);
    },
    window(c) { glazed(c, [110, 81, 63], { transom: 1.62, width: 0.06, grille: upright, bars: [84, 78, 73] }); sunshade(c); },
    door(c) { woodenDoor(c, [94, 72, 58], { rows: 4 }); sunshade(c); },
  },
  { // 15 brick under a thin wash of cement
    wall(c) {
      bricks(c, { headers: true, clay: [[142, 103, 86], [168, 127, 106]], mortar: [172, 164, 151], joint: 0.015, wander: 0.008, chipped: 0.008, round: 0.012, pressed: 0.3 });
      const wash = c.clouds(55, 5, 7, 0.6), ragged = c.clouds(57, 34, 34, 0.85), wipe = c.clouds(58, 30, 6, 0.6);
      const thick = i => clamp(0.22 + wash[i] * 0.5 + (ragged[i] - 0.5) * 0.25 + (wipe[i] - 0.5) * 0.3, 0.1, 0.95);
      c.over((x, y, i) => thick(i), uneven([172, 165, 153], [ragged, 0.18]), (x, y, i) => c.height[i] * (1 - thick(i) * 0.6) + ragged[i] * 0.4 * thick(i));
      rain(c, 2.86, 1.6, 0.5);
      foot(c, 0.45, 0.4);
      slab(c, 2.86, [166, 160, 150], 1.5);
    },
    window(c) {
      hole(c, 1.29, 1.71, 2.02, 2.3);
      iron(c, (x, y) => box(x, y, 1.29, 1.71, 2.02, 2.3) * line(pitch(x - 1.29, 0.105), 0.016), [100, 89, 80], -4);
      rain(c, 2.02, 1, 0.5, { left: 1.27, right: 1.73, salt: 84 });
    },
    door(c) {
      concrete(c, area(0.8, 2.2, 2.1, 2.24), Cement, 0.8);
      ironDoor(c, [146, 145, 139], { rails: [0, 1], rusty: 0.45 });
    },
  },
];

/** Painted plaster of a newer house. lower = another colour up to a line, as on many front walls. */
function painted(c, colour, { below, wet, soaked = 0.4, top = 2.85, lower }) {
  plaster(c, colour);
  if (lower) {
    const ragged = c.clouds(46, 30, 30, 0.8), drift = c.clouds(48, 4, 6, 0.4);
    c.over(area(-1, 4, -1, lower.top), uneven(lower.colour, [ragged, 0.06], [drift, 0.08]));
    c.over((x, y) => 0.8 * line(y - lower.top - 0.01, 0.035), scale(lower.colour, 0.7));
  }
  flakes(c, (x, y) => 0.006 + 0.13 * smooth(0.55, 0, y) + 0.02 * smooth(2, 2.8, y), below, { size: 13 });
  traces(c, 1, below);
  c.scatter(5, 23, 0.7, (x, y, dice) => c.crack(x, y, (dice() - 0.5) * 2 - Math.PI / 2, 0.2 + dice() * 0.5, 0.007, scale(colour, 0.62), 0.55, dice));
  rain(c, top, 0.5 + wet * 1.6, wet);
  foot(c, 0.45, soaked);
}

function cementWall(c, top = 2.85) {
  cement(c, [177, 170, 159]);
  rain(c, top, 1.2, 0.4);
  foot(c, 0.4, 0.4);
  if (top === 2.85) slab(c, top, [168, 163, 153]);
}

/** Cement smeared around an opening when its frame was put in. */
function mendFrame(c, left, right, bottom, top, colour) {
  const ragged = c.clouds(86, 14, 14, 0.7), fine = c.clouds(87, 40, 40, 0.8), way = (x, y) => Math.max(left - x, x - right, bottom - y, y - top);
  c.over((x, y, i) => 0.9 * smooth(0.01, -0.01, way(x, y) - 0.02 - ragged[i] * 0.09), uneven(colour, [fine, 0.18]), (x, y, i) => 0.4 + fine[i] * 0.4);
}

// ---------------------------------------------------------------- roofs, stones and other surfaces

/** Dry leaves and crumbs, most of them blown together. */
function leaves(c, count, size = 1) {
  const drift = c.clouds(120, 5), kinds = [[118, 92, 64], [160, 134, 92], [138, 113, 82], [148, 138, 110], [98, 80, 61]];
  c.scatter(count, 121, 0.1, (x, y, dice) => {
    if (drift[Math.floor((1 - y / Metres) * N) * N + Math.floor((x / Metres) * N)] < dice() ** 0.4) return;
    const angle = dice() * Math.PI, long = (0.012 + 0.03 * dice() ** 2) * size, wide = (0.01 + dice() * 0.012) * size;
    c.stroke(x + 0.004, y - 0.008, long, wide, angle, [84, 74, 60], 0.3);
    c.stroke(x, y, long, wide, angle, kinds[Math.floor(dice() * kinds.length)], 0.5 + dice() * 0.45);
  });
}

/** Concrete lying in the weather, seen from above: trowel marks, dust, and the faint rims of dried puddles. */
function screed(c, colour, { marks = 0.05, dust = 0.3 } = {}) {
  plaster(c, colour, { tone: 0.1, speckle: 0.09, dust: 0.25 });
  c.sweeps(60, 22, { length: 0.8, width: 0.18, tone: 0.03, ridge: 0.05 });
  const pool = c.clouds(122, 3, 3, 0.4), second = c.clouds(123, 5, 5, 0.4), ragged = c.clouds(124, 30, 30, 0.8), dry = c.clouds(125, 4, 4, 0.6);
  const rim = (level, at) => smooth(0.03, 0, Math.abs(level - at)) + 0.8 * smooth(at, at + 0.1, level);
  c.shade((x, y, i) => marks * (rim(pool[i] + (ragged[i] - 0.5) * 0.05, 0.7) + rim(second[i] + (ragged[i] - 0.5) * 0.05, 0.82)));
  c.over((x, y, i) => dust * smooth(0.5, 1, dry[i] * 0.75 + ragged[i] * 0.25), uneven(Dust, [ragged, 0.12]));
  traces(c, 0.7, scale(colour, 0.72));
}

/**
 * Roof tiles in rows that run down to the lower edge of the cell. Every tile lies on the row below and throws a shadow on it.
 * shape(across) tells for a point from the left to the right side of a tile, 0 to 1, how much light it gets and how far its lower end is drawn up because the tile is arched.
 */
function tiles(c, { columns, rows, loose, sag, broken = 0, vary, clay, shape, lip, shadow }) {
  const bend = c.clouds(130, 3, 3, 0.4), ragged = c.clouds(131, 40, 40, 0.85), patch = c.clouds(132, 4, 5, 0.6), run = c.clouds(133, 50, 5, 0.6);
  const chance = (column, row, k) => hash(wrap(column, columns), wrap(row, rows), 135 + k);
  c.finely((x, y, i) => {
    const down = (1 - y / Metres) * rows + (bend[i] - 0.5) * sag;
    for (let row = Math.floor(down) - 1, before = -9, arched = 0; ; row++) {
      const right = (x / Metres) * columns + (chance(0, row, 0) - 0.5) * loose, column = Math.floor(right), lean = (chance(column, row, 1) - 0.5) * loose;
      const [light, arch] = shape(clamp(right - column + lean * (0.3 + down - row), 0, 1)), short = chance(column, row, 2) < broken ? 0.3 : 0;
      const end = row + 1 + (chance(column, row, 3) - 0.5) * loose - short - arch;
      if (down > end) { [before, arched] = [end, arch]; continue; }
      const tone = (1 + (chance(column, row, 4) - 0.5) * vary) * (0.87 + ragged[i] * 0.12 + patch[i] * 0.08 + run[i] * 0.06), dark = 0.58 * smooth(arched + shadow, arched * 0.75, down - before);
      return scale(clay[Math.floor(chance(column, row, 5) ** 2 * clay.length)], tone * light * (1 - dark) * (end - down < lip.width ? lip.light : 1));
    }
  });
}

/** Corrugated sheets, 1 m wide, with laps and nails. Rust starts there and runs down. */
function corrugated(c, colour, rusty) {
  const Lap = 1.4, large = c.clouds(140, 6, 4, 0.6), run = c.clouds(141, 60, 3, 0.6), ragged = c.clouds(142, 44, 30, 0.85), bloom = c.clouds(143, 9, 6, 0.7);
  c.finely((x, y, i) => {
    const phase = (x / 0.075) * 2 * Math.PI, crest = Math.cos(phase), sheet = Math.floor(wrap(x - 0.5, Metres)), aside = wrap(x - 0.5, 1), below = Lap + crest * 0.012 - y, along = wrap(-below, Metres) / Metres;
    const seam = 0.2 * Math.exp(-Math.min(aside, 1 - aside) / 0.03) + 0.25 * Math.exp(-(below > 0 ? below / 0.3 : -below / 0.05));
    const level = large[i] * 0.3 + run[i] * 0.4 + ragged[i] * 0.2 + seam + rusty - 1, zinc = mix(colour, [205, 204, 198], 0.25 * bloom[i]);
    const metal = mix(zinc, Dust, 0.3 * smooth(-0.2, -1, crest) + 0.12 * run[i]), rust = mix([156, 119, 92], [102, 74, 60], smooth(-0.1, 0.25, level) * 0.7 + ragged[i] * 0.3);
    const own = hash(sheet, 0, c.seed) * (1 - along) + hash(sheet, 1, c.seed) * along; // A sheet reaches from lap to lap, across the edge of the cell.
    const light = 0.9 + 0.15 * Math.sin(phase + 0.5) + (own - 0.5) * 0.08 + (ragged[i] - 0.5) * 0.06;
    const laps = (1 - 0.45 * smooth(0.016, 0.006, aside)) * (1 - 0.5 * smooth(0.04, 0, below) * (below > 0 ? 1 : 0)) * (below < 0 && below > -0.012 ? 1.12 : 1);
    return scale(mix(metal, rust, 0.4 * smooth(-0.3, 0, level) + 0.52 * smooth(-0.06, 0.08, level)), light * laps);
  });
  rain(c, Lap, 1, 0.3 + rusty * 0.4, { colour: [122, 90, 70] });
  for (let n = 0; n < 30; n++) {
    if (hash(n, 2, c.seed) < 0.15) continue;
    const x = (((n % 10) * 4 + 0.5) * Metres) / 40 - 0.0375, y = [0.45, 1.46, 2.5][Math.floor(n / 10)] + hash(n, 1, c.seed) * 0.04, long = 0.05 + 0.2 * hash(n, 3, c.seed);
    c.stroke(x, y - long / 2, long, 0.02, Math.PI / 2, [122, 88, 66], 0.35, { soft: 0.6 });
    c.stroke(x, y, 0.004, 0.024, 0, [98, 90, 83], 0.95, { lift: 0.8 });
  }
}

/** Profile sheet in a factory paint that the sun has bleached: a rib every 0.2 m, painted twice as big for quarters(). Roofs show 1.4 m of it, which is seven ribs. */
function profile(c, colour) {
  const cloud = c.clouds(140, 3, 3, 0.4), run = c.clouds(141, 30, 1, 0.5), ragged = c.clouds(142, 44, 30, 0.85);
  c.finely((x, y, i) => {
    const side = wrap(x - 0.1, 0.4) - 0.2, away = Math.abs(side), rib = smooth(0.095, 0.05, away), slope = smooth(0.04, 0.055, away) * smooth(0.1, 0.085, away);
    const paint = mix(colour, [172, 184, 192], 0.12 + 0.2 * cloud[i] + 0.1 * rib), dusty = mix(paint, Dust, (1 - rib) * (0.12 + 0.22 * run[i]) + 0.06 * ragged[i]);
    return scale(dusty, (1 + 0.05 * rib - Math.sign(side) * 0.2 * slope) * (0.97 + 0.06 * ragged[i]));
  });
  for (let n = 0; n < 14; n++) {
    const x = 0.3 + 0.4 * (n % 7), y = n < 7 ? 0.8 : 2.2; // Screws, each with a short run of rust.
    c.stroke(x, y - 0.1, 0.2, 0.03, Math.PI / 2, [128, 104, 88], 0.3 * hash(n, 3, c.seed), { soft: 0.6 });
    c.stroke(x, y, 0.008, 0.026, 0, [92, 92, 94], 0.8);
  }
}

/** Cuts a line into `count` pieces of unequal length. Returns the number of the piece at a point and the way back to its start and on to its end. */
function piece(at, count, seed, lean = 0) {
  const start = n => n + 0.15 + 0.55 * hash(wrap(n, count), seed, 155) + lean * (hash(wrap(n, count), seed, 156) - 0.5);
  const n = Math.floor(at) - (at < start(Math.floor(at)) ? 1 : 0);
  return [wrap(n, count), at - start(n), start(n + 1) - at];
}

/** Rough stones in crooked courses, the joints smeared with mortar. */
function rubble(c, stone, mortar, { courses = 13, columns = 10, round = 0.05, joint = 0.006, deep = 2 } = {}) {
  const bend = c.clouds(150, 5), sway = c.clouds(151, 8), ragged = c.clouds(152, 40, 40, 0.85), smear = c.clouds(153, 14, 14, 0.7), face = c.clouds(154, 18, 18, 0.7), grain = c.sand(155);
  const solid = new Float32Array(N * N), own = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const [row, below, above] = piece(((c.y[i] + (bend[i] - 0.5) * 0.14 + (ragged[i] - 0.5) * 0.02) / Metres) * courses, courses, 1), up = below / (below + above);
    const [column, before, after] = piece(((c.x[i] + (sway[i] - 0.5) * 0.12 + (ragged[i] - 0.5) * 0.02) / Metres) * columns, columns, row + 2, (up - 0.5) * 0.7);
    const ex = (Math.min(before, after) * Metres) / columns, ey = (Math.min(below, above) * Metres) / courses;
    const edge = ex < round && ey < round ? round - Math.hypot(round - ex, round - ey) : Math.min(ex, ey);
    solid[i] = smooth(0, 0.02, edge - joint - 0.02 * smooth(0.4, 1, smear[i]));
    own[i] = hash(column, row, 157);
  }
  c.over(1, (x, y, i) => mix(
    scale(mortar, 0.88 + ragged[i] * 0.16 + grain[i] * 0.08),
    scale(stone[Math.floor(own[i] * stone.length)], 0.84 + ((own[i] * 53.7) % 1) * 0.24 + (ragged[i] - 0.5) * 0.16 + (face[i] - 0.5) * 0.14 + (grain[i] - 0.5) * 0.1),
    solid[i],
  ), (x, y, i) => solid[i] * deep * (0.5 + 0.6 * ((own[i] * 17.3) % 1) + face[i] * 0.9) + ragged[i] * 0.5);
}

// ---------------------------------------------------------------- the 16 extras

/** Four surfaces of 1.5 m x 1.5 m. Each tiles by itself: it is painted on a whole cell, everything twice as big, and shrunk. */
function quarters(seed, ...paints) {
  const out = new Float32Array(N * N * 3), half = N / 2;
  paints.forEach((paint, n) => {
    const c = new Canvas(seed + n);
    paint(c);
    const big = c.light();
    for (let i = 0; i < half * half; i++) {
      const x = i % half, y = Math.floor(i / half), to = ((y + (n > 1 ? half : 0)) * N + x + (n % 2) * half) * 3, from = (y * 2 * N + x * 2) * 3;
      for (let k = 0; k < 3; k++) out[to + k] = (big[from + k] + big[from + 3 + k] + big[from + N * 3 + k] + big[from + N * 3 + 3 + k]) / 4;
    }
  });
  return out;
}

const whole = (paint, stacked = true) => seed => {
  const c = new Canvas(seed);
  paint(c);
  return c.light(stacked);
};

/** Plastic water tank with ribs all around. Dust lies on them, rain has washed it down. */
function tank(c, colour, shine, dirt, depth) {
  const run = c.clouds(160, 34, 2, 0.7), cloud = c.clouds(161, 4, 4, 0.5), ragged = c.clouds(162, 40, 40, 0.8);
  c.finely((x, y, i) => {
    const turn = (y / 0.25) * 2 * Math.PI, up = Math.sin(turn), light = 1 + depth * up - depth * 1.2 * smooth(0.6, 1, Math.cos(turn + 0.5));
    const dusty = mix(mix(colour, shine, 0.6 * smooth(0.2, 1, up)), dirt, (0.14 + 0.3 * smooth(0, 1, up)) * (0.4 + 0.6 * cloud[i]) + 0.12 * smooth(0.4, 1, run[i]));
    return scale(dusty, light * (0.95 + ragged[i] * 0.1));
  });
}

const extras = [
  whole(c => { // 0 flat concrete roof, light
    screed(c, [187, 180, 166]);
    c.scatter(4, 126, 0.7, (x, y, dice) => c.crack(x, y, dice() * 6, 0.4 + dice() * 0.5, 0.008, [132, 124, 112], 0.6, dice));
    leaves(c, 250);
  }),
  whole(c => { // 1 flat concrete roof, dark with lichen
    screed(c, [156, 151, 141], { marks: 0.09, dust: 0.25 });
    const mended = area(1.2, 1.55, -1, 4), wave = c.clouds(129, 8), ragged = c.clouds(127, 40, 40, 0.85), patch = c.clouds(126, 7, 7, 0.6), speck = c.sand(128);
    c.over((x, y, i) => mended(x + (wave[i] - 0.5) * 0.08, y) * (0.3 + ragged[i] * 0.3), uneven([176, 170, 159], [ragged, 0.14]), (x, y, i) => c.height[i] + 0.3);
    c.over((x, y, i) => 0.62 * smooth(0.45, 1, patch[i] * 0.55 + speck[i] * 0.3 + ragged[i] * 0.15), uneven([86, 84, 77], [ragged, 0.3]));
    leaves(c, 150);
  }),
  whole(c => { // 2 small half-round clay tiles
    tiles(c, {
      columns: 25, rows: 19, loose: 0.24, sag: 0.8, broken: 0.04, vary: 0.13, lip: { width: 0.07, light: 1.12 }, shadow: 0.16,
      clay: [[210, 191, 168], [205, 186, 163], [214, 195, 173], [198, 180, 160], [208, 186, 162], [189, 171, 152], [206, 176, 151]],
      shape: across => {
        const a = (across - 0.5) / 0.46;
        return Math.abs(a) > 1 ? [0.38, 0] : [0.67 + 0.42 * Math.cos(Math.asin(a) + 0.5), 0.22 * Math.sqrt(1 - a * a)];
      },
    });
    const moss = c.clouds(136, 8, 8, 0.8);
    c.over((x, y, i) => 0.4 * smooth(0.8, 1, moss[i]), [88, 82, 72]);
    leaves(c, 200);
  }),
  whole(c => { // 3 flat interlocking clay tiles
    const rib = (across, at, width) => clamp((across - at) / width, -1, 1), bump = t => (Math.abs(t) < 1 ? Math.sin(t * Math.PI) : 0);
    tiles(c, {
      columns: 13, rows: 10, loose: 0.06, sag: 0.16, vary: 0.1, lip: { width: 0.05, light: 0.62 }, shadow: 0.15,
      clay: [[211, 149, 119], [207, 145, 115], [214, 155, 126], [203, 142, 113], [209, 153, 127], [199, 140, 114], [216, 166, 140], [184, 138, 117]],
      shape: across => [1 - 0.26 * bump(rib(across, 0.09, 0.08)) - 0.17 * bump(rib(across, 0.55, 0.08)) - 0.45 * smooth(0.035, 0, Math.min(across, 1 - across)), 0],
    });
    const dirt = c.clouds(136, 8, 8, 0.6), run = c.clouds(137, 40, 5, 0.7), speck = c.sand(138);
    c.over((x, y, i) => 0.08 + 0.4 * smooth(0.3, 1, dirt[i] * 0.5 + run[i] * 0.5), [150, 131, 113]);
    c.over((x, y, i) => 0.4 * smooth(0.55, 1, dirt[i] * 0.65 + speck[i] * 0.35), [96, 84, 75]);
    leaves(c, 100);
  }),
  whole(c => corrugated(c, [174, 176, 175], 0.04)), // 4 metal sheet
  whole(c => corrugated(c, [162, 161, 157], 0.42)), // 5 the same, half rusted
  whole(c => { // 6 foundation of rough stones
    rubble(c, [[97, 94, 91], [112, 107, 101], [89, 87, 86], [122, 113, 102], [104, 100, 97], [132, 122, 109]], [160, 152, 139]);
    foot(c, 3.6, 0.4, [142, 122, 99]);
  }),
  whole(c => { // 7 foundation of cement plaster
    cement(c, [172, 164, 152], { cracks: 9 });
    flakes(c, (x, y) => 0.01 + 0.03 * smooth(2.8, 1.8, y), [146, 134, 118], { size: 9, soft: 0.03, depth: 0.3 });
    const wave = c.clouds(48, 4, 4, 0.5), ragged = c.clouds(46, 30, 24, 0.8);
    c.over((x, y, i) => 0.8 * smooth(3.1, 1.5, y + (wave[i] - 0.5) * 0.5 + (ragged[i] - 0.5) * 0.3), uneven([130, 110, 87], [ragged, 0.14]));
  }),
  whole(c => { // 8 platform: its top, a front of mud, a front of cement
    plaster(c, [181, 166, 141], { tone: 0.08, speckle: 0.07, dust: 0.3 });
    c.sweeps(150, 22, { length: 0.5, width: 0.11, tone: 0.07, ridge: 0.12 });
    const ragged = c.clouds(46, 34, 34, 0.85), wave = c.clouds(48, 5, 5, 0.5), front = (bottom, top) => area(-1, 4, bottom, top);
    c.over(front(-1, 1.42), uneven([163, 140, 110], [ragged, 0.08], [wave, 0.08], [c.sand(44), 0.16]), (x, y, i) => ragged[i] * 0.25 + wave[i]);
    c.over((x, y, i) => 0.92 * box(x, y, -1, 4, 1.16 - (wave[i] - 0.5) * 0.05 - (ragged[i] - 0.5) * 0.02, 1.42), uneven([215, 210, 200], [ragged, 0.1], [wave, 0.06]));
    flakes(c, (x, y) => 0.08 * box(x, y, -1, 4, 1.1, 1.42), [176, 156, 128], { size: 16 });
    c.over(front(-1, 0.68), uneven([172, 165, 154], [ragged, 0.1], [wave, 0.12]), (x, y, i) => ragged[i] * 0.2);
    c.over(front(0.53, 0.68), uneven([184, 177, 166], [ragged, 0.12]), 1.6);
    rain(c, 0.53, 0.4, 0.4);
    traces(c, 0.8, [140, 126, 106]);
    foot(c, 0.4, 0.4);
  }),
  seed => { // 9 store door in a wall of look 6
    const c = new Canvas(seed, 3);
    looks[6].wall(c);
    hole(c, 0.37, 2.63, -1, 2.23);
    iron(c, frame(0.35, 2.65, -1, 2.25, 0.05), [150, 130, 88], -2);
    for (const left of [0.4, 1.505]) sheet(c, left, left + 1.095, 0.04, 2.2, [191, 173, 132], { rails: [0, 0.32, 0.66, 1], rusty: 0.55, strip: 0.05 });
    bleach(c, 0.35, 2.65, -1, 2.25, 0.3);
    c.scatter(14, 38, 0.5, (x, y, dice) => { if (y < 2.1 && x > 0.5 && x < 2.5) c.stroke(x, y, 0.05 + dice() * 0.2, 0.05 + dice() * 0.08, dice() * 3, [178, 158, 112], 0.4, { lift: -2.5, soft: 1 }); }); // Dents.
    c.over(area(1.494, 1.506, 0.04, 2.2), [50, 42, 32]);
    bolt(c, 1.5, 1.08);
    return c.light(false);
  },
  whole(c => { // 10 a tiled roof from below
    const ragged = c.clouds(160, 30, 30, 0.8), bark = c.clouds(161, 60, 8, 0.7), cloud = c.clouds(162, 5), wave = c.clouds(163, 5, 5, 0.4);
    c.over(1, uneven([66, 51, 41], [ragged, 0.4], [cloud, 0.3]), (x, y, i) => ragged[i] - pitch(y, Metres / 19) * 14);
    c.over((x, y, i) => line(pitch(y + (wave[i] - 0.5) * 0.03, 0.2), 0.028), uneven([92, 75, 58], [ragged, 0.5]), 2.5);
    const aside = (x, i) => pitch(x + (wave[i] - 0.5) * 0.025, 0.5) + (bark[i] - 0.5) * 0.008;
    c.over((x, y, i) => line(aside(x, i), 0.085), uneven([93, 77, 61], [bark, 0.5]), (x, y, i) => 3 + 4 * Math.sqrt(Math.max(0, 1 - (aside(x, i) / 0.045) ** 2)));
  }),
  seed => quarters(seed, // 11 tanks, raw concrete, rusty steel
    c => tank(c, [52, 53, 56], [96, 98, 99], [138, 127, 111], 0.22),
    c => tank(c, [205, 201, 190], [224, 221, 212], [150, 141, 122], 0.1),
    c => {
      concrete(c, 1, [169, 163, 153], 0);
      const ragged = c.clouds(46, 30, 30, 0.8), pit = c.clouds(48, 26, 26, 0.8);
      c.shade(x => 0.08 * hash(Math.floor(x / 0.3), 1, 9) + 0.25 * line(pitch(x, 0.3), 0.016)); // The boards of the formwork.
      c.over((x, y, i) => 0.5 * line(y - 1.4 + (ragged[i] - 0.5) * 0.02, 0.03), [138, 132, 122], 0.8);
      c.over((x, y, i) => 0.7 * smooth(0.98, 0.995, pit[i]), [120, 113, 104], -0.8);
    },
    c => {
      const ragged = c.clouds(46, 30, 20, 0.85), cloud = c.clouds(49, 5), grain = c.sand(48);
      c.over(1, (x, y, i) => scale(mix([92, 66, 53], [142, 104, 79], ragged[i] * 0.5 + cloud[i] * 0.5), 0.88 + grain[i] * 0.24), (x, y, i) => ragged[i]);
    }),
  seed => quarters(seed, // 12 whitewashed stone, trodden earth, dark stone, blue profile sheet
    c => {
      rubble(c, [[213, 207, 196], [207, 200, 189], [218, 213, 203]], [196, 188, 175], { courses: 7, columns: 5, round: 0.14, deep: 1.3 });
      flakes(c, () => 0.05, [142, 131, 116], { size: 14 });
      foot(c, 1.2, 0.4);
    },
    c => {
      plaster(c, [168, 146, 116], { tone: 0.08, speckle: 0.12, dust: 0.4, bumps: 1.6 });
      c.scatter(260, 38, 0.03, (x, y, dice) => c.stroke(x, y, dice() * 0.02, 0.012 + dice() * 0.02, dice() * 3, dice() < 0.5 ? [196, 178, 150] : [124, 106, 84], 0.7, { lift: 0.5 }));
      leaves(c, 700, 2);
    },
    c => {
      const ragged = c.clouds(46, 20, 20, 0.85), cloud = c.clouds(49, 4), grain = c.sand(48);
      c.over(1, uneven([94, 90, 87], [ragged, 0.2], [cloud, 0.16], [grain, 0.16]), (x, y, i) => ragged[i] * 3 + cloud[i] * 2);
    },
    c => profile(c, [86, 122, 158])),
  whole(c => { // 13 thin slab from above
    screed(c, [190, 184, 171], { marks: 0.07, dust: 0.2 });
    const run = c.clouds(126, 7, 7, 0.7), ragged = c.clouds(127, 40, 40, 0.8);
    c.over((x, y, i) => 0.4 * smooth(0.55, 1, run[i] * 0.7 + ragged[i] * 0.3), [122, 117, 107]);
  }),
  whole(c => { // 14 room at the top of the stairs
    cementWall(c, 2.3);
    hole(c, 1.12, 1.88, -1, 1.88);
    iron(c, frame(1.1, 1.9, -1, 1.9, 0.035), [122, 123, 120], -3);
    sheet(c, 1.14, 1.86, 0.03, 1.86, [150, 151, 148], { rails: [0, 0.5, 1], rusty: 0.4 });
    bolt(c, 1.3, 1.05);
  }, false),
  whole(c => { // 15 shop with a rolled-down shutter
    painted(c, [213, 202, 180], { below: [192, 183, 167], wet: 0.45 });
    c.over(x => line(Math.min(x, Metres - x) - 0.04, 0.02) * 0.7, [138, 126, 108], -0.6); // Where the painted wall of the shop ends.
    slab(c, 2.85, [201, 193, 175]);
    hole(c, 0.27, 2.73, -1, 2.28);
    const ragged = c.clouds(46, 30, 30, 0.8), dents = c.clouds(48, 4), run = c.clouds(49, 44, 3, 0.6), steel = (colour, amount = 0.1) => uneven(colour, [ragged, amount], [run, 0.14], [dents, 0.06]);
    c.over(area(0.29, 2.71, 0.02, 2.28), (x, y, i) => {
      const turn = (y / 0.075) * 2 * Math.PI; // Curled slats, each with a dark joint below.
      return scale(steel([140, 147, 152])(x, y, i), 0.9 + 0.12 * Math.sin(turn) - 0.28 * smooth(0.75, 1, Math.cos(turn)));
    }, (x, y, i) => -5 + dents[i] * 1.2);
    for (const x of [0.25, 2.7]) c.over(area(x, x + 0.05, -1, 2.3), steel([116, 121, 124]), -2);
    c.over(area(0.29, 2.71, 0.02, 0.12), steel([124, 130, 134]), -3);
    c.over(area(0.25, 2.75, 2.2, 2.3), steel([126, 131, 134]), -1);
    rust(c, 0.29, 2.71, 0.02, 2.2, 0.35);
    bleach(c, 0.25, 2.75, -1, 2.3, 0.25);
    for (const x of [0.8, 2.2]) bolt(c, x, 0.14);
  }, false),
];

// Every seed arranges the clouds and marks in another way. These were chosen because few spots catch the eye when a long wall or a roof repeats its cell.
const LookSeeds = [100, 2, 136, 104, 103, 111, 7, 131, 109, 128, 107, 106, 121, 115, 113, 102];
const ExtraSeeds = [123, 104, 107, 109, 118, 130, 52, 53, 54, LookSeeds[6], 56, 57, 58, 108, 60, 61];
const pictures = [];

function paintCell(column, row) {
  if (column > 5) return extras[row * 2 + column - 6](ExtraSeeds[row * 2 + column - 6]);

  const number = row * 2 + (column > 2 ? 1 : 0), variant = column % 3, look = looks[number], c = new Canvas(LookSeeds[number], variant);
  look.wall(c);
  if (variant === 1) look.window(c);
  if (variant === 2) look.door(c);
  return c.light(number > 3);
}

// The light of the rooms at night: 4 x 4 cells, one for the window of each look, and the part of its cell that each shows.
export const WindowLightSize = 512;
const LightCell = WindowLightSize / 4, LightFrom = 0.85, LightMetres = 1.3;
const lights = [];

/** Colour of one pixel of window_light.png. It is added to the wall, so black stays as it is. */
export function windowLight(px, py) {
  const number = Math.floor(py / LightCell) * 4 + Math.floor(px / LightCell);
  if (!lights[number]) {
    const c = new Canvas(LookSeeds[number], 1);
    looks[number].wall(c);
    looks[number].window(c);
    lights[number] = c.open;
  }

  const at = (column, row) => lights[number][clamp(row, 0, N - 1) * N + clamp(column, 0, N - 1)];
  const x = LightFrom + ((px % LightCell) + 0.5) / LightCell * LightMetres, y = LightFrom + LightMetres - ((py % LightCell) + 0.5) / LightCell * LightMetres;
  const column = x / Pixel - 0.5, row = (Metres - y) / Pixel - 0.5, i = Math.floor(column), j = Math.floor(row), u = column - i, v = row - j;
  const open = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  // Brightest near the bulb under the ceiling.
  return scale([255, 190, 108], open * (0.62 + 0.38 * smooth(1.3, 0, Math.hypot(x - 1.35, y - 2.05))));
}

/** Colour of one pixel, counted from the upper left corner. */
export function buildingAtlas(px, py) {
  const column = Math.floor(px / N), row = Math.floor(py / N);
  const picture = (pictures[row * 8 + column] ??= paintCell(column, row)), i = ((py % N) * N + (px % N)) * 3;
  return [picture[i], picture[i + 1], picture[i + 2]];
}
