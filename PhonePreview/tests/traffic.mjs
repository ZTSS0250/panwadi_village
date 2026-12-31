// Lets the vehicles drive for a long time and looks for contacts, for vehicles that hang somewhere, and for how they treat somebody on the road. Without a picture.
// Usage: node tests/traffic.mjs <PanwadiHomecoming folder> [minutes] [seed]
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, context, next) => (url.includes('/PhonePreview/src/') ? next(url, { ...context, format: 'module' }) : next(url, context)) });
const { Traffic } = await import('../src/traffic.js'), { readShapes } = await import('./shapes.mjs');
const [project, minutes = '12', seed = '1'] = process.argv.slice(2), { traffic: plan } = JSON.parse(fs.readFileSync(path.join(project, 'Assets/Maps/panwadi_map.json'), 'utf8'));
let state = Number(seed) * 7919 + 1;
const random = () => (state = (state * 16807) % 2147483647) / 2147483647, Step = 1 / 30, problems = [];
const flat = { surfaceHeight: () => 0 }, shapes = readShapes(project), traffic = new Traffic(plan, shapes, flat, random);

/** Corners of the box around one vehicle or trolley. */
function corners({ x, z, heading, shape: { width, front, back, middle } }) {
  const sin = Math.sin(heading), cos = -Math.cos(heading), half = width / 2;
  return [[front, half], [front, -half], [-back, -half], [-back, half]].map(([along, side]) => [x + sin * (along - middle) + cos * side, z + cos * (along - middle) - sin * side]);
}

/** How deep two boxes overlap, 0 if they do not. */
function overlap(a, b) {
  let least = Infinity;
  for (const box of [a, b]) for (let i = 0; i < 2; i++) {
    const nx = box[i + 1][1] - box[i][1], nz = box[i][0] - box[i + 1][0], length = Math.hypot(nx, nz), reach = points => points.map(([x, z]) => (x * nx + z * nz) / length);
    const [p, q] = [reach(a), reach(b)], depth = Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q));
    if (depth <= 0) return 0;
    least = Math.min(least, depth);
  }
  return least;
}

const contacts = new Map();
let deepest = 0, longestStand = 0, stands = null, busiest = 0, fewest = Infinity, spent = 0, thinks = 0, sharpest = 0;
const lookAtAll = time => {
  const parts = traffic.vehicles.flatMap(vehicle => [vehicle, vehicle.trolley].filter(Boolean).map(part => ({ vehicle, box: corners(part), x: part.x, z: part.z })));
  for (let i = 0; i < parts.length; i++) for (let k = i + 1; k < parts.length; k++) {
    if (parts[i].vehicle === parts[k].vehicle || Math.abs(parts[i].x - parts[k].x) > 12 || Math.abs(parts[i].z - parts[k].z) > 12) continue;
    const depth = overlap(parts[i].box, parts[k].box), [a, b] = [parts[i].vehicle, parts[k].vehicle], key = `${a.id} ${b.id}`;
    if (depth > 0.05) {
      if (!contacts.has(key)) contacts.set(key, { depth, text: `${Math.round(time)} s: ${a.kind} (${a.route.name}, ${a.speed.toFixed(1)} m/s, at ${a.at.toFixed(0)}, sideways ${a.sideways.toFixed(1)}) and ${b.kind} (${b.route.name}, ${b.speed.toFixed(1)} m/s, at ${b.at.toFixed(0)}, sideways ${b.sideways.toFixed(1)}) near ${Math.round(parts[i].x)}, north ${Math.round(-parts[i].z)}` });
      contacts.get(key).depth = Math.max(contacts.get(key).depth, depth);
      deepest = Math.max(deepest, depth);
    }
  }
  for (const vehicle of traffic.vehicles) if (vehicle.standing > longestStand && vehicle.haltFor <= 0) [longestStand, stands] = [vehicle.standing, `${vehicle.kind} (${vehicle.route.name}) at ${vehicle.at.toFixed(0)} m near ${Math.round(vehicle.x)}, north ${Math.round(-vehicle.z)}`];
};

// First nobody is about.
const nobody = { x: 1e5, z: 1e5 }, seconds = Number(minutes) * 60, driven = new Map(), last = new Map();
for (let time = 0, step = 0; time < seconds; time += Step, step++) {
  const begin = performance.now();
  traffic.update(Step, nobody);
  spent += performance.now() - begin;
  thinks++;
  if (step % 6 === 0) lookAtAll(time);
  for (const vehicle of traffic.vehicles) {
    const before = last.get(vehicle.id);
    if (before !== undefined && vehicle.kind !== 'motorcycle') sharpest = Math.max(sharpest, Math.abs(Math.atan2(Math.sin(vehicle.heading - before), Math.cos(vehicle.heading - before))) / Step / Math.max(1, vehicle.speed));
    last.set(vehicle.id, vehicle.heading);
  }
  busiest = Math.max(busiest, traffic.vehicles.length);
  if (time > 60) fewest = Math.min(fewest, traffic.vehicles.length);
  if (step % 300 === 0) for (const { route, speed } of traffic.vehicles) driven.set(route.name, [...(driven.get(route.name) ?? []), speed]);
}

