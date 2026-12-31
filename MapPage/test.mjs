// Tries the village map page in a headless Chrome with a stand-in for the page's database.
// Usage: node MapPage/test.mjs <work folder> [phone|interrupted|offline|desktop]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, serve } from '../PhonePreview/tools/chrome.mjs';

const [work, part = 'phone'] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(work, { recursive: true });
setTimeout(() => { console.log('TIME IS UP'); process.exit(2); }, 80000).unref();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let passed = 0;
const failed = [], errors = [];
const check = (name, good, detail = '') => { if (good) passed++; else { failed.push(name); console.log(`FAILED ${name} ${detail}`); } };

const server = await serve({ '/': here });
const chrome = await openChrome(path.join(work, `chrome-${part}`), line => { if (/error/i.test(line)) errors.push(line); });
const { send, evaluate, picture } = chrome;
const phone = part !== 'desktop', [width, height] = phone ? [360, 740] : [1280, 800];
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true });

const store = `(() => {
  const docs = window.docs = new Map(), listeners = [];
  const tell = () => { for (const next of listeners) next({ metadata: { fromCache: false }, docs: [...docs].map(([id, data]) => ({ id, exists: true, data: () => data })) }); };
  const db = { collection: name => ({ doc: id => ({ set: async data => { if (!/^[\\w.~:@+-]+$/.test(id)) throw { code: 'invalid_argument' }; if (window.failures > 0) { window.failures--; throw { code: 'unavailable' }; } docs.set(id, JSON.parse(JSON.stringify(data))); tell(); }, delete: async () => { docs.delete(id); tell(); } }), onSnapshot: next => { listeners.push(next); setTimeout(tell, 100); return () => {}; } }) };
  const assets = { upload: async blob => { await new Promise(done => setTimeout(done, window.uploadTime ?? 0)); window.uploaded = [blob.type, blob.size]; return { id: 'photo' + Math.random().toString(36).slice(2, 8) }; } };
  window.claude = { use: async name => { if (name === 'assets') await new Promise(done => setTimeout(done, ${part === 'interrupted' ? 5000 : 0})); return ({ db, assets })[name] ?? null; }, hot: { snapshot: read => { window.readState = read; }, ready: start => start(undefined) } };
})()`;
await send('Page.addScriptToEvaluateOnNewDocument', { source: part === 'offline' ? 'window.claude = { use: async () => null }' : store });
await send('Page.navigate', { url: `${server.url}/index.html` });
for (let i = 0; i < 60 && !(await evaluate('document.getElementById("count")?.textContent && !document.getElementById("sheet").hidden').catch(() => false)); i++) await wait(200);
await wait(900);

const tap = async (x, y) => {
  if (phone) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  await wait(120);
};
const press = async selector => {
  const spot = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y); return { x, y, free: e === top || e.contains(top) || top?.contains(e), width: r.width, height: r.height }; })()`);
  check(`can press ${selector}`, spot?.free, JSON.stringify(spot));
  if (spot) await tap(spot.x, spot.y);
};
const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? null`);
const docs = () => evaluate('[...(window.docs ?? [])].map(([id, data]) => ({ id, ...data }))');
const write = async (selector, words) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await send('Input.insertText', { text: words }); };
const free = phone ? [180, 170] : [840, 400];

