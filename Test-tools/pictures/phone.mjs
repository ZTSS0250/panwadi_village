// Shared: opens the preview page in headless Chrome as a phone with a real touch screen.
import { openChrome, serve } from '../../PhonePreview/tools/chrome.mjs';
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function openPhone(work, name, { width = 873, height = 393, ratio = 1.5, query = '', init = '', flags = [], www = work + '/www' } = {}) {
  if (!work) throw new Error('Set WORK0 to the work folder of PhonePreview/tools/build.mjs.');
  const lines = []; const server = await serve({ '/': www }); const chrome = await openChrome(`${work}/chrome-${name}-${process.pid}`, t => { lines.push(t); if (!/^(debug|info)/.test(t)) console.log(`[${name}] ${t.slice(0, 700)}`); }, flags);
  await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await chrome.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (init) await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  const fingers = new Map();
  const touch = (type, changed) => chrome.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
  const phone = { ...chrome, lines, width, height, url: server.url,
    async down(id, x, y) { fingers.set(id, { id, x, y }); await touch('touchStart'); },
    async move(id, x, y, steps = 1) { const f = fingers.get(id), a = { ...f }; for (let i = 1; i <= steps; i++) { fingers.set(id, { id, x: a.x + (x - a.x) * i / steps, y: a.y + (y - a.y) * i / steps }); await touch('touchMove'); if (steps > 1) await wait(16); } },
    async up(id) { const lifted = fingers.get(id); fingers.delete(id); await chrome.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [lifted] }); }, forget() { fingers.clear(); },
    async tap(selector) { const b = await chrome.evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); await phone.down(9, ...b); await wait(60); await phone.up(9); await wait(60); },
    async state() { return JSON.parse(await chrome.evaluate(`game.then(g=>JSON.stringify({s:g.state,x:g.player.position.x,y:g.player.position.y,z:g.player.position.z,v:g.player.speed,h:g.player.heading,yaw:g.follow.yaw,pitch:g.follow.pitch,run:g.input.run,level:g.picture.level,ft:g.picture.frameTime,mx:g.input.move.x,my:g.input.move.y,grounded:g.player.grounded,calls:g.renderer.info.render.calls,tris:g.renderer.info.render.triangles}))`)); },
    async ready() { for (let i = 0; i < 200; i++) { if (await chrome.evaluate(`document.getElementById('play')?.disabled === false || document.getElementById('problem')?.hidden === false`)) break; await wait(150); } const problem = await chrome.evaluate(`document.getElementById('problem').hidden?'':document.getElementById('problem').innerText`); if (problem) console.log(`[${name}] PROBLEM PAGE: ${problem.slice(0, 900)}`); return !problem; },
    shot: file => chrome.picture(`${work}/shots/${file}.jpg`),
    async done(code = 0) { await chrome.close(); server.close(); process.exit(code); } };
  setTimeout(() => { console.log(`[${name}] TIME IS UP`); phone.done(2); }, 75000).unref();
  const t0 = Date.now(); await chrome.send('Page.navigate', { url: `${server.url}/index.html${query}` }); phone.ok = await phone.ready(); phone.loadMs = Date.now() - t0; return phone;
}
