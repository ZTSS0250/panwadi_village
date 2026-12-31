// Makes models light enough for a phone. Shared by vehicles.html and people.html, runs in the browser.
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Mesh, NearestFilter, OrthographicCamera, Scene, ShaderMaterial, Vector3, WebGLRenderTarget } from 'three';
import { MeshoptSimplifier } from '/meshopt/meshopt_simplifier.js';

export const ready = MeshoptSimplifier.ready;

export function rounded(p) {
  return p.map(v => Math.round(v * 1000) / 1000);
}

/** @param list triangles with "corners": three points each */
export function boxOf(list) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { corners } of list) for (const p of corners) for (let axis = 0; axis < 3; axis++) [min[axis], max[axis]] = [Math.min(min[axis], p[axis]), Math.max(max[axis], p[axis])];
  return { min, max };
}

/** How much of the sky each corner sees, 0 to 1: looked up in pictures of the depth from many directions. Returns three numbers for each triangle. */
export function shadeOf(renderer, triangles) {
  const size = 512, reach = Math.max(...boxOf(triangles).max.map(Math.abs), ...boxOf(triangles).min.map(Math.abs)) * 1.8, positions = new Float32Array(triangles.flatMap(({ corners }) => corners.flat()));
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)), scene = new Scene(), target = new WebGLRenderTarget(size, size, { minFilter: NearestFilter, magFilter: NearestFilter });
  scene.add(new Mesh(geometry, new ShaderMaterial({
    side: DoubleSide, vertexShader: 'varying float vDepth; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vDepth = gl_Position.z * 0.5 + 0.5; }',
    fragmentShader: 'varying float vDepth; void main() { float a = floor(vDepth * 255.0) / 255.0, b = fract(vDepth * 255.0); gl_FragColor = vec4(a, floor(b * 255.0) / 255.0, 0.0, 1.0); }'
  })));
  const camera = new OrthographicCamera(-reach, reach, reach, -reach, 0, 4 * reach), pixels = new Uint8Array(size * size * 4), light = new Float32Array(positions.length / 3), total = new Float32Array(positions.length / 3), p = new Vector3(), directions = 72;
  renderer.setClearColor(0xffffff, 1);
  for (let i = 0; i < directions; i++) {
    // Evenly spread over the sky, down to a little below the horizon: the ground is bright too.
    const up = 1 - (1.25 * (i + 0.5)) / directions, around = i * 2.39996, flat = Math.sqrt(1 - up * up), direction = new Vector3(Math.sin(around) * flat, up, Math.cos(around) * flat), weight = up < 0 ? 0.4 : 1;
    camera.position.copy(direction).multiplyScalar(2 * reach);
    camera.up.set(0, Math.abs(up) > 0.95 ? 0 : 1, Math.abs(up) > 0.95 ? 1 : 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    const toPicture = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    triangles.forEach(({ corners, normals }, t) => {
      for (let k = 0; k < 3; k++) {
        const facing = normals[k][0] * direction.x + normals[k][1] * direction.y + normals[k][2] * direction.z;
        if (facing <= 0.02) continue;
        // A step away from the surface, or it would hide itself.
        p.set(corners[k][0] + normals[k][0] * 0.03, corners[k][1] + normals[k][1] * 0.03, corners[k][2] + normals[k][2] * 0.03).applyMatrix4(toPicture);
        const column = Math.floor((p.x * 0.5 + 0.5) * size), row = Math.floor((p.y * 0.5 + 0.5) * size), at = (row * size + column) * 4;
        const depth = pixels[at] / 255 + pixels[at + 1] / 255 / 255, at3 = t * 3 + k;
        total[at3] += facing * weight;
        if (depth > p.z * 0.5 + 0.5 - 0.004) light[at3] += facing * weight;
      }
    });
  }

  renderer.setRenderTarget(null);
  target.dispose();
  const shades = new Map();
  triangles.forEach((triangle, t) => shades.set(triangle, [0, 1, 2].map(k => (total[t * 3 + k] ? light[t * 3 + k] / total[t * 3 + k] : 0.3))));
  return shades;
}

/**
 * Corners with the same place, direction and colour become one.
 * @param describe gives for a triangle and one of its corners { uv, look: [three numbers from 0 to 1], group, and for people bones and weights }
 */
export function indexed(list, describe, centre = [0, 0, 0]) {
  const known = new Map(), positions = [], normals = [], uvs = [], looks = [], bones = [], weights = [], indices = [];
  for (const triangle of list) {
    triangle.corners.forEach((p, k) => {
      const { uv, look, group, bones: mine, weights: shares } = describe(triangle, k), normal = triangle.normals[k], length = Math.hypot(...normal) || 1;
      const key = [...p.map(v => Math.round(v * 5000)), ...normal.map(v => Math.round((v / length) * 24)), ...uv.map(v => Math.round(v * 4096)), group].join();
      if (!known.has(key)) {
        known.set(key, known.size);
        positions.push(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]);
        normals.push(...normal.map(v => v / length));
        uvs.push(uv[0], 1 - uv[1]);
        looks.push(look);
        if (mine) {
          bones.push(mine);
          weights.push(shares);
        }
      }
      indices.push(known.get(key));
    });
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), looks, indices: new Uint32Array(indices), ...(bones.length && { bones, weights }) };
}

