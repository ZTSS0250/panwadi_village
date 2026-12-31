// What is drawn from a viewpoint: triangles and draw calls by kind, in the picture and in the shadow map. Same arguments as look.mjs, no picture.
import { openPhone, wait } from './phone.mjs';
const W = process.env.WORK0;
const shots = process.argv.slice(2).join(' ').split('|').map(t => t.trim().split(/\s+/));
const phone = await openPhone(W, 'what');
await phone.tap('#play'); await wait(200);
await phone.evaluate(`game.then(g=>{window.count=null;const kind=n=>n.replace(/_-?\\d.*$/,'').replace(/^Road_.*/,'Road')+(/_(Near|Far)$/.exec(n)?.[0]??'');g.world.scene.traverse(o=>{if(!o.isMesh)return;const k=kind(o.name||o.type);const add=p=>{if(!window.count)return;const c=(window.count[p+k]??=[0,0]);c[0]++;const all=o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count,d=o.geometry.drawRange,n=Math.max(0,Math.min(all,d.start+d.count)-d.start);c[1]+=n/3*(o.isInstancedMesh?o.count:1)};const r=o.onBeforeRender,s=o.onBeforeShadow;o.onBeforeRender=(...a)=>{r.apply(o,a);add('')};o.onBeforeShadow=(...a)=>{s.apply(o,a);add('shadow ')}});return 1})`);
const all = {};
for (const [name, x, z, h, heading, pitch, fov = 60] of shots) {
  const r = await phone.evaluate(`game.then(g=>{g.renderer.setAnimationLoop(null);const c=g.camera;const f=c.fov;c.fov=${fov};c.updateProjectionMatrix();const gy=g.world.solids.surfaceHeight(${x},${-z});c.position.set(${x},gy+${h},${-z});const a=${heading}*Math.PI/180,p=${pitch}*Math.PI/180;c.lookAt(${x}+Math.sin(a)*Math.cos(p),gy+${h}+Math.sin(p),${-z}-Math.cos(a)*Math.cos(p));c.updateMatrixWorld();g.world.update(c,{x:${x},y:gy,z:${-z}},a);window.count={};g.renderer.render(g.world.scene,c);const i=g.renderer.info.render;c.fov=f;c.updateProjectionMatrix();const r=window.count;window.count=null;return JSON.stringify([i.calls,i.triangles,r])})`);
  const [calls, triangles, kinds] = JSON.parse(r);
  (all['TOTAL'] ??= {})[name] = `${Math.round(triangles / 1000)}k/${calls}`;
  for (const [k, [n, t]] of Object.entries(kinds)) (all[k] ??= {})[name] = `${(t / 1000).toFixed(1)}k/${n}`;
}
console.table(all); await phone.done();

