// Compares what the Unity project plays with what PhonePreview/src/sounds.js plays: each single sound with its loudness, side, tone, speed and moment, and every loop and vehicle that can be heard.
// Both get the same dice, the same pictures per second, the same player, weather and hours, first the same traffic and then the same vehicles moved by hand.
// Then the limiter that all of it goes through: how loud it lets something be that stays equally loud.
// Once both count with 64 bits: then only a slip in the rules can make a difference. And once as they are, with 32 bits in C#.
// Usage: node compare.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder> [exact | shipped | both] [seed ...]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readShapes } from '../../PhonePreview/tests/shapes.mjs';
import { compile, run } from './compile.mjs';

const [libraries, project, folder, which = 'both', ...seeds] = process.argv.slice(2);
const Seeds = ['1', '2'];
const Source = path.join(import.meta.dirname, '../../PhonePreview/src'), read = name => fs.readFileSync(path.join(project, 'Assets', name), 'utf8');
const map = JSON.parse(read('Maps/panwadi_map.json')), plan = JSON.parse(read('Settings/soundscape.json')), shapes = readShapes(project), kinds = plan.engines.map(({ kind }) => kind);
const [Menu, Arriving, Exploring, Paused] = [0, 1, 2, 3];
// Unity gives each ear 71 % of a recording with one channel, so what comes from all around is played louder there.
const BothEars = Math.SQRT2;
// Seconds. A vehicle begins to sound a little differently in both programs, and so does everything after the sound was switched on again. This much later nothing of that is left.
const Settled = 1.2;
// Nobody hears anything softer, and at the end each program stops a sound in its own way.
const Silent = 0.004;
// Decibels. Nobody hears such a small difference.
const SameLoudness = 0.1;

/** A number of the browser's sound that flows to another one. */
class Parameter {
  constructor(context, value) {
    Object.assign(this, { context, to: value, from: value, since: 0, smooth: 1 });
  }

  get value() {
    return this.to + (this.from - this.to) * Math.exp((this.since - this.context.currentTime) / this.smooth);
  }

  set value(value) {
    this.to = this.from = value;
  }

  setTargetAtTime(to, since, smooth) {
    Object.assign(this, { from: this.value, to, since, smooth });
  }
}

/** Just enough of a browser's sound to see what is asked of it. */
class AudioContext {
  static last = null;
  currentTime = 0;
  state = 'suspended';
  destination = {};
  /** Everything that sounds once: number of the recording, loudness, side, highest tone, speed and delay. */
  begun = [];

  constructor() {
    AudioContext.last = this;
  }

  async resume() {
    this.state = 'running';
  }

  async suspend() {
    this.state = 'suspended';
  }

  node(parameters) {
    const node = { connect: next => { node.next = next; }, disconnect() {} };
    for (const [name, value] of Object.entries(parameters)) node[name] = new Parameter(this, value);
    return node;
  }

  createGain = () => this.node({ gain: 1 });
  createStereoPanner = () => this.node({ pan: 0 });
  createBiquadFilter = () => this.node({ frequency: 350, Q: 1 });
  createDynamicsCompressor = () => this.node({ threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 });

  createBufferSource() {
    const source = Object.assign(this.node({ playbackRate: 1 }), {
      stop() {},
      start: (when, from) => {
        if (source.loop) return;
        const { next: filter } = source, { next: gain } = filter, { next: side } = gain;
        this.begun.push([from / Apart, gain.gain.value * side.next.gain.value, side.pan.value, filter.frequency.value, source.playbackRate.value, when - this.currentTime]);
      }
    });
    return source;
  }
}

/** The recordings in the order of their files. In the file that holds all of them, each one begins so many seconds after the last one. That tells which one is played. */
const Apart = 1000, clips = fs.readdirSync(path.join(project, 'Assets/Audio')).filter(name => name.endsWith('.wav')).map(name => name.slice(0, -4)).sort(), places = {};
clips.forEach((clip, i) => (places[clip.slice(0, clip.lastIndexOf('_'))] ??= { cuts: [] }).cuts.push([i * Apart, 1]));

/** The largest difference of each kind of number, and how many of them are too large. */
class Differences {
  largest = new Map();
  count = 0;
  tooLarge = 0;

  /** @param allowed how far two tones in hertz may be apart, and two of all other numbers */
  constructor(allowed) {
    this.allowed = allowed;
  }

