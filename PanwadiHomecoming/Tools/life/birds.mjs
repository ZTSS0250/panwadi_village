// Models the birds of the village and writes Assets/Models/Village/birds.json, which both the Unity project and the phone preview read.
//
//   node Tools/life/birds.mjs
//
// Measures and colours follow what field guides say about each kind. A bird looks towards +z, y is up, and its feet are at 0.
// The wings are stored spread out flat. Each point of a wing also knows how far it is from the shoulder, so that the wings can be moved or folded. See bend() below.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const Sides = 6;

/**
 * body    cross-sections from the beak to the root of the tail: metres along the bird, height, half width, half height, colour
 * tail    corners on the right side: metres across, metres along the bird, and a colour
 * wing    stations from the shoulder to the tip: metres along the wing, front edge, rear edge, colour in front, colour behind
 * joint   metres from the shoulder to the joint of the wing
 * beats   wing beats per second, and how far the wings swing in degrees
 */
const Kinds = {
  parakeet: {
    body: [[0.105, 0.105, 0.002, 0.002, '#b3271f'], [0.1, 0.112, 0.009, 0.011, '#c4352a'], [0.088, 0.118, 0.019, 0.02, '#6fae3c'], [0.06, 0.112, 0.022, 0.023, '#5fa53a'], [0.045, 0.108, 0.021, 0.022, '#3a3328'],
      [0.03, 0.102, 0.027, 0.028, '#6db13f'], [-0.02, 0.09, 0.032, 0.033, '#76b646'], [-0.075, 0.082, 0.018, 0.019, '#5ea23c']],
    tail: { height: 0.082, points: [[0.012, -0.06], [0.016, -0.14], [0.003, -0.3]], colour: '#3f8f6e', tip: '#7fae4a' },
    wing: [[0, 0.045, -0.055, '#5fa53a', '#4c9036'], [0.095, 0.055, -0.05, '#5fa53a', '#3f7f38'], [0.21, -0.02, -0.055, '#3f7f38', '#35683a']],
    shoulder: [0.026, 0.108], joint: 0.09, beats: 5.5, swing: 42, speed: 11
  },
  crow: {
    body: [[0.215, 0.165, 0.003, 0.003, '#17171a'], [0.175, 0.172, 0.011, 0.012, '#1b1b1e'], [0.155, 0.18, 0.026, 0.027, '#161619'], [0.115, 0.17, 0.034, 0.034, '#5f5b57'], [0.075, 0.152, 0.043, 0.044, '#6b6662'],
      [0, 0.128, 0.055, 0.056, '#242428'], [-0.09, 0.115, 0.036, 0.037, '#18181b']],
    tail: { height: 0.115, points: [[0.025, -0.07], [0.055, -0.21], [0.02, -0.225]], colour: '#141417', tip: '#141417' },
    wing: [[0, 0.075, -0.085, '#1d1d21', '#17171a'], [0.17, 0.095, -0.085, '#1b1b1f', '#141417'], [0.3, 0.05, -0.07, '#17171a', '#121215'], [0.37, -0.01, -0.06, '#121215', '#101013']],
    shoulder: [0.045, 0.16], joint: 0.16, beats: 3.3, swing: 38, speed: 7
  },
  pigeon: {
    body: [[0.155, 0.135, 0.003, 0.003, '#4b4a4d'], [0.135, 0.14, 0.009, 0.009, '#a9a6a2'], [0.12, 0.15, 0.02, 0.021, '#5d656f'], [0.095, 0.14, 0.024, 0.025, '#4b6360'], [0.065, 0.118, 0.036, 0.038, '#6a5a6e'],
      [0, 0.092, 0.05, 0.05, '#868c95'], [-0.08, 0.088, 0.028, 0.026, '#a4a9af']],
    tail: { height: 0.088, points: [[0.024, -0.06], [0.045, -0.165], [0.015, -0.175]], colour: '#868c95', tip: '#3d4046' },
    wing: [[0, 0.06, -0.07, '#9aa0a8', '#5a5e65'], [0.13, 0.08, -0.06, '#9aa0a8', '#55595f'], [0.31, -0.02, -0.065, '#7b8189', '#53575e']],
    shoulder: [0.04, 0.115], joint: 0.12, beats: 6, swing: 45, speed: 12
  },
  egret: {
    body: [[0.23, 0.2, 0.002, 0.003, '#dfae2b'], [0.17, 0.208, 0.008, 0.01, '#e3b534'], [0.155, 0.212, 0.016, 0.018, '#f1efe9'], [0.11, 0.2, 0.017, 0.02, '#f2f0ea'], [0.08, 0.17, 0.026, 0.036, '#f3f2ec'],
      [0, 0.155, 0.046, 0.05, '#f4f3ee'], [-0.1, 0.145, 0.028, 0.028, '#f1f0ea']],
    tail: { height: 0.145, points: [[0.02, -0.09], [0.035, -0.17], [0.01, -0.175]], colour: '#f2f1eb', tip: '#efeee8' },
    legs: { from: [-0.1, 0.13], to: [-0.3, 0.13], colour: '#3a3a34' },
    wing: [[0, 0.08, -0.09, '#f5f4f0', '#ecebe5'], [0.2, 0.11, -0.085, '#f5f4f0', '#eae9e3'], [0.42, 0.01, -0.08, '#f0efea', '#e6e5df']],
    shoulder: [0.038, 0.185], joint: 0.19, beats: 3, swing: 36, speed: 8
  },
  kite: {
    body: [[0.27, 0.19, 0.003, 0.004, '#3a352c'], [0.24, 0.2, 0.013, 0.014, '#4a4238'], [0.215, 0.207, 0.03, 0.03, '#7b6a55'], [0.16, 0.195, 0.038, 0.038, '#6a5540'],
      [0, 0.16, 0.07, 0.068, '#5d4833'], [-0.14, 0.15, 0.04, 0.037, '#6a523a']],
    tail: { height: 0.15, points: [[0.035, -0.12], [0.11, -0.35], [0, -0.29]], colour: '#6b543c', tip: '#58442f' },
    wing: [[0, 0.11, -0.12, '#5a4531', '#6e573f'], [0.3, 0.16, -0.12, '#5a4531', '#7a644b'], [0.56, 0.1, -0.13, '#4a3827', '#463627'], [0.72, -0.02, -0.1, '#2f261d', '#2a221a']],
    shoulder: [0.06, 0.19], joint: 0.29, beats: 2.4, swing: 26, speed: 8
  },
  myna: {
    body: [[0.105, 0.105, 0.002, 0.002, '#d9a71f'], [0.09, 0.109, 0.007, 0.007, '#e0b02a'], [0.078, 0.116, 0.017, 0.018, '#1f1b1b'], [0.05, 0.108, 0.022, 0.023, '#2b2524'],
      [0, 0.086, 0.032, 0.033, '#6b4a35'], [-0.055, 0.08, 0.02, 0.02, '#e9e6df']],
    tail: { height: 0.08, points: [[0.014, -0.045], [0.028, -0.125], [0.01, -0.13]], colour: '#2a211d', tip: '#e6e3dc' },
    wing: [[0, 0.04, -0.045, '#6b4a35', '#4a3428'], [0.09, 0.055, -0.045, '#5c4030', '#3a2a22'], [0.13, 0.035, -0.045, '#efece6', '#efece6'], [0.2, -0.015, -0.045, '#2c211c', '#241b17']],
    shoulder: [0.026, 0.1], joint: 0.08, beats: 7, swing: 45, speed: 8
  },
  sparrow: {
    body: [[0.062, 0.07, 0.002, 0.002, '#55504a'], [0.054, 0.073, 0.006, 0.006, '#4b4640'], [0.046, 0.078, 0.013, 0.013, '#7d6f62'], [0.028, 0.072, 0.017, 0.017, '#8a6248'], [0, 0.058, 0.022, 0.022, '#a08d78'], [-0.036, 0.056, 0.013, 0.012, '#9a8874']],
    tail: { height: 0.056, points: [[0.008, -0.03], [0.014, -0.085], [0.006, -0.082]], colour: '#5b4a3c', tip: '#54443a' },
    wing: [[0, 0.026, -0.03, '#8a5f3f', '#5e4a3a'], [0.055, 0.034, -0.03, '#7a563c', '#54443a'], [0.115, -0.01, -0.03, '#5a4a3d', '#4a3d33']],
    shoulder: [0.017, 0.068], joint: 0.05, beats: 9, swing: 48, speed: 7
  }
};

