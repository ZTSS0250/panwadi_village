// Lets the birds fly for a while around a player who walks through the lanes, without drawing.
// Usage: node birds.mjs <work folder> [minutes of play]      (needs the bake stage of tools/build.mjs)
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [work, minutes = '20'] = process.argv.slice(2);
const three = pathToFileURL(path.resolve(work, 'node_modules/three/build/three.module.js')).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: three, shortCircuit: true } : next(name, context)) });
const { Scene } = await import('three');
const { Birds } = await import('../src/birds.js');
const { Solids } = await import('../src/solids.js');

const load = name => {
  const file = fs.readFileSync(path.join(work, 'www', name));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
};
const readJson = name => JSON.parse(Buffer.from(load(name)));
const solids = new Solids(readJson('place.json'), new Int16Array(load('ground.bin'), 0, 1025 * 1025), readJson('solids.json'));
const lanes = readJson('plan.json').filter(({ kind }) => kind === 'lane').map(({ points }) => points);
const birds = new Birds(new Scene(), readJson('birds.json'), readJson('perches.json'), solids);

const seconds = 1 / 30, frames = Number(minutes) * 60 * 30, seen = {}, close = {}, inside = {}, problems = new Map();
const problem = (name, bird, frame) => {
  if (!problems.has(name)) problems.set(name, []);
  problems.get(name).push(`${bird.kind} at ${bird.position.x.toFixed(1)}, ${bird.position.y.toFixed(1)}, ${bird.position.z.toFixed(1)}, second ${(frame * seconds).toFixed(1)}`);
};
const count = (table, kind) => { table[kind] = (table[kind] || 0) + 1; };
const before = new Map();
// Around somebody who has just travelled everything is new.
let sinceTravel = 0;
const player = { x: 0, y: 0, z: 0, heading: 0 };
let lane = 0, at = 0, flying = 0, busy = 0;

for (let frame = 0; frame < frames; frame++) {
  // From corner to corner of one lane after the other, at 1.5 m each second.
  const points = lanes[lane], x = points[at], z = -points[at + 1], away = Math.hypot(x - player.x, z - player.z);
  if (away < 0.1 || away > 200) {
    if (away > 200) Object.assign(player, { x, z }), sinceTravel = 0;
    at += 2;
    if (at >= points.length) {
      lane = (lane + 7) % lanes.length;
      at = 0;
      Object.assign(player, { x: lanes[lane][0], z: -lanes[lane][1] });
      sinceTravel = 0;
    }
  } else {
    player.heading = Math.atan2(x - player.x, player.z - z);
    player.x += ((x - player.x) / away) * Math.min(away, 1.5 * seconds);
    player.z += ((z - player.z) / away) * Math.min(away, 1.5 * seconds);
  }

  player.y = solids.surfaceHeight(player.x, player.z);
  // Two hours of the night and some rain in between.
  const minute = (frame * seconds) / 60 % 10, hour = minute < 8 ? 9 : 21, rain = minute > 6 && minute < 7 ? 1 : 0, start = performance.now();
  birds.update(seconds, player, { hour }, { rain });
  busy += performance.now() - start;

  for (const bird of birds.all) {
    const last = before.get(bird);
    if (bird.isShown) {
      const { x, y, z } = bird.position;
      if (![x, y, z, bird.heading, bird.pitch, bird.bank, bird.fold, bird.effort].every(Number.isFinite)) problem('not a number', bird, frame);
      if (Math.hypot(x - player.x, z - player.z) < 80) count(seen, bird.kind);
      if (Math.hypot(x - player.x, z - player.z) < 25) count(close, bird.kind);
      const isNear = Math.hypot(x - player.x, z - player.z) < 55;
      if (last && sinceTravel > 2 && isNear && (last.isShown ? bird.position.distanceTo(last.position) > 0.75 : true)) problem(last.isShown ? 'jumped' : 'appeared before his eyes', bird, frame);
      if (y < solids.surfaceHeight(x, z, y + 0.5) - 0.02) problem('under the ground', bird, frame);
      if (!bird.isSitting && bird.fold < 0.5) {
        flying++;
        if (solids.touches(x, y + 0.1, z, 0.05)) count(inside, bird.kind);
      }
    }

    if (!bird.isShown && last?.isShown && sinceTravel > 2 && Math.hypot(last.position.x - player.x, last.position.z - player.z) < 55) problem('vanished before his eyes', bird, frame);
    before.set(bird, { isShown: bird.isShown, position: bird.position.clone() });
  }

  sinceTravel += seconds;
}

const share = table => Object.entries(table).map(([kind, n]) => `${kind} ${(n / frames).toFixed(1)}`).join(', ') || 'none';
console.log(`${minutes} minutes: on average within 80 m: ${share(seen)}`);
console.log(`within 25 m: ${share(close)}`);
console.log(`time in walls, roofs or trunks while flying: ${((100 * Object.values(inside).reduce((a, b) => a + b, 0)) / flying).toFixed(2)} % (${JSON.stringify(inside)} of ${flying})`);
console.log(`${(busy / frames).toFixed(3)} ms each frame on this computer`);
for (const [name, where] of problems) console.log(`PROBLEM ${name}: ${where.length} times, first ${where[0]}, last ${where[where.length - 1]}`);
if (!problems.size) console.log('No problems');
process.exitCode = problems.size ? 1 : 0;
