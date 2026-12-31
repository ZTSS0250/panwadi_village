// Pictures with the camera of the game: node play.mjs "name x north heading [pitch] | ..."   heading "road" looks along the nearest road
import { openPhone, wait } from './phone.mjs';
const phone = await openPhone(process.env.WORK0, 'play');
await phone.tap('#play'); await wait(300);
await phone.evaluate(`document.getElementById('title').style.display='none';document.getElementById('controls').style.visibility='hidden';1`);
for (const text of process.argv.slice(2).join(' ').split('|')) { const [name, x, north, heading, pitch] = text.trim().split(/\s+/);
  const at = await phone.evaluate(`game.then(g=>{const s=${heading === 'road'}?g.map.standNear({x:${x},z:${-north}}):{x:${x},z:${-north},heading:${heading === 'road' ? 0 : heading}*Math.PI/180};g.goTo(s);${pitch ? `g.follow.pitch=${pitch}*Math.PI/180;` : ''}return [s.x,-s.z,s.heading*180/Math.PI].map(v=>v.toFixed(1)).join(' ')})`);
  await wait(600); await phone.shot(name); console.log(name, at, JSON.stringify(await phone.evaluate(`game.then(g=>({calls:g.renderer.info.render.calls,triangles:g.renderer.info.render.triangles}))`))); }
await phone.done();
