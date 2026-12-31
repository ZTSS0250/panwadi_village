// Everything the small temples are made of, in one picture: temple_atlas.png. temple_atlas.json says where each part lies.
// Painted cement in three colour schemes A, B and C, floor tiles, brass, cloth, and the inside of the shrine.
//
// Each part is painted in layers like the houses in building-atlas.mjs: a colour and a height, and the light comes from the heights.
import { clamp, fbm, hash, mix, scale, smooth } from './paint.mjs';

export const TempleAtlasSize = 1024;
const PixelsPerMetre = 128, Pixel = 1 / PixelsPerMetre;
// Pixels around each part that repeat its edge, so that the next part does not shine through from afar.
const Margin = 4;

const Dust = [190, 172, 144], Soot = [70, 64, 58], White = [240, 234, 220], Gold = [226, 170, 58], Saffron = [234, 116, 26], Maroon = [126, 30, 26];
// Walls, the two colours of the bands, the tower, and the lines that are picked out on it.
const Schemes = {
  A: { wall: [243, 232, 205], band: [222, 98, 28], line: [140, 34, 28], tower: [236, 128, 40], pick: [250, 214, 116] },
  B: { wall: [240, 238, 230], band: [196, 52, 40], line: [64, 104, 150], tower: [238, 235, 226], pick: [204, 62, 44] },
  C: { wall: [240, 190, 176], band: [236, 184, 62], line: [150, 48, 58], tower: [242, 206, 120], pick: [196, 66, 62] }
};

const box = (x, y, left, right, bottom, top) => clamp(Math.min(x - left, right - x, y - bottom, top - y) / Pixel + 0.5, 0, 1);
const wrap = (value, step) => ((value % step) + step) % step;

/** A part of the picture. All measures are metres from its lower left corner, heights are centimetres towards the viewer. */
class Part {
  constructor(name, width, height, seed, base) {
    Object.assign(this, { name, width, height, seed, columns: Math.round(width * PixelsPerMetre), rows: Math.round(height * PixelsPerMetre) });
    this.colour = new Float32Array(this.columns * this.rows * 3);
    this.level = new Float32Array(this.columns * this.rows);
    this.over(() => 1, base);
  }

  each(action) {
    for (let row = 0; row < this.rows; row++) for (let column = 0; column < this.columns; column++) action((column + 0.5) * Pixel, this.height - (row + 0.5) * Pixel, row * this.columns + column);
  }

  /** Lays a colour over a part of it. "raise" lifts the surface there. */
  over(share, colour, raise = 0) {
    this.each((x, y, i) => {
      const t = share(x, y);
      if (t <= 0) return;
      const paint = typeof colour === 'function' ? colour(x, y) : colour;
      if (paint) for (let k = 0; k < 3; k++) this.colour[i * 3 + k] += (paint[k] - this.colour[i * 3 + k]) * t;
      this.level[i] += (typeof raise === 'function' ? raise(x, y) : raise) * t;
    });
    return this;
  }

  /** A band across the whole width. */
  band(bottom, top, colour, raise = 0) {
    return this.over((x, y) => box(x, y, -1, this.width + 1, bottom, top), colour, raise);
  }

  /** Clouds of brightness, streaks of rain below ledges, and dust near the ground. */
  weather({ uneven = 0.12, streaks = 0, dust = 0, grain = 0.05 } = {}) {
    const { width, height, seed } = this;
    this.each((x, y, i) => {
      const u = x / width, v = y / height;
      let light = 1 + (fbm(u, v, 3, seed, 4) - 0.5) * 2 * uneven + (hash(Math.round(x / Pixel), Math.round(y / Pixel), seed + 9) - 0.5) * grain;
      if (streaks) light *= 1 - streaks * smooth(0.55, 0.85, fbm(u, v * 0.12, 14, seed + 3, 2)) * smooth(0.05, 0.8, v);
      const dusty = dust * smooth(0.5, 0, y) * (0.5 + fbm(u, v, 5, seed + 5, 3));
      for (let k = 0; k < 3; k++) this.colour[i * 3 + k] = (this.colour[i * 3 + k] * light) * (1 - dusty) + Dust[k] * dusty;
    });
    return this;
  }

