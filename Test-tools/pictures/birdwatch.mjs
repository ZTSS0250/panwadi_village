// Follows birds with the camera while they live their own life: node birdwatch.mjs <x> <north> <heading> <hour>
import { openPhone, wait } from './phone.mjs';
const [x, z, h, hour = '9'] = process.argv.slice(2);
const phone = await openPhone(process.env.WORK0, 'watch');
try {
  await phone.tap('#play'); await wait(200);
  await phone.evaluate(`document.getElementById('controls').style.visibility='hidden';document.getElementById('title').style.visibility='hidden';1`);
  await phone.evaluate(`game.then(g => { g.travel({ x: ${x}, z: ${-z}, heading: ${h} * Math.PI / 180 }); g.world.daylight.isHeld = true; g.world.daylight.hour = ${hour}; return 1; })`);
  // Fast forward without drawing, then one picture for each group that is there.
  const look = async (name, pick, zoom, seconds) => {
    const said = await phone.evaluate(`game.then(g => {
      const { birds, daylight, weather } = g.world, p = { x: g.player.position.x, y: g.player.position.y, z: g.player.position.z, heading: g.player.heading };
      const pick = ${pick}; let bird, t = 0;
      for (; t < ${seconds} * 30; t++) { birds.update(1 / 30, p, daylight, weather); bird = pick(birds, p); if (bird) break; }
      if (!bird) return 'none';
      g.follow.update = () => {};
      const eye = g.camera.position.clone().set(p.x, p.y + 1.7, p.z);
      g.hero.setVisible = () => {}; g.hero.root.visible = g.hero.bag.visible = false;
      g.camera.position.copy(eye); g.camera.fov = ${zoom}; g.camera.updateProjectionMatrix(); g.camera.rotation.order = 'YXZ';
      const d = bird.position.clone().sub(eye); g.camera.rotation.set(Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(-d.x, -d.z), 0);
      g.draw(1e-4);
      return bird.kind + ' ' + d.length().toFixed(1) + ' m away after ' + (t / 30).toFixed(0) + ' s';
    })`);
    console.log(name, said); await phone.shot(name);
  };
  const near = (list, metres) => `(b, p) => b.${list}.find(q => q.isShown && Math.hypot(q.position.x - p.x, q.position.z - p.z) < ${metres})`;
  await look('bird_wire', `(b, p) => b.sitting.find(q => q.isShown && q.isSitting && Math.hypot(q.position.x - p.x, q.position.z - p.z) < 25)`, 12, 60);
  await look('bird_ground', `(b, p) => b.feeding.find(f => f.birds.every(q => q.isDown))?.birds[0]`, 14, 60);
  await look('bird_flock', `(b, p) => b.flocks[0].birds.find(q => q.isShown && Math.hypot(q.position.x - p.x, q.position.z - p.z) < 30)`, 22, 200);
  await look('bird_egrets', `(b, p) => b.flocks[1].birds.find(q => q.isShown && Math.hypot(q.position.x - p.x, q.position.z - p.z) < 45)`, 24, 400);
  await look('bird_pigeons', `(b, p) => b.circles[0].birds[4].isShown && b.circles[0].birds[4]`, 24, 20);
  await look('bird_kite', `(b, p) => b.circles[1].birds[0].isShown && b.circles[1].birds[0]`, 14, 20);
  await phone.done();
} catch (error) { console.log(error.message.slice(0, 800)); await phone.done(1); }
