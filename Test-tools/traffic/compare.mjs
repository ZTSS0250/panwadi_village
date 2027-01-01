// Compares the traffic of the Unity project with PhonePreview/src/traffic.js by numbers: the models, the lines of all routes with their speeds and heights, and where every vehicle is at any time.
// Both get the same dice, the same steps and the same player, who stands in front of vehicles, beside a road, near the edge of the map, and in the way until there is a long queue.
// Once both count with 64 bits: then only a slip in the rules can make a difference. And once as they are, with 32 bits in C#: there rounding makes small differences.
// Usage: node compare.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder> [exact | shipped | both] [seed ...]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readShapes } from '../../PhonePreview/tests/shapes.mjs';
import { compile, run } from './compile.mjs';

const [libraries, project, folder, which = 'both', ...seeds] = process.argv.slice(2);
// Together these two make every rule of traffic.js run. With the first one alone, nobody ever stands side by side with another one.
const Seeds = ['1', '5'];
const Source = path.join(import.meta.dirname, '../../PhonePreview/src'), Models = path.join(project, 'Assets/Models/Vehicles');
const { traffic: plan } = JSON.parse(fs.readFileSync(path.join(project, 'Assets/Maps/panwadi_map.json'), 'utf8')), shapes = readShapes(project);
const models = fs.readdirSync(Models).filter(name => name.endsWith('.bytes')).map(name => path.basename(name, '.bytes'));
const Nowhere = { east: 1e5, height: 0, north: 1e5 };
// The numbers that Program.cs writes for each vehicle. Those of the trolley are 0 for most.
const Body = ['east', 'height', 'north', 'heading', 'pitch', 'roll', 'back circle east', 'back circle north', 'front circle east', 'front circle north'];
const Fields = ['id', 'model', 'colour', 'at', 'sideways', 'aim', 'speed', 'acceleration', 'standing', 'rolled', 'steering', 'lean', ...Body, 'trolley', 'trolley colour', 'trolley rolled', ...Body.map(name => `trolley ${name}`)];

/** The same land as in Program.cs. */
const roadHeight = (east, north) => 5 * Math.sin(east / 40) + 2 * Math.cos(north / 55);

/** The numbers of Program.cs, one after the other. */
class Record {
  at = 0;

  constructor(file) {
    const { buffer, byteOffset, length } = fs.readFileSync(file);
    this.numbers = new Float64Array(buffer.slice(byteOffset, byteOffset + length));
  }

  take(count) {
    return this.numbers.subarray(this.at, (this.at += count));
  }
}

/** The largest difference of each kind of number. */
class Differences {
  largest = new Map();

  add(what, mine, theirs) {
    let difference = mine === theirs ? 0 : Math.abs(mine - theirs);
    if (what.endsWith('heading')) difference = Math.abs(Math.atan2(Math.sin(mine - theirs), Math.cos(mine - theirs)));
    if (!(difference <= (this.largest.get(what) ?? -1))) this.largest.set(what, Number.isNaN(difference) ? Infinity : difference);
  }

  get most() {
    return Math.max(...this.largest.values());
  }

  toString() {
    return [...this.largest].filter(([, difference]) => difference > 0).map(([what, difference]) => `${what} ${difference.toPrecision(2)}`).join(', ') || 'none';
  }
}

const problems = [];
for (const isExact of [true, false]) {
  if (which === (isExact ? 'shipped' : 'exact')) continue;
  const program = compile(libraries, project, folder, isExact), Traffic = await load(isExact), [script, file] = ['script.bin', 'record.bin'].map(name => path.join(path.dirname(program), name));
  console.log(isExact ? 'With 64 bits on both sides' : 'As they are, with 32 bits in C#');
  for (const seed of seeds.length ? seeds : Seeds) {
    const { routes, moments, steps, counts, minutes } = drive(Traffic, Number(seed));
    fs.writeFileSync(script, Float64Array.from(steps));
    run(program, ['replay', project, seed, script, file]);
    console.log(`Seed ${seed}, ${minutes.toFixed(1)} minutes: ${Object.entries(counts).map(([what, count]) => `${what} ${count}`).join(', ')}`);
    const record = new Record(file);
    compareModels(record, isExact);
    compareRoutes(record, routes, isExact);
    compareCourses(record, moments, isExact);
    if (record.at !== record.numbers.length) problems.push('The program did not write as many numbers as expected.');
  }
}

