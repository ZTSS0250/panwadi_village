// What he hears: engines, horns, rain and thunder, insects, birds, dogs, temple bells and his own steps.
// How loud and how often stands in Assets/Settings/soundscape.json of the Unity project, where AudioManager.cs follows the same rules.
// All recordings lie one after the other in sounds.ogg, and sounds.json tells where each one is. tools/sounds.mjs has cut them.
import { clamp } from './motion.js';

// High enough for rain and birds, and takes a third less memory than usual.
const SampleRate = 32000;
const SpeedOfSound = 343;
const ThinkEvery = 0.06; // seconds
const Smooth = 0.07; // seconds; a change of loudness is over after about three times as long
const Silent = 0.004;
const Voices = 6; // vehicles that are heard at the same time
// Whoever is heard already stays unless another one is this many times louder.
const Loyalty = 1.4;
const ToOneEar = 0.8;
const RainyFrom = 0.4;

/** One recording that goes round and round for as long as it can be heard. */
class Loop {
  constructor(sounds, output) {
    this.sounds = sounds;
    this.gain = sounds.context.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(output);
  }

  set(name, loud, rate = 1) {
    const { sounds, gain } = this, now = sounds.context.currentTime;
    if (this.source && (loud < Silent || name !== this.name)) {
      this.source.stop(now + Smooth * 5);
      this.source = null;
    }

    glide(gain.gain, loud < Silent ? 0 : loud, now);
    if (loud < Silent) return;
    if (!this.source) {
      const [from, length] = sounds.places[name].cuts[0];
      this.name = name;
      this.source = sounds.newSource();
      Object.assign(this.source, { loop: true, loopStart: from, loopEnd: from + length });
      this.source.playbackRate.value = rate;
      this.source.connect(gain);
      this.source.start(now, from + Math.random() * length);
    }
    glide(this.source.playbackRate, rate, now);
  }
}

/** A vehicle that can be heard: its engine and its tyres. */
class Voice {
  vehicle = null;

  constructor(sounds) {
    const { context, output } = sounds;
    this.sounds = sounds;
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.side = context.createStereoPanner();
    this.air = filter(context, 'lowpass', 8000);
    this.bonnet = filter(context, 'lowpass', 4000);
    // Rain on the ground and tyres on the road sound alike once the low and the high tones are gone.
    this.road = filter(context, 'bandpass', 750);
    join(this.bonnet, this.air, this.gain, this.side, output);
    join(this.road, this.air);
    this.engine = new Loop(sounds, this.bonnet);
    this.tyres = new Loop(sounds, this.road);
  }

  follow(vehicle, seconds) {
    const { sounds } = this, { speed, acceleration, driver, colour } = vehicle, kind = sounds.engines[vehicle.kind], heard = sounds.hear(vehicle.x, vehicle.z, sounds.plan.engineReach), now = sounds.context.currentTime;
    // Higher while it comes closer, lower while it drives away.
    const closing = vehicle === this.vehicle ? clamp((this.away - heard.away) / seconds, -40, 40) : 0, shift = SpeedOfSound / (SpeedOfSound - closing);
    Object.assign(this, { vehicle, away: heard.away });
    glide(this.gain.gain, heard.loud, now);
    glide(this.side.pan, heard.side, now);
    glide(this.air.frequency, heard.tone, now);
    glide(this.bonnet.frequency, kind.muffled, now);

    const top = kind.gears.find(most => speed < most) || speed, revs = speed / top, push = clamp(acceleration / driver.pull, 0, 1);
    // No two engines sound the same.
    const own = 1 + ((colour % 13) - 6) / 100;
    this.engine.set(kind.sound, kind.loud * (0.55 + 0.25 * revs + 0.2 * push), (kind.idle + (kind.most - kind.idle) * revs) * own * shift);
    this.tyres.set('rain', kind.tyres * Math.min(1, (speed / 18) ** 2), 0.9 * shift);
  }

  rest() {
    if (!this.vehicle) return;
    this.vehicle = null;
    this.engine.set(this.engine.name, 0);
    this.tyres.set('rain', 0);
  }
}

export class Sounds {
  isOn = true;
  isPlaying = false;
  passed = 0;
  ear = { x: 0, z: 0, yaw: 0 };

  /** @param track wraps each promise to show progress */
  static async load(track, getFile) {
    const json = name => track(getFile(name).then(answer => answer.json()));
    const [file, places, plan] = await Promise.all([track(getFile('sounds.ogg').then(answer => answer.arrayBuffer())), json('sounds.json'), json('soundscape.json')]);
    return { file, places, plan };
  }