  /** Light from above on the left, and darker hollows. */
  lit(strength = 1) {
    const { columns, rows, level } = this, out = new Float32Array(this.colour.length);
    const at = (column, row) => level[clamp(row, 0, rows - 1) * columns + clamp(column, 0, columns - 1)];
    const centimetre = 100 * Pixel;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column, across = (at(column + 1, row) - at(column - 1, row)) / (2 * centimetre), up = (at(column, row - 1) - at(column, row + 1)) / (2 * centimetre);
        const length = Math.hypot(across, up, 1), facing = (across * 0.34 - up * 0.62 + 0.71) / length / 0.71;
        let around = 0;
        for (const [a, b] of [[4, 0], [-4, 0], [0, 4], [0, -4], [9, 0], [-9, 0], [0, 9], [0, -9]]) around += at(column + a, row + b);
        const hollow = clamp((around / 8 - level[i]) * 0.09, 0, 0.45), light = (1 + (clamp(facing, 0.25, 1.5) - 1) * 0.7 * strength) * (1 - hollow * strength);
        for (let k = 0; k < 3; k++) out[i * 3 + k] = this.colour[i * 3 + k] * light;
      }
    }
    this.colour = out;
    return this;
  }

  pixel(column, row) {
    const i = (clamp(row, 0, this.rows - 1) * this.columns + clamp(column, 0, this.columns - 1)) * 3;
    return [this.colour[i], this.colour[i + 1], this.colour[i + 2]];
  }
}

// ---------------------------------------------------------------- shapes

/** Share of a pixel inside an arch with a pointed top, as over many doors and niches. */
const arch = (x, y, middle, half, bottom, spring, top) => {
  if (y < spring) return box(x, y, middle - half, middle + half, bottom, spring + 1);
  const rise = clamp((y - spring) / (top - spring), 0, 1), reach = half * Math.sqrt(Math.max(0, 1 - rise ** 1.6));
  return clamp((reach - Math.abs(x - middle)) / Pixel + 0.5, 0, 1) * (y < top ? 1 : 0);
};
const disc = (x, y, cx, cy, radius) => clamp((radius - Math.hypot(x - cx, y - cy)) / Pixel + 0.5, 0, 1);
/** Petals of a flower seen from above. */
const flower = (x, y, cx, cy, radius, petals) => {
  const dx = x - cx, dy = y - cy, angle = Math.atan2(dy, dx);
  return clamp((radius * (0.62 + 0.38 * Math.abs(Math.cos((angle * petals) / 2))) - Math.hypot(dx, dy)) / Pixel + 0.5, 0, 1);
};
const stroke = (x, y, points, width) => {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return clamp((width / 2 - nearest) / Pixel + 0.5, 0, 1);
};
const curve = (cx, cy, rx, ry, from, to, steps = 14) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
  return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
});

/** The sign Om around a middle point, "size" metres high. */
function om(x, y, cx, cy, size) {
  const at = points => points.map(([a, b]) => [cx + a * size, cy + b * size]);
  const strokes = [
    at([...curve(-0.17, 0.13, 0.17, 0.15, 150, -75), ...curve(-0.17, -0.18, 0.21, 0.17, 80, -160)]),
    at([[-0.05, -0.02], ...curve(0.2, -0.06, 0.15, 0.13, 150, -60), [0.17, -0.28]]),
    at(curve(0.2, 0.42, 0.17, 0.13, 200, 340))
  ];
  return Math.max(disc(x, y, cx + 0.2 * size, cy + 0.43 * size, 0.045 * size), ...strokes.map(points => stroke(x, y, points, 0.085 * size)));
}