for (const problem of new Set(problems)) console.log(`FAILED: ${problem}`);
console.log(problems.length ? 'The comparison failed.' : 'The comparison passed.');
process.exit(problems.length ? 1 : 0);

/** A copy of traffic.js. For the exact comparison it keeps 64 bits everywhere. */
async function load(isExact) {
  const copy = name => path.resolve(folder, isExact ? 'exact' : 'shipped', name.replace('.js', '.mjs')), text = fs.readFileSync(path.join(Source, 'traffic.js'), 'utf8').replace("'./motion.js'", "'./motion.mjs'");
  fs.copyFileSync(path.join(Source, 'motion.js'), copy('motion.js'));
  fs.writeFileSync(copy('traffic.js'), isExact ? text.replaceAll('Float32Array', 'Float64Array') : text);
  return (await import(pathToFileURL(copy('traffic.js')))).Traffic;
}

/** Lets the traffic of the preview drive. Writes down every step of the player, and twice a second where the vehicles are. */
function drive(Traffic, seed) {
  const counts = { waits: 0, 'gives way': 0, halts: 0, overtakes: 0, 'drops back': 0, horns: 0, 'squeezes past': 0, 'gives up': 0, 'most vehicles': 0 };
  /** Counts what happens. And it keeps a vehicle that finds no room for the next try, as Traffic.cs does so that waiting costs no memory. */
  class Counting extends Traffic {
    create(route, at) {
      return at > 0 ? super.create(route, at) : (route.next ??= super.create(route, at));
    }

    spawn(route, ...rest) {
      const before = this.vehicles.length;
      super.spawn(route, ...rest);
      if (this.vehicles.length > before) route.next = null;
    }

    waitAtNarrows(vehicle, look, stopAt) {
      super.waitAtNarrows(vehicle, look, metres => (counts.waits++, stopAt(metres)));
    }

    giveWay(vehicle, look, stopAt) {
      super.giveWay(vehicle, look, metres => (counts['gives way']++, stopAt(metres)));
    }

    halt(vehicle, stopAt) {
      super.halt(vehicle, metres => (counts.halts++, stopAt(metres)));
    }

    passOthers(vehicle, look) {
      const { aim } = vehicle;
      super.passOthers(vehicle, look);
      if (aim > -1 && vehicle.aim < -1) counts.overtakes++;
      if (vehicle.beside < Infinity) counts['drops back']++;
    }
  }

  let state = seed * 7919 + 1;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647, steps = [], moments = [];
  const traffic = new Counting(plan, shapes, { surfaceHeight: (x, z) => roadHeight(x, -z) }, random), first = traffic.vehicles[0].id, places = player(traffic, seed);
  traffic.onHorn = () => counts.horns++;
  let time = 0, due = 0;
  for (let place = places.next(); !place.done; ) {
    // Between 14 and 85 pictures a second. All these numbers are exact with 32 bits too.
    const seconds = (12 + ((steps.length * 7) % 61)) / 1024, { east, height, north, darkness = 0 } = place.value;
    time += seconds;
    const isWritten = time >= due;
    if (isWritten) due = time + 0.5;
    traffic.update(seconds, { x: east, y: height, z: -north }, darkness);
    steps.push(seconds, east, height, north, darkness, isWritten ? 1 : 0);
    counts['most vehicles'] = Math.max(counts['most vehicles'], traffic.vehicles.length);
    if (isWritten) {
      const { squeezed, gaveUp } = traffic.troubles;
      moments.push({ time, totals: { vehicles: traffic.vehicles.length, horns: counts.horns, 'squeezes past': squeezed, 'gives up': gaveUp, ...Object.fromEntries(traffic.routes.map(({ spawnIn }, i) => [`next vehicle of route ${i} in`, spawnIn])) }, vehicles: traffic.vehicles.map(vehicle => numbersOf(vehicle, first)) });
    }
    place = places.next(seconds);
  }

  Object.assign(counts, { 'squeezes past': traffic.troubles.squeezed, 'gives up': traffic.troubles.gaveUp });
  return { routes: traffic.routes, moments, steps, counts, minutes: time / 60 };
}