  add(what, mine, theirs) {
    const difference = mine === theirs ? 0 : Math.abs(mine - theirs);
    if (!(difference <= (this.largest.get(what) ?? -1))) this.largest.set(what, Number.isNaN(difference) ? Infinity : difference);
    this.count++;
    if (!(difference <= this.allowed[what.endsWith('tone') ? 0 : 1])) this.tooLarge++;
  }

  toString() {
    return [...this.largest].map(([what, difference]) => `${what} ${difference.toPrecision(2)}`).join(', ') || 'none';
  }
}

const problems = [];
Object.assign(globalThis, { AudioContext, OfflineAudioContext: class { decodeAudioData = async () => ({}); }, document: { hidden: false } });
for (const isExact of [true, false]) {
  if (which === (isExact ? 'shipped' : 'exact')) continue;
  const program = compile(libraries, project, folder, isExact), modules = await load(isExact), [script, file] = ['script.bin', 'record.bin'].map(name => path.join(path.dirname(program), name));
  console.log(isExact ? 'With 64 bits on both sides' : 'As they are, with 32 bits in C#');
  for (const seed of seeds.length ? seeds : Seeds) {
    const { frames, steps, limiter } = await listen(modules, Number(seed));
    fs.writeFileSync(script, Float64Array.from(steps));
    run(program, ['replay', project, seed, script, file]);
    compare(frames, limiter, file, seed, isExact);
  }
}

for (const problem of new Set(problems)) console.log(`FAILED: ${problem}`);
console.log(problems.length ? 'The comparison failed.' : 'The comparison passed.');
process.exit(problems.length ? 1 : 0);

/** Copies of sounds.js and traffic.js. For the exact comparison they keep 64 bits everywhere. */
async function load(isExact) {
  const work = path.resolve(folder, isExact ? 'exact' : 'shipped');
  const copy = (name, change) => {
    const target = path.join(work, name.replace('.js', '.mjs')), text = change(fs.readFileSync(path.join(Source, name), 'utf8').replace("'./motion.js'", "'./motion.mjs'"));
    fs.writeFileSync(target, isExact ? text.replaceAll('Float32Array', 'Float64Array') : text);
    return pathToFileURL(target);
  };
  copy('motion.js', text => text);
  // Both programs begin a loop anywhere in its recording, but not in the same moment. So no dice are thrown for that here, and none in StandIns.cs.
  const sounds = copy('sounds.js', text => replaceOnce(text, 'from + Math.random() * length', 'from'));
  const traffic = copy('traffic.js', text => `${text}\nexport { Drivers };\n`);
  return { ...(await import(sounds)), ...(await import(traffic)) };
}

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`sounds.js has changed: "${from}" is not in it exactly once.`);
  return text.replace(from, to);
}

