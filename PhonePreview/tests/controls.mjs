// Plays the preview with several fingers at once and checks every control.
// Usage: node controls.mjs <work folder> [walking | menus | map | trouble]      (needs the page stage of tools/build.mjs)
import { openPhone, wait } from './phone.mjs';

const [work, only] = process.argv.slice(2);
const parts = { walking, menus, map, trouble };
// 3.5 m in front of the bus stop.
const Start = { x: -466.31, z: -160.78 };
// Here a road passes under the railway.
const Underpass = { x: -305.2, z: 5.2 };
let failed = 0;

for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  console.log(`\n${name}`);
  await part();
}
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exitCode = failed ? 1 : 0;

function check(name, passed, value = '') {
  if (!passed) failed++;
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}  ${value}`);
}

function near(a, b, tolerance) {
  return Math.abs(a - b) <= tolerance;
}

function degrees(radians) {
  return (radians * 180) / Math.PI;
}

/** Where the left thumb rests, and how far the stick reaches, in page pixels. */
function stickOf({ height }) {
  const unit = height / 1080;
  return { x: 300 * unit, y: height - 270 * unit, reach: 160 * unit };
}

async function finish(phone) {
  const complaints = phone.complaints();
  check('no warnings or errors in the console', complaints.length === 0, complaints.slice(0, 2).join(' | '));
  await phone.close();
}

async function walking() {
  const phone = await openPhone(work), stick = stickOf(phone);
  check('the menu shows first', (await phone.isShown('#menu')) && !(await phone.isShown('#controls')));
  await phone.tap('#play');
  await wait(300);
  check('the title appears', await phone.isShown('#title'));
  let now = await phone.state();
  check('starts at the bus stop', near(now.x, Start.x, 0.1) && near(now.z, Start.z, 0.1), `${now.x.toFixed(2)}, ${now.z.toFixed(2)}`);
  await wait(4000);
  check('the title is gone after 4 seconds', !(await phone.isShown('#title')));

  // A level field without trees.
  await phone.goTo(-820, 510, 40);
  const from = await phone.state();
  await phone.down(1, stick.x, stick.y);
  await phone.move(1, stick.x, stick.y - stick.reach, 4);
  await wait(1000);
  now = await phone.state();
  const direction = degrees(Math.atan2(now.x - from.x, from.z - now.z));
  check('a full stick walks at 1.6 m/s', near(now.speed, 1.6, 0.05), now.speed.toFixed(2));
  check('he walks where the camera looks', near(direction, 40, 1), direction.toFixed(1));

  await phone.tap('#run');
  await wait(800);
  now = await phone.state();
  check('the run button switches to 4 m/s', now.run && near(now.speed, 4, 0.1), now.speed.toFixed(2));
  await phone.down(2, 650, 150);
  await phone.move(2, 550, 150, 8);
  const turned = degrees((await phone.state()).yaw - now.yaw), expected = (-100 * 180) / phone.height;
  check('the other thumb turns the camera while he runs', near(turned, expected, 0.5), turned.toFixed(1));

  const height = phone.evaluate(`game.then(({ player }) => new Promise(done => {
    const ground = player.position.y, start = performance.now();
    let top = 0;
    (function look() {
      top = Math.max(top, player.position.y - ground);
      if (performance.now() - start < 1300) requestAnimationFrame(look); else done(top);
    })();
  }))`);
  await phone.tap('#jump');
  check('a third finger jumps', near(await height, 0.9, 0.12), `${(await height).toFixed(2)} m`);
  await phone.up(2);

  await phone.move(1, stick.x, stick.y);
  await wait(120);
  check('he stands while the thumb rests in the middle', (await phone.state()).move.y === 0);
  await phone.move(1, stick.x, stick.y + stick.reach, 2);
  await wait(700);
  now = await phone.state();
  check('turning round through the middle keeps him running', now.run && near(now.speed, 4, 0.1), now.speed.toFixed(2));
  await phone.up(1);
  await wait(600);
  now = await phone.state();
  check('lifting the thumb stops him and switches run off', now.speed < 0.01 && !now.run);

  await phone.down(1, stick.x, stick.y);
  await phone.move(1, stick.x + stick.reach / 2, stick.y, 3);
  await wait(600);
  now = await phone.state();
  check('half a stick walks slower', near(now.speed, (1.6 * (0.5 - 0.12)) / 0.88, 0.06), now.speed.toFixed(2));
  await phone.move(1, stick.x + stick.reach * 0.08, stick.y);
  await wait(400);
  check('the middle ignores a resting thumb', (await phone.state()).speed < 0.01);
  await phone.up(1);

  await phone.down(3, phone.width - 4, 200);
  const before = (await phone.state()).yaw;
  await phone.down(2, 650, 150);
  await phone.move(2, 550, 150, 8);
  const past = degrees((await phone.state()).yaw - before);
  check('a hand resting on the edge does not block the camera', near(past, expected, 0.5), past.toFixed(1));
  await phone.up(3);
  await phone.move(2, 550, 380, 6);
  const up = degrees((await phone.state()).pitch);
  await phone.move(2, 550, 5, 10);
  const down = degrees((await phone.state()).pitch);
  check('the camera stops at its limits', near(Math.min(up, down), -25, 0.01) && near(Math.max(up, down), 60, 0.01), `${up.toFixed(0)}, ${down.toFixed(0)}`);
  await phone.up(2);
  await finish(phone);
}

async function menus() {
  const phone = await openPhone(work, { start: 'window.opened = []; window.PanwadiApp = { setPlaying() {}, quit() {}, openMaps: link => opened.push(link) };' }), stick = stickOf(phone);
  await phone.tap('#play');
  await phone.down(1, stick.x, stick.y);
  await phone.move(1, stick.x, stick.y - stick.reach, 3);
  await wait(200);
  await phone.tap('#pause');
  let now = await phone.state();
  check('pause works with a thumb on the stick', now.state === 'paused' && now.move.y === 0);
  const place = await phone.text('#location');
  check('the pause menu tells the place', /^You are at 23\.50\d{4}, 76\.40\d{4} \(map square G8\)$/.test(place), place);
  await wait(300);
  const later = await phone.state();
  check('nothing moves while paused', now.x === later.x && now.z === later.z);

  await phone.tap('#street-view');
  await phone.tap('#satellite');
  const [latitude, longitude] = place.match(/\d+\.\d{6}/g), turn = ((Math.round(degrees(now.yaw)) % 360) + 360) % 360, link = 'https://www.google.com/maps/@?api=1&map_action=';
  const opened = await phone.evaluate('opened');
  check('Google Street View opens at the same spot, looking the same way', opened[0] === `${link}pano&viewpoint=${latitude}%2C${longitude}&heading=${turn}`, opened[0]);
  check('Google Maps opens the satellite picture of the same spot', opened[1] === `${link}map&center=${latitude}%2C${longitude}&zoom=19&basemap=satellite`, opened[1]);

  const slider = await phone.evaluate(`(() => { const r = document.querySelector('#sensitivity').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, width: r.width }; })()`);
  await phone.down(2, slider.x + slider.width * 0.32, slider.y);
  await phone.move(2, slider.x + slider.width * 0.9, slider.y, 6);
  await phone.up(2);
  const saved = Number(await phone.evaluate(`localStorage.getItem('look_sensitivity')`));
  check('the sensitivity slider follows the finger and is saved', near(saved, 2.3, 0.2), saved);

  // The buttons for the time and the weather go through their choices.
  const air = () => phone.evaluate(`game.then(({ world: { daylight, weather, birds, lamps } }) => ({ hour: daylight.hour, isHeld: daylight.isHeld, lamps: daylight.look.lamps, isLit: lamps.windows.some(mesh => mesh.visible), rain: weather.rain, cover: weather.cover, isRaining: weather.drops.streaks.visible, birds: birds.all.filter(bird => bird.isShown).length }))`);
  const labels = [await phone.text('#time'), await phone.text('#weather')], hours = [];
  for (let i = 0; i < 4; i++) {
    await phone.tap('#time');
    labels.push(await phone.text('#time'));
    hours.push((await air()).hour);
  }
  let held = await air();
  check('the time can be chosen', labels.join() === 'Time: goes by,Weather: changes,Time: morning,Time: midday,Time: evening,Time: night' && hours.join() === '7.75,12,17.45,21.5' && held.isHeld, `${labels.join()} ${hours.join()}`);
  check('lamps and windows are lit at night', held.lamps === 1 && held.isLit);
  for (let i = 0; i < 3; i++) await phone.tap('#weather');
  held = await air();
  check('it rains at once when rain is chosen', (await phone.text('#weather')) === 'Weather: rain' && held.rain === 1 && held.isRaining);
  check('both choices are kept for the next start', (await phone.evaluate(`localStorage.getItem('choice_time') + localStorage.getItem('choice_weather')`)) === 'nightrain');
  await phone.tap('#time');
  await phone.tap('#weather');
  held = await air();
  check('after the last choice time and weather go on by themselves', !held.isHeld && (await phone.text('#time')) === 'Time: goes by' && (await phone.text('#weather')) === 'Weather: changes' && held.rain === 0);
  await phone.tap('#time');

  await phone.tap('#resume');
  check('resume works with the other thumb still down', (await phone.state()).state === 'exploring');
  await wait(300);
  check('the clock shows the chosen time', (await phone.text('#tag')) === 'Phone preview · 7:45 am', await phone.text('#tag'));
  check('birds are about in the morning', (await air()).birds > 5, (await air()).birds);
  await phone.up(1);
  check('the back button pauses', (await phone.evaluate('goBack()')) === true && (await phone.state()).state === 'paused');
  check('the back button resumes', (await phone.evaluate('goBack()')) === true && (await phone.state()).state === 'exploring');

  await phone.tap('#pause');
  await phone.tap('#to-village');
  now = await phone.state();
  check('the short cut to the houses', now.state === 'exploring' && Math.hypot(now.x - 52, now.z - 3) < 10, `${now.x.toFixed(1)}, ${now.z.toFixed(1)}`);
  check('the title is gone after a short cut', !(await phone.isShown('#title')));
  await phone.tap('#pause');
  await phone.tap('#to-menu');
  check('the back button closes the app from the main menu', (await phone.isShown('#menu')) && (await phone.evaluate('goBack()')) === false);
  await phone.tap('#show-sources');
  const licences = await phone.text('#licences');
  check('the sources and licences are there', (await phone.isShown('#sources')) && ['OpenStreetMap contributors', 'WorldDEM-30', 'Fields of The World', 'World Resources', 'Rocketbox', 'three.js authors'].every(name => licences.includes(name)), licences.length);
  await phone.down(4, 400, 300);
  await phone.move(4, 400, 100, 8);
  await phone.up(4);
  await wait(300);
  const scrolled = await phone.evaluate(`document.querySelector('#licences').scrollTop`);
  check('a finger scrolls through them', scrolled > 100, scrolled);
  check('the back button leads from them to the main menu', (await phone.evaluate('goBack()')) === true && (await phone.isShown('#menu')) && !(await phone.isShown('#sources')));
  await phone.tap('#play');
  check('playing again starts at the bus stop', near((await phone.state()).x, Start.x, 0.5) && (await phone.isShown('#title')));

  await phone.evaluate('setInsets(34, 0, 0, 12)');
  const edges = await phone.evaluate(`(() => { const r = document.querySelector('#controls').getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom].map(Math.round).join(); })()`);
  check('the buttons keep clear of the camera hole', edges === '34,0,0,12', edges);
  await phone.tap('#pause');
  await phone.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 560, deviceScaleFactor: 1.5, mobile: true });
  await wait(300);
  const cut = await phone.evaluate(`[...document.querySelectorAll('#paused button')].filter(button => { const r = button.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).length`);
  check('no button is cut off in an upright split screen', cut === 0, cut);

  // Every line of text and every button of a menu, on screens from narrow to wide.
  const crossing = panel => phone.evaluate(`(() => {
    const items = [];
    for (const button of document.querySelectorAll('${panel} button')) items.push([button.textContent, [button.getBoundingClientRect()]]);
    const walker = document.createTreeWalker(document.querySelector('${panel}'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) { const node = walker.currentNode; if (!node.data.trim() || node.parentElement.closest('button, [hidden]')) continue; const range = document.createRange(); range.selectNode(node); items.push([node.data, [...range.getClientRects()].map(r => new DOMRect(r.x, r.y + r.height * 0.15, r.width, r.height * 0.7))]); } // Letters are lower than their line.

    const found = [];
    items.forEach(([name, boxes], i) => {
      for (const r of boxes) if (r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1) found.push(name.slice(0, 20) + ' leaves the screen');
      items.slice(i + 1).forEach(([other, more]) => { if (boxes.some(a => more.some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))) found.push(name.slice(0, 20) + ' / ' + other.slice(0, 20)); });
    });
    return [...new Set(found)].join('; ');
  })()`);
  const Screens = [[960, 393], [873, 393], [700, 393], [629, 393], [524, 393], [436, 393], [393, 560]];
  const troubled = async panel => { const found = []; for (const [width, height] of Screens) { await phone.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: true }); await wait(250); const list = await crossing(panel); if (list) found.push(`${width} x ${height}: ${list}`); } return found.join(' | '); };
  await phone.evaluate('setInsets(0, 0, 0, 0)');
  const inPause = await troubled('#paused');
  check('nothing overlaps in the pause menu, from 4:3 to 22:9 and upright', !inPause, inPause);
  await phone.send('Emulation.setDeviceMetricsOverride', { width: 873, height: 393, deviceScaleFactor: 1.5, mobile: true });
  await wait(250);
  await phone.tap('#to-menu');
  const inMenu = await troubled('#menu');
  check('nothing overlaps in the main menu either', !inMenu, inMenu);
  await finish(phone);
}

async function map() {
  const phone = await openPhone(work);
  const onPage = (x, z) => phone.evaluate(`game.then(({ map }) => map.toPage({ x: ${x}, z: ${z} }))`), view = () => phone.evaluate('game.then(({ map }) => ({ zoom: map.zoom, x: map.centre.x, z: map.centre.z }))');
  const chosen = () => phone.evaluate('game.then(({ map }) => map.chosen)');
  await phone.tap('#play');
  await phone.tap('#pause');
  await phone.tap('#open-map');
  let stop = await onPage(Start.x, Start.z), houses = await onPage(100, -80);
  check('the map shows the whole village', (await phone.isShown('#map')) && [stop, houses].every(({ x, y }) => x > 0 && y > 0 && x < phone.width && y < phone.height));
  check('nothing is chosen at first', (await chosen()) === null && (await phone.evaluate(`document.querySelector('#go-here').disabled`)));

  const middle = `(() => { const plan = document.querySelector('#plan'); return [...plan.getContext('2d').getImageData(plan.width * 0.3, plan.height * 0.15, 1, 1).data].slice(0, 3).join(); })()`;
  const field = await phone.evaluate(middle);
  await phone.tap('#map-style');
  const plain = await phone.evaluate(middle);
  check('the button changes from the satellite picture to the plan', plain !== field && (await phone.text('#map-style')) === 'Satellite', `${field} -> ${plain}`);
  await phone.tap('#map-style');
  const again = await phone.evaluate(middle), apart = Math.max(...again.split(',').map((value, i) => Math.abs(value - field.split(',')[i])));
  check('and back', apart <= 4 && (await phone.text('#map-style')) === 'Plan', again);

  const first = await view();
  await phone.down(1, houses.x - 20, houses.y);
  await phone.down(2, houses.x + 20, houses.y);
  for (let i = 1; i <= 8; i++) {
    await phone.move(1, houses.x - 20 - i * 10, houses.y);
    await phone.move(2, houses.x + 20 + i * 10, houses.y);
  }

  await phone.up(1);
  await phone.up(2);
  let now = await view(), moved = await onPage(100, -80);
  check('two fingers zoom in around the place between them', near(now.zoom / first.zoom, 5, 0.1) && near(moved.x, houses.x, 1) && near(moved.y, houses.y, 1), (now.zoom / first.zoom).toFixed(2));
  check('zooming chooses nothing', (await chosen()) === null);
  await phone.down(1, 400, 200);
  await phone.move(1, 300, 230, 6);
  await phone.up(1);
  const dragged = await onPage(100, -80);
  check('one finger drags the map', near(dragged.x - moved.x, -100, 1) && near(dragged.y - moved.y, 30, 1), `${(dragged.x - moved.x).toFixed(0)}, ${(dragged.y - moved.y).toFixed(0)}`);

  const spot = await onPage(100, -80);
  await phone.down(1, spot.x, spot.y);
  await wait(50);
  await phone.up(1);
  const place = await chosen();
  check('a tap chooses the nearest road', place && Math.hypot(place.x - 100, place.z + 80) < 25, place && `${place.x.toFixed(1)}, ${place.z.toFixed(1)}`);
  const text = await phone.text('#chosen');
  check('the map tells the chosen place', /^23\.50\d{4}, 76\.40\d{4} \(map square [A-P]\d+\)$/.test(text), text);
  await phone.tap('#go-here');
  await wait(300);
  now = await phone.state();
  check('goes there', now.state === 'exploring' && near(now.x, place.x, 0.1) && near(now.z, place.z, 0.1) && !(await phone.isShown('#map')));

  await phone.tap('#pause');
  await phone.tap('#open-map');
  const player = await onPage(now.x, now.z);
  check('the player is on the map when it opens again', player.x > 0 && player.y > 0 && player.x < phone.width && player.y < phone.height && (await chosen()) === null);
  check('the back button leads from the map to the pause menu', (await phone.evaluate('goBack()')) === true && (await phone.state()).state === 'paused' && !(await phone.isShown('#map')));

  const under = await phone.evaluate(`game.then(({ map, player, world: { solids } }) => { const { x, z, heading } = map.standNear({ x: ${Underpass.x}, z: ${Underpass.z} }); player.teleport(x, z, heading); return solids.surfaceHeight(x, z) - player.position.y; })`);
  check('a tap where the road passes under the railway leads below the rails', under > 2.5, `${under.toFixed(1)} m`);

  const blocked = await phone.evaluate(`game.then(({ map, world: { outlines, solids } }) => outlines.filter(outline => {
    let x = 0, z = 0;
    for (let i = 0; i < outline.length; i += 2) {
      x += outline[i] / (outline.length / 2);
      z -= outline[i + 1] / (outline.length / 2);
    }

    const spot = map.standNear({ x, z }), free = { ...spot }, ground = solids.standingHeight(spot.x, spot.z);
    return !solids.pushOut(free, 0.33, ground + 0.35, ground + 1.8) || Math.hypot(free.x - spot.x, free.z - spot.z) > 0.01;
  }).map(outline => outline.slice(0, 2).join(' ')))`);
  check('a tap on any house leads to a place with room to stand', blocked.length === 0, blocked.slice(0, 5).join());
  await finish(phone);
}

async function trouble() {
  // As in the oldest browser that index.html lets in.
  const start = `delete Object.fromEntries; delete Array.prototype.flatMap; delete window.WeakRef; delete window.FinalizationRegistry;
    window.calls = [];
    window.PanwadiApp = { setPlaying: playing => calls.push(playing), quit() {} };
    if (!sessionStorage.started) { sessionStorage.started = 1; localStorage.setItem('picture_level', 4); localStorage.setItem('look_sensitivity', 'nonsense'); }`;
  const phone = await openPhone(work, { start }), stick = stickOf(phone);
  check('starts one step sharper than last time', (await phone.state()).level === 3);
  await phone.tap('#play');

  await phone.down(1, stick.x, stick.y);
  await phone.move(1, stick.x, stick.y - stick.reach, 3);
  await phone.cancelTouches();
  await wait(500);
  check('a system gesture that takes the touch away lets go of the stick', (await phone.state()).speed < 0.01);
  const rails = await phone.evaluate(`game.then(game => { const { x, z } = ${JSON.stringify(Underpass)}; game.goTo({ x, z, heading: 1, y: game.world.solids.surfaceHeight(x, z) }); return game.player.position.y; })`);
  await phone.setHidden(true);
  check('leaving the app pauses', (await phone.state()).state === 'paused');

  const { level } = await phone.state();
  await phone.loseGraphics();
  await wait(600);
  check('graphics memory lost in the background: waits', !(await phone.evaluate('location.search')).includes('recover'));
  // The page reloads at once, so the answer must come first.
  await phone.evaluate(`setTimeout(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }, 50); 1`);
  await wait(1500);
  await phone.ready();
  await wait(500);
  let now = await phone.state();
  const height = await phone.evaluate('game.then(({ player }) => player.position.y)');
  check('comes back paused at the same place, on the rails and not below them', now.state === 'paused' && near(now.x, Underpass.x, 0.1) && near(height, rails, 0.05) && now.triangles > 10000, `${now.x.toFixed(1)}, ${height.toFixed(2)} m`);
  check('one step softer after a crash', now.level === level + 1, now.level);

  await phone.tap('#resume');
  await phone.evaluate(`calls.length = 0; showProblem('Test problem', 'details')`);
  check('the error page gives the back gesture free', (await phone.evaluate('calls.join()')) === 'false');
  check('the back button closes the app from the error page', (await phone.evaluate('goBack()')) === false);
  await finish(phone);
}
