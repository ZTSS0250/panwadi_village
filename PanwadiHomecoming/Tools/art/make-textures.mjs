// Draws every environment and UI texture used by the prototype, so none of them needs a licence.
//
//   node Tools/art/make-textures.mjs            draw all of them (takes a couple of minutes)
//   node Tools/art/make-textures.mjs highway    draw only files whose name contains "highway"
//
// Output: Assets/Textures/Environment/*.png and Assets/Textures/UI/*.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtlasSize, buildingAtlas, windowLight, WindowLightSize } from './building-atlas.mjs';
import { cells, clamp, cracks, fbm, hash, mix, noise, scale, smooth, writePng } from './paint.mjs';
import { templeAtlas, TempleAtlasSize } from './temple-atlas.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envDir = path.join(project, 'Assets/Textures/Environment');
const uiDir = path.join(project, 'Assets/Textures/UI');
const only = process.argv[2] ?? '';

/** Draws one picture, unless only others were asked for. */
function draw(file, width, height, shade) {
  if (!path.basename(file).includes(only)) return;
  writePng(file, width, height, shade);
  console.log(path.relative(project, file), `${width}x${height}`);
}

const N = 512;
const tile = (name, shade) => draw(path.join(envDir, name), N, N, (x, y) => shade(x / N, y / N, x, y));

// ---------------------------------------------------------------- surfaces painted in layers

// Dirt is the average colour of ground_dirt.png. Lanes and roads run out into it.
const Dirt = [169.5, 145.3, 116.5];
const Gravel = [[146, 136, 122], [124, 115, 103], [166, 154, 136], [184, 168, 144], [150, 126, 100], [98, 91, 83]];
const LeafLitter = [[150, 122, 80], [132, 104, 68], [172, 146, 98], [118, 94, 66], [158, 146, 106]];
const Scraps = [[186, 182, 170], [140, 152, 160], [168, 122, 104], [184, 168, 122]];
const wrap = (n, count) => ((n % count) + count) % count;
const pick = (list, random) => list[Math.floor(random() * list.length)];

/** Smooth noise with so many cells across and along. Repeats at the edges of u and v 0-1. */
function waves(columns, rows, seed) {
  const grid = Float32Array.from({ length: columns * rows }, (_, i) => hash(i % columns, Math.floor(i / columns), seed));
  return (u, v) => {
    const x = Math.floor(u * columns), y = Math.floor(v * rows), fx = smooth(0, 1, u * columns - x), fy = smooth(0, 1, v * rows - y);
    const left = wrap(x, columns), right = wrap(x + 1, columns), top = wrap(y, rows) * columns, bottom = wrap(y + 1, rows) * columns;
    const upper = grid[top + left] + (grid[top + right] - grid[top + left]) * fx, lower = grid[bottom + left] + (grid[bottom + right] - grid[bottom + left]) * fx;
    return upper + (lower - upper) * fy;
  };
}

/**
 * A piece of ground or wall. Every layer has a colour and a height in centimetres, and light and shadow come from the heights.
 * All other measures are metres, x to the right and y downwards. What leaves at one side comes in at the other.
 */
class Surface {
  /** size: pixels in each direction */
  constructor(across, along, seed, size = N) {
    Object.assign(this, { across, along, seed, size, stepX: across / size, stepY: along / size, pixel: (across + along) / size / 2 });
    this.colour = new Float32Array(size * size * 3);
    this.height = new Float32Array(size * size);
    this.grain = Float32Array.from({ length: size * size }, (_, i) => hash(i, 1, seed) - 0.5);
  }

  /** Irregular clouds about `metres` wide and `stretch` times as long. The values lie evenly between -0.5 and 0.5. */
  field(metres, salt, stretch = 1, octaves = 4) {
    const { size } = this, columns = Math.round(this.across / metres), rows = Math.max(1, Math.round(this.along / metres / stretch)), seed = this.seed * 1000 + salt * 10;
    const layers = Array.from({ length: octaves }, (_, o) => waves(columns << o, rows << o, seed + o)), bendX = waves(columns * 2, rows * 2, seed + 7), bendY = waves(columns * 2, rows * 2, seed + 8);
    return Float32Array.from({ length: size * size }, (_, i) => {
      const u = (i % size) / size, v = Math.floor(i / size) / size, bentU = u + ((bendX(u, v) - 0.5) * 0.6) / columns, bentV = v + ((bendY(u, v) - 0.5) * 0.6) / rows;
      let sum = 0, total = 0;
      for (let o = 0; o < octaves; o++) {
        sum += layers[o](bentU, bentV) / 2 ** o;
        total += 1 / 2 ** o;
      }
      return smooth(0.2, 0.8, sum / total) - 0.5;
    });
  }

  /** Calls touch(x, y, i) for every pixel. */
  each(touch) {
    const { size } = this;
    for (let i = 0; i < size * size; i++) touch(((i % size) + 0.5) * this.stepX, (Math.floor(i / size) + 0.5) * this.stepY, i);
  }

  /** Lays a colour where share(x, y, i) is above 0 and, if a height is given, brings the surface there. */
  over(share, colour, height) {
    this.each((x, y, i) => {
      const t = share(x, y, i);
      if (t <= 0) return;
      this.blend(i, typeof colour === 'function' ? colour(x, y, i) : colour, t);
      if (height) this.height[i] += (height(x, y, i) - this.height[i]) * t;
    });
  }

  /** Another surface covers this one wherever level(x, y, i), in centimetres, is above it. */
  bury(other, level, soft) {
    this.over((x, y, i) => smooth(-soft, soft, level(x, y, i) + other.height[i] * 0.4 - this.height[i]), (x, y, i) => other.at(i), (x, y, i) => level(x, y, i) * 0.4 + other.height[i]);
  }

  blend(i, colour, share) {
    for (let k = 0; k < 3; k++) this.colour[i * 3 + k] += (colour[k] - this.colour[i * 3 + k]) * share;
  }

  tone(i, factor) {
    for (let k = 0; k < 3; k++) this.colour[i * 3 + k] *= factor;
  }

  /** Calls touch(i, along, aside) for the pixels around a point: metres in the direction of the angle and to its side. */
  around(x, y, angle, reach, touch) {
    const { stepX, stepY, size } = this, cos = Math.cos(angle), sin = Math.sin(angle);
    for (let row = Math.floor((y - reach) / stepY); row * stepY <= y + reach; row++) {
      for (let column = Math.floor((x - reach) / stepX); column * stepX <= x + reach; column++) {
        const dx = (column + 0.5) * stepX - x, dy = (row + 0.5) * stepY - y;
        touch(wrap(row, size) * size + wrap(column, size), dx * cos + dy * sin, dy * cos - dx * sin);
      }
    }
  }