/** Lets the preview play. Returns what it plays in each picture, and the same moments for Program.cs. */
async function listen({ Sounds, Traffic, Drivers }, seed) {
  const dice = () => { let state = seed * 7919 + 1; return () => (state = (state * 16807) % 2147483647) / 2147483647; };
  /** Keeps a vehicle that finds no room for the next try, as Traffic.cs does so that waiting costs no memory. */
  class Keeping extends Traffic {
    create(route, at) {
      return at > 0 ? super.create(route, at) : (route.next ??= super.create(route, at));
    }

    spawn(route, ...rest) {
      const before = this.vehicles.length;
      super.spawn(route, ...rest);
      if (this.vehicles.length > before) route.next = null;
    }
  }

  const traffic = new Keeping(map.traffic, shapes, { surfaceHeight: () => 0 }, dice()), trees = [];
  for (let i = 0; i < map.trees.length; i += 4) trees.push({ x: map.trees[i], z: -map.trees[i + 1] });
  const world = {
    trees: { kinds: [{ all: trees }] }, outlines: map.buildings.map(({ points }) => points), place: { temples: map.temples.map(({ kind, x, z }) => ({ kind, x, north: z })) },
    vehicles: { traffic }, weather: { rain: 0 }, daylight: { hour: 12, darkness: 0 }
  };
  Math.random = dice();
  const sounds = new Sounds({ file: null, places, plan }, world);
  await sounds.unpacked;
  // It fades out before it falls asleep. Here it does so at once.
  const { setTimeout } = globalThis;
  globalThis.setTimeout = action => (action(), 0);
  AudioContext.last = null;

  const frames = [], steps = [], first = traffic.vehicles[0].id, numbers = new Map(), since = new Map();
  let state = Menu, isOn = true, awakeSince = 0, time = 0, due = 0;
  for (const moment of moments(world, traffic, Drivers)) {
    // Between 14 and 85 pictures a second, or those that the moment asks for.
    const { seconds = (12 + ((frames.length * 7) % 61)) / 1024, lightning = false, step = -1, vehicles } = moment, last = state;
    ({ state, isOn } = moment);
    if (isOn !== sounds.isOn) sounds.switch(isOn);
    if (state !== last) state === Menu || state === Paused ? sounds.rest() : sounds.play();
    const { last: context } = AudioContext, isAwake = sounds.isHeard;
    if (!isAwake) awakeSince = Infinity;
    else if (awakeSince === Infinity) awakeSince = time;
    // While the game is paused its time stands still.
    const passed = state === Paused ? 0 : seconds, player = { x: moment.east, y: 0, z: -moment.north }, yaw = (moment.yaw * Math.PI) / 180;
    time += passed;
    if (isAwake) context.currentTime += passed;
    Object.assign(world.weather, { rain: moment.rain });
    Object.assign(world.daylight, { hour: moment.hour, darkness: moment.darkness });
    if (vehicles) traffic.vehicles = vehicles;
    else if (passed) traffic.update(passed, player, moment.darkness);
    if (lightning) world.weather.onLightning();
    if (step >= 0) sounds.step(step);
    sounds.update(passed, player, yaw);

    const isWritten = time >= due;
    if (isWritten) due = time + 0.2;
    steps.push(seconds, state, isOn ? 1 : 0, moment.east, moment.north, moment.yaw, moment.hour, moment.darkness, moment.rain, lightning ? 1 : 0, step, isWritten ? 1 : 0, vehicles ? vehicles.length : -1);
    for (const { id, kind, x, z, speed, acceleration, colour } of vehicles ?? []) steps.push(id, kinds.indexOf(kind), x, -z, speed, acceleration, colour);

    const frame = { time, begun: context?.begun.splice(0) ?? [], isWritten };
    frames.push(frame);
    if (!isWritten) continue;
    const value = ({ value }) => value, output = context ? value(sounds.output.gain) : 0;
    frame.isSettled = isAwake && time - awakeSince > Settled;
    frame.isSilent = !isOn || state === Menu;
    frame.loops = ['rain', 'insects', 'sparrows'].map(name => (context ? value(sounds[name].gain.gain) * output : 0));
    frame.voices = [];
    for (const voice of sounds.voices ?? []) {
      const { vehicle, engine, tyres, air, bonnet, side } = voice;
      if (since.get(voice)?.vehicle !== vehicle) since.set(voice, { vehicle, time });
      if (!vehicle) continue;
      if (!numbers.has(vehicle)) numbers.set(vehicle, vehicles ? vehicle.id : vehicle.id - first);
      const loud = value(voice.gain.gain) * output, tone = value(air.frequency);
      frame.voices.push({ id: numbers.get(vehicle), kind: vehicle.kind, isSettled: time - since.get(voice).time > Settled, engine: [value(engine.gain.gain) * loud, value(side.pan), Math.min(tone, value(bonnet.frequency)), engine.source ? value(engine.source.playbackRate) : 0],
        tyres: [value(tyres.gain.gain) * loud, value(side.pan), tone, tyres.source ? value(tyres.source.playbackRate) : 0] });
    }
  }

  globalThis.setTimeout = setTimeout;
  return { frames, steps, limiter: Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map(name => [name, sounds.limiter[name].value])) };
}