/** A garland of marigolds along a hanging line. */
const garland = (part, points, colours) => {
  const step = 0.034;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], pieces = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < pieces; k++) {
      const x0 = ax + ((bx - ax) * k) / pieces, y0 = ay + ((by - ay) * k) / pieces, colour = colours[(i * 7 + k) % colours.length];
      part.over((x, y) => disc(x, y, x0, y0, 0.026), (x, y) => scale(colour, 0.82 + 0.3 * hash(Math.round(x * 200), Math.round(y * 200), 3)), (x, y) => 1.6 * Math.max(0, 1 - (Math.hypot(x - x0, y - y0) / 0.026) ** 2));
    }
  }
};

// ---------------------------------------------------------------- walls and tower

const WallHeight = 3;

/** Mouldings at the foot and below the roof, the same on all parts of a wall. */
function mouldings(part, { band, line, pick }) {
  part.band(0, 0.16, line, 3).band(0.16, 0.2, pick, 1.2).band(0.2, 0.3, band, 2.4).band(0.3, 0.325, line, 0.6);
  part.band(2.46, 2.485, line, 0.6).band(2.485, 2.6, band, 2).band(2.6, 2.64, pick, 1).band(2.64, 2.78, line, 3).band(2.78, 2.82, pick, 3.6).band(2.82, 3, band, 5);
  // Hanging petals below the upper band.
  const step = part.width / Math.round(part.width / 0.11);
  part.over((x, y) => {
    const across = Math.abs(wrap(x, step) - step / 2) / (step / 2);
    return clamp((y - (2.46 - 0.085 * Math.sqrt(Math.max(0, 1 - across * across)))) / Pixel + 0.5, 0, 1) * box(x, y, -1, 9, 2.3, 2.46);
  }, line, 0.7);
}

function wall(name, width, hasNiche, scheme, seed) {
  const { wall: paint, band, line, pick } = scheme, part = new Part(name, width, WallHeight, seed, paint), middle = width / 2;
  if (hasNiche) {
    part.over((x, y) => arch(x, y, middle, 0.3, 0.72, 1.55, 2.02), band, 1.6);
    part.over((x, y) => arch(x, y, middle, 0.255, 0.765, 1.55, 1.965), pick, 0.5);
    part.over((x, y) => arch(x, y, middle, 0.235, 0.785, 1.55, 1.94), scale(mix(paint, line, 0.35), 0.82), -6);
    // A pot with leaves and a coconut, painted into the niche.
    part.over((x, y) => clamp((0.115 * Math.sqrt(Math.max(0, 1 - ((y - 1.0) / 0.13) ** 2)) - Math.abs(x - middle)) / Pixel + 0.5, 0, 1), Gold, 2);
    part.over((x, y) => box(x, y, middle - 0.06, middle + 0.06, 1.1, 1.16), scale(Gold, 0.8), 1);
    for (const lean of [-0.12, -0.06, 0, 0.06, 0.12]) part.over((x, y) => stroke(x, y, [[middle + lean * 0.4, 1.15], [middle + lean, 1.3 - Math.abs(lean) * 0.6]], 0.045), [72, 116, 48], 0.8);
    part.over((x, y) => disc(x, y, middle, 1.28, 0.055), [150, 92, 46], 1.4);
    part.over((x, y) => box(x, y, middle - 0.33, middle + 0.33, 0.66, 0.72), line, 3);
  } else {
    part.over((x, y) => box(x, y, 0.05, width - 0.05, 0.5, 2.24) * (1 - box(x, y, 0.075, width - 0.075, 0.525, 2.215)), band, 0.6);
  }
  mouldings(part, scheme);
  return part.weather({ uneven: 0.09, streaks: 0.24, dust: 0.5 }).lit();
}

