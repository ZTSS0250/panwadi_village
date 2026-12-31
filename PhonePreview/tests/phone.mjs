// Opens the preview in headless Chrome as a phone with a real multi-touch screen.
import fs from 'node:fs';
import path from 'node:path';
import { openChrome, serve } from '../tools/chrome.mjs';

export const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

/** `start` is script text that runs in the page before anything else. */
export async function openPhone(work, { width = 873, height = 393, ratio = 1.5, start = '' } = {}) {
  const lines = [];
  const server = await serve({ '/': path.join(work, 'www') });
  const { send, evaluate, picture, close } = await openChrome(path.join(work, `chrome-test-${process.pid}`), line => lines.push(line));
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: ratio, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (start) await send('Page.addScriptToEvaluateOnNewDocument', { source: start });

  const fingers = new Map();
  const touch = type => send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
  const phone = {
    send, evaluate, width, height,

    async down(id, x, y) {
      fingers.set(id, { id, x, y });
      await touch('touchStart');
    },
    async move(id, x, y, steps = 1) {
      const from = fingers.get(id);
      for (let i = 1; i <= steps; i++) {
        fingers.set(id, { id, x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps });
        await touch('touchMove');
        await wait(16);
      }
    },
    /** Chrome lifts exactly the fingers that are named in touchEnd. */
    async up(id) {
      const lifted = fingers.get(id);
      fingers.delete(id);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [lifted] });
    },
    /** What a system gesture does: every touch is taken away. */
    async cancelTouches() {
      fingers.clear();
      await send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    },
    async tap(selector) {
      const [x, y] = await evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await phone.down(9, x, y);
      await wait(60);
      await phone.up(9);
      await wait(60);
    },

    text: selector => evaluate(`document.querySelector('${selector}').textContent`),
    isShown: selector => evaluate(`!document.querySelector('${selector}').hidden`),
    goTo: (x, z, heading) => evaluate(`game.then(game => { game.goTo({ x: ${x}, z: ${z}, heading: ${(heading * Math.PI) / 180} }); return 1; })`),
    state: () => evaluate(`game.then(({ state, player, follow, input, picture, renderer }) => ({
      state, x: player.position.x, y: player.position.y, z: player.position.z, speed: player.speed, grounded: player.grounded,
      yaw: follow.yaw, pitch: follow.pitch, run: input.run, move: input.move, level: picture.level, triangles: renderer.info.render.triangles
    }))`),
    /** Hides or shows the page, as Android does when another app comes to the front. */
    setHidden: hidden => evaluate(`(() => { Object.defineProperty(document, 'hidden', { value: ${hidden}, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); })()`),
    loseGraphics: () => evaluate(`game.then(game => { game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); })`),

    async ready() {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(`document.getElementById('play')?.disabled === false || document.getElementById('problem')?.hidden === false`)) return;
        await wait(150);
      }
      throw new Error('The page did not finish loading.');
    },
    async picture(name) {
      fs.mkdirSync(path.join(work, 'shots'), { recursive: true });
      await picture(path.join(work, 'shots', `${name}.jpg`));
    },
    /** Warnings and errors from the console. */
    complaints: () => lines.filter(line => !/^(log|info|debug)/.test(line)),
    async close() {
      await close();
      server.close();
    }
  };

  await send('Page.navigate', { url: `${server.url}/index.html` });
  await phone.ready();
  return phone;
}
