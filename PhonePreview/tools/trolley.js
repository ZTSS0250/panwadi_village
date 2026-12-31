// The two-wheeled steel trolley that tractors pull in Indian villages. No free model of one could be found, so it is built here, with usual measurements:
// box 3.05 x 1.83 x 0.62 m, floor 1 m above the ground, one axle, tyres of 0.9 m. Front towards +z, the ground at y = 0.
import { Color } from 'three';

const Length = 3.05, Width = 1.83, Side = 0.62, Floor = 1.0, Thick = 0.045, Axle = -0.28, Drawbar = 1.45, HitchHeight = 0.52, TyreRadius = 0.45, TyreWidth = 0.24;

/** The same form as a model that was read from a file: materials by name, and triangles with corners, directions, texture positions, material and node. */
export function buildTrolley() {
  const triangles = [], materials = new Map();
  const material = (name, colour, map = null) => materials.set(name, { name, colour: new Color(colour), map, opacity: 1 });
  material('paint', '#ffffff', steel(512, 256));
  material('inside', '#ffffff', boards(256, 256));
  material('frame', '#2e2c2b');
  material('tyre', '#ffffff', tyre(256, 128));
  material('rim', '#b9b4a6');
  material('bolt', '#4a4642');
  material('straw', '#ffffff', straw(256, 256));

  const face = (points, uvs, name, node, normals) => {
    const flat = normals ?? Array(points.length).fill(normalOf(points));
    for (let i = 1; i + 1 < points.length; i++) triangles.push({ corners: [points[0], points[i], points[i + 1]], normals: [flat[0], flat[i], flat[i + 1]], uvs: [uvs[0], uvs[i], uvs[i + 1]], material: name, node });
  };

  /** A box between two corners. `tops`: what the picture shows on each side is as large as the side itself, `perMetre` pictures per metre. */
  const box = (min, max, name, node = 'body', skip = '') => {
    const [a, b] = [min, max], corner = (x, y, z) => [x ? b[0] : a[0], y ? b[1] : a[1], z ? b[2] : a[2]];
    const sides = {
      right: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], left: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], front: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
      back: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], top: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], bottom: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]
    };
    for (const [side, corners] of Object.entries(sides)) {
      if (skip.includes(side)) continue;
      const points = corners.map(c => corner(...c)), across = side === 'left' || side === 'right' ? 2 : 0, up = side === 'top' || side === 'bottom' ? 2 : 1;
      // The picture of the painted steel shows a whole side wall: rust and dust at the lower edge.
      face(points, points.map(p => [(p[across] + Length / 2) / Length, name === 'paint' && up === 1 ? 1 - (p[1] - Floor) / Side : (p[up] + Length / 2) / Length]), name, node);
    }
  };

  // The box: four walls, open at the top.
  const [w, l, top] = [Width / 2, Length / 2, Floor + Side];
  box([w - Thick, Floor, -l], [w, top, l], 'paint', 'body', 'left bottom');
  box([-w, Floor, -l], [-w + Thick, top, l], 'paint', 'body', 'right bottom');
  box([-w + Thick, Floor, l - Thick], [w - Thick, top, l], 'paint', 'body', 'back bottom left right');
  box([-w + Thick, Floor, -l], [w - Thick, top, -l + Thick], 'paint', 'body', 'front bottom left right');
  const inside = (points, wide, high) => face(points, [[0, high], [wide, high], [wide, 0], [0, 0]], 'inside', 'body');
  inside([[w - Thick, Floor, -l + Thick], [w - Thick, Floor, l - Thick], [w - Thick, top, l - Thick], [w - Thick, top, -l + Thick]], 1, 0.35);
  inside([[-w + Thick, Floor, l - Thick], [-w + Thick, Floor, -l + Thick], [-w + Thick, top, -l + Thick], [-w + Thick, top, l - Thick]], 1, 0.35);
  inside([[w - Thick, Floor, l - Thick], [-w + Thick, Floor, l - Thick], [-w + Thick, top, l - Thick], [w - Thick, top, l - Thick]], 0.6, 0.35);
  inside([[-w + Thick, Floor, -l + Thick], [w - Thick, Floor, -l + Thick], [w - Thick, top, -l + Thick], [-w + Thick, top, -l + Thick]], 0.6, 0.35);
  face([[-w + Thick, Floor + 0.02, l - Thick], [w - Thick, Floor + 0.02, l - Thick], [w - Thick, Floor + 0.02, -l + Thick], [-w + Thick, Floor + 0.02, -l + Thick]], [[0, 0], [1, 0], [1, 1], [0, 1]], 'inside', 'body');
  // Ribs of folded steel, the rail along the top, and the hinges and hooks of the back wall.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -l + 0.06 + (i * (Length - 0.12)) / 5;
      box([Math.min(side * w, side * (w + 0.045)), Floor - 0.06, z - 0.035], [Math.max(side * w, side * (w + 0.045)), top, z + 0.035], 'paint', 'body', side > 0 ? 'left' : 'right');
    }
    box([Math.min(side * (w - Thick - 0.01), side * (w + 0.05)), top - 0.05, -l - 0.01], [Math.max(side * (w - Thick - 0.01), side * (w + 0.05)), top + 0.02, l + 0.01], 'paint');
  }
  for (const end of [-1, 1]) {
    for (const x of [-0.45, 0, 0.45]) box([x - 0.035, Floor - 0.02, Math.min(end * l, end * (l + 0.04))], [x + 0.035, top, Math.max(end * l, end * (l + 0.04))], 'paint', 'body', end > 0 ? 'back' : 'front');
    box([-w, top - 0.05, Math.min(end * (l - Thick), end * (l + 0.045))], [w, top + 0.02, Math.max(end * (l - Thick), end * (l + 0.045))], 'paint');
  }
  for (const x of [-w - 0.02, w - 0.03]) for (const y of [Floor + 0.12, top - 0.16]) box([x, y, -l - 0.05], [x + 0.05, y + 0.07, -l + 0.1], 'bolt');

  // The frame below, the axle with its leaf springs, and the drawbar that runs together at the hitch.
  for (const x of [-0.42, 0.42]) box([x - 0.05, Floor - 0.17, -l + 0.05], [x + 0.05, Floor, l - 0.02], 'frame', 'body', 'top');
  for (let i = 0; i < 5; i++) {
    const z = -l + 0.15 + (i * (Length - 0.3)) / 4;
    box([-w + 0.03, Floor - 0.08, z - 0.04], [w - 0.03, Floor, z + 0.04], 'frame', 'body', 'top');
  }
  box([-w + 0.02, TyreRadius - 0.05, Axle - 0.05], [w - 0.02, TyreRadius + 0.05, Axle + 0.05], 'frame');
  for (const x of [-0.42, 0.42]) {
    box([x - 0.04, TyreRadius + 0.05, Axle - 0.42], [x + 0.04, TyreRadius + 0.13, Axle + 0.42], 'frame');
    for (const z of [Axle - 0.42, Axle + 0.36]) box([x - 0.03, TyreRadius + 0.13, z], [x + 0.03, Floor - 0.17, z + 0.06], 'frame', 'body', 'top bottom');
  }
  for (const side of [-1, 1]) beam([side * 0.42, Floor - 0.1, l - 0.5], [side * 0.05, HitchHeight, l + Drawbar], 0.05, 'frame');
  beam([0, HitchHeight, l + Drawbar - 0.35], [0, HitchHeight, l + Drawbar + 0.08], 0.055, 'frame');
  // The leg it stands on when no tractor pulls it.
  beam([0, HitchHeight, l + Drawbar - 0.45], [0, 0.02, l + Drawbar - 0.42], 0.032, 'frame', 'leg');

  function beam(from, to, half, name, node = 'body') {
    const along = to.map((v, i) => v - from[i]), length = Math.hypot(...along), forward = along.map(v => v / length), side = unit(cross(Math.abs(forward[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], forward)), up = cross(forward, side);
    const ring = p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => p.map((v, i) => v + (side[i] * a + up[i] * b) * half)), [a, b] = [ring(from), ring(to)], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 4; i++) face([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], uv, name, node);
    face([a[3], a[2], a[1], a[0]], uv, name, node);
    face(b, uv, name, node);
  }

  for (const side of [-1, 1]) wheel(side);

  function wheel(side) {
    const x = side * (w + 0.02 - TyreWidth / 2 + 0.16), steps = 22, node = 'wheel', half = TyreWidth / 2;
    // From the inner edge over the tread to the outer edge: [place across, distance from the middle].
    const outline = [[-half * 0.8, 0.27], [-half, 0.35], [-half * 0.9, 0.425], [-half * 0.62, TyreRadius], [half * 0.62, TyreRadius], [half * 0.9, 0.425], [half, 0.35], [half * 0.8, 0.27]];
    const facing = [[-0.7, -0.7], [-1, 0.1], [-0.8, 0.6], [-0.25, 0.97], [0.25, 0.97], [0.8, 0.6], [1, 0.1], [0.7, -0.7]], round = (a, r) => [Math.sin(a) * r, Math.cos(a) * r];
    const at = (across, r, a) => [x + across, TyreRadius + round(a, r)[1], Axle + round(a, r)[0]], towards = ([across, out], a) => unit([across, round(a, out)[1], round(a, out)[0]]);
    for (let i = 0; i < steps; i++) {
      const [a, b] = [i, i + 1].map(k => (k * 2 * Math.PI) / steps);
      for (let k = 0; k + 1 < outline.length; k++) {
        const [p, q] = [outline[k], outline[k + 1]];
        face([at(p[0], p[1], a), at(q[0], q[1], a), at(q[0], q[1], b), at(p[0], p[1], b)], [[i / steps, k / 7], [i / steps, (k + 1) / 7], [(i + 1) / steps, (k + 1) / 7], [(i + 1) / steps, k / 7]], 'tyre', node, [towards(facing[k], a), towards(facing[k + 1], a), towards(facing[k + 1], b), towards(facing[k], b)]);
      }
      // The rim: a dish towards the outside, closed on the inside.
      const out = side, uv = [[0, 0], [0, 1], [1, 1], [1, 0]], dish = [[out * half * 0.8, 0.27], [out * half * 0.35, 0.24], [out * half * 0.1, 0.13], [out * half * 0.55, 0.1], [out * half * 0.6, 0]];
      for (let k = 0; k + 1 < dish.length; k++) {
        const [p, q] = [dish[k], dish[k + 1]], ring = [at(p[0], p[1], a), at(q[0], q[1], a), at(q[0], q[1], b), at(p[0], p[1], b)];
        face(side > 0 ? ring : [...ring].reverse(), uv, k === 2 ? 'bolt' : 'rim', node);
      }
      const back = [at(-out * half * 0.6, 0.29, a), at(-out * half * 0.6, 0, a), at(-out * half * 0.6, 0.29, b)];
      face(side > 0 ? [back[0], back[2], back[1]] : back, uv.slice(0, 3), 'bolt', node);
    }
  }

  // A load of straw or fodder: a heap that is highest in the middle. Shown on some of the trolleys.
  const columns = 9, rows = 14, height = (x, z) => {
    const edge = Math.min(1, (1 - Math.abs(x)) * 2.6) * Math.min(1, (1 - Math.abs(z)) * 3.4), bumps = Math.sin(x * 5 + z * 7.3) * 0.05 + Math.sin(x * 11 - z * 9.1 + 2) * 0.03;
    return Floor + Side * 0.82 + Math.sqrt(Math.max(0, edge)) * (0.52 + bumps);
  };
  const [wide, long] = [w - Thick - 0.005, l - Thick - 0.005], point = (i, k) => {
    const x = (i / columns) * 2 - 1, z = (k / rows) * 2 - 1;
    return [x * wide, height(x, z), z * long];
  };
  const slope = (i, k) => {
    const [a, b, c, d] = [point(Math.max(0, i - 1), k), point(Math.min(columns, i + 1), k), point(i, Math.max(0, k - 1)), point(i, Math.min(rows, k + 1))];
    return unit(cross(d.map((v, axis) => v - c[axis]), b.map((v, axis) => v - a[axis])));
  };
  for (let i = 0; i < columns; i++) for (let k = 0; k < rows; k++) {
    const cells = [[i, k + 1], [i + 1, k + 1], [i + 1, k], [i, k]];
    face(cells.map(c => point(...c)), cells.map(([a, b]) => [a / columns, b / rows]), 'straw', 'load', cells.map(c => slope(...c)));
  }

  return { materials, triangles };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => {
  const length = Math.hypot(...v) || 1;
  return v.map(x => x / length);
};
const normalOf = ([a, b, c]) => unit(cross(b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i])));