/** Where the player is, step by step. "yield" gives back how long the last step was. */
function* player(traffic, seed) {
  function* stay(place, seconds) {
    for (let time = 0; time < seconds; ) time += yield place;
  }
  /** A place on a road or beside it, in numbers that are exact with 32 bits too. */
  const beside = (route, at, sideways) => {
    const { x, z } = route.place(at, sideways, {}), [east, height, north] = [x, route.height(at, {}), -z].map(value => Math.round(value * 64) / 64);
    return { east, height, north };
  };
  /** The next vehicle on a road that he can step in front of. */
  const find = route => traffic.vehicles.find(one => one.route === route && one.at > 200 && one.at < route.length - 500 && one.speed > 3 && one.aim > -1);

  yield* stay(Nowhere, 40);
  for (let i = seed; i < seed + 7; i++) {
    const route = traffic.routes[(i * 2) % traffic.routes.length];
    for (let time = 0; time < 40 && !find(route); ) time += yield Nowhere;
    const vehicle = find(route);
    if (!vehicle) continue;
    const at = vehicle.front + 9 + vehicle.speed * 1.4 + vehicle.speed ** 2 / 7;
    yield* stay(beside(route, at, 0.3), 14);
    // He steps aside, but stays close to the road.
    yield* stay(beside(route, at, 1.9), 5);
    yield* stay(Nowhere, 5);
  }

  // Nobody may appear before his eyes.
  yield* stay(beside(traffic.routes[seed % 4], 60, 5), 30);
  // Until the last ones in the queue give up.
  yield* stay(beside(traffic.routes[0], 1500, -0.4), 200);
  yield* stay({ ...Nowhere, darkness: 0.75 }, 40);
}

/** The same numbers as Program.cs writes for a vehicle. */
function numbersOf(vehicle, first) {
  const body = ({ x, y, z, heading, pitch, roll, circles }) => [x, y, -z, heading, pitch, roll, circles[0], -circles[1], circles.at(-2), -circles.at(-1)], { trolley } = vehicle;
  return [vehicle.id - first, models.indexOf(vehicle.model), vehicle.colour, vehicle.at, vehicle.sideways, vehicle.aim, vehicle.speed, vehicle.acceleration, vehicle.standing, vehicle.rolled, vehicle.steering, vehicle.lean, ...body(vehicle),
    ...(trolley ? [trolley.isLoaded ? 2 : 1, trolley.colour, trolley.rolled, ...body(trolley)] : Array(3 + Body.length).fill(0))];
}

/** What VehicleModel.cs finds in the headers of the model files. */
function compareModels(record, isExact) {
  const differences = new Differences(), letters = text => [...text].map(letter => letter.charCodeAt(0)), list = places => [places.length, ...places.flat()];
  for (const model of models) {
    const file = fs.readFileSync(path.join(Models, `${model}.bytes`)), end = 4 + file.readUInt32LE(0), { kind, as, share, colours, size, shape, parts, lamps = [], tails = [] } = JSON.parse(file.toString('utf8', 4, end));
    const numbers = [end, share, ...size, ...['width', 'front', 'back', 'axles', 'middle', 'hitch', 'pull'].map(name => shape[name] ?? 0), ...letters(kind + as + colours.join('')), parts.length,
      ...parts.flatMap(({ name, radius = 0, places = [], levels }) => [...letters(name), radius, ...list(places), ...levels.flatMap(({ vertices, indices }) => [vertices, indices])]), ...list(lamps), ...list(tails)];
    const mine = record.take(numbers.length);
    numbers.forEach((number, i) => differences.add(model, mine[i], number));
  }
  console.log(`  Largest differences in the ${models.length} models: ${differences}`);
  if (differences.most > (isExact ? 1e-12 : 1e-6)) problems.push('The models differ.');
}

