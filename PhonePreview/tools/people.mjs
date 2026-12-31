// Turns figures and recorded movements of the Microsoft Rocketbox library (MIT licence) into light ones for the game and the preview. PanwadiHomecoming/Tools/life/figures.js says how.
// Usage: node people.mjs <PanwadiHomecoming folder> <three package folder> <meshoptimizer package folder> <temporary folder> <folder for the files of the library> [figure,figure,movements]
// Files that are missing in the last folder are fetched. Writes Assets/Models/People/<name>.bytes and Assets/Textures/People/<name>.png; build.mjs takes both over into the preview.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openChrome, serve } from './chrome.mjs';

const Library = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets';
const [project, three, meshopt, temporary, library, only = ''] = process.argv.slice(2), output = path.join(temporary, 'people');
const { Figures, Movements } = await import(pathToFileURL(path.join(project, 'Tools/life/figures.js')).href);
for (const folder of [output, ...['figures', 'pictures', 'movements'].map(name => path.join(library, name))]) fs.mkdirSync(folder, { recursive: true });

const wanted = [
  ...Figures.flatMap(({ file, code }) => {
    const from = `${Library}/Avatars/${file.includes('Child') ? 'Children' : 'Adults'}/${file}`;
    return [[`figures/${file}.fbx`, `${from}/Export/${file}.fbx`], ...['body', 'head'].map(part => [`pictures/${code}_${part}.tga`, `${from}/Textures/${code}_${part}_color.tga`])];
  }),
  ...Movements.map(({ file }) => [`movements/${file}.fbx`, `${Library}/Animations/all_animations_max_motextr_${/_(walk|run)_/.test(file) ? 'xy' : 'static'}/${file}.max.fbx`])
];
for (const [name, address] of wanted) {
  const file = path.join(library, name);
  if (fs.existsSync(file)) continue;
  const answer = await fetch(address, { headers: { 'user-agent': 'curl' } });
  if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
  fs.writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  console.log(`Fetched ${name}.`);
}

const server = await serve({
  '/tools/': path.dirname(fileURLToPath(import.meta.url)), '/three/': three, '/meshopt/': meshopt, '/settings/': path.join(project, 'Tools/life'),
  '/figures/': path.join(library, 'figures'), '/pictures/': path.join(library, 'pictures'), '/movements/': path.join(library, 'movements')
}, output);
const chrome = await openChrome(path.join(temporary, `chrome-people-${process.pid}`));
await chrome.send('Page.navigate', { url: `${server.url}/tools/people.html?${encodeURIComponent(only)}` });
let finished;
for (let i = 0; i < 1000 && !finished; i++) {
  await new Promise(resolve => setTimeout(resolve, 250));
  finished = await chrome.evaluate('window.finished');
}

await chrome.close();
server.close();
if (finished !== 'ok') {
  console.log('The people did not finish.');
  process.exit(1);
}

const models = path.join(project, 'Assets/Models/People'), textures = path.join(project, 'Assets/Textures/People');
for (const folder of [models, textures]) fs.mkdirSync(folder, { recursive: true });
for (const name of fs.readdirSync(output)) if (/\.(bytes|png)$/.test(name)) fs.copyFileSync(path.join(output, name), path.join(name.endsWith('.png') ? textures : models, name));