  /** Something that lies on the ground, `high` centimetres thick. inside(along, aside) is the distance to its edge. */
  put(x, y, angle, length, colour, high, inside, share = 1) {
    this.around(x, y, angle, length / 2 + this.pixel, (i, along, aside) => {
      const t = clamp(inside(along, aside) / this.pixel + 0.5, 0, 1) * share;
      if (t <= 0) return;
      this.blend(i, scale(colour, aside > 0 ? 0.92 : 1.04), t);
      this.height[i] += high * t;
    });
  }

  leaf(x, y, angle, length, width, colour) {
    this.put(x, y, angle, length, colour, 0.5, (along, aside) => (width / 2) * (1 - (along / (length / 2)) ** 2) - Math.abs(aside));
  }

  stone(x, y, angle, length, width, colour) {
    this.put(x, y, angle, length, colour, length * 36, (along, aside) => (1 - Math.hypot(along / length, aside / width) * (2 + 0.3 * Math.sin(3 * Math.atan2(aside, along) + length * 900))) * width * 0.5);
  }

  /** Straws are thinner than a pixel: they are drawn wider and fainter. */
  straw(x, y, angle, length, colour) {
    const wide = Math.max(0.005, this.pixel * 0.7);
    this.put(x, y, angle, length + wide, colour, 0.25, (along, aside) => wide / 2 - Math.hypot(Math.max(0, Math.abs(along) - length / 2), aside), 0.005 / wide);
  }

  /** Calls lay(x, y, random) for places about `spacing` metres apart, at each with the chance(x, y, i) of 0 to 1. */
  scatter(spacing, salt, chance, lay) {
    const { size } = this, random = dice(this.seed * 100 + salt), columns = Math.round(this.across / spacing), rows = Math.round(this.along / spacing);
    for (let n = 0; n < columns * rows; n++) {
      const u = ((n % columns) + random()) / columns, v = (Math.floor(n / columns) + random()) / rows, x = u * this.across, y = v * this.along;
      if (random() < chance(x, y, Math.floor(v * size) * size + Math.floor(u * size))) lay(x, y, random);
    }
  }

  gravel(spacing, salt, chance, shortest, longest) {
    this.scatter(spacing, salt, chance, (x, y, random) => {
      const long = shortest + (longest - shortest) * random() ** 2;
      this.stone(x, y, random() * Math.PI, long, long * (0.6 + 0.35 * random()), scale(pick(Gravel, random), 0.85 + 0.35 * random()));
    });
  }

  /** Straw, dry leaves, goat droppings and single stones. share(x) is 0 to 1. */
  strew(salt, share) {
    this.scatter(0.17, salt, x => share(x) * 0.3, (x, y, random) => this.straw(x, y, random() * Math.PI, 0.03 + 0.1 * random() ** 2, scale([214, 194, 152], 0.75 + 0.3 * random())));
    this.scatter(0.25, salt + 10, x => share(x) * 0.25, (x, y, random) => {
      const long = 0.03 + 0.04 * random();
      this.leaf(x, y, random() * Math.PI, long, long * (0.25 + 0.2 * random()), scale(pick(LeafLitter, random), 0.85 + 0.25 * random()));
    });
    this.scatter(0.8, salt + 20, x => share(x) * 0.4, (x, y, random) => {
      for (let n = 3 + 8 * random(); n > 0; n--) this.stone(x + (random() - 0.5) * 0.3, y + (random() - 0.5) * 0.3, random() * Math.PI, 0.011, 0.009, [74, 62, 48]);
    });
    this.gravel(0.12, salt + 30, x => share(x) * 0.35, 0.007, 0.03);
  }

  /** Presses a print into the ground: shape(along, aside) is 1 inside and 0 outside. */
  press(x, y, angle, depth, shape) {
    this.around(x, y, angle, 0.17, (i, along, aside) => {
      this.height[i] -= depth * shape(along, aside);
      this.tone(i, 1 - 0.15 * depth * shape(along, aside));
    });
  }

  /** The finished colours. Light falls from above and a little from the left, and what sticks out throws a short shadow. */
  light(relief) {
    const { height, size } = this, stepX = this.stepX * 100, stepY = this.stepY * 100, reach = Math.ceil(6 / stepY);
    for (let i = 0; i < size * size; i++) {
      const column = i % size, row = Math.floor(i / size), above = k => height[wrap(row - k, size) * size + column];
      const slope = ((height[i] - above(1)) / stepY + ((height[i] - height[row * size + wrap(column - 1, size)]) / stepX) * 0.35) * relief;
      let deep = 0;
      for (let k = 1; k <= reach; k++) deep = Math.max(deep, above(k) - height[i] - k * stepY * 0.8);
      this.tone(i, (slope > 0 ? 1.2 - 0.2 * Math.exp(-slope * 2.5) : 0.45 + 0.55 * Math.exp(slope * 1.2)) * (1 - 0.45 * relief * smooth(0, 1.2, deep)));
    }
    return this;
  }

  /** Averages of 2 * reach + 1 pixels in one direction. */
  blur(values, along, reach) {
    const { size } = this, out = new Float32Array(values.length), step = along ? size * 3 : 3, next = along ? 3 : size * 3;
    for (let line = 0; line < size; line++) {
      for (let k = 0; k < 3; k++) {
        const at = n => line * next + wrap(n, size) * step + k;
        let sum = 0;
        for (let n = -reach; n <= reach; n++) sum += values[at(n)];
        for (let n = 0; n < size; n++) {
          out[at(n)] = sum / (2 * reach + 1);
          sum += values[at(n + reach + 1)] - values[at(n - reach)];
        }
      }
    }
    return out;
  }

  /** Takes out clouds larger than so many metres, which would show from afar how the picture repeats. A strip keeps the differences from side to side. */
  even(metres, share, strip = false) {
    const wide = Math.round(metres / this.stepX / 2), high = Math.round(metres / this.stepY / 2);
    let clouds = this.colour;
    for (let pass = 0; pass < 2; pass++) clouds = this.blur(this.blur(clouds, false, wide), true, high);
    let level = this.blur(clouds, true, this.size / 2);
    if (!strip) level = this.blur(level, false, this.size / 2);
    for (let i = 0; i < clouds.length; i++) this.colour[i] *= 1 + (level[i] / clouds[i] - 1) * share;
    return this;
  }

  /** Changes all colours so that this is their average. */
  average(wanted) {
    const now = this.blur(this.blur(this.colour, true, this.size / 2), false, this.size / 2);
    this.colour = this.colour.map((value, i) => (value * wanted[i % 3]) / now[i]);
    return this;
  }

  at(i) {
    return this.colour.subarray(i * 3, i * 3 + 3);
  }
}

/** Draws a surface. It is painted only if the file is asked for. */
function layered(name, paint, size = N) {
  let surface;
  draw(path.join(envDir, name), size, size, (x, y) => (surface ??= paint()).at(y * size + x));
}