/** Light, not screen values: the way both engines take colours of corners. */
const light = hex => [1, 3, 5].map(at => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

function model({ body, tail, legs, wing, shoulder, joint, beats, swing, speed }) {
  const points = [], colours = [], wings = [], triangles = [];
  const add = (x, y, z, colour, along = 0) => {
    points.push([x, y, z]);
    colours.push(light(colour));
    wings.push(along);
    return points.length - 1;
  };
  const quad = (a, b, c, d) => triangles.push([a, b, c], [a, c, d]);

  // The body: rings of six corners.
  let before;
  for (const [z, y, wide, high, colour] of body) {
    const ring = Array.from({ length: Sides }, (_, i) => {
      const angle = ((i + 0.5) / Sides) * 2 * Math.PI;
      return add(Math.sin(angle) * wide, y + Math.cos(angle) * high, z, colour);
    });
    if (before) ring.forEach((corner, i) => quad(before[i], before[(i + 1) % Sides], ring[(i + 1) % Sides], corner));
    before = ring;
  }

  // Closes the body behind the root of the tail.
  const [endZ, endY, , endHigh, endColour] = body[body.length - 1], end = add(0, endY - endHigh * 0.2, endZ - endHigh * 1.2, endColour);
  before.forEach((corner, i) => triangles.push([corner, before[(i + 1) % Sides], end]));

  const tip = tail.points[tail.points.length - 1];
  const corners = [...tail.points.map(([x, z]) => [x, z]), ...tail.points.slice().reverse().map(([x, z]) => [-x, z])].filter(([x], i, all) => x !== 0 || i < all.length / 2);
  const fan = corners.map(([x, z]) => add(x, tail.height, z, z <= tip[1] + 0.02 ? tail.tip : tail.colour));
  for (let i = 2; i < fan.length; i++) triangles.push([fan[0], fan[i - 1], fan[i]]);
  if (legs) {
    const [[fromZ, fromY], [toZ, toY]] = [legs.from, legs.to];
    for (const x of [-0.012, 0.012]) quad(add(x - 0.004, fromY, fromZ, legs.colour), add(x + 0.004, fromY, fromZ, legs.colour), add(x + 0.004, toY, toZ, legs.colour), add(x - 0.004, toY, toZ, legs.colour));
  }

  for (const side of [-1, 1]) {
    let last;
    for (const [along, front, rear, inFront, behind] of wing) {
      const station = [add(side * (shoulder[0] + along), shoulder[1], front, inFront, side * (along + 1e-4)), add(side * (shoulder[0] + along), shoulder[1], rear, behind, side * (along + 1e-4))];
      if (last) quad(last[0], station[0], station[1], last[1]);
      last = station;
    }
  }

  // Smooth: the normal of a corner is the average of its triangles. Wings and tail are seen from both sides.
  const normals = points.map(() => [0, 0, 0]);
  for (const [a, b, c] of triangles) {
    const u = points[b].map((v, k) => v - points[a][k]), v = points[c].map((w, k) => w - points[a][k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const corner of [a, b, c]) for (let k = 0; k < 3; k++) normals[corner][k] += n[k];
  }

  const round = (value, digits = 4) => Number(value.toFixed(digits));
  const unit = n => n.map(v => round(v / (Math.hypot(...n) || 1), 3));
  // The rings are wound so that their outside is seen. Flat parts look up.
  const outward = normals.map((n, i) => (wings[i] !== 0 || Math.abs(n[1]) > 0.999 * Math.hypot(...n) ? [0, 1, 0] : unit(n)));
  return {
    points: points.flat().map(v => round(v)), normals: outward.flat(), colours: colours.flat().map(v => round(v, 3)), wings: wings.map(v => round(v)), triangles: triangles.flat(),
    shoulderAcross: shoulder[0], shoulderHeight: shoulder[1], joint, beats, swing, speed
  };
}

const birds = Object.entries(Kinds).map(([name, kind]) => ({ name, ...model(kind) }));
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../Assets/Models/Village/birds.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, `{"birds":[\n${birds.map(bird => JSON.stringify(bird)).join(',\n')}\n]}\n`);
for (const { name, points, triangles } of birds) console.log(`${name}: ${points.length / 3} corners, ${triangles.length / 3} triangles`);
