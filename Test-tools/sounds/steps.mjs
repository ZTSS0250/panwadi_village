// Compares when a step sounds: Footsteps.cs of the Unity project against PhonePreview/src/footShadows.js. The same shoes stand, walk, run and jump on the same ground.
// Usage: node steps.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile, run } from './compile.mjs';

const [libraries, project, folder] = process.argv.slice(2);
// What footShadows.js needs of three.js to work out where the shoes are. Nothing is drawn.
const Three = `class Vector3 {
  set(x, y, z) { return Object.assign(this, { x, y, z }); }
  crossVectors() { return this; }
  normalize() { return this; }
  negate() { return this; }
}
class Group { add() {} }
class CanvasTexture {}
class MeshBasicMaterial {}
class PlaneGeometry { rotateX() { return this; } }
class Mesh {
  matrix = { makeBasis: () => this.matrix, setPosition: () => this.matrix };
  constructor(geometry, material) { this.material = material; }
}`;
const program = compile(libraries, project, folder), copy = path.join(path.dirname(program), 'footShadows.mjs');
const text = fs.readFileSync(path.join(import.meta.dirname, '../../PhonePreview/src/footShadows.js'), 'utf8'), withoutThree = text.replace(/^import .* from 'three';$/m, () => Three);
if (withoutThree === text) throw new Error('footShadows.js has changed.');
fs.writeFileSync(copy, withoutThree);
const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const { FootShadows } = await import(pathToFileURL(copy));

let state = 7;
const dice = () => (state = (state * 16807) % 2147483647) / 2147483647, exact = value => Math.round(value * 65536) / 65536;
let ground = 0, heard = 0;
const bones = Object.fromEntries(['Bip01_L_Foot', 'Bip01_L_Toe0', 'Bip01_R_Foot', 'Bip01_R_Toe0'].map(name => {
  const place = { x: 0, y: 0, z: 0 };
  return [name, { place, getWorldPosition: target => target.set(place.x, place.y, place.z) }];
}));
const shoes = new FootShadows({ feet: bones }, { floor: () => ground });
shoes.onStep = () => heard++;

/** Heights of ankle and toes above the ground, without the thickness of the shoe. The heel comes down first, and in the middle of the swing the toes nearly touch the ground. */
function footAt(phase, lift) {
  const share = (from, to) => Math.min(1, Math.max(0, (phase - from) / (to - from))), hill = (from, to) => Math.sin(Math.PI * share(from, to));
  return { ankle: lift * (hill(0.35, 1) * 1.1), toes: lift * (hill(0.6, 0.78) * 0.7 + hill(0.78, 1.12) * 0.5) };
}

const steps = [], expected = [], kinds = { stands: 0, walks: 0, runs: 0, jumps: 0, 'climbs': 0 };
let phase = 0, east = 0, height = 0;
for (let part = 0; part < 400; part++) {
  const kind = Object.keys(kinds)[part % 5], speed = { stands: 0, walks: 1.4, runs: 4.5, jumps: 2, climbs: 1.2 }[kind], lift = kind === 'runs' ? 0.24 : 0.13, noise = 0.004 + 0.012 * dice(), slope = kind === 'climbs' ? 0.3 * (dice() - 0.5) : 0, air = kind === 'jumps' ? 0.35 + dice() * 1.4 : 0, count = 40 + Math.floor(dice() * 80);
  for (let i = 0; i < count; i++) {
    const seconds = (12 + ((steps.length * 7) % 61)) / 1024;
    phase += seconds * (speed ? 0.5 + speed * 0.33 : 0);
    east += speed * seconds;
    ground += slope * speed * seconds;
    // In a jump he rises above the ground and comes down again. His own height follows the ground a little late.
    height = ground + Math.max(0, air * Math.sin((Math.PI * i) / count)) + (dice() - 0.5) * 0.02;
    const place = { x: exact(east), y: exact(height), z: exact(3) }, feet = [0, 0.5].flatMap(half => {
      const { ankle, toes } = speed ? footAt((phase + half) % 1, lift) : { ankle: 0, toes: 0 }, up = Math.max(0, height - ground);
      return [[place.x, exact(ground + up + 0.1 + ankle + (dice() - 0.6) * noise), exact(-place.z + half)], [exact(place.x + 0.15), exact(ground + up + 0.04 + toes + (dice() - 0.6) * noise), exact(-place.z + half)]];
    });
    const land = exact(ground);
    steps.push([seconds, land, place.x, place.y, -place.z, speed, ...feet.flat()]);
    Object.values(bones).forEach(({ place: bone }, k) => Object.assign(bone, { x: feet[k][0], y: feet[k][1], z: -feet[k][2] }));
    const real = ground;
    ground = land;
    heard = 0;
    shoes.update(place, 0.4);
    ground = real;
    expected.push(heard);
    kinds[kind] += heard;
  }
}

const [script, file] = ['steps.bin', 'heard.bin'].map(name => path.join(path.dirname(program), name));
fs.writeFileSync(script, Float64Array.from(steps.flat()));
run(program, ['steps', project, script, file]);
const { buffer, byteOffset, length } = fs.readFileSync(file), mine = new Float64Array(buffer.slice(byteOffset, byteOffset + length));
const wrong = expected.filter((count, i) => count !== mine[i]).length, isFine = !wrong && mine.length === expected.length && kinds.walks > 0 && kinds.runs > 0;
console.log(`${steps.length} pictures. Steps in the preview: ${Object.entries(kinds).map(([kind, count]) => `${kind} ${count}`).join(', ')}. In ${wrong} pictures Unity does something else.`);
console.log(isFine ? 'The comparison passed.' : 'The comparison failed.');
process.exitCode = isFine ? 0 : 1;