/** Bare ground with gravel, straw and leaves. Lanes and roads are made of it too, so that they fit into ground_dirt.png. */
function troddenEarth(across, along, seed, size) {
  const s = new Surface(across, along, seed, size), { grain } = s;
  const cloud = s.field(0.6, 1), middle = s.field(0.2, 2), small = s.field(0.07, 3), fine = s.field(0.025, 4, 1, 2), heap = s.field(0.4, 5);
  const stony = i => smooth(-1.1, 1, heap[i] + small[i] * 0.5);
  s.over(() => 1, (x, y, i) => {
    const tone = 1 + middle[i] * 0.06 + small[i] * 0.05 + fine[i] * 0.07 + grain[i] * 0.1;
    return scale(mix([193, 165, 132], [163, 135, 104], 0.4 + cloud[i] * 0.5 + middle[i] * 0.4), tone);
  }, (x, y, i) => middle[i] * 0.5 + small[i] * 0.25 + fine[i] * 0.12);
  // Between the stones the earth is darker.
  s.over((x, y, i) => 0.25 * stony(i), [142, 125, 103]);
  s.gravel(0.011, 1, (x, y, i) => 0.7 * stony(i), 0.005, 0.012);
  s.gravel(0.035, 2, (x, y, i) => 0.4 * stony(i), 0.012, 0.022);
  s.gravel(0.16, 3, (x, y, i) => 0.3 * stony(i), 0.02, 0.045);
  s.strew(4, () => 1);
  return s;
}

/** Prints in the ground: a cloven hoof, 10 cm long, and the sole of a foot, 26 cm long. */
const hoof = size => (along, aside) => smooth(1.3, 0.5, Math.hypot(along / 0.05, (Math.abs(aside) - 0.022 + along * 0.1) / 0.02) / size);
const sole = size => (along, aside) => smooth(1.15, 0.7, Math.hypot(along / 0.13, aside / (0.037 + 0.011 * Math.cos((along / 0.13 + 0.3) * 4))) / size);

// ---------------------------------------------------------------- ground (Malwa: black cotton soil, winter crops)

tile('ground_crop.png', (u, v, x, y) => {
  const wobble = (fbm(u, v, 8, 3) - 0.5) * 0.02;
  const row = Math.abs(((v + wobble) * 16) % 1 - 0.5) * 2;
  const cover = smooth(0.25, 0.75, row * 0.75 + fbm(u, v, 32, 7) * 0.6 - 0.15);
  const leaf = mix([74, 104, 42], [126, 150, 66], fbm(u, v, 64, 11, 3));
  return scale(mix([84, 70, 56], leaf, cover), 0.85 + hash(x, y, 5) * 0.25);
});

tile('ground_soil.png', (u, v, x, y) => {
  const wobble = (fbm(u, v, 6, 23) - 0.5) * 0.03;
  const furrow = Math.sin((v + wobble) * 20 * Math.PI * 2) * 0.5 + 0.5;
  const clods = fbm(u, v, 48, 29, 3);
  return scale(mix([64, 53, 45], [112, 95, 80], furrow * 0.45 + clods * 0.55), 0.88 + hash(x, y, 31) * 0.2);
});

// Trodden ground between the houses. Nothing in it stands out, or the repeats would show.
layered('ground_dirt.png', () => troddenEarth(6, 6, 211, 1024).light(1).even(0.7, 0.85).average(Dirt), 1024);

tile('ground_scrub.png', (u, v, x, y) => {
  // Even over the whole tile, so that the repeats do not show from far away.
  const dry = mix([142, 129, 86], [114, 118, 66], smooth(0.3, 0.7, fbm(u, v, 24, 53, 4)));
  return scale(mix(dry, [140, 119, 91], smooth(0.56, 0.72, fbm(u, v, 20, 59, 3)) * 0.8), 0.78 + noise(u, v, 128, 61) * 0.36 + hash(x, y, 67) * 0.1);
});

// ---------------------------------------------------------------- roads (u = across, v = along)

tile('road_highway.png', (u, v, x, y) => {
  // 7.5 m wide, 9 m per repeat: solid edge lines, 3 m centre dash with a 6 m gap.
  let c = scale([74, 74, 77], 0.86 + fbm(u, v, 24, 71, 4) * 0.2 + hash(x, y, 73) * 0.12);
  const track = Math.exp(-(((u * 4) % 2 - 0.5) ** 2) * 30) + Math.exp(-(((u * 4) % 2 - 1.5) ** 2) * 30);
  c = scale(c, 1 - track * 0.08);
  const metres = u * 7.5, wear = 0.72 + noise(u, v, 64, 79) * 0.28;
  const edge = Math.abs(metres - 0.35) < 0.07 || Math.abs(metres - 7.15) < 0.07;
  const dash = Math.abs(metres - 3.75) < 0.07 && v > 0.33 && v < 0.667;
  if (edge || dash) c = mix(c, [226, 224, 214], wear);
  return mix(c, [150, 130, 104], smooth(0.03, 0.0, Math.min(u, 1 - u) + (fbm(u, v, 16, 83) - 0.5) * 0.02));
});