  constructor({ file, places, plan }, world) {
    Object.assign(this, { places, plan, world });
    // Unpacked while the menu shows. A phone that cannot do it plays the game without sound.
    this.unpacked = new OfflineAudioContext(1, 1, SampleRate).decodeAudioData(file).then(recordings => { this.recordings = recordings; }, problem => { this.problem = problem; });
    this.engines = {};
    for (const engine of plan.engines) this.engines[engine.kind] = engine;
    this.spots = {
      trees: [].concat(...world.trees.kinds.map(({ all }) => all)),
      houses: world.outlines.map(middleOf),
      // A shrine beside the road has no bell.
      temples: world.place.temples.filter(({ kind }) => kind !== 'wayside').map(({ x, north }) => ({ x, z: -north }))
    };
    this.calls = plan.calls.map(call => ({ ...call, wait: between(call.every) * Math.random() }));
    this.hornIn = between(plan.hornEvery);
    world.vehicles.traffic.onHorn = vehicle => this.horn(vehicle);
    world.weather.onLightning = () => this.thunder();
  }

  // ---------------------------------------------------------------- on and off

  /** Call it from a tap: before the first one phones allow no sound. */
  play() {
    this.isPlaying = true;
    this.wake();
  }

  rest() {
    this.isPlaying = false;
    this.sleep();
  }

  switch(isOn) {
    this.isOn = isOn;
    if (isOn) this.wake();
    else this.sleep();
  }

  wake() {
    if (!this.isOn || !this.isPlaying) return;
    clearTimeout(this.falling);
    if (!this.context) this.connect();
    if (!this.context) return;
    this.context.resume().catch(() => {});
    glide(this.output.gain, this.plan.loud, this.context.currentTime);
  }

  /** Without sound the phone needs less power. It fades out first, a sudden end would click. */
  sleep() {
    if (!this.context) return;
    glide(this.output.gain, 0, this.context.currentTime);
    clearTimeout(this.falling);
    this.falling = setTimeout(() => this.context.suspend().catch(() => {}), document.hidden ? 0 : 200);
  }

  connect() {
    try {
      this.context = new AudioContext();
    } catch (problem) {
      this.problem = problem;
      return;
    }

    const { context } = this, limiter = context.createDynamicsCompressor();
    Object.assign(this, { output: context.createGain(), limiter });
    this.output.gain.value = 0;
    // Keeps many loud things at once from distorting.
    for (const [name, value] of [['threshold', -14], ['knee', 10], ['ratio', 8], ['attack', 0.004], ['release', 0.2]]) limiter[name].value = value;
    join(this.output, limiter, context.destination);
    this.rain = new Loop(this, this.output);
    this.insects = new Loop(this, this.output);
    this.sparrows = new Loop(this, this.output);
    this.voices = Array.from({ length: Voices }, () => new Voice(this));
  }

  /** Whether anything can be heard at the moment. */
  get isHeard() {
    return Boolean(this.recordings && this.context && this.context.state === 'running' && this.isOn && this.isPlaying);
  }

  // ---------------------------------------------------------------- what is heard

  /** @param yaw the way the camera looks */
  update(seconds, { x, z }, yaw) {
    // Time without sound does not count, or every bird would call at once when it comes back.
    this.passed = this.isHeard ? this.passed + seconds : 0;
    if (this.passed < ThinkEvery) return;
    const { plan, world: { weather, daylight }, passed } = this, night = daylight.darkness, { rain } = weather;
    this.passed = 0;
    Object.assign(this.ear, { x, z, yaw });
    this.rain.set('rain', plan.rain * rain);
    this.insects.set('insects', plan.insects * night * (1 - 0.7 * rain));
    this.sparrows.set('sparrows', plan.sparrows * (1 - night) * (1 - rain));
    this.hearTraffic(passed);

    for (const call of this.calls) {
      call.wait -= passed;
      if (call.wait > 0) continue;
      call.wait = between(call.every);
      if (daylight.hour >= call.hours[0] && daylight.hour < call.hours[1] && (call.inRain || rain < RainyFrom)) this.call(call);
    }
  }

