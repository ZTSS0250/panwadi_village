// Views of several places in one run, from the working copy: node spots.mjs "name x north heading hour weather [pitch] | …"
import { openPhone, wait } from './phone.mjs';
const phone = await openPhone(process.env.WORK0, 'spots'); await phone.tap('#play'); await wait(200);
await phone.evaluate(`document.getElementById('controls').style.visibility='hidden';1`);
try {
  for (const item of process.argv.slice(2).join(' ').split('|')) {
    const [name, x, z, h, hour, weather = 'clear', pitch = '0.1'] = item.trim().split(/\s+/);
    await phone.evaluate(`game.then(g => { g.world.daylight.isHeld = true; g.world.daylight.hour = ${hour}; g.world.weather.choose('${weather}'); g.world.weather.settle(); g.travel({ x: ${x}, z: ${-z}, heading: ${h} * Math.PI / 180 }); g.follow.pitch = ${pitch}; return 1; })`);
    await wait(700); await phone.shot(name);
  }
} catch (error) { console.log(error.message); }
await phone.done();