layered('road_village.png', () => {
  // Old tar, 3.6 m wide, 6 m per repeat: bleached, mended, cracked, with holes, and buried under earth at the sides.
  const s = new Surface(3.6, 6, 181, 1024), earth = troddenEarth(3.6, 6, 182, 1024), { grain } = s;
  const cloud = s.field(0.7, 1), middle = s.field(0.2, 2), small = s.field(0.06, 3), fine = s.field(0.025, 4, 1, 2), decay = s.field(0.7, 5, 1, 2), film = s.field(0.8, 6, 2), old = s.field(0.6, 7), sway = s.field(1.5, 8, 1, 2);
  const side = x => Math.min(x, 3.6 - x), wheel = (x, i) => smooth(0.5, 0.1, Math.abs(Math.abs(x - 1.8 + sway[i] * 0.25) - 0.75));

  // Chips of stone in tar.
  s.over(() => 1, (x, y, i) => scale([136, 125, 110], 1 + grain[i] * 0.2), (x, y, i) => fine[i] * 0.1);
  s.scatter(0.009, 1, () => 1, (x, y, random) => {
    const long = 0.007 + 0.007 * random(), high = 0.12 * random();
    s.put(x, y, random() * Math.PI, long, scale(pick(Gravel, random), 0.95 + 0.3 * random()), high, (along, aside) => long * 0.42 - Math.hypot(along, aside * 1.3), 0.8);
  });
  s.each((x, y, i) => s.tone(i, 1 + (cloud[i] + middle[i] + small[i]) * 0.06));

  // Mended places, each from another year.
  for (const [middleX, middleY, wide, high, dark] of [[1.15, 0.9, 0.4, 0.6, 0.2], [2.5, 2.3, 0.34, 0.9, 0.1], [1.65, 3.9, 0.55, 0.38, 0.13], [2.7, 5.05, 0.32, 0.42, 0.17]]) {
    const edge = (x, y, i) => {
      const dx = Math.abs(x - middleX) - wide, dy = Math.abs(wrap(y - middleY + 3, 6) - 3) - high;
      return (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) + 0.05 + middle[i] * 0.08 + cloud[i] * 0.1 + small[i] * 0.03 + fine[i] * 0.01;
    };
    s.over((x, y, i) => dark * smooth(0.003, -0.003, edge(x, y, i)), (x, y, i) => scale([88, 81, 74], 1 + small[i] * 0.08 + fine[i] * 0.1 + grain[i] * 0.2), (x, y, i) => s.height[i] + 0.3);
  }

  // Long cracks, and nets of small ones where the wheels run. Dust has settled in some of them.
  s.over((x, y, i) => {
    const net = smooth(0.09, 0.03, cells(x / 3.6 + small[i] * 0.006, y / 6 + fine[i] * 0.004, 26, 197)) * smooth(0.1, 0.35, old[i] * 0.8 + (wheel(x, i) - 0.5) * 0.25);
    return Math.max(0.65 * cracks(x / 3.6, y / 6, 6, 193), 0.55 * net);
  }, (x, y, i) => mix([74, 66, 56], [160, 138, 110], smooth(-0.1, 0.4, film[i])), (x, y, i) => s.height[i] - 0.3);

  // Holes: at their edges the stones below the tar show, in the middle lies earth.
  const depth = i => decay[i] + middle[i] * 0.3 + small[i] * 0.12 + fine[i] * 0.05 - 0.53, rubble = new Surface(3.6, 6, 183, 1024);
  rubble.over(() => 1, (x, y, i) => scale([138, 118, 94], 1 + small[i] * 0.1 + grain[i] * 0.2));
  rubble.gravel(0.012, 1, () => 0.8, 0.006, 0.014);
  rubble.gravel(0.024, 2, () => 0.7, 0.014, 0.032);
  s.over((x, y, i) => smooth(-0.008, 0.008, depth(i)), (x, y, i) => rubble.at(i), (x, y, i) => rubble.height[i] - 0.9);
  s.bury(earth, (x, y, i) => (depth(i) > 0 ? depth(i) * 7 - 1.2 : -9), 0.3);

  // Dust lies between the chips, less of it where the wheels run. At the sides earth covers the tar.
  s.bury(earth, (x, y, i) => -0.38 + 0.4 * film[i] - 0.3 * wheel(x, i) + cloud[i] * 0.2 + middle[i] * 0.3 + small[i] * 0.25 + 1.6 * smooth(0.75, 0.1, side(x) + cloud[i] * 0.35), 0.7);
  s.strew(3, x => (side(x) > 0.05 ? 0.35 : 0));
  return s.light(1).even(0.9, 0.6, true);
}, 1024);

/** Lane of zigzag concrete pavers, 2.5 m wide, 4 m per repeat, with an open drain on the right. The outer 15 cm on both sides are earth. */
function pavedLane() {
  const s = new Surface(2.5, 4, 151), earth = troddenEarth(2.5, 4, 152), { grain } = s;
  const cloud = s.field(0.5, 1), middle = s.field(0.16, 2), small = s.field(0.05, 3), fine = s.field(0.02, 4, 1, 2), sway = s.field(0.9, 5), swell = s.field(0.7, 6), drag = s.field(0.1, 7, 4), filled = s.field(0.25, 8);

  // 20 x 12.5 cm each. The middle of each long side is drawn in, so that every joint is a zigzag.
  const long = 0.2, deep = 0.125, solid = new Float32Array(N * N), own = new Float32Array(N * N), tilt = new Float32Array(N * N);
  s.each((x, y, i) => {
    x += sway[i] * 0.03 + small[i] * 0.004;
    y += swell[i] * 0.05 + small[i] * 0.004;
    const joint = Math.round(y / deep), zigzag = 0.0055 * (1 - 2 * smooth(0.3, 0.65, Math.abs(wrap(x / long - wrap(joint, 2) / 2, 1) - 0.5) * 2)), below = y - joint * deep - zigzag;
    const row = below < 0 ? joint - 1 : joint, number = wrap(row, 32), at = x / long - wrap(row, 2) / 2 + (hash(number, 1, 153) - 0.5) * 0.1, column = Math.floor(at);
    const ex = Math.min(at - column, column + 1 - at) * long, ey = Math.abs(below), round = 0.014, edge = ex < round && ey < round ? round - Math.hypot(round - ex, round - ey) : Math.min(ex, ey);
    own[i] = hash(column, number, 155);
    solid[i] = smooth(0, 0.008, edge - 0.003 - middle[i] * 0.004 - 0.012 * smooth(0.3, 0.5, small[i]) * smooth(0.6, 0.9, own[i]));
    tilt[i] = (at - column - 0.5) * (hash(column, number, 156) - 0.5) + (y / deep - row - 0.5) * (hash(column, number, 157) - 0.5);
  });
  // Most joints are full of dust, some are open and dark.
  const open = i => smooth(-0.35, 0.45, (filled[i] + small[i]) * 0.7);
  s.over(() => 1, (x, y, i) => {
    const paver = scale(mix([186, 172, 148], [172, 160, 142], (own[i] * 7.7) % 1), 1 + (own[i] - 0.5) * 0.1 + middle[i] * 0.06 + small[i] * 0.05 + fine[i] * 0.06 + grain[i] * 0.1);
    return mix(mix([160, 134, 102], [106, 85, 62], open(i)), paver, solid[i]);
  }, (x, y, i) => (own[i] - 0.5) * 0.3 + tilt[i] * 0.6 + small[i] * 0.05 + fine[i] * 0.06 - (1 - solid[i]) * (0.1 + 0.6 * open(i)));

  // Dust on the pavers, and earth over them at the sides and in low places.
  s.over((x, y, i) => solid[i] * clamp(0.4 + (cloud[i] + drag[i] + middle[i]) * 0.3, 0, 0.9), (x, y, i) => scale([190, 165, 128], 1 + small[i] * 0.05 + fine[i] * 0.07 + grain[i] * 0.1));
  s.bury(earth, (x, y, i) => -0.5 + cloud[i] * 0.8 + middle[i] * 0.7 + small[i] * 0.3 + 2 * smooth(0.45, 0.02, x + cloud[i] * 0.4) + 2 * smooth(1.78, 1.98, x + middle[i] * 0.2 + cloud[i] * 0.1), 0.35);

  // The drain is dug into the earth. From the lane only its outer bank can be seen, the near one lies in its own shadow.
  const bend = s.field(0.8, 9, 1, 1), nick = s.field(0.3, 10, 1, 2), trash = s.field(0.3, 11), ripple = s.field(0.03, 12, 0.5);
  const near = (x, i) => x - 2.03 + bend[i] * 0.024 + nick[i] * 0.01, far = (x, i) => 2.29 + nick[i] * 0.05 + middle[i] * 0.03 + small[i] * 0.02 - x;
  s.over((x, y, i) => (near(x, i) < 0.02 ? 0.4 * smooth(-0.08, 0, near(x, i) + middle[i] * 0.05 + small[i] * 0.04) : 0), (x, y, i) => scale([112, 92, 70], 1 + grain[i] * 0.15));
  s.over((x, y, i) => Math.min(smooth(0, 0.006, near(x, i)), smooth(-0.02, 0.04, far(x, i))), (x, y, i) => {
    const across = near(x, i), silt = smooth(-0.2, 0.5, trash[i] * 0.6 + Math.abs(across - 0.075) * 4 - 0.15 + small[i] * 0.4), glint = 0.5 * smooth(0.26, 0.44, ripple[i]) * smooth(0.07, 0.03, Math.abs(across - 0.08));
    const bed = mix(mix([50, 45, 37], [90, 77, 58], silt), [150, 148, 138], glint * (1 - silt)), bank = mix([78, 65, 48], [158, 134, 105], smooth(0.11, 0, far(x, i)));
    return scale(mix(bed, bank, smooth(0.13, 0.1, far(x, i))), (0.4 + 0.6 * smooth(0.004, 0.04, across)) * (1 + (fine[i] + small[i]) * 0.2 + grain[i] * 0.15));
  }, (x, y, i) => -4 + 4.6 * smooth(0.13, -0.02, far(x, i)) + fine[i] * 0.3 + small[i] * 0.5);
  // Clods that were scraped out of it, and what has fallen in.
  s.scatter(0.04, 4, (x, y, i) => (Math.abs(far(x, i) + 0.02) < 0.08 ? 0.6 * smooth(0.05, 0.4, trash[i] + small[i] * 0.3) : 0), (x, y, random) => {
    const long = 0.012 + 0.035 * random() ** 2;
    s.stone(x, y, random() * Math.PI, long, long * 0.75, scale([136, 117, 93], 0.85 + 0.3 * random()));
  });
  s.scatter(0.09, 1, x => (x > 2.06 && x < 2.18 ? 0.5 : 0), (x, y, random) => {
    const long = 0.02 + 0.04 * random();
    s.leaf(x, y, random() * Math.PI, long, long * 0.5, scale(pick(random() < 0.25 ? Scraps : LeafLitter, random), 0.5 + 0.3 * random()));
  });

  const lane = x => (x > 0.1 && x < 2 ? 1 : 0);
  // Dung and other stains, trodden flat.
  s.scatter(0.45, 2, x => lane(x) * 0.35, (x, y, random) => {
    const wide = 0.03 + 0.06 * random() ** 2, dark = 0.25 + 0.3 * random();
    s.around(x, y, random() * Math.PI, wide * 2, (i, along, aside) => s.blend(i, scale([116, 93, 66], 1 + grain[i] * 0.3), dark * smooth(1.2, 0.5, Math.hypot(along * 0.7, aside) / wide + small[i] * 1.2 + fine[i])));
  });
  s.strew(3, lane);
  return s.light(1).even(0.8, 0.5, true);
}

