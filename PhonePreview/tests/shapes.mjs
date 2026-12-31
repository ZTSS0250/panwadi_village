// Sizes of the vehicles for tests without a picture, from the headers of the model files. Kinds without a model yet get usual sizes.
import fs from 'node:fs';
import path from 'node:path';

const Usual = {
  motorcycle: { width: 0.75, front: 1.6, back: 0.4, axles: 1.27, middle: 0.6 }, scooter: { width: 0.7, front: 1.5, back: 0.35, axles: 1.2, middle: 0.58 }, auto: { width: 1.35, front: 2.25, back: 0.4, axles: 1.9, middle: 0.93 },
  hatchback: { width: 1.68, front: 3.1, back: 0.65, axles: 2.4, middle: 1.23 }, suv: { width: 1.82, front: 3.45, back: 0.85, axles: 2.65, middle: 1.3 },
  truck: { width: 2.45, front: 5.4, back: 1.9, axles: 4.2, middle: 1.75 }, bus: { width: 2.5, front: 7.4, back: 2.9, axles: 5.2, middle: 2.25 }
};

export function readShapes(project) {
  const folder = path.join(project, 'Assets/Models/Vehicles'), shapes = {};
  for (const name of fs.readdirSync(folder).filter(file => file.endsWith('.bytes'))) {
    const file = fs.readFileSync(path.join(folder, name)), header = JSON.parse(file.toString('utf8', 4, 4 + file.readUInt32LE(0)));
    (shapes[header.as] ??= []).push({ model: header.kind, share: header.share, shape: header.shape });
  }
  for (const [kind, shape] of Object.entries(Usual)) shapes[kind] ??= [{ model: kind, share: 1, shape }];
  return shapes;
}
