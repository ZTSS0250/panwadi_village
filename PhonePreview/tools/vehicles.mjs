// Turns the downloaded vehicles of PanwadiHomecoming/Tools/life/models into light ones for the game and the preview. Tools/life/vehicles.json says how.
// Usage: node vehicles.mjs <PanwadiHomecoming folder> <three package folder> <meshoptimizer package folder> <temporary folder> [kind,kind]
// Writes Assets/Models/Vehicles/<kind>.bytes and Assets/Textures/Vehicles/<kind>.png; build.mjs takes both over into the preview.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, serve } from './chrome.mjs';

const [project, three, meshopt, temporary, only = ''] = process.argv.slice(2), output = path.join(temporary, 'vehicles');
fs.mkdirSync(output, { recursive: true });
const server = await serve({
  '/tools/': path.dirname(fileURLToPath(import.meta.url)), '/three/': three, '/meshopt/': meshopt,
  '/settings/': path.join(project, 'Tools/life'), '/models/': path.join(project, 'Tools/life/models')
}, output);
const chrome = await openChrome(path.join(temporary, `chrome-vehicles-${process.pid}`));
await chrome.send('Page.navigate', { url: `${server.url}/tools/vehicles.html?${encodeURIComponent(only)}` });
let finished;
for (let i = 0; i < 400 && !finished; i++) {
  await new Promise(resolve => setTimeout(resolve, 250));
  finished = await chrome.evaluate('window.finished');
}

await chrome.close();
server.close();
if (finished !== 'ok') {
  console.log('The vehicles did not finish.');
  process.exit(1);
}

const models = path.join(project, 'Assets/Models/Vehicles'), textures = path.join(project, 'Assets/Textures/Vehicles');
for (const folder of [models, textures]) fs.mkdirSync(folder, { recursive: true });
for (const name of fs.readdirSync(output)) if (/\.(bytes|png)$/.test(name)) fs.copyFileSync(path.join(output, name), path.join(name.endsWith('.png') ? textures : models, name));