/** Lane of trodden earth, 2.5 m wide, 4 m per repeat. */
function earthLane() {
  const s = troddenEarth(2.5, 4, 171), { grain } = s;
  const cloud = s.field(0.5, 11), middle = s.field(0.16, 12), small = s.field(0.05, 13), fine = s.field(0.02, 14, 1, 2), sway = s.field(1, 15), drag = s.field(0.06, 16, 5);

  // Feet and wheels have pressed the gravel in or pushed it aside. What is left is smooth, pale and dusty.
  const track = (x, i) => smooth(0.38, 0.05, Math.abs(Math.abs(x - 1.25 + sway[i] * 0.3) - 0.55)), inside = (x, i) => smooth(0.15, 0.75, Math.min(x, 2.5 - x) + cloud[i] * 0.4 + middle[i] * 0.2);
  const worn = (x, i) => inside(x, i) * smooth(-0.3, 0.3, track(x, i) * 0.7 - 0.2 + cloud[i] * 0.6 + middle[i] * 0.5 + small[i] * 0.5 + fine[i] * 0.2);
  const thick = (x, i) => worn(x, i) * smooth(-0.2, 0.3, middle[i] * 0.5 + cloud[i] * 0.6);
  s.over((x, y, i) => 0.92 * worn(x, i), (x, y, i) => scale(mix([174, 149, 119], [192, 169, 138], 0.35 + (cloud[i] + track(x, i)) * 0.4), 1 + middle[i] * 0.06 + drag[i] * 0.08 + small[i] * 0.06 + fine[i] * 0.09 + grain[i] * 0.13),
    (x, y, i) => middle[i] * 0.4 + small[i] * 0.25 + fine[i] * (0.25 - 0.1 * thick(x, i)) - 0.6 * track(x, i));
  s.gravel(0.014, 9, (x, y, i) => 0.35 * (worn(x, i) - thick(x, i)), 0.005, 0.012);

  // Where the dust is thick, a tractor and a motorbike have left their prints.
  s.each((x, y, i) => {
    for (const side of [-1, 1]) {
      const off = x - 1.25 - side * 0.55 + 0.03 * Math.sin(Math.PI * (y + side * 0.6)), lug = wrap(y / 0.2 + Math.abs(off) * 4 + (off > 0 ? 0.5 : 0), 1);
      s.height[i] -= 0.35 * thick(x, i) * smooth(0.16, 0.12, Math.abs(off)) * smooth(0.02, 0.04, Math.abs(off)) * smooth(0, 0.16, lug) * smooth(0.5, 0.34, lug);
    }
    const off = x - 1.02 + 0.16 * Math.sin((Math.PI / 2) * (y + 2.2)) + 0.05 * Math.sin(Math.PI * (y + 0.4)), tread = wrap(y / 0.04 + Math.abs(off) * 14, 1);
    s.height[i] -= thick(x, i) * smooth(0.045, 0.034, Math.abs(off)) * (0.15 + 0.25 * smooth(0.4, 0.55, tread) * smooth(1, 0.85, tread));
  });
  const ahead = (random, lean) => (random() < 0.5 ? 0.5 : 1.5) * Math.PI + (random() - 0.5) * lean;
  s.scatter(0.28, 6, (x, y, i) => thick(x, i), (x, y, random) => s.press(x, y, ahead(random, 1.2), 0.15 + 0.35 * random(), hoof(0.75 + 0.35 * random())));
  s.scatter(0.5, 7, (x, y, i) => thick(x, i), (x, y, random) => s.press(x, y, ahead(random, 0.7), 0.2 + 0.2 * random(), sole(0.85 + 0.2 * random())));
  s.strew(8, x => (x > 0.05 && x < 2.45 ? 0.8 : 0));
  return s.light(1).even(0.8, 0.6, true);
}

