// node look.mjs <name> x z heading pitchDegrees dist | several, separated by "/" ; x, z are map metres (z north). A free camera: "eye x z height heading pitch"
import { openPhone, wait } from './phone.mjs';
const W = process.env.WORK0;
const shots = process.argv.slice(2).join(' ').split('|').map(t => t.trim().split(/\s+/));
const phone = await openPhone(W, 'look');
await phone.tap('#play'); await wait(200);
await phone.evaluate(`document.getElementById('title').style.display='none';document.getElementById('controls').style.visibility='hidden';1`);
for (const [name, x, z, h, heading, pitch, fov = 60] of shots) {
  // free camera: draws one picture from a chosen point
  const r = await phone.evaluate(`game.then(g=>{g.renderer.setAnimationLoop(null);const c=g.camera;const f=c.fov;c.fov=${fov};c.updateProjectionMatrix();const gy=g.world.solids.surfaceHeight(${x},${-z});c.position.set(${x},gy+${h},${-z});const a=${heading}*Math.PI/180,p=${pitch}*Math.PI/180;c.lookAt(${x}+Math.sin(a)*Math.cos(p),gy+${h}+Math.sin(p),${-z}-Math.cos(a)*Math.cos(p));c.updateMatrixWorld();g.world.update(c,{x:${x},y:gy,z:${-z}},a);g.renderer.render(g.world.scene,c);const i=g.renderer.info.render;c.fov=f;c.updateProjectionMatrix();return [i.calls,i.triangles]})`);
  await wait(120); await phone.shot(name); console.log(name, r.join(' '));
}
await phone.done();