  /** The loudest vehicles get the voices. Now and then one of them sounds its horn. */
  hearTraffic(seconds) {
    const { voices, plan, world: { vehicles: { traffic } } } = this, held = new Set(voices.map(({ vehicle }) => vehicle));
    const loudest = traffic.vehicles.map(vehicle => ({ vehicle, loud: this.hear(vehicle.x, vehicle.z, plan.engineReach).loud * this.engines[vehicle.kind].loud * (held.has(vehicle) ? Loyalty : 1) }))
      .filter(({ loud }) => loud > Silent).sort((a, b) => b.loud - a.loud).slice(0, voices.length).map(({ vehicle }) => vehicle);
    for (const voice of voices) if (voice.vehicle && !loudest.includes(voice.vehicle)) voice.rest();
    for (const vehicle of loudest) (voices.find(voice => voice.vehicle === vehicle) || voices.find(voice => !voice.vehicle)).follow(vehicle, seconds);

    this.hornIn -= seconds;
    if (this.hornIn > 0) return;
    this.hornIn = between(plan.hornEvery);
    const moving = loudest.filter(({ speed }) => speed > 3);
    if (moving.length) this.horn(moving[Math.floor(Math.random() * moving.length)]);
  }

  horn({ kind, x, z, colour }) {
    const heard = this.hear(x, z, this.plan.callReach);
    this.once(this.engines[kind].horn, { ...heard, rate: 0.92 + (colour % 9) * 0.02 });
  }

  /** The farther the lightning, the later and the duller the thunder. */
  thunder() {
    const late = 0.3 + 3.2 * Math.random();
    this.once('thunder', { loud: this.plan.thunder * (1 - 0.17 * late), side: Math.random() - 0.5, tone: 12000 / (1 + late), delay: late });
  }

  step(speed) {
    this.once('step', { loud: this.plan.steps * (0.6 + 0.12 * Math.min(speed, 5)), rate: 0.92 + 0.16 * Math.random() });
  }

  /** Birds, dogs and bells sound from trees, houses and temples that stand around him. */
  call({ sound, at, away: [nearest, farthest], loud, most, pause }) {
    const { ear } = this, spots = this.spots[at].filter(({ x, z }) => {
      const away = Math.sqrt((x - ear.x) ** 2 + (z - ear.z) ** 2);
      return away >= nearest && away <= farthest;
    });
    if (!spots.length) return;
    const { x, z } = spots[Math.floor(Math.random() * spots.length)], heard = this.hear(x, z, this.plan.callReach), times = 1 + Math.floor(Math.random() * most);
    for (let i = 0, delay = 0; i < times; i++) {
      this.once(sound, { ...heard, loud: heard.loud * loud * (0.75 + 0.25 * Math.random()), rate: 0.96 + 0.08 * Math.random(), delay });
      delay += pause * (0.8 + 0.5 * Math.random());
    }
  }

  /** How something sounds that is at this place: how far, how loud, from which side, and up to which tone. It keeps its full loudness up to `reach` metres. */
  hear(x, z, reach) {
    const { ear, plan } = this, dx = x - ear.x, dz = z - ear.z, away = Math.sqrt(dx * dx + dz * dz), sin = Math.sin(ear.yaw), cos = Math.cos(ear.yaw);
    const ahead = (dx * sin - dz * cos) / Math.max(away, 1);
    return {
      away,
      loud: (reach / Math.max(reach, away)) * clamp((plan.farthest - away) / 50, 0, 1),
      side: (ToOneEar * (dx * cos + dz * sin)) / Math.max(away, 3),
      tone: 900 + 13000 * Math.exp(-away / 55) * (0.8 + 0.2 * ahead)
    };
  }

  /** Plays one of the recordings of this name, once. */
  once(name, { loud, side = 0, tone = 15000, rate = 1, delay = 0 }) {
    if (!this.isHeard || loud < Silent) return;
    const { context } = this, { cuts } = this.places[name], [from, length] = cuts[Math.floor(Math.random() * cuts.length)];
    const source = this.newSource(), gain = context.createGain(), pan = context.createStereoPanner();
    source.playbackRate.value = rate;
    gain.gain.value = loud;
    pan.pan.value = clamp(side, -1, 1);
    join(source, filter(context, 'lowpass', tone), gain, pan, this.output);
    source.onended = () => pan.disconnect();
    source.start(context.currentTime + delay, from, length);
    this.onSound?.(name, loud);
  }

  newSource() {
    const source = this.context.createBufferSource();
    source.buffer = this.recordings;
    return source;
  }
}

/** Lets a value flow to another one. */
function glide(parameter, value, now) {
  parameter.setTargetAtTime(value, now, Smooth);
}

function filter(context, type, frequency) {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = 0.6;
  return node;
}

function join(...nodes) {
  for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
}

function between([least, most]) {
  return least + (most - least) * Math.random();
}

/** Of an outline as metres east and north. */
function middleOf(outline) {
  let x = 0, z = 0;
  for (let i = 0; i < outline.length; i += 2) {
    x += outline[i];
    z -= outline[i + 1];
  }
  return { x: (x * 2) / outline.length, z: (z * 2) / outline.length };
}