const strips = [];
draw(path.join(envDir, 'road_lane.png'), N * 2, N, (x, y) => {
  // Two lanes side by side. The outermost columns repeat their neighbour, so that the lanes do not mix.
  const strip = (strips[x < N ? 0 : 1] ??= x < N ? pavedLane() : earthLane());
  return strip.at(y * N + clamp(x % N, 2, N - 3));
});

tile('rail_ballast.png', (u, v, x, y) => {
  // 3.4 m wide, 4.8 m per repeat: eight 2.6 m concrete sleepers.
  const stone = scale(mix([92, 84, 78], [148, 138, 128], noise(u, v, 80, 107)), 0.75 + noise(u, v, 128, 109) * 0.4);
  const along = Math.abs(((v * 8) % 1) - 0.5) * 0.6, across = Math.abs(u - 0.5) * 3.4;
  const sleeper = smooth(0.14, 0.12, along) * smooth(1.32, 1.28, across);
  return mix(stone, scale([172, 166, 156], 0.86 + fbm(u, v, 32, 113) * 0.2), sleeper);
});

// ---------------------------------------------------------------- concrete of bridges, poles and the bus shelter

layered('concrete.png', () => {
  // 3 m per repeat. Poles only show the leftmost 20 cm and slabs the lowest, so nothing special lies there.
  const s = new Surface(3, 3, 201), { grain } = s;
  const cloud = s.field(0.6, 1), middle = s.field(0.2, 2), small = s.field(0.06, 3), fine = s.field(0.02, 4, 1, 2), worn = s.field(0.35, 5), dirty = s.field(0.1, 6, 8), limy = s.field(0.12, 7, 6), wet = s.field(0.8, 8, 1, 2);
  const skin = i => smooth(-0.05, 0.05, 0.4 - worn[i] - middle[i] * 0.3 - small[i] * 0.35 - fine[i] * 0.2);

  // The smooth skin has come off in places and shows the sand and grit below it.
  s.over(() => 1, (x, y, i) => scale([168, 158, 144], 1 + (middle[i] + small[i]) * 0.08 + grain[i] * 0.16), (x, y, i) => small[i] * 0.2 + (fine[i] + grain[i]) * 0.1);
  s.scatter(0.016, 1, () => 0.5, (x, y, random) => {
    const long = 0.005 + 0.009 * random() ** 2;
    s.put(x, y, random() * Math.PI, long, scale(pick(Gravel, random), 0.95 + 0.25 * random()), 0.08, (along, aside) => long * 0.4 - Math.hypot(along, aside * 1.3), 0.6);
  });
  s.over((x, y, i) => skin(i) * 0.85, (x, y, i) => scale(mix([164, 154, 140], [188, 181, 169], 0.5 + (cloud[i] + middle[i]) * 0.5 + small[i] * 0.2), 1 + (small[i] + fine[i]) * 0.05 + grain[i] * 0.09), (x, y, i) => 0.1 + middle[i] * 0.3 + small[i] * 0.1 + fine[i] * 0.06);

  // Thin seams between the plates of the mould, 1 m wide and 60 cm high, and holes left by bubbles.
  s.over((x, y, i) => {
    const at = y + middle[i] * 0.012, row = Math.floor(at / 0.6), down = at - row * 0.6, along = wrap(x + small[i] * 0.006 + hash(wrap(row, 5), 1, 203), 1);
    return 0.35 * smooth(0.008, 0.002, Math.min(down, 0.6 - down, along, 1 - along)) * smooth(-0.2, 0.2, middle[i] + cloud[i]) * skin(i);
  }, [124, 116, 103], (x, y, i) => s.height[i] - 0.2);
  s.scatter(0.045, 2, (x, y, i) => 0.3 + 0.5 * middle[i], (x, y, random) => {
    const wide = 0.003 + 0.008 * random() ** 3;
    s.put(x, y, 0, wide, [116, 107, 95], -0.3, (along, aside) => wide / 2 - Math.hypot(along, aside));
  });

  // Rain has washed dirt down in some places and lime in others.
  s.over((x, y, i) => 0.24 * smooth(0, 0.6, dirty[i] * 0.8 + small[i] * 0.2 + wet[i] * 0.3), (x, y, i) => scale([130, 120, 104], 1 + grain[i] * 0.1));
  s.over((x, y, i) => 0.25 * smooth(0.1, 0.6, limy[i] * 0.8 + small[i] * 0.2 - wet[i] * 0.3), [208, 202, 190]);
  return s.light(0.8).even(0.6, 0.8).average([172, 164, 152]);
});

// ---------------------------------------------------------------- walls, doors and roofs

draw(path.join(envDir, 'building_atlas.png'), AtlasSize, AtlasSize, buildingAtlas);
draw(path.join(envDir, 'window_light.png'), WindowLightSize, WindowLightSize, windowLight);
draw(path.join(envDir, 'temple_atlas.png'), TempleAtlasSize, TempleAtlasSize, (x, y) => templeAtlas().shade(x, y));
if ('temple_atlas.json'.includes(only)) fs.writeFileSync(path.join(envDir, 'temple_atlas.json'), `{"parts":[\n${templeAtlas().list.map(part => JSON.stringify(part)).join(',\n')}\n]}\n`);

// ---------------------------------------------------------------- trees: a branch, bark, and pictures of three whole trees (layout: see TreeMesh.cs)

const LeafColour = [70, 92, 42];

/** A picture with holes. Drawn from back to front. */
class Painting {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.pixels = new Float32Array(width * height * 4);
    // The colour behind the holes shows up at the edges of the leaves.
    for (let i = 0; i < this.pixels.length; i += 4) this.pixels.set(LeafColour, i);
  }

  /** An oval that is pointed at both ends for leaves. All sizes in pixels, y counts downwards. */
  leaf(x, y, length, width, angle, colour, pointed = true) {
    const cos = Math.cos(angle), sin = Math.sin(angle), reach = Math.ceil(length / 2 + 1);
    for (let py = Math.max(0, Math.floor(y - reach)); py <= Math.min(this.height - 1, y + reach); py++) {
      for (let px = Math.max(0, Math.floor(x - reach)); px <= Math.min(this.width - 1, x + reach); px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y, along = (dx * cos + dy * sin) / (length / 2), across = Math.abs(dy * cos - dx * sin);
        if (Math.abs(along) >= 1) continue;
        const half = (width / 2) * (pointed ? 1 - along * along : Math.sqrt(1 - along * along));
        // The lower half of a leaf is a little darker, which draws its middle line.
        this.blend(px, py, scale(colour, dy * cos - dx * sin > 0 ? 0.9 : 1.06), clamp(half - across + 0.5, 0, 1));
      }
    }
  }

  /** A branch from one point to another, with streaks of bark. */
  limb(ax, ay, bx, by, startWidth, endWidth, random) {
    const length = Math.hypot(bx - ax, by - ay), angle = Math.atan2(by - ay, bx - ax), cos = Math.cos(angle), sin = Math.sin(angle), bark = [84, 69, 54];
    for (let i = 0; i <= length; i++) {
      const width = startWidth + ((endWidth - startWidth) * i) / length;
      this.leaf(ax + cos * i, ay + sin * i, width + 1, width + 1, 0, bark, false);
    }

    for (let i = 0; i < length * startWidth * 0.06; i++) {
      const along = random() * length, aside = (random() - 0.5) * 0.8 * (startWidth + ((endWidth - startWidth) * along) / length);
      this.leaf(ax + cos * along - sin * aside, ay + sin * along + cos * aside, 10 + random() * 16, 1.5 + random() * 1.5, angle, scale(bark, 0.6 + random() * 0.75));
    }
  }

  blend(x, y, colour, cover) {
    if (!cover) return;
    const i = (y * this.width + x) * 4, p = this.pixels;
    const share = p[i + 3] ? cover : 1;
    for (let k = 0; k < 3; k++) p[i + k] += (colour[k] - p[i + k]) * share;
    p[i + 3] = Math.max(p[i + 3], cover * 255);
  }

  at(x, y) {
    const i = (y * this.width + x) * 4;
    return this.pixels.subarray(i, i + 4);
  }
}