function compareRoutes(record, routes, isExact) {
  const differences = new Differences(), way = {}, found = {};
  const check = numbers => {
    const mine = record.take(Object.keys(numbers).length);
    Object.entries(numbers).forEach(([what, number], i) => differences.add(what, mine[i], Number(number)));
  };
  for (const route of routes) {
    check({ length: route.length, exit: route.exit, 'narrow places': route.roomUntil.length, joins: route.joins.length });
    for (const until of route.roomUntil) check({ 'room behind a narrow place': until });
    for (const { other, at, stop, meets } of route.joins) check({ 'joins route': other, 'joins at': at, 'stops at': stop, 'meets at': meets });
    for (let i = 0; i <= route.length; i++) check({ 'line east': route.x[i], 'line north': -route.z[i], 'speed limit': route.speeds[i], height: route.height(i, way), tilt: way.tilt });
    // Also between the samples and beyond both ends, and beside the line. These numbers are exact in both programs, and never half way between two samples.
    for (let at = -20.625; at < route.length + 40; at += 23.75) {
      const { x, z, dx, dz } = route.place(at, (at % 7) - 3, {}), height = route.height(at, way), isFound = route.find(x, z, at - 9, at + 14, found), isBehind = route.find(x, z, at + 3, at + 20, {});
      check({ 'place east': x, 'place north': -z, 'way east': dx, 'way north': -dz, 'speed between': route.valueAt(route.speeds, at), 'height between': height, 'tilt between': way.tilt, 'room to the left': route.roomBetween(at, at + 17), 'is highway': route.isHighway(at),
        'is found': isFound, 'found at': found.at, 'found sideways': found.side, 'is found behind': isBehind });
    }
  }
  console.log(`  Largest differences on the ${routes.reduce((sum, { length }) => sum + length, 0)} m of the routes: ${differences}`);
  // With 32 bits, the last digits of the line change the speed by some centimetres per second where a bend is hardly one.
  if (differences.most > (isExact ? 1e-9 : 0.05)) problems.push('The lines of the routes differ.');
}

function compareCourses(record, moments, isExact) {
  const differences = new Differences(), [east, north] = [Fields.indexOf('east'), Fields.indexOf('north')], checked = [];
  for (const { time, totals, vehicles } of moments) {
    const mine = record.take(Object.keys(totals).length), others = new Map(vehicles.map(vehicle => [vehicle[0], vehicle])), apart = [];
    Object.entries(totals).forEach(([what, number], i) => differences.add(what, mine[i], number));
    for (let i = 0; i < mine[0]; i++) {
      const vehicle = record.take(Fields.length), other = others.get(vehicle[0]);
      others.delete(vehicle[0]);
      apart.push(other ? Math.hypot(vehicle[east] - other[east], vehicle[north] - other[north]) : Infinity);
      if (other) Fields.forEach((what, k) => differences.add(what, vehicle[k], other[k]));
    }
    checked.push({ time, vehicles: mine[0], missing: others.size, apart: apart.sort((a, b) => a - b) });
  }

  if (isExact) {
    console.log(`  Largest differences of ${checked.reduce((sum, { vehicles }) => sum + vehicles, 0)} vehicles at ${checked.length} moments: ${differences}`);
    if (differences.most > 1e-6 || checked.some(({ missing }) => missing)) problems.push('The vehicles do not take the same course.');
    return;
  }

  // The first ones begin up to 0.2 m elsewhere: the way between two of them is a rounded speed times many seconds. Later ones are much closer.
  for (const until of [10, 60, 240, 480]) {
    const { time, vehicles, missing, apart } = checked.findLast(moment => moment.time <= until);
    console.log(`  After ${time.toFixed(0).padStart(3)} s: ${vehicles} vehicles, half of them less than ${apart[apart.length >> 1].toFixed(4)} m from where they are in the preview, the furthest ${apart.at(-1).toFixed(2)} m, missing ${missing}`);
    // After a long time a rounding error may decide who goes first, and then a whole group differs.
    if (until <= 60 && (missing || apart.filter(metres => metres < 0.5).length < vehicles * 0.9)) problems.push(`After ${until} s the vehicles are not where they are in the preview.`);
  }
}
