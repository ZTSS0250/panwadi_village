// Listens to the preview: what is heard in which place and at which hour, how loud it gets, and that the menus are silent. Nobody hears the test itself.
// Usage: node sounds.mjs <work folder>      (needs the page stage of tools/build.mjs)
import { openPhone, wait } from './phone.mjs';

const phone = await openPhone(process.argv[2], { ratio: 0.4 }), unit = phone.height / 1080, stick = { x: 300 * unit, y: phone.height - 270 * unit, reach: 160 * unit };
let failed = 0;
const check = (name, passed, value = '') => {
  if (!passed) failed++;
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}  ${value}`);
};
const inGame = code => phone.evaluate(`game.then(game => { const { sounds, world, player } = game; ${code} })`);
/** Loudness over some seconds, 0 to 1, and which sounds began in that time. `first` is done once it listens. */
const listen = (seconds, first = '') => inGame(`return new Promise(done => {
  const samples = new Float32Array(2048), begun = {}, levels = [], end = performance.now() + ${seconds * 1000};
  let peak = 0;
  sounds.onSound = name => { begun[name] = (begun[name] || 0) + 1; };
  ${first}
  const timer = setInterval(() => {
    meter.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    levels.push(Math.sqrt(sum / samples.length));
    if (performance.now() < end) return;
    clearInterval(timer);
    done({ loud: Math.sqrt(levels.reduce((sum, v) => sum + v * v, 0) / levels.length), peak, begun, vehicles: sounds.voices.filter(({ vehicle }) => vehicle).map(({ vehicle, away }) => vehicle.kind + ' ' + away.toFixed(0) + ' m'),
      loops: ['rain', 'insects', 'sparrows'].filter(name => sounds[name].source) });
  }, 40);
})`);
const state = () => inGame('return sounds.context.state');
const report = ({ loud, peak, begun, vehicles, loops }) => `${loud.toFixed(3)}, at most ${peak.toFixed(2)}; ${[...loops, ...vehicles, ...Object.entries(begun).map(([name, count]) => `${count} x ${name}`)].join(', ')}`;
/** Far from every road unless a place is given. */
const goTo = async (hour, weather, x, z) => {
  await inGame(`world.daylight.isHeld = true; world.daylight.hour = ${hour}; world.weather.choose('${weather}'); world.weather.settle(); game.goTo({ x: ${x}, z: ${z}, heading: 0 }); return 1;`);
  await wait(900);
};

// Nobody looks, and without pictures it is quicker.
await inGame('game.renderer.render = () => {}; return 1;');
await phone.tap('#play');
await inGame('return sounds.unpacked.then(() => 1)');
await wait(400);
check('sound starts with the first tap', (await state()) === 'running', (await inGame('return String(sounds.problem || "")')) || (await state()));
await inGame('window.meter = sounds.context.createAnalyser(); meter.fftSize = 2048; sounds.limiter.connect(meter); return 1;');
// Only what a check asks for may call.
await inGame('sounds.calls.forEach(call => { call.wait = 1e9; }); sounds.hornIn = 1e9; return 1;');

await goTo(12, 'clear', -900, 600);
const field = await listen(2);
check('by day sparrows and no insects', field.loops.join() === 'sparrows' && field.loud > 0.003, report(field));
await goTo(22, 'clear', -900, 600);
const night = await listen(2);
check('at night insects and no sparrows', night.loops.join() === 'insects' && night.loud > 0.005, report(night));
await goTo(12, 'rain', -900, 600);
await inGame('world.weather.untilLightning = 1e9; return 1;');
const rain = await listen(2);
check('rain is louder than both', rain.loops.join() === 'rain' && rain.loud > Math.max(field.loud, night.loud) * 1.5 && rain.peak < 1, report(rain));
const storm = await listen(5, 'world.weather.untilLightning = 0;');
check('thunder follows the lightning', storm.begun.thunder === 1 && storm.peak < 1, report(storm));

await goTo(12, 'clear', -455, -178);
const road = await listen(5);
check('vehicles are heard beside the highway', road.vehicles.length >= 2 && road.loud > field.loud * 1.3 && road.peak < 1, report(road));
for (const kind of ['tractor', 'motorcycle', 'truck', 'bus', 'suv']) {
  const isThere = await inGame(`const vehicle = world.vehicles.traffic.vehicles.find(({ kind, speed, at, route }) => kind === '${kind}' && speed > 2 && at < route.length - 150); if (!vehicle) return false;
    window.follow = setInterval(() => { player.position.x = vehicle.x + Math.cos(vehicle.heading) * 5; player.position.z = vehicle.z + Math.sin(vehicle.heading) * 5; }, 30); return true;`);
  if (!isThere) {
    console.log(`     no ${kind} on the way just now`);
    continue;
  }
  await wait(500);
  const beside = await listen(1.5);
  await inGame('clearInterval(follow); return 1;');
  check(`${kind} 5 m away`, beside.vehicles.some(name => name.startsWith(kind)) && beside.loud > 0.02 && beside.peak < 1, report(beside));
}

await goTo(7, 'clear', 41.7, -145);
const morning = await listen(4, `sounds.calls.forEach(call => { call.wait = ['bell', 'rooster', 'crow'].includes(call.sound) ? 0 : 1e9; });`);
check('in the morning a temple bell, a rooster and a crow', ['bell', 'rooster', 'crow'].every(name => morning.begun[name]) && morning.peak < 1, report(morning));
await inGame('sounds.calls.forEach(call => { call.wait = 1e9; }); return 1;');

await goTo(12, 'clear', -820, -510);
await phone.down(1, stick.x, stick.y);
await phone.move(1, stick.x, stick.y - stick.reach, 4);
await wait(600);
const walk = await listen(4);
await phone.tap('#run');
await wait(600);
const run = await listen(3);
await phone.up(1);
await wait(600);
const stand = await listen(2);
check('his steps are heard while he walks and runs, and not while he stands', walk.begun.step / 4 > 1.2 && walk.begun.step / 4 < 2.6 && run.begun.step / 3 > 2 && run.begun.step / 3 < 4.2 && !stand.begun.step,
  `${(walk.begun.step / 4).toFixed(1)} and ${((run.begun.step || 0) / 3).toFixed(1)} each second, then ${stand.begun.step || 0}`);

await phone.tap('#pause');
await wait(500);
check('the pause menu is silent', (await state()) === 'suspended');
await phone.tap('#sound');
await phone.tap('#resume');
await wait(300);
check('the sound can be switched off, which is kept for the next start', (await state()) === 'suspended' && (await phone.evaluate(`localStorage.getItem('choice_sound')`)) === 'off');
await phone.tap('#pause');
check('the button tells it', (await phone.text('#sound')) === 'Sound: off', await phone.text('#sound'));
await phone.tap('#sound');
await phone.tap('#resume');
for (let i = 0; i < 20 && (await state()) !== 'running'; i++) await wait(100);
check('and on again', (await state()) === 'running' && (await phone.text('#sound')) === 'Sound: on');
await phone.setHidden(true);
await wait(300);
check('leaving the app is silent at once', (await state()) === 'suspended');

const complaints = phone.complaints();
check('no warnings or errors in the console', !complaints.length, complaints.slice(0, 2).join(' | '));
await phone.close();
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exitCode = failed ? 1 : 0;