/** Numbers between 0 and 1, always in the same order. */
function dice(seed) {
  let i = 0;
  return () => hash(i++, 7, seed);
}

/** light 0 to 1: from the dark inside of a crown to a leaf in the sun */
const leafColour = (light, random) => scale(mix(mix([30, 45, 22], [84, 108, 46], light), [122, 128, 58], random() ** 4), 0.8 + random() * 0.4);

/** The end of a branch with feathered leaves: no holes in the middle, ragged at the edge. */
function paintBranch(size) {
  const art = new Painting(size, size), random = dice(293), half = size / 2, spacing = 4;
  for (let i = 0; i < 4000; i++) {
    const angle = random() * 2 * Math.PI, far = half * 0.5 * Math.sqrt(random()), length = 10 + random() * 6;
    art.leaf(half + Math.cos(angle) * far, half + Math.sin(angle) * far, length, length * 0.4, random() * Math.PI, leafColour(0.25 * random(), random));
  }

  for (let layer = 0; layer < 5; layer++) {
    const light = 0.1 + layer * 0.2;
    for (let twig = 0; twig < 60 - layer * 3; twig++) {
      const angle = (twig + random()) * 2.39996, start = half * 0.6 * Math.sqrt(random()), length = half * (0.22 + 0.3 * random());
      let x = half + Math.cos(angle) * start, y = half + Math.sin(angle) * start, turn = angle + (random() - 0.5) * 1.8;
      for (let step = 0; step < length; step += spacing) {
        const nextX = x + Math.cos(turn) * spacing, nextY = y + Math.sin(turn) * spacing;
        if (Math.hypot(nextX - half, nextY - half) > half * 0.92) break;
        art.leaf((x + nextX) / 2, (y + nextY) / 2, spacing * 1.5, 1.6, turn, scale([92, 80, 48], 0.6 + light * 0.5));
        [x, y] = [nextX, nextY];
        turn += (random() - 0.5) * 0.4;
        for (const side of [-1, 1]) {
          const leaf = 8 + random() * 5, lean = turn + side * (0.75 + random() * 0.5);
          art.leaf(x + Math.cos(lean) * leaf * 0.5, y + Math.sin(lean) * leaf * 0.5, leaf, leaf * 0.38, lean, leafColour(light * (0.7 + random() * 0.3), random));
        }
      }
    }
  }
  return art;
}

/** A whole tree, seen from the side. Measures are shares of the crown radius, as in TreeMesh.cs. */
function paintTree(size, { height, crownBottom, clumps, leaves, seed }) {
  const art = new Painting(size, size), random = dice(seed), across = size / 2.08, upwards = size / height;
  const px = x => size / 2 + x * across, py = y => size - y * upwards;
  const bottom = height * crownBottom, middle = (height + bottom) / 2, half = (height - bottom) / 2;
  art.limb(px(0), py(-0.05), px(0.04), py(middle), 0.13 * across, 0.05 * across, random);
  for (let i = 0; i < 7 && crownBottom > 0.1; i++) {
    const side = i % 2 ? 1 : -1;
    art.limb(px(0.01), py(bottom * (0.7 + i * 0.08)), px(side * (0.35 + 0.35 * random())), py(middle + half * (random() * 0.9 - 0.5)), 0.055 * across, 0.015 * across, random);
  }

  // The crown is a heap of round clumps of different sizes. Leaves sit on their surface.
  const heap = Array.from({ length: clumps }, (_, i) => {
    const up = 1 - (2 * (i + 0.5)) / clumps, around = i * 2.39996 + random(), flat = Math.sqrt(1 - up * up), radius = 0.2 + 0.2 * random(), out = (1 - radius) * (0.72 + 0.28 * random());
    return { x: Math.cos(around) * flat * out, y: middle + up * (half - radius * 0.85) * (0.85 + 0.15 * random()), z: Math.sin(around) * flat * out, radius };
  });
  const area = heap.reduce((sum, { radius }) => sum + radius * radius, 0), list = [];
  for (const clump of heap) {
    for (let i = 0; i < (leaves * clump.radius * clump.radius) / area; i++) {
      const up = 2 * random() - 1, around = random() * 2 * Math.PI, flat = Math.sqrt(1 - up * up), far = clump.radius * (0.7 + 0.34 * random() * random() + 0.1 * random());
      list.push({ x: clump.x + Math.cos(around) * flat * far, y: clump.y + up * far * 0.9, z: clump.z + Math.sin(around) * flat * far, up });
    }
  }

  for (const { x, y, z, up } of list.sort((a, b) => a.z - b.z)) {
    if (Math.abs(x) > 1.02 || y > height * 0.995 || y < bottom * 0.85) continue;
    // Light from above; dark between the clumps and under the crown.
    const depth = clamp((z + 1) / 2, 0, 1), light = clamp(0.36 + up * 0.42 + ((y - middle) / half) * 0.16 + (depth - 0.75) * 0.5, 0, 1);
    const length = 0.028 + 0.02 * random(), angle = random() * Math.PI, dx = across * Math.cos(angle), dy = upwards * Math.sin(angle);
    art.leaf(px(x), py(y), length * Math.hypot(dx, dy), length * 0.45 * across, Math.atan2(dy, dx), leafColour(light, random));
  }
  return art;
}