// ---------------------------------------------------------------- pictures

function painted(width, height, base) {
  const canvas = new OffscreenCanvas(width, height), context = canvas.getContext('2d');
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  let seed = 7;
  return { canvas, context, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 };
}

/** A painted side wall that has carried many loads: scratches, dust and rust towards the lower edge. The paint itself is left light, each trolley gets its own. */
function steel(width, height) {
  const { canvas, context, random } = painted(width, height, '#e6e6e6');
  for (let i = 0; i < 260; i++) {
    context.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '120,120,120'},${0.05 + random() * 0.08})`;
    context.fillRect(random() * width, random() * height, 6 + random() * 60, 1 + random() * 5);
  }
  for (let i = 0; i < 150; i++) {
    const y = height * (1 - random() ** 2.4);
    context.fillStyle = `rgba(${105 + random() * 30},${62 + random() * 20},${38 + random() * 14},${0.25 + random() * 0.4})`;
    context.beginPath();
    context.ellipse(random() * width, y, 1 + random() * 7, 1 + random() * 3.5, random() * 3, 0, 7);
    context.fill();
  }
  const dust = context.createLinearGradient(0, height * 0.35, 0, height);
  dust.addColorStop(0, 'rgba(158,132,100,0)');
  dust.addColorStop(1, 'rgba(158,132,100,0.5)');
  context.fillStyle = dust;
  context.fillRect(0, 0, width, height);
  return canvas;
}

/** The worn steel inside, with dust. */
function boards(width, height) {
  const { canvas, context, random } = painted(width, height, '#84776a');
  for (let i = 0; i < 700; i++) {
    context.fillStyle = `rgba(${random() < 0.5 ? '168,148,122' : '78,66,56'},${0.1 + random() * 0.2})`;
    context.fillRect(random() * width, random() * height, 2 + random() * 40, 1 + random() * 4);
  }
  return canvas;
}

/** Around the wheel from left to right, across the tyre from top to bottom: grey side walls, dusty blocks on the tread. */
function tyre(width, height) {
  const { canvas, context, random } = painted(width, height, '#34312e');
  context.fillStyle = '#4a443d';
  context.fillRect(0, (height * 2.6) / 7, width, (height * 1.8) / 7);
  context.fillStyle = '#26231f';
  for (let x = 0; x < width; x += 8) for (const [from, to] of [[2.6, 3.4], [3.6, 4.4]]) {
    context.beginPath();
    context.moveTo(x, (height * from) / 7);
    context.lineTo(x + 3, (height * from) / 7);
    context.lineTo(x + 6, (height * to) / 7);
    context.lineTo(x + 3, (height * to) / 7);
    context.fill();
  }
  for (let i = 0; i < 500; i++) {
    context.fillStyle = `rgba(150,128,100,${0.05 + random() * 0.12})`;
    context.fillRect(random() * width, random() * height, 1 + random() * 8, 1 + random() * 4);
  }
  return canvas;
}

function straw(width, height) {
  const { canvas, context, random } = painted(width, height, '#a88f5a');
  for (let i = 0; i < 4200; i++) {
    const x = random() * width, y = random() * height, angle = random() * 6.3, length = 4 + random() * 12, light = random();
    context.strokeStyle = `rgba(${120 + light * 110},${98 + light * 96},${50 + light * 70},0.75)`;
    context.lineWidth = 0.6 + random() * 1.1;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    context.stroke();
  }
  return canvas;
}