/** The curved faces of the tower: many thin layers, on the middle one a row of arches. */
function towerMiddle(name, scheme, seed) {
  const { tower, pick, line, band } = scheme, width = 0.76, height = 3, layer = 0.3, part = new Part(name, width, height, seed, tower), middle = width / 2;
  part.over((x, y) => { const at = wrap(y, layer / 3); return box(0, at, -1, 1, 0.02, 0.085); }, null, 1.8);
  part.over((x, y) => box(x, y, 0, 0.07, -1, 9) + box(x, y, width - 0.07, width, -1, 9), scale(tower, 0.96), 2.2);
  for (let k = 0; k < height / layer; k++) {
    const y0 = k * layer;
    part.over((x, y) => arch(x, y, middle, 0.17, y0 + 0.02, y0 + 0.1, y0 + 0.265), pick, 3);
    part.over((x, y) => arch(x, y, middle, 0.125, y0 + 0.02, y0 + 0.09, y0 + 0.215), scale(mix(tower, line, 0.6), 0.85), -3.4);
    part.over((x, y) => disc(x, y, middle, y0 + 0.1, 0.045), pick, 2.6);
    part.over((x, y) => box(x, y, 0.07, width - 0.07, y0 + 0.268, y0 + 0.3), k % 2 ? line : band, 1.4);
  }
  return part.weather({ uneven: 0.12, streaks: 0.4 }).lit();
}

/** The corners: small ribbed cushions between thin layers. */
function towerSide(name, scheme, seed) {
  const { tower, pick, line } = scheme, width = 0.38, height = 3, layer = 0.6, part = new Part(name, width, height, seed, tower);
  part.over((x, y) => { const at = wrap(y, 0.1); return box(0, at, -1, 1, 0.022, 0.082); }, null, 2.2);
  for (let k = 0; k < height / layer; k++) {
    const y0 = k * layer + 0.46;
    part.band(y0 - 0.01, y0 + 0.13, scale(tower, 1.02));
    part.over((x, y) => box(x, y, 0.015, width - 0.015, y0, y0 + 0.12), pick, (x, y) => 4.5 * Math.sqrt(Math.max(0, 1 - ((y - y0 - 0.06) / 0.06) ** 2)) + 1.1 * Math.abs(Math.sin((x / 0.052) * Math.PI)));
    part.band(y0 - 0.026, y0 - 0.008, line, 0.8);
  }
  return part.weather({ uneven: 0.12, streaks: 0.4 }).lit();
}

function pillar(name, { wall: paint, band, line, pick }, seed) {
  const width = 0.34, height = 2.3, part = new Part(name, width, height, seed, paint);
  part.band(0, 0.34, line, 2.4).band(0.34, 0.38, pick, 1.2).band(height - 0.36, height, band, 2.4).band(height - 0.4, height - 0.36, pick, 1.2);
  part.over((x, y) => box(x, y, 0.06, width - 0.06, 0.5, height - 0.52) * (1 - box(x, y, 0.075, width - 0.075, 0.515, height - 0.535)), band, 0.5);
  for (const y0 of [0.86, 1.15, 1.44]) part.over((x, y) => flower(x, y, width / 2, y0, 0.055, 8), band, 0.7).over((x, y) => disc(x, y, width / 2, y0, 0.017), pick, 0.4);
  return part.weather({ uneven: 0.08, streaks: 0.15, dust: 0.45 }).lit();
}

/** The side of the platform the temple stands on, and of its low walls. */
function plinth(name, { wall: paint, band, line, pick }, seed) {
  const width = 1.4, height = 0.75, part = new Part(name, width, height, seed, line);
  part.band(0.1, 0.62, band, 1.2).band(0.62, 0.66, pick, 2).band(0.66, height, paint, 4);
  const step = width / 5;
  part.over((x, y) => { const across = Math.abs(wrap(x, step) - step / 2) / (step / 2), up = Math.abs(y - 0.36) / 0.2; return clamp((1 - across - up) * 12, 0, 1); }, pick, 0.8);
  part.over((x, y) => { const across = Math.abs(wrap(x, step) - step / 2) / (step / 2), up = Math.abs(y - 0.36) / 0.2; return clamp((0.6 - across - up) * 12, 0, 1); }, line, 0.4);
  return part.weather({ uneven: 0.14, streaks: 0.3, dust: 0.85 }).lit();
}

