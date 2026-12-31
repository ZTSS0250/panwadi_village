// Cuts the recordings of PanwadiHomecoming/Tools/life/sounds to what the game needs. Tools/life/sounds.json says how.
// Usage: node sounds.mjs <PanwadiHomecoming folder> <temporary folder>
// Writes Assets/Audio/<name>_<number>.wav for Unity, and sounds.ogg (all of them one after the other) with sounds.json (where each one is) for the preview.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, serve } from './chrome.mjs';

const [project, temporary] = process.argv.slice(2), output = path.join(temporary, 'sounds'), audio = path.join(project, 'Assets/Audio');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
const server = await serve({ '/tools/': path.dirname(fileURLToPath(import.meta.url)), '/settings/': path.join(project, 'Tools/life') }, output);
const chrome = await openChrome(path.join(temporary, `chrome-sounds-${process.pid}`));
await chrome.send('Page.navigate', { url: `${server.url}/tools/sounds.html` });
let finished;
for (let i = 0; i < 480 && !finished; i++) {
  await new Promise(resolve => setTimeout(resolve, 250));
  finished = await chrome.evaluate('window.finished');
}

await chrome.close();
server.close();
if (finished !== 'ok') {
  console.log('The sounds did not finish.');
  process.exit(1);
}

fs.mkdirSync(audio, { recursive: true });
for (const name of fs.readdirSync(audio)) if (name.endsWith('.wav')) fs.rmSync(path.join(audio, name));
for (const name of fs.readdirSync(output)) if (name.endsWith('.wav')) fs.copyFileSync(path.join(output, name), path.join(audio, name));