/** What happens, picture by picture. All numbers are exact with 32 bits too. */
function* moments(world, traffic, Drivers) {
  const exact = value => Math.round(value * 64) / 64, [stop, highway] = [{ east: -464, north: 158 }, { east: -455, north: 178 }], temple = map.temples.find(({ kind }) => kind !== 'wayside');
  let look = { state: Menu, isOn: true, east: stop.east, north: stop.north, yaw: 40, hour: 7, darkness: 0, rain: 0 };
  function* during(count, change = () => ({})) {
    for (let i = 0; i < count; i++) yield (look = { ...look, step: undefined, lightning: undefined, vehicles: undefined, seconds: undefined, ...change(i) });
  }

  // The menu is silent. Then he gets off the bus, walks on and turns round.
  yield* during(40);
  yield* during(200, () => ({ state: Arriving }));
  yield* during(1600, i => ({ state: Exploring, east: exact(stop.east + i * 0.03), yaw: exact(40 + i * 0.4), step: i % 16 ? undefined : exact((i % 7) * 0.9) }));
  // In the morning beside a temple, among the houses.
  yield* during(4000, i => ({ east: exact(temple.x + Math.sin(i / 200) * 9), north: exact(temple.z - 12), hour: exact(6.5 + i / 3000), yaw: exact(i * 0.11) }));
  // By day, in the evening and at night.
  yield* during(3000, i => ({ hour: exact(11 + i / 260), darkness: exact(Math.max(0, Math.min(1, (11 + i / 260 - 18) / 1.5))) }));
  yield* during(1500, i => ({ hour: 23, darkness: 1, rain: exact(Math.min(1, i / 500)), lightning: i % 250 === 249 }));
  // A break in which nothing may go on, and one in which he switches the sound off.
  yield* during(100, () => ({ state: Paused }));
  yield* during(300, () => ({ state: Exploring }));
  yield* during(50, i => ({ state: Paused, isOn: i < 25 }));
  yield* during(300, i => ({ state: Exploring, step: i % 20 ? undefined : 2, lightning: i === 100 }));
  yield* during(50, i => ({ state: Paused, isOn: i > 25 }));
  yield* during(600, i => ({ state: Exploring, rain: exact(Math.max(0, 1 - i / 400)) }));
  // Beside the highway, and all at once at another place.
  yield* during(6000, i => ({ east: highway.east, north: exact(highway.north + (i % 3000 > 2500 ? 60 : 0)), hour: 12, darkness: 0, yaw: exact(i * 0.05) }));

  // Vehicles of all kinds that pass him. More than can be heard, with every gear, and sometimes equally loud.
  const row = Array.from({ length: 11 }, (_, i) => ({ id: 1000 + i, kind: kinds[i % kinds.length], driver: Drivers[kinds[i % kinds.length]], colour: i * 37, x: 0, z: 0, speed: 0, acceleration: 0 }));
  let time = 0;
  yield* during(5000, i => {
    time += 1 / 32;
    row.forEach((vehicle, k) => {
      const course = time * (0.05 + k * 0.011) + k, { pull } = vehicle.driver;
      Object.assign(vehicle, { x: exact(highway.east + Math.sin(course) * (30 + k * 12)), z: -exact(highway.north + 3 + (k % 4) * 4 + Math.sin(course * 2.3) * 2), speed: exact(Math.abs(Math.cos(course)) * (6 + k * 2.6)), acceleration: exact(-Math.sin(course) * pull * 1.6) });
    });
    // One of them comes and goes.
    return { seconds: 1 / 32, vehicles: row.filter((_, k) => k !== 4 || i % 900 < 600).map(vehicle => vehicle), north: exact(highway.north + (i % 1500 > 1200 ? 220 : 0)) };
  });
}

/**
 * How loud a browser lets something be that stays equally loud. The Web Audio specification says it all except for the bend, which is the one of Chromium.
 * At the end it raises the loudness, without being told: by 0.6 of the decibels that it takes from the loudest sound.
 */
function limitOf({ threshold, knee, ratio }) {
  const [from, to] = [threshold, threshold + knee].map(decibels => 10 ** (decibels / 20)), bent = (loud, bend) => from + (1 - Math.exp(-bend * (loud - from))) / bend;
  // At the end of the bend as many decibels must become 1 as above it.
  let [least, most] = [0.1, 1000];
  for (let i = 0; i < 50; i++) {
    const bend = (least + most) / 2;
    if ((Math.exp(-bend * (to - from)) * to) / bent(to, bend) > 1 / ratio) least = bend;
    else most = bend;
  }

  const curve = loud => (loud < from ? loud : loud < to ? bent(loud, least) : bent(to, least) * (loud / to) ** (1 / ratio));
  return loud => curve(loud) / curve(1) ** 0.6;
}