/** Fewer triangles. `level` 0 is for close by, 1 for far away. */
export function simplify(whole, goal, level) {
  if (whole.indices.length / 3 <= goal) return whole;
  const count = whole.positions.length / 3, attributes = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) attributes.set([whole.normals[i * 3], whole.normals[i * 3 + 1], whole.normals[i * 3 + 2], whole.uvs[i * 2], whole.uvs[i * 2 + 1], whole.looks[i][2]], i * 6);
  const weights = level ? [0.2, 0.2, 0.2, 0.6, 0.6, 0.1] : [0.5, 0.5, 0.5, 1.5, 1.5, 0.2], target = goal * 3;
  const reduce = (error, options) => MeshoptSimplifier.simplifyWithAttributes(whole.indices, whole.positions, 3, attributes, 6, weights, null, target, error, options)[0];
  // Small parts are left out first, but not more than necessary.
  let indices = reduce(level ? 0.08 : 0.02, ['Prune']);
  if (indices.length > target * 1.05) {
    indices = reduce(1, ['Prune']);
    if (indices.length < target * 0.6) indices = reduce(1, []);
    if (indices.length > target * 1.3 || indices.length < target * 0.6) [indices] = MeshoptSimplifier.simplifySloppy(whole.indices, whole.positions, 3, null, target, 1);
  }
  return { ...whole, indices };
}

/** Gives each triangle its own light direction. Those of the full shape do not fit a very simple one: it would get dark patches. */
export function facets({ positions, uvs, looks, indices }) {
  const known = new Map(), shape = { positions: [], normals: [], uvs: [], looks: [], indices: [] };
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [...indices.subarray(i, i + 3)], [a, b, c] = corners.map(j => positions.subarray(j * 3, j * 3 + 3));
    const [e, f] = [b, c].map(p => [p[0] - a[0], p[1] - a[1], p[2] - a[2]]), across = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], size = Math.hypot(...across);
    if (size < 1e-7) continue;
    const normal = across.map(v => v / size), direction = normal.map(v => Math.round(v * 127)).join();
    for (const j of corners) {
      // Triangles in one plane share their corners.
      const key = `${j},${direction}`;
      if (!known.has(key)) {
        known.set(key, known.size);
        shape.positions.push(...positions.subarray(j * 3, j * 3 + 3));
        shape.normals.push(...normal);
        shape.uvs.push(uvs[j * 2], uvs[j * 2 + 1]);
        shape.looks.push(looks[j]);
      }
      shape.indices.push(known.get(key));
    }
  }
  return { ...shape, positions: new Float32Array(shape.positions), normals: new Float32Array(shape.normals), uvs: new Float32Array(shape.uvs), indices: new Uint32Array(shape.indices) };
}

/** Only the corners that are still in use. Returns the numbers for the header. */
export function pack({ positions, normals, uvs, looks, bones, weights, indices }, arrays) {
  const order = new Map(), used = Uint16Array.from(indices, i => {
    if (!order.has(i)) order.set(i, order.size);
    return order.get(i);
  });
  if (order.size > 65535) throw new Error('Too many corners.');
  const count = order.size, p = new Float32Array(count * 3), n = new Int8Array(count * 4), t = new Uint16Array(count * 2), l = new Uint8Array(count * 4), b = new Uint8Array(count * 4), w = new Uint8Array(count * 4);
  for (const [from, to] of order) {
    p.set(positions.subarray(from * 3, from * 3 + 3), to * 3);
    for (let k = 0; k < 3; k++) n[to * 4 + k] = Math.round(normals[from * 3 + k] * 127);
    for (let k = 0; k < 2; k++) t[to * 2 + k] = Math.round(Math.min(1, Math.max(0, uvs[from * 2 + k])) * 65535);
    for (let k = 0; k < 3; k++) l[to * 4 + k] = Math.round(looks[from][k] * 255);
    if (!bones) continue;
    b.set(bones[from], to * 4);
    w.set(weights[from], to * 4);
  }
  arrays.push(p, n, t, l, ...(bones ? [b, w] : []), used);
  return { vertices: count, indices: used.length };
}

/** Length of the header, the header as JSON, then all arrays, each filled up to a multiple of four bytes. */
export function encode(header, arrays) {
  const text = new TextEncoder().encode(JSON.stringify(header)), padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(32);
  padded.set(text);
  const parts = [new Uint32Array([padded.length]), padded];
  for (const array of arrays) {
    parts.push(array);
    if (array.byteLength % 4) parts.push(new Uint8Array(4 - (array.byteLength % 4)));
  }
  return new Blob(parts);
}