const plain = (name, colour, seed, size = 0.24, weather = { uneven: 0.12, streaks: 0.1 }) => new Part(name, size, size, seed, colour).weather(weather);

// ---------------------------------------------------------------- the rest

/** Glazed tiles with grey joints. */
function tiles(name, width, height, size, seed, colourOf) {
  const part = new Part(name, width, height, seed, [150, 146, 138]);
  part.over((x, y) => box(wrap(x, size), wrap(y, size), 0.004, size - 0.004, 0.004, size - 0.004), (x, y) => {
    const column = Math.floor(x / size), row = Math.floor(y / size);
    return scale(colourOf(column, row, wrap(x, size) / size - 0.5, wrap(y, size) / size - 0.5), 0.96 + 0.08 * hash(column, row, seed));
  }, 0.5);
  return part;
}

/** The back wall of the shrine: a figure under an arch, covered with vermilion, cloth and marigolds. Meant to be seen from outside through the door, so it only hints at a face. */
function shrineInside() {
  const width = 1.3, height = 1.7, middle = width / 2, vermilion = [226, 66, 26];
  const part = tiles('god', width, height, 0.2, 41, () => [226, 224, 214]);
  part.over((x, y) => arch(x, y, middle, 0.5, 0, 0.95, 1.55), Gold, 2);
  part.over((x, y) => arch(x, y, middle, 0.455, 0, 0.95, 1.49), Maroon, 0.6);
  for (let k = 0; k < 15; k++) {
    const [x0, y0] = curve(middle, 0.98, 0.478, 0.52, 8, 172, 14)[k];
    part.over((x, y) => flower(x, y, x0, y0, 0.032, 8), k % 2 ? [90, 170, 190] : White, 0.8);
  }
  part.over((x, y) => arch(x, y, middle, 0.415, 0, 0.93, 1.42), [96, 20, 30], -5);
  // The figure: a rounded stone, higher in the middle.
  part.over((x, y) => arch(x, y, middle, 0.29, 0.12, 0.62, 1.2), vermilion, (x, y) => 6 * Math.sqrt(Math.max(0, 1 - ((x - middle) / 0.29) ** 2)));
  part.over((x, y) => disc(x, y, middle, 0.97, 0.15), scale(vermilion, 1.06), (x, y) => 3 * Math.sqrt(Math.max(0, 1 - (Math.hypot(x - middle, y - 0.97) / 0.15) ** 2)));
  for (const side of [-1, 1]) {
    part.over((x, y) => clamp((1 - Math.hypot((x - middle - side * 0.058) / 0.036, (y - 0.985) / 0.021)) * 6, 0, 1), White, 0.4);
    part.over((x, y) => disc(x, y, middle + side * 0.058, 0.985, 0.014), [24, 20, 20]);
  }
  part.over((x, y) => box(x, y, middle - 0.012, middle + 0.012, 1.02, 1.09), Gold, 0.4);
  // Crown, cloth and garlands.
  part.over((x, y) => arch(x, y, middle, 0.165, 1.085, 1.12, 1.33), Gold, (x, y) => 2.5 + 0.8 * Math.sin(x * 160));
  part.over((x, y) => clamp((0.2 + (0.62 - y) * 0.3 - Math.abs(x - middle)) / Pixel + 0.5, 0, 1) * box(x, y, 0, width, 0.12, 0.62), [168, 26, 44], (x, y) => 1.4 + 0.8 * Math.sin((x - middle) * 90));
  part.over((x, y) => box(x, y, middle - 0.36, middle + 0.36, 0.12, 0.15), Gold, 1);
  const marigold = [[246, 178, 26], [240, 132, 22], [250, 196, 44]];
  garland(part, curve(middle, 0.84, 0.16, 0.42, 180, 360, 16), marigold);
  garland(part, curve(middle, 0.84, 0.225, 0.56, 180, 360, 20), marigold.slice(1));
  garland(part, [[middle - 0.4, 1.36], [middle - 0.36, 1.02], [middle - 0.37, 0.7]], marigold);
  garland(part, [[middle + 0.4, 1.36], [middle + 0.36, 1.02], [middle + 0.37, 0.7]], marigold);
  part.band(0, 0.12, [176, 34, 44], 5).band(0.1, 0.13, Gold, 5.4);
  return part.weather({ uneven: 0.08 }).lit(0.9);
}

