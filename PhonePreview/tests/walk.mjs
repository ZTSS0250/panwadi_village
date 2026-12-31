// Sends the player on random walks through the whole map, with the real movement, wall and camera code but without drawing.
// Usage: node walk.mjs <work folder> [seed] [seconds]      (needs the bake stage of tools/build.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { FollowCamera } from '../src/followCamera.js';
import { Player } from '../src/player.js';
import { Solids } from '../src/solids.js';

const [work, seed = '1', seconds = '30'] = process.argv.slice(2);
const load = name => {
  const file = fs.readFileSync(path.join(work, 'www', name));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
};
const readJson = name => JSON.parse(Buffer.from(load(name)));

const HeightSamples = 1025;
const Radius = 0.33;
const StepHeight = 0.35;
const BodyHeight = 1.8;
const place = readJson('place.json');
const plan = readJson('plan.json');
const lanes = plan.filter(({ kind }) => kind === 'lane');
const solids = new Solids(place, new Int16Array(load('ground.bin'), 0, HeightSamples * HeightSamples), readJson('solids.json'));
addRoads(load('village.bin'));

const camera = { rotation: { set() {} }, position: { set(x, y, z) { Object.assign(this, { x, y, z }); } } };
const player = new Player(solids);
const follow = new FollowCamera(camera, solids, player);
const away = { x: 0, z: 0 };
const problems = new Map();
let state = Number(seed), walks = 0, minutes = 0, metres = 0, jumps = 0, closest = Infinity;

passUnderBridges();
const end = Date.now() + Number(seconds) * 1000;
while (Date.now() < end) walk();

console.log(`${walks} walks, ${minutes.toFixed(0)} minutes of play, ${(metres / 1000).toFixed(1)} km, ${jumps} jumps, camera never closer than ${closest.toFixed(2)} m to a wall`);
for (const [name, where] of problems) console.log(`PROBLEM ${name}: ${where.length} times, first at ${where[0]}`);
if (!problems.size) console.log('No problems');
process.exitCode = problems.size ? 1 : 0;

/** Runs down the river under every bridge. He may get stuck where the bridge is low, but must never end up on top of it. */
function passUnderBridges() {
  const points = ({ points: p }) => Array.from({ length: p.length / 2 }, (_, i) => ({ x: p[2 * i], z: -p[2 * i + 1] }));
  let bridges = 0;
  for (const river of plan.filter(({ kind }) => kind === 'river').map(points)) {
    for (const way of plan.filter(({ kind }) => /road|highway|railway/.test(kind)).map(points)) {
      for (let i = 1; i < river.length; i++) {
        const a = river[i - 1], b = river[i], length = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / length, uz = (b.z - a.z) / length;
        if (!way.some((d, k) => k && crosses(a, b, way[k - 1], d))) continue;
        bridges++;
        for (const direction of [1, -1]) {
          const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
          player.teleport(middle.x - ux * 25 * direction, middle.z - uz * 25 * direction, Math.atan2(ux * direction, -uz * direction));
          follow.snapBehindPlayer();
          for (let time = 0; time < 14; time += 1 / 30) step({ x: 0, y: 1 }, true, false, { x: 0, y: 0 }, 1 / 30);
        }
      }
    }
  }
  console.log(`${bridges} bridges`);
}

function crosses(a, b, c, d) {
  const side = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  return side(a, b, c) > 0 !== side(a, b, d) > 0 && side(c, d, a) > 0 !== side(c, d, b) > 0;
}