if ('foliage.png'.includes(only)) {
  const branch = paintBranch(512);
  const broad = paintTree(512, { height: 1.4, crownBottom: 0.33, clumps: 34, leaves: 30000, seed: 307 });
  const tall = paintTree(512, { height: 2.1, crownBottom: 0.3, clumps: 40, leaves: 32000, seed: 311 });
  const bush = paintTree(256, { height: 1.05, crownBottom: 0.04, clumps: 26, leaves: 16000, seed: 313 });
  draw(path.join(envDir, 'foliage.png'), 1024, 1024, (x, y) => {
    if (y < 512) return x < 512 ? branch.at(x, y) : broad.at(x - 512, y);
    if (x < 512) return tall.at(x, y - 512);
    if (y < 768) return x < 768 ? bush.at(x - 512, y - 512) : [...LeafColour, 0];
    const u = (x - 512) / 512, v = (y - 768) / 256;
    const furrow = smooth(0.25, 0.7, fbm(u, v * 0.2, 40, 317, 3));
    return scale(mix([58, 47, 38], [126, 107, 87], furrow), 0.85 + hash(x, y, 269) * 0.25);
  });
}

// ---------------------------------------------------------------- clouds

if ('clouds.png'.includes(only)) {
  // Heaps with frayed edges. The brightness of a dot is its rank, so "brighter than 0.7" covers three tenths of the sky.
  const size = N, heap = Float32Array.from({ length: size * size }, (_, i) => {
    const u = (i % size) / size, v = Math.floor(i / size) / size;
    const bentU = u + (fbm(u, v, 5, 811, 3) - 0.5) * 0.12, bentV = v + (fbm(u, v, 5, 823, 3) - 0.5) * 0.12;
    const round = fbm(bentU, bentV, 4, 829, 3), puffs = 1 - Math.abs(fbm(bentU, bentV, 11, 839, 4) * 2 - 1);
    return round * 0.72 + puffs * 0.16 + fbm(u, v, 24, 853, 4) * 0.16;
  });
  const rank = new Float32Array(size * size);
  Uint32Array.from(heap.keys()).sort((a, b) => heap[a] - heap[b]).forEach((i, place) => { rank[i] = place / (size * size); });
  draw(path.join(envDir, 'clouds.png'), size, size, (x, y) => Array(3).fill(rank[y * size + x] * 255));
}

// ---------------------------------------------------------------- bus stop sign (single-stroke letters)

const letters = {
  P: [[0, 0, 0, 1, 0.55, 1, 0.7, 0.87, 0.7, 0.62, 0.55, 0.48, 0, 0.48]],
  A: [[0, 0, 0.36, 1, 0.72, 0], [0.13, 0.34, 0.59, 0.34]],
  N: [[0, 0, 0, 1, 0.7, 0, 0.7, 1]],
  W: [[0, 1, 0.22, 0, 0.46, 0.75, 0.7, 0, 0.92, 1]],
  D: [[0, 0, 0, 1, 0.42, 1, 0.7, 0.74, 0.7, 0.26, 0.42, 0, 0, 0]],
  I: [[0, 0, 0, 1]],
  B: [[0, 0, 0, 1, 0.5, 1, 0.65, 0.87, 0.65, 0.65, 0.5, 0.52, 0, 0.52], [0.5, 0.52, 0.7, 0.38, 0.7, 0.14, 0.54, 0, 0, 0]],
  U: [[0, 1, 0, 0.22, 0.18, 0, 0.52, 0, 0.7, 0.22, 0.7, 1]],
  S: [[0.7, 0.84, 0.54, 1, 0.16, 1, 0, 0.84, 0, 0.66, 0.16, 0.53, 0.54, 0.47, 0.7, 0.34, 0.7, 0.16, 0.54, 0, 0.16, 0, 0, 0.16]],
  T: [[0.36, 0, 0.36, 1], [0, 1, 0.72, 1]],
  O: [[0.2, 0, 0, 0.22, 0, 0.78, 0.2, 1, 0.5, 1, 0.7, 0.78, 0.7, 0.22, 0.5, 0, 0.2, 0]],
};
const letterWidth = ch => (ch === ' ' ? 0.45 : Math.max(...letters[ch].flatMap(s => s.filter((_, i) => i % 2 === 0))));

function textSegments(text, centreX, baseline, height) {
  const gap = 0.3;
  const total = [...text].reduce((w, ch) => w + letterWidth(ch) + gap, -gap) * height;
  const segments = [];
  let x = centreX - total / 2;
  for (const ch of text) {
    for (const s of letters[ch] ?? []) {
      for (let i = 2; i < s.length; i += 2) {
        segments.push([x + s[i - 2] * height, baseline - s[i - 1] * height, x + s[i] * height, baseline - s[i + 1] * height]);
      }
    }
    x += (letterWidth(ch) + gap) * height;
  }
  return segments;
}

function segmentDistance(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? clamp(((px - ax) * dx + (py - ay) * dy) / length, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
const nearest = (px, py, segments) => segments.reduce((d, s) => Math.min(d, segmentDistance(px, py, s)), Infinity);

const title = textSegments('PANWADI', 512, 128, 92), subtitle = textSegments('BUS STOP', 512, 216, 48);
draw(path.join(envDir, 'sign_bus_stop.png'), 1024, 256, (x, y) => {
  const border = Math.min(x, y, 1023 - x, 255 - y);
  let c = border > 6 && border < 12 ? [240, 240, 235] : [24, 74, 132];
  const ink = Math.max(clamp(8.5 - nearest(x, y, title), 0, 1), clamp(5 - nearest(x, y, subtitle), 0, 1));
  c = mix(c, [246, 246, 240], ink);
  return scale(c, 0.94 + fbm(x / 1024, y / 256, 12, 281) * 0.1);
});

// ---------------------------------------------------------------- UI shapes: white on transparent, tinted in Unity

const icon = (name, size, distance) =>
  draw(path.join(uiDir, name), size, size, (x, y) => [255, 255, 255, clamp(0.5 - distance(x + 0.5, y + 0.5), 0, 1) * 255]);

icon('ui_circle.png', 256, (x, y) => Math.hypot(x - 128, y - 128) - 126);
icon('ui_ring.png', 256, (x, y) => Math.abs(Math.hypot(x - 128, y - 128) - 121) - 4.5);
icon('ui_pause.png', 128, (x, y) => Math.min(
  Math.max(Math.abs(x - 46) - 9, Math.abs(y - 64) - 32), Math.max(Math.abs(x - 82) - 9, Math.abs(y - 64) - 32)));
icon('ui_jump.png', 128, (x, y) => nearest(x, y, [[30, 66, 64, 32], [64, 32, 98, 66], [30, 98, 64, 64], [64, 64, 98, 98]]) - 7);
const runner = [
  [70, 44, 56, 74], [70, 46, 88, 60], [88, 60, 102, 52], [68, 46, 48, 50], [48, 50, 38, 66],   // body and arms
  [56, 74, 76, 86], [76, 86, 70, 110], [55, 74, 46, 94], [46, 94, 24, 96],                     // legs
];
icon('ui_run.png', 128, (x, y) => Math.min(nearest(x, y, runner) - 6.5, Math.hypot(x - 79, y - 25) - 12));