if (part === 'phone') {
  await picture(path.join(work, 'phone-1-start.png'));
  check('start sheet asks for places', /Kya chhoot gaya/.test(await text('#sheet')));
  check('the main village fills the free part of the screen', await evaluate('(({ s, x, z }) => s > 0.5 && Math.abs(x - 90) < 60)(window.readState().view)'), JSON.stringify(await evaluate('window.readState().view')));
  check('page does not scroll sideways', await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  const small = await evaluate(`[...document.querySelectorAll('button')].filter(b => b.offsetParent && (b.offsetHeight < 32 || b.offsetWidth < 32)).map(b => b.outerHTML.slice(0, 80))`);
  check('buttons are big enough', !small.length, small.join());

  await press('[data-ask=railway]');
  check('a question opens with its answers', /railway ke neeche se/.test(await text('#sheet')) && (await evaluate('document.querySelectorAll("#sheet [name=real]").length')) === 4);
  await picture(path.join(work, 'phone-1b-question.png'));
  await press('#sheet [name=real][value^=Underpass]');
  await press('[data-do=save]');
  check('the answer is saved', (await docs()).some(mark => mark.id === 'r_railway' && mark.real === 'Underpass hai, neeche se jaate hain'), JSON.stringify(await docs()));
  await press('nav [data-mode=list]');
  check('the list shows the answer', /Underpass hai/.test(await text('.list')));
  await press('.list [data-open=r_railway]');
  await press('[data-do=remove]');
  check('an answer can be taken back', (await docs()).length === 0);

  await press('nav [data-mode=place]');
  await press('#sheet [data-kind=mandir]');
  check('asks for a tap on the map', /naksha par/i.test(await text('#tip')));
  await tap(...free);
  check('form for the temple is open', /Mandir/.test(await text('#sheet')));
  await write('#name', 'Purana <b>mandir</b>');
  await write('#note', 'Safed, peepal ke paas');
  await press('[data-do=move]');
  await tap(200, 300);
  check('text survives moving the place', (await evaluate('document.getElementById("name").value')) === 'Purana <b>mandir</b>');
  const file = path.join(work, 'shot.png');
  fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const { root } = await send('DOM.getDocument'), { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#photo' });
  await send('DOM.setFileInputFiles', { nodeId, files: [file] });
  for (let i = 0; i < 25 && !(await evaluate('document.querySelectorAll(".shots img").length')); i++) await wait(200);
  check('photo is made smaller and uploaded', (await evaluate('window.uploaded?.[0]')) === 'image/jpeg');
  check('photo is shown in the form', (await evaluate('document.querySelectorAll(".shots img").length')) === 1);
  await picture(path.join(work, 'phone-2-place.png'));
  await press('[data-do=save]');
  let all = await docs();
  check('place is saved', all.length === 1 && all[0].what === 'place' && all[0].kind === 'mandir' && all[0].name === 'Purana <b>mandir</b>' && all[0].photos?.length === 1 && Number.isFinite(all[0].x), JSON.stringify(all));
  check('status says saved', /1 nishaan/.test(await text('#status')), await text('#status'));

  await press('#jump button');
  await evaluate('document.getElementById("in").click(), document.getElementById("in").click(), document.getElementById("in").click()');
  await wait(200);
  for (const [x, y] of [[180, 300], [150, 350], [210, 260], [120, 240], [240, 400], [90, 330], [260, 220]]) {
    if (/Ye ghar/.test(await text('#sheet') ?? '')) break;
    if (await evaluate('!document.getElementById("sheet").hidden')) await press('[data-do=close]');
    await tap(x, y);
  }
  check('a tap on a house opens it', /Ye ghar/.test(await text('#sheet') ?? ''));
  await press('[name=floors][value="2"]');
  await press('[name=colour][value=neela]');
  await press('[name=roof][value=kavelu]');
  await picture(path.join(work, 'phone-3-house.png'));
  await press('[data-do=save]');
  all = await docs();
  const house = all.find(mark => mark.what === 'house');
  check('house is saved', house?.floors === '2' && house.colour === 'neela' && house.roof === 'kavelu' && /^h_-?\d+_-?\d+$/.test(house.id), JSON.stringify(house));

  await press('nav [data-mode=lane]');
  await tap(80, 250);
  await tap(160, 280);
  await tap(240, 330);
  await press('[data-do=undo]');
  check('undo takes one point away', (await evaluate('window.readState().line.length')) === 2);
  await tap(250, 400);
  await press('[data-do=finish]');
  await press('[name=surface][value=mitti]');
  await press('[name=width][value=gaadi]');
  await picture(path.join(work, 'phone-4-lane.png'));
  await press('[data-do=save]');
  const lane = (await docs()).find(mark => mark.what === 'lane');
  check('lane is saved', lane?.points.length === 6 && lane.surface === 'mitti' && lane.width === 'gaadi', JSON.stringify(lane));

  // a lane that the map got wrong: tap on lanes given by their real position
  const spot = await evaluate(`fetch('map.json').then(r => r.json()).then(list => { const v = window.readState().view, w = innerWidth, h = innerHeight; for (const l of list.filter(l => l.k === 'lane')) for (let i = 2; i < l.p.length; i += 2) { const x = (l.p[i] + l.p[i - 2]) / 2, z = (l.p[i + 1] + l.p[i - 1]) / 2, px = (x - v.x) * v.s + w / 2, py = (v.z - z) * v.s + h / 2; if (px > 60 && px < 300 && py > 160 && py < 560) return [px, py]; } return null; })`);
  await tap(...spot);
  check('a tap on a lane asks if it is right', /Kya yahan sach me gali hai/.test(await text('#sheet') ?? ''), await text('#sheet'));
  await press('[name=real][value=nahi]');
  await press('[data-do=save]');
  check('wrong lane is saved', (await docs()).some(mark => mark.what === 'laneCheck' && mark.real === 'nahi' && mark.points.length > 3));
  await picture(path.join(work, 'phone-5-marks.png'));

  await press('nav [data-mode=list]');
  check('list shows all marks', (await evaluate('document.querySelectorAll(".list li").length')) === 4);
  check('names are shown as text, not markup', (await text('.list')).includes('<b>mandir</b>'));
  await picture(path.join(work, 'phone-6-list.png'));
  const temple = (await docs()).find(mark => mark.what === 'place').id;
  await press(`[data-open="${temple}"]`);
  await press('[data-do=remove]');
  check('a mark can be removed', !(await docs()).some(mark => mark.what === 'place'));
  check('state can be kept over an update of the page', await evaluate('JSON.stringify(window.readState()).length > 20'));
}

if (part === 'interrupted') {
  // Where something of the map is on the screen now, if it can be tapped there.
  const spotOf = (x, z) => evaluate(`(() => { const v = window.readState().view, px = (${x} - v.x) * v.s + innerWidth / 2, py = (v.z - ${z}) * v.s + innerHeight / 2; return { px, py, free: document.elementFromPoint(px, py)?.id === 'map' }; })()`);
  const records = await evaluate("fetch('map.json').then(r => r.json()).then(list => list.filter(item => item.k === 'record').map(({ id, x, z }) => ({ id, x, z })))");
  /** Taps on another question that can be seen above the open sheet. */
  const tapOther = async not => {
    for (const { id, x, z } of records) {
      if (id === not) continue;
      const spot = await spotOf(x, z);
      if (!spot.free) continue;
      await tap(spot.px, spot.py);
      return id;
    }
    return null;
  };
  const find = async id => (await docs()).find(mark => mark.id === id);
  const answer = async () => { await press('#sheet [name=real]'); await write('#note', 'Likha hua'); };

  await press('[data-ask=railway]');
  await write('#note', 'Pehla');
  await wait(5200);
  check('text survives a photo service that answers late', (await evaluate('document.getElementById("note").value')) === 'Pehla' && await evaluate('Boolean(document.getElementById("photo"))'));
  await press('[data-do=close]');
  check('closing a form throws it away', !(await docs()).length);

  await press('#jump button:nth-child(2)');
  await tapOther('');
  const looked = await evaluate('window.readState().target');
  await tapOther(looked.slice(2));
  check('a question that was only looked at is not saved', looked && (await evaluate('window.readState().target')) !== looked && !(await docs()).length, looked);
  const first = await evaluate('window.readState().target');
  await answer();
  await tapOther(first.slice(2));
  check('an answer is kept when another question is tapped', (await find(first))?.note === 'Likha hua' && Boolean((await find(first))?.real), JSON.stringify(await docs()));
  const second = await evaluate('window.readState().target');
  check('the other question is open and empty', second !== first && (await evaluate('document.getElementById("note").value')) === '');
  await answer();
  await press('nav [data-mode=look]');
  check('an answer is kept when a bottom button is pressed', (await find(second))?.note === 'Likha hua');
  const sent = JSON.stringify(await docs());
  await press('nav [data-mode=list]');
  await press(`[data-open="${first}"]`);
  await press('nav [data-mode=look]');
  check('a mark that was only opened is not saved again', JSON.stringify(await docs()) === sent);

  await press('nav [data-mode=place]');
  await press('#sheet [data-kind=mandir]');
  await tap(...free);
  await write('#name', 'Mandir');
  await press('[data-do=move]');
  await press('nav [data-mode=look]');
  check('a place is kept when its move is given up', (await docs()).some(mark => mark.what === 'place' && mark.name === 'Mandir'));
  check('the hint to move is gone', await evaluate('document.getElementById("tip").hidden'));
  await tap(...free);
  await tap(200, 300);
  check('the page still listens to taps', !errors.length && (await evaluate('window.readState().moving')) === false && await evaluate('!document.getElementById("sheet").hidden'), errors.join());
  if (await evaluate('Boolean(document.querySelector("[data-do=close]"))')) await press('[data-do=close]');

  await press('nav [data-mode=lane]');
  await tap(80, 250);
  await tap(160, 280);
  await tap(240, 330);
  await press('[data-do=finish]');
  await tapOther('') ?? await tap(...free);
  check('a drawn lane is kept', (await docs()).some(mark => mark.what === 'lane' && mark.points.length === 6), JSON.stringify(await docs()));
  if (await evaluate('Boolean(document.querySelector("[data-do=close]"))')) await press('[data-do=close]');

  await evaluate('window.uploadTime = 1500');
  await press('nav [data-mode=place]');
  await press('#sheet [data-kind=masjid]');
  await tap(...free);
  const file = path.join(work, 'shot.png');
  fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const { root } = await send('DOM.getDocument'), { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#photo' });
  await send('DOM.setFileInputFiles', { nodeId, files: [file] });
  await wait(300);
  await press('[data-do=save]');
  const photos = async () => (await docs()).find(mark => mark.kind === 'masjid')?.photos?.length ?? 0;
  check('a mark can be saved while its photo is on the way', (await docs()).some(mark => mark.kind === 'masjid') && !(await photos()));
  await wait(2500);
  check('the photo still reaches its mark', (await photos()) === 1, JSON.stringify(await docs()));

  await evaluate('window.failures = 1');
  await press('nav [data-mode=place]');
  await press('#sheet [data-kind=dukaan]');
  await tap(...free);
  await press('[data-do=save]');
  check('a failed save is said', /nahi ho paya/.test(await text('#status')), await text('#status'));
  await wait(15500);
  check('a failed save is tried again', (await docs()).some(mark => mark.kind === 'dukaan') && /sab save/.test(await text('#status')), await text('#status'));

  // Roads without a name: one is in OpenStreetMap, the others were seen from space.
  const roads = await evaluate("fetch('map.json').then(r => r.json()).then(list => list.filter(item => item.k === 'road' && !item.name).map(({ source, p }) => ({ source, x: p[Math.floor(p.length / 4) * 2], z: p[Math.floor(p.length / 4) * 2 + 1] })))");
  check('roads without a name say where they come from', roads.length > 0 && roads.every(road => ['osm', 'detected', 'survey'].includes(road.source)), JSON.stringify(roads));
}

if (part === 'offline') {
  await wait(300);
  check('says that marks stay on this phone', /sirf is phone/.test(await text('#status')), await text('#status'));
  await press('#sheet [data-kind=bus_stop]');
  await tap(...free);
  check('photo button is replaced by a hint', (await evaluate('!document.getElementById("photo")')) && /chat me/.test(await text('#sheet')));
  await write('#name', 'Bus stop');
  await press('[data-do=save]');
  await send('Page.reload');
  await wait(2500);
  check('mark is still there after opening the page again', /1/.test(await text('#count')), await text('#count'));
  await press('nav [data-mode=list]');
  check('offers to copy the marks', await evaluate('Boolean(document.querySelector("[data-do=copy]"))'));
  await evaluate('document.documentElement.dataset.theme = "dark"');
  await press('[data-do=close]');
  await wait(300);
  await picture(path.join(work, 'offline-dark.png'));
}

if (part === 'desktop') {
  await picture(path.join(work, 'desktop-1.png'));
  await press('#jump button:nth-child(4)');
  await wait(300);
  await picture(path.join(work, 'desktop-2-all.png'));
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 840, y: 400, deltaX: 0, deltaY: -900 });
  await wait(300);
  await press('nav [data-mode=place]');
  check('all kinds of places are offered', (await evaluate('document.querySelectorAll(".kinds button").length')) === 12);
  await picture(path.join(work, 'desktop-3-kinds.png'));
}

const slow = await evaluate('new Promise(done => { const from = performance.now(); let n = 0; const c = document.getElementById("map"); const step = () => { c.dispatchEvent(new WheelEvent("wheel", { deltaY: n % 2 ? 6 : -6, cancelable: true })); if (++n < 30) requestAnimationFrame(step); else done(Math.round((performance.now() - from) / 30)); }; step(); })');
check('no errors in the page', !errors.length, errors.join('\n'));
console.log(`${part}: ${passed} passed, ${failed.length} failed; ${slow} ms per picture while zooming on this PC`);
await chrome.close();
server.close();
process.exit(failed.length ? 1 : 0);