console.log(`${minutes} minutes: ${fewest} to ${busiest} vehicles, ${(spent / thinks).toFixed(3)} ms for each step`);
for (const [name, speeds] of driven) console.log(`  ${name.padEnd(32)} ${(speeds.length / (seconds / 10)).toFixed(1)} vehicles, ${(speeds.reduce((sum, v) => sum + v, 0) / speeds.length).toFixed(1)} m/s`);
console.log(`Contacts: ${contacts.size}, deepest ${deepest.toFixed(2)} m. Longest stand ${longestStand.toFixed(0)} s: ${stands}. Squeezed past ${traffic.troubles.squeezed}, gave up ${traffic.troubles.gaveUp}. Fastest turn ${sharpest.toFixed(2)} per metre.`);
for (const { text, depth } of [...contacts.values()].slice(0, 12)) console.log(`  ${depth.toFixed(2)} m ${text}`);
if (deepest > 0.3) problems.push('Vehicles run into each other.');
if (longestStand > 45) problems.push('A vehicle hangs somewhere.');
if (traffic.troubles.gaveUp) problems.push('A vehicle gave up.');

/** Far enough for a driver to stop without a shock. */
function distanceAhead({ speed }) {
  return 9 + speed * 1.4 + speed ** 2 / 7;
}

// Then somebody steps in front of the next vehicle on each road, stays for a while and goes away.
let horns = 0;
traffic.onHorn = () => horns++;
for (const name of ['Highway to Konta', 'Konta to the highway', 'NH52 to the south-west, trucks', 'NH52 to the north-east, cars']) {
  contacts.clear();
  let vehicle;
  for (let i = 0; i < 60 * 30 * 4 && !vehicle; i++) {
    traffic.update(Step, nobody);
    // One that does not overtake just now, with nobody between it and the place where somebody will stand.
    vehicle = traffic.vehicles.find(one => one.route.name === name && one.at > 200 && one.at < one.route.length - 700 && one.speed > 3 && one.aim > -1 && !traffic.vehicles.some(other => other !== one && Math.hypot(other.x - one.x, other.z - one.z) < distanceAhead(one) + 25 && Math.sin(one.heading) * (other.x - one.x) - Math.cos(one.heading) * (other.z - one.z) > 0));
  }
  if (!vehicle) {
    problems.push(`No vehicle on "${name}".`);
    continue;
  }

  const ahead = distanceAhead(vehicle), place = vehicle.route.place(vehicle.front + ahead, 0, { x: 0, z: 0 }), person = { x: place.x, z: place.z }, before = vehicle.speed;
  let nearest = Infinity;
  for (let time = 0; time < 14; time += Step) {
    traffic.update(Step, person);
    for (const other of traffic.vehicles) for (const part of [other, other.trolley]) if (part) for (let i = 0; i < part.circles.length; i += 2) nearest = Math.min(nearest, Math.hypot(part.circles[i] - person.x, part.circles[i + 1] - person.z) - part.shape.width / 2 - 0.35);
  }
  lookAtAll(0);
  const stood = vehicle.speed;
  let fastest = 0;
  for (let time = 0; time < 12; time += Step) {
    traffic.update(Step, nobody);
    fastest = Math.max(fastest, vehicle.speed);
  }
  console.log(`${name}: ${vehicle.kind} at ${before.toFixed(1)} m/s, somebody ${ahead.toFixed(0)} m ahead: nearest ${nearest.toFixed(2)} m, then ${stood.toFixed(1)} m/s, at most ${fastest.toFixed(1)} m/s in the 12 s after they left, contacts ${contacts.size}`);
  if (nearest < 0.1) problems.push(`A vehicle ran into somebody on "${name}".`);
  if (contacts.size) problems.push(`Vehicles ran into each other behind somebody on "${name}".`);
  // Not at the end of that time, when it may have to wait for others.
  if (fastest < 1.5) problems.push(`Nobody drives on after somebody left "${name}".`);
}
console.log(`${horns} times a horn`);
if (!horns) problems.push('No horn.');

for (const problem of problems) console.log(`FAILED: ${problem}`);
console.log(problems.length ? 'The traffic test failed.' : 'The traffic test passed.');
process.exit(problems.length ? 1 : 0);
