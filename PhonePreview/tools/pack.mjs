// Makes the exported village light enough for a phone: a simpler ground mesh and compact houses, roads and trees.
// Usage: node pack.mjs <export folder> <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { lampPicture } from './night.mjs';

const [source, target] = process.argv.slice(2);
const Size = 1025;
const CoverSize = 1024;
// Millimetres. Fields may differ more than the ground at roads and houses, where it could show through.
const MaxGroundError = 60;
const MaxFieldError = 160;
// The same for ground that is far away.
const FarShare = 4;
const ChunkSize = 256; // metres

const readJson = name => JSON.parse(fs.readFileSync(path.join(source, name), 'utf8'));
const place = readJson('place.json');
const spacing = (place.east - place.west) / (Size - 1);

const groundFile = fs.readFileSync(path.join(source, 'ground.bin'));
const heights = new Int16Array(groundFile.buffer.slice(groundFile.byteOffset, groundFile.byteOffset + Size * Size * 2));
const cover = groundFile.subarray(Size * Size * 2);
const errors = measureErrors(heights, strictness);
const triangles = simplify(errors);
const flattened = followMesh(triangles);
const meshes = [...groundChunks(triangles, simplify(measureErrors(heights, (x, y) => strictness(x, y) / FarShare, errors))), ...readMeshes(fs.readFileSync(path.join(source, 'meshes.bin')))];

fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, 'ground.bin'), Buffer.concat([Buffer.from(flattened.buffer), cover]));
fs.writeFileSync(path.join(target, 'village.bin'), encode(meshes));
fs.writeFileSync(path.join(target, 'trees.json'), JSON.stringify(plantTrees(readJson('trees.json'))));
for (const name of ['solids.json', 'place.json', 'plan.json', 'lamps.json', 'perches.json']) fs.copyFileSync(path.join(source, name), path.join(target, name));
const solids = readJson('solids.json');
fs.writeFileSync(path.join(target, 'night.bin'), lampPicture(readJson('lamps.json'), groundAt, solids.shapes.slice(0, solids.houses)));

let worst = 0;
for (let i = 0; i < heights.length; i++) worst = Math.max(worst, Math.abs(heights[i] - flattened[i]));
const count = list => list.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
const farGround = meshes.reduce((sum, { near, indices }) => sum + (near ? indices.length - near : 0), 0) / 3;
console.log(`ground: ${triangles.length} triangles, at most ${worst / 10} cm from the original, and ${farGround} triangles for the distance`);
console.log(`village: ${meshes.length} meshes, ${count(meshes)} triangles in total`);

/**
 * Right-triangulated irregular network (Evans, Kirkpatrick and Townsend): how far the ground may be off if a point of the grid is left out.
 * Between the pieces of ground the values of "atBorders" are kept, so that both meshes fit together there.
 */
function measureErrors(h, strict, atBorders) {
  const last = Size - 1, total = last * last * 2 - 2, parents = total - last * last, piece = ChunkSize / spacing;
  const corners = new Uint16Array(total * 4), errors = new Uint16Array(Size * Size);
  if (atBorders) {
    for (let i = 0; i < errors.length; i++) if ((i % Size) % piece === 0 || Math.floor(i / Size) % piece === 0) errors[i] = atBorders[i];
  }

  for (let i = 0; i < total; i++) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = last;
    else ax = ay = cy = last;
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) {
        bx = ax;
        by = ay;
        ax = cx;
        ay = cy;
      } else {
        ax = bx;
        ay = by;
        bx = cx;
        by = cy;
      }

      cx = mx;
      cy = my;
    }

    corners.set([ax, ay, bx, by], i * 4);
  }

  for (let i = total - 1; i >= 0; i--) {
    const [ax, ay, bx, by] = corners.subarray(i * 4, i * 4 + 4);
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, middle = my * Size + mx;
    let error = Math.abs((h[ay * Size + ax] + h[by * Size + bx]) / 2 - h[middle]) * strict(mx, my);
    if (i < parents) error = Math.max(error, errors[((ay + cy) >> 1) * Size + ((ax + cx) >> 1)], errors[((by + cy) >> 1) * Size + ((bx + cx) >> 1)]);
    errors[middle] = Math.max(errors[middle], Math.ceil(error));
  }

  return errors;
}

/** The triangles that stay within the allowed error, as grid corners: ax, ay, bx, by, cx, cy. */
function simplify(errors) {
  const last = Size - 1, list = [];
  const split = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && errors[my * Size + mx] > MaxGroundError) {
      split(cx, cy, ax, ay, mx, my);
      split(bx, by, cx, cy, mx, my);
    } else {
      list.push([ax, ay, bx, by, cx, cy]);
    }
  };
  split(0, 0, last, last, last, 0);
  split(last, last, 0, 0, 0, last);
  return list;
}

/** 1 where people have trodden the ground bare, less in the fields. */
function strictness(x, y) {
  const scale = (CoverSize - 1) / (Size - 1), at = (Math.round(y * scale) * CoverSize + Math.round(x * scale)) * 3, trodden = cover[at + 2] / 255;
  return trodden > 0.05 ? 1 : MaxGroundError / MaxFieldError;
}

/** Heights read off the simplified mesh, so that feet stand on what is drawn. */
function followMesh(list) {
  const result = new Int16Array(Size * Size);
  for (const [ax, ay, bx, by, cx, cy] of list) {
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    const a = heights[ay * Size + ax], b = heights[by * Size + bx], c = heights[cy * Size + cx];
    for (let y = Math.min(ay, by, cy); y <= Math.max(ay, by, cy); y++) {
      for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
        const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (v >= 0 && w >= 0 && v + w <= 1) result[y * Size + x] = Math.round(a + v * (b - a) + w * (c - a));
      }
    }
  }

  return result;
}