function flag() {
  const width = 1.1, height = 0.7, part = new Part('flag', width, height, 51, Saffron);
  part.over(() => 1, null, (x, y) => 5 * Math.sin(x * 9 + y * 3) + 2.4 * Math.sin(x * 21 - y * 5));
  part.over((x, y) => om(x, y, 0.36, 0.35, 0.26), [150, 26, 20]);
  part.over((x, y) => box(x, y, 0, 0.03, 0, height), [206, 90, 20]);
  return part.weather({ uneven: 0.1, grain: 0.09 }).lit(0.8);
}

/** The panel on the front of the tower, above the door. */
function sign() {
  const width = 0.9, height = 0.8, part = new Part('om', width, height, 52, [250, 214, 116]);
  part.over((x, y) => 1 - box(x, y, 0.06, width - 0.06, 0.06, height - 0.06), [150, 34, 28], 3);
  part.over((x, y) => disc(x, y, width / 2, height / 2, 0.31) * (1 - disc(x, y, width / 2, height / 2, 0.285)), [150, 34, 28], 1);
  part.over((x, y) => om(x, y, width / 2, height / 2 - 0.02, 0.42), [206, 40, 26], 1.4);
  for (const [x0, y0] of [[0.13, 0.13], [width - 0.13, 0.13], [0.13, height - 0.13], [width - 0.13, height - 0.13]]) part.over((x, y) => flower(x, y, x0, y0, 0.05, 6), [206, 62, 40], 0.8);
  return part.weather({ uneven: 0.08, streaks: 0.25 }).lit();
}

/** Ribs of the stone cushion on top of the tower. It goes round once. */
function cushion() {
  const width = 1.2, height = 0.4, part = new Part('cushion', width, height, 53, [238, 222, 186]), rib = width / 16;
  part.over(() => 1, null, x => 3.4 * Math.abs(Math.sin((x / rib) * Math.PI)));
  part.over((x, y) => clamp((0.16 - Math.abs(Math.sin((x / rib) * Math.PI))) * 8, 0, 1), [150, 92, 60]);
  return part.weather({ uneven: 0.12, streaks: 0.2 }).lit();
}

function metal(name, colour, seed) {
  const part = new Part(name, 0.4, 0.4, seed, colour);
  // Bright below the sky, dark below the horizon: what polished metal mirrors.
  part.over((x, y) => 1, (x, y) => scale(colour, 0.62 + 0.75 * smooth(0.16, 0.34, y) - 0.4 * smooth(0.2, 0.12, y) * smooth(0.05, 0.12, y)));
  return part.weather({ uneven: 0.12, grain: 0.03 });
}

const stone = () => new Part('stone', 0.6, 0.6, 56, [70, 70, 72]).over(() => 1, null, (x, y) => 1.6 * fbm(x / 0.6, y / 0.6, 9, 57, 3)).weather({ uneven: 0.22, grain: 0.14 }).lit();
const vermilionStone = () => new Part('vermilion', 0.4, 0.4, 58, [222, 72, 24]).over(() => 1, null, (x, y) => 2.4 * fbm(x / 0.4, y / 0.4, 6, 59, 3)).weather({ uneven: 0.2, grain: 0.1 }).lit();
const marble = () => new Part('marble', 1.4, 0.36, 60, [216, 212, 204]).over((x, y) => smooth(0.47, 0.5, fbm(x / 1.4, y / 1.4, 5, 61, 4)) * smooth(0.53, 0.5, fbm(x / 1.4, y / 1.4, 5, 61, 4)) * 0.5, [140, 138, 136]).weather({ uneven: 0.1, dust: 0.25 });

