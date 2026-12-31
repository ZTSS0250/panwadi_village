// Usage: node bake.mjs <PanwadiHomecoming folder> <three package folder> <output folder> <temporary folder> [pictures|character]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome, serve } from './chrome.mjs';

const [project, three, output, temporary, only = ''] = process.argv.slice(2);
fs.mkdirSync(output, { recursive: true });
const server = await serve({
  '/tools/': path.dirname(fileURLToPath(import.meta.url)),
  '/three/': three,
  '/environment/': path.join(project, 'Assets/Textures/Environment'),
  '/source/': path.join(project, 'Tools/map/source'),
  '/character/': path.join(project, 'Assets/Textures/Characters/Businessman'),
  '/vehicle/': path.join(project, 'Assets/Textures/Vehicles'),
  '/person/': path.join(project, 'Assets/Textures/People'),
  '/lists/': temporary,
  '/model/': path.join(project, 'Assets/Models/Characters/Businessman')
}, output);
const picturesIn = folder => fs.readdirSync(path.join(project, 'Assets/Textures', folder)).filter(name => name.endsWith('.png'));
fs.writeFileSync(path.join(temporary, 'pictures.json'), JSON.stringify([...picturesIn('Vehicles').map(name => `/vehicle/${name}`), ...picturesIn('People').map(name => `/person/${name}`)]));
const chrome = await openChrome(path.join(temporary, `chrome-bake-${only}`));
await chrome.send('Page.navigate', { url: `${server.url}/tools/bake.html?${only}` });
let finished;
for (let i = 0; i < 240 && !finished; i++) {
  await new Promise(resolve => setTimeout(resolve, 250));
  finished = await chrome.evaluate('window.finished');
}

await chrome.close();
server.close();
if (finished !== 'ok') {
  console.log('Baking did not finish.');
  process.exit(1);
}