function walk() {
  // Every other walk starts in a lane, where walls are close on both sides.
  const { points } = lanes[Math.floor(random() * lanes.length)], corner = 2 * Math.floor((random() * points.length) / 2);
  const spot = walks % 2 ? { x: points[corner], z: -points[corner + 1] } : { x: place.west + 20 + random() * 2000, z: -place.north + 20 + random() * 2000 };
  const ground = solids.surfaceHeight(spot.x, spot.z);
  if (!solids.pushOut(spot, Radius, ground + StepHeight, ground + BodyHeight)) return;

  walks++;
  player.teleport(spot.x, spot.z, random() * 2 * Math.PI);
  follow.snapBehindPlayer();
  // From a smooth phone to a stuttering one.
  const frame = [1 / 60, 1 / 30, 1 / 18, 0.1][Math.floor(random() * 4)];
  let move = { x: 0, y: 1 }, run = true, turn = 0;
  for (let time = 0; time < 40; time += frame) {
    if (random() < frame * 0.8) {
      const angle = random() * 2 * Math.PI, length = random() < 0.8 ? 1 : random();
      move = { x: Math.sin(angle) * length, y: Math.cos(angle) * length };
      run = random() < 0.7;
      turn = (random() - 0.5) * 6;
    }
    const jump = random() < frame * 0.5;
    if (jump) jumps++;
    step(move, run, jump, { x: turn, y: (random() - 0.5) * 8 }, frame);
  }
}

function step(move, run, jump, look, frame) {
  const { x, y, z } = player.position;
  player.update(move, run, jump, follow.yaw, frame);
  follow.update(look, frame);
  const moved = Math.hypot(player.position.x - x, player.position.z - z);
  metres += moved;
  minutes += frame / 60;
  checkPlayer(moved, player.position.y - y, frame);
  checkCamera();
}

function checkPlayer(moved, climbed, frame) {
  const { x, y, z } = player.position;
  if (![x, y, z].every(Number.isFinite)) report('not a number');
  if (moved > 4 * frame + 0.05) report('moved too far in one frame');
  if (climbed > 1) report('lifted up');
  if (x < place.west + 8 || x > place.east - 8 || -z < place.south + 8 || -z > place.north - 8) report('outside the map');
  const height = y - solids.surfaceHeight(x, z, y + StepHeight);
  if (height < -0.001) report('below the ground');
  // The highest bridge is less than 4 m above the river.
  if (height > 5) report('floating');
  for (const block of solids.blocks.at(x, z)) {
    if (block.top > y + StepHeight + 0.01 && block.bottom < y + BodyHeight - 0.01 && block.probe(x, z, away) < Radius - 0.01) report('inside a wall');
  }
}

function checkCamera() {
  const { x, y, z } = camera.position;
  if (y < solids.surfaceHeight(x, z, y + 0.2)) report('camera under the ground');
  for (const block of solids.blocks.at(x, z)) {
    if (y <= block.bottom || y >= block.top) continue;
    const gap = block.probe(x, z, away);
    closest = Math.min(closest, gap);
    // The corners of the picture reach 0.17 m from the camera on a wide phone.
    if (gap < 0.18) report('camera in a wall');
  }
}

function report(name) {
  if (!problems.has(name)) problems.set(name, []);
  problems.get(name).push(`${player.position.x.toFixed(2)}, ${player.position.z.toFixed(2)}`);
}

/** The same numbers for the same seed, so that a problem can be repeated. */
function random() {
  state = (state * 1103515245 + 12345) & 0x7fffffff;
  return state / 0x7fffffff;
}

/** Roads and the railway bank lie on top of the ground. Same file layout as readMeshes in src/world.js. */
function addRoads(file) {
  const headerLength = new DataView(file).getUint32(0, true);
  let at = 4 + headerLength;
  const take = (Type, length) => {
    const array = new Type(file, at, length);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };
  for (const { name, solid, vertices, uv, indices, small } of JSON.parse(Buffer.from(file, 4, headerLength))) {
    const points = take(Float32Array, vertices * 3);
    take(Int8Array, vertices * 4);
    if (uv !== 'none') take(uv === 'unit' ? Uint16Array : Float32Array, vertices * 2);
    const corners = take(small ? Uint16Array : Uint32Array, indices);
    if (solid && /^(Road|Lanes|Ballast)_/.test(name)) solids.addSurface(points, corners);
  }
}