function paintAll() {
  const parts = [];
  for (const [i, [key, scheme]] of Object.entries(Schemes).entries()) {
    const seed = 10 + i * 10;
    parts.push(wall(`${key}_niche`, 0.86, true, scheme, seed), wall(`${key}_wall`, 0.4, false, scheme, seed + 1), towerMiddle(`${key}_middle`, scheme, seed + 2), towerSide(`${key}_side`, scheme, seed + 3));
    parts.push(pillar(`${key}_pillar`, scheme, seed + 4), plinth(`${key}_plinth`, scheme, seed + 5), plain(`${key}_band`, scheme.band, seed + 6), plain(`${key}_line`, scheme.line, seed + 7), plain(`${key}_paint`, scheme.wall, seed + 8, 0.5));
  }
  parts.push(tiles('floor', 1.6, 1.6, 0.4, 40, (column, row, x, y) => (Math.abs(x) + Math.abs(y) < 0.24 ? [150, 60, 48] : (column + row) % 2 ? [222, 214, 198] : [206, 190, 166])).weather({ uneven: 0.12, dust: 0 }));
  parts.push(tiles('tiles', 0.8, 1.7, 0.2, 42, (column, row, x, y) => (row === 5 ? (Math.abs(x) + Math.abs(y) < 0.4 ? [64, 104, 150] : White) : [232, 230, 222])).weather({ uneven: 0.08 }));
  parts.push(shrineInside(), flag(), sign(), cushion(), metal('gold', [240, 184, 66], 54), metal('brass', [190, 142, 62], 55), stone(), vermilionStone(), marble());
  parts.push(plain('white', White, 62, 0.5), plain('dark', Soot, 63), plain('red', [178, 36, 34], 64, 0.3));
  return parts;
}

/** Puts the parts into rows, the highest first. */
function arrange(parts) {
  let x = 0, y = 0, rowHeight = 0;
  for (const part of [...parts].sort((a, b) => b.rows - a.rows || b.columns - a.columns)) {
    const width = part.columns + 2 * Margin, height = part.rows + 2 * Margin;
    if (x + width > TempleAtlasSize) [x, y, rowHeight] = [0, y + rowHeight, 0];
    if (y + height > TempleAtlasSize) throw new Error(`No room for ${part.name}`);
    Object.assign(part, { left: x + Margin, top: y + Margin });
    x += width;
    rowHeight = Math.max(rowHeight, height);
  }
  return y + rowHeight;
}

let painted;

/** Paints everything once. Returns a function for the colour of each pixel, and the list of parts for temple_atlas.json. */
export function templeAtlas() {
  if (painted) return painted;
  const parts = paintAll(), used = arrange(parts), owner = new Int16Array(TempleAtlasSize * TempleAtlasSize).fill(-1);
  parts.forEach(({ left, top, columns, rows }, i) => {
    for (let row = top - Margin; row < top + rows + Margin; row++) owner.fill(i, row * TempleAtlasSize + left - Margin, row * TempleAtlasSize + left + columns + Margin);
  });
  const shade = (x, y) => {
    const part = parts[owner[y * TempleAtlasSize + x]];
    return part ? part.pixel(x - part.left, y - part.top) : White;
  };
  // As shares of the picture, from its lower left corner like texture coordinates in Unity. Half a pixel is left out on each side.
  const share = value => Number((value / TempleAtlasSize).toFixed(6));
  const list = parts.map(({ name, left, top, columns, rows }) => ({ name, x: share(left + 0.5), y: share(TempleAtlasSize - top - rows + 0.5), width: share(columns - 1), height: share(rows - 1) }));
  painted = { shade, list, used };
  return painted;
}
