// Every vehicle model alone, three of each kind in different colours and from different sides: node garage.mjs <hour> <weather> kind,kind [x north] -> shots/g_<kind>.jpg
import { openPhone, wait } from './phone.mjs';
const [hour = '10', weather = 'clear', kinds = '', x = '-402', north = '205'] = process.argv.slice(2), z = -north;
const phone = await openPhone(process.env.WORK0, 'garage'); await phone.tap('#play'); await wait(200);
await phone.evaluate(`document.getElementById('controls').style.visibility='hidden';1`);
await phone.evaluate(`game.then(g => { g.world.daylight.isHeld = true; g.world.daylight.hour = ${hour}; g.world.weather.choose('${weather}'); g.world.weather.settle(); g.travel({ x: ${x}, z: ${z}, heading: 0 }); return 1; })`);
await wait(900);
for (const kind of kinds.split(',')) {
  const answer = await phone.evaluate(`game.then(g => {
    g.renderer.setAnimationLoop(null);
    const v = g.world.vehicles, c = g.camera, shape = Object.values(v.traffic.shapes).flat().find(one => one.model === '${kind}').shape, size = v.fleets['${kind}'].model.size;
    v.traffic.vehicles.length = 0; v.traffic.update = () => {};
    const long = size[2], gap = Math.max(size[0], long * 0.6) + 1.1, y = g.world.solids.surfaceHeight(${x}, ${z});
    v.parked = [[-1, -35], [0, 90], [1, 145]].map(([k, turn], i) => ({ model: '${kind}', x: ${x} + k * (gap + long * 0.25), y: g.world.solids.surfaceHeight(${x} + k * (gap + long * 0.25), ${z}), z: ${z}, heading: Math.PI + turn * Math.PI / 180, pitch: 0, roll: 0, lean: 0, colour: i * 2 + 1, shape, show: 'leg load crew', isParked: true, steering: i ? 0 : 0.3 }));
    const away = 2.5 + (gap + long * 0.5) * 1.75; c.fov = 40; c.updateProjectionMatrix(); c.position.set(${x}, y + 1.5 + size[1] * 0.35, ${z} + away); c.lookAt(${x}, y + size[1] * 0.42, ${z}); c.updateMatrixWorld();
    g.player.model && (g.player.model.visible = false);
    g.world.update(c, { x: ${x}, y, z: ${z} + away }, 0, 0, 0.016); g.renderer.render(g.world.scene, c); return size.join(' x ') + ' ' + g.renderer.info.render.triangles; })`);
  await wait(150); await phone.shot('g_' + kind); console.log(kind, answer);
}
await phone.done();