function compare(frames, limiter, file, seed, isExact) {
  const { buffer, byteOffset, length } = fs.readFileSync(file), numbers = new Float64Array(buffer.slice(byteOffset, byteOffset + length));
  let at = 0;
  const take = count => numbers.subarray(at, (at += count)), [headroom, attack, release] = take(3), limit = limitOf(limiter);
  let apart = Math.abs(attack - limiter.attack) + Math.abs(release - limiter.release) < 1e-6 ? 0 : Infinity;
  for (let left = take(1)[0]; left > 0; left--) {
    const [loud, limited] = take(2);
    apart = Math.max(apart, Math.abs(20 * Math.log10(limited / limit(loud / headroom))));
  }
  // With 32 bits the vehicles do not take exactly the same course for minutes.
  const allowed = isExact ? [0.05, 1e-5] : [40, 0.01], going = new Differences(allowed), mine = [], theirs = [], kindsHeard = new Set();
  let voices = 0, waiting = 0, playing = 0;
  for (const { time, begun, isWritten, isSettled, isSilent, loops, voices: others } of frames) {
    for (let left = take(1)[0]; left > 0; left--) mine.push({ time, numbers: [...take(6)] });
    for (const [recording, loud, ...rest] of begun) theirs.push({ time, numbers: [recording, loud * headroom, ...rest] });
    if (!isWritten) continue;

    const count = take(1)[0], myLoops = [...take(3)], myVoices = new Map(Array.from({ length: take(1)[0] }, () => [...take(9)]).map(([id, ...voice]) => [id, voice]));
    if (isSilent && count) problems.push(`Something is heard although nothing should be, for example after ${time.toFixed(1)} s.`);
    playing = Math.max(playing, count);
    if (!isSettled) continue;
    /** At its end each program stops a sound in its own way. */
    const check = (what, mineLoud, theirLoud) => (mineLoud < Silent && theirLoud < Silent ? 0 : going.add(what, mineLoud, theirLoud));
    ['rain', 'insects', 'sparrows'].forEach((name, i) => check(name, myLoops[i], loops[i] * headroom * BothEars));
    for (const { id, kind, isSettled: isOld, engine, tyres } of others) {
      if (!isOld) continue;
      const voice = myVoices.get(id);
      if (!voice) {
        waiting++;
        continue;
      }

      voices++;
      kindsHeard.add(kind);
      for (const [part, wanted, got] of [['engine', engine, voice.slice(0, 4)], ['tyres', tyres, voice.slice(4)]]) {
        check(`${part} loudness`, got[0], wanted[0] * headroom);
        if (wanted[0] * headroom < Silent || got[0] < Silent) continue;
        ['side', 'tone', 'speed'].forEach((what, i) => going.add(`${part} ${what}`, got[i + 1], wanted[i + 1]));
      }
    }
  }

  if (at !== numbers.length) problems.push('The program did not write as many numbers as expected.');
  const { once, heard, missing } = match(mine, theirs, allowed, isExact);
  console.log(`Seed ${seed}, ${(frames.at(-1).time / 60).toFixed(1)} minutes, ${frames.length} pictures: ${Object.entries(heard).sort().map(([name, times]) => `${name} ${times}`).join(', ')}`);
  console.log(`  ${theirs.length} single sounds, ${missing} missing, ${mine.length} too many. Largest differences: ${once}`);
  console.log(`  The limiter is at most ${apart.toFixed(2)} dB apart.`);
  console.log(`  ${voices} looks at a vehicle that is heard (${[...kindsHeard].sort().join(', ')}), ${waiting} times without a voice, never more than ${playing} sources at once. Largest differences: ${going}`);
  for (const [what, { count, tooLarge }] of [['single sounds', once], ['loops and vehicles', going]]) {
    // A rounding error can decide whether an engine has changed its gear already.
    if (tooLarge) console.log(`  ${what}: ${tooLarge} of ${count} numbers differ by more than ${allowed[0]} hertz or ${allowed[1]}`);
    if (tooLarge > (isExact ? 0 : count / 100)) problems.push(`The ${what} differ.`);
  }
  if (!(apart < SameLoudness)) problems.push('The limiter does not do the same.');
  if (missing + mine.length > (isExact ? 0 : theirs.length / 50)) problems.push('Not the same sounds are played.');
  if (waiting > voices / 50) problems.push('Vehicles that should be heard have no voice.');
  if (Object.keys(places).some(name => !heard[name] && !['motorcycle', 'diesel', 'rain', 'insects', 'sparrows'].includes(name)) || kindsHeard.size < kinds.length) problems.push('Not everything was heard, so not everything was compared.');
}

/** Finds the same single sounds on both sides. What is left in "mine" is too much. */
function match(mine, theirs, allowed, isExact) {
  // With 32 bits a sound may come one look around earlier or later.
  const once = new Differences(allowed), heard = {}, late = isExact ? 0 : 0.2;
  let missing = 0;
  for (const { time, numbers } of theirs) {
    const [recording] = numbers, name = clips[recording].slice(0, clips[recording].lastIndexOf('_')), i = mine.findIndex(other => other.numbers[0] === recording && Math.abs(other.time - time) <= late);
    heard[name] = (heard[name] ?? 0) + 1;
    if (i < 0) {
      if (missing++ < 3) console.log(`    after ${time.toFixed(2)} s only the preview plays ${clips[recording]}`);
      continue;
    }

    const [{ numbers: others }] = mine.splice(i, 1);
    ['recording', 'loudness', 'side', 'tone', 'speed', 'delay'].forEach((what, k) => once.add(what, others[k], numbers[k]));
  }

  return { once, heard, missing };
}