/** Height of the ground in metres at a spot given in metres east and north. */
function groundAt(x, north) {
  const at = (column, row) => flattened[Math.min(Size - 1, row) * Size + Math.min(Size - 1, column)];
  const column = (x - place.west) / spacing, row = (north - place.south) / spacing, c = Math.floor(column), r = Math.floor(row), u = column - c, v = row - r;
  return ((at(c, r) * (1 - u) + at(c + 1, r) * u) * (1 - v) + (at(c, r + 1) * (1 - u) + at(c + 1, r + 1) * u) * v) / 1000;
}

/** Adds the height of the ground, and turns metres north into metres south: x, y, z, crown radius, height, turn. */
function plantTrees(kinds) {
  for (const [kind, numbers] of Object.entries(kinds)) {
    const trees = [];
    for (let i = 0; i < numbers.length; i += 5) {
      const [x, north, crown, height, turn] = numbers.slice(i, i + 5);
      trees.push(x, Math.round(groundAt(x, north) * 100) / 100, -north, crown, height, turn);
    }

    kinds[kind] = trees;
  }

  return kinds;
}

/** One mesh for each piece of ground. Its indices list the close version first, then the one for the distance. */
function groundChunks(close, distant) {
  const cells = ChunkSize / spacing, chunks = new Map();
  for (const [i, triangle] of [...close, ...distant].entries()) {
    const [ax, ay, bx, by, cx, cy] = triangle;
    const key = `${Math.floor((ax + bx + cx) / 3 / cells)}_${Math.floor((ay + by + cy) / 3 / cells)}`;
    if (!chunks.has(key)) chunks.set(key, { name: `Ground_${key}`, material: 'ground', solid: false, shadow: false, positions: [], normals: [], uvs: [], indices: [], known: new Map() });
    const chunk = chunks.get(key);
    const corner = (x, y) => {
      const at = y * Size + x;
      if (!chunk.known.has(at)) {
        chunk.known.set(at, chunk.known.size);
        chunk.positions.push(place.west + x * spacing, heights[at] / 1000, -(place.south + y * spacing));
        const west = heights[y * Size + Math.max(0, x - 1)], east = heights[y * Size + Math.min(Size - 1, x + 1)];
        const south = heights[Math.max(0, y - 1) * Size + x], north = heights[Math.min(Size - 1, y + 1) * Size + x];
        const nx = (west - east) / 1000, nz = (north - south) / 1000, ny = 2 * spacing, length = Math.hypot(nx, ny, nz);
        chunk.normals.push(nx / length, ny / length, nz / length);
      }

      return chunk.known.get(at);
    };
    // Counter-clockwise seen from above, with z pointing south.
    const flip = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay) < 0;
    chunk.indices.push(corner(ax, ay), ...(flip ? [corner(cx, cy), corner(bx, by)] : [corner(bx, by), corner(cx, cy)]));
    if (i < close.length) chunk.near = chunk.indices.length;
  }

  return [...chunks.values()];
}

function readMeshes(file) {
  let at = 0;
  const int = () => file.readInt32LE((at += 4) - 4);
  const text = () => {
    let length = 0, shift = 0, byte;
    do {
      byte = file[at++];
      length |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    at += length;
    return file.toString('utf8', at - length, at);
  };
  const floats = n => {
    at += n * 4;
    return new Float32Array(file.buffer.slice(file.byteOffset + at - n * 4, file.byteOffset + at));
  };

  return Array.from({ length: int() }, () => {
    const name = text(), material = text(), solid = file[at++] === 1, shadow = file[at++] === 1, vertices = int();
    const positions = floats(vertices * 3), normals = floats(vertices * 3), uvs = floats(vertices * 2), indexCount = int();
    at += indexCount * 4;
    const indices = new Int32Array(file.buffer.slice(file.byteOffset + at - indexCount * 4, file.byteOffset + at));
    return { name, material, solid, shadow, positions, normals, uvs, indices };
  });
}

/** Length of the list, the list as JSON, then for each mesh: positions, normals, texture positions and indices. */
function encode(list) {
  const parts = [];
  const header = list.map(({ name, material, solid, shadow, near, positions, normals, uvs, indices }) => {
    const vertices = positions.length / 3, small = vertices <= 65536;
    const uv = !uvs.length || material.includes('#') ? 'none' : uvs.every(value => value >= 0 && value <= 1) ? 'unit' : 'float';
    const packed = new Int8Array(vertices * 4);
    for (let i = 0; i < vertices; i++) for (let j = 0; j < 3; j++) packed[i * 4 + j] = Math.round(normals[i * 3 + j] * 127);
    parts.push(Float32Array.from(positions), packed);
    if (uv === 'unit') parts.push(Uint16Array.from(uvs, value => Math.round(value * 65535)));
    if (uv === 'float') parts.push(Float32Array.from(uvs));
    parts.push(small ? Uint16Array.from(indices) : Uint32Array.from(indices));
    return { name, material, solid, shadow, near, vertices, uv, indices: indices.length, small };
  });

  const json = Buffer.from(JSON.stringify(header)), length = Buffer.alloc(4);
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')]);
  length.writeUInt32LE(padded.length);
  const body = parts.flatMap(part => [Buffer.from(part.buffer), Buffer.alloc((4 - (part.byteLength % 4)) % 4)]);
  return Buffer.concat([length, padded, ...body]);
}
