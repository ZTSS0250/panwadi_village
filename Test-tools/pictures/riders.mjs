// Moving vehicles with their people, standing still for the picture: node riders.mjs <hour> <weather> "name kind colour turn distance height | ..." -> shots/<name>.jpg
import { openPhone, wait } from './phone.mjs';
const [hour = '10', weather = 'clear', ...rest] = process.argv.slice(2), x = -458, z = -172;
const phone = await openPhone(process.env.WORK0, 'riders'); await phone.tap('#play'); await wait(200);
await phone.evaluate(`document.getElementById('controls').style.visibility='hidden';1`);
await phone.evaluate(`game.then(g => { g.world.daylight.isHeld = true; g.world.daylight.hour = ${hour}; g.world.weather.choose('${weather}'); g.world.weather.settle(); g.travel({ x: ${x}, z: ${z}, heading: 0 }); return 1; })`);
await wait(900);
for (const item of rest.join(' ').split('|')) {
  const [name, kind, colour = '0', turn = '145', away = '4', height = '1.4'] = item.trim().split(/\s+/);
  const answer = await phone.evaluate(`game.then(g => {
    g.renderer.setAnimationLoop(null);
    const v = g.world.vehicles, c = g.camera, shape = Object.values(v.traffic.shapes).flat().find(one => one.model === '${kind}').shape, size = v.fleets['${kind}'].model.size, y = g.world.solids.surfaceHeight(${x}, ${z});
    v.parked = []; v.traffic.update = () => {};
    v.traffic.vehicles = [{ kind: '${kind}', model: '${kind}', x: ${x}, y, z: ${z}, heading: Math.PI + ${turn} * Math.PI / 180, pitch: 0, roll: 0, lean: 0, colour: ${colour}, shape, steering: 0, rolled: 1, acceleration: 0, standing: 0, circles: [] }];
    c.fov = 45; c.updateProjectionMatrix(); c.position.set(${x}, y + ${height}, ${z} + ${away}); c.lookAt(${x}, y + size[1] * 0.55 + 0.15, ${z}); c.updateMatrixWorld();
    g.hero.root.visible = g.hero.bag.visible = false;
    g.world.update(c, { x: ${x} + 30, y, z: ${z} + ${away} }, 0, 0, 0.016); g.renderer.render(g.world.scene, c); return size.join(' x '); })`);
  await wait(120); await phone.shot(name); console.log(name, answer);
}
await phone.done();
