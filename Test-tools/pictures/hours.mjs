// The player's view at given hours and weather: node hours.mjs <x> <north> <heading> "name hour weather | ..."
import { openPhone, wait } from './phone.mjs';
const [x, z, h, ...rest] = process.argv.slice(2);
const phone = await openPhone(process.env.WORK0, 'at'); await phone.tap('#play'); await wait(200);
await phone.evaluate(`document.getElementById('controls').style.visibility='hidden';1`);
await phone.evaluate(`game.then(g => { g.travel({ x: ${x}, z: ${-z}, heading: ${h} * Math.PI / 180 }); g.world.daylight.isHeld = true; return 1; })`);
for (const item of rest.join(' ').split('|')) {
  const [name, hour, weather = 'clear', pitch] = item.trim().split(/\s+/);
  await phone.evaluate(`game.then(g => { g.world.daylight.hour = ${hour}; g.world.weather.choose('${weather}'); g.world.weather.settle(); ${pitch ? `g.follow.pitch = ${pitch};` : ''} return 1; })`);
  await wait(500); await phone.shot(name);
}
await phone.done();
