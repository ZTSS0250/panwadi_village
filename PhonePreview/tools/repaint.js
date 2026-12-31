// The colours of the simple shapes that stand for vehicles in the distance.
const Steps = 4; // samples along each side of a triangle

/**
 * Makes each triangle of the simple shape show what the full shape shows at that place. After strong simplification its corners belong to different
 * parts of the picture, and the vehicle would be covered with stripes.
 * Shapes: { positions, normals, uvs, looks: [[gloss, painted, sky]], indices }, each triangle flat. `picture`: { width, height, data }, as from getImageData.
 */
export function repaint(simple, full, picture) {
  const source = trianglesOf(full), known = new Map(), shape = { positions: [], normals: [], uvs: [], looks: [], indices: [] };
  for (const { corners, normal, middle, reach, uvs, of } of trianglesOf(simple)) {
    // Only what is near and looks the same way, as long as there is something.
    let near = [];
    for (let slack = 0.1; !near.length; slack *= 3) near = source.filter(t => dot(t.normal, normal) > (slack < 1 ? 0.3 : -1) && distance(t.middle, middle) < t.reach + reach + slack);
    const samples = [];
    for (let i = 0; i < Steps; i++) for (let k = 0; k < Steps - i; k++) {
      const share = [(i + 1 / 3) / Steps, (k + 1 / 3) / Steps], shares = [1 - share[0] - share[1], ...share];
      samples.push({ shares, ...shown(mix(corners, shares), near, normal, picture) });
    }

    // The picture as it lies there now, as it lies on one of the full triangles there, or one single spot of it.
    const choices = [{ uvs, extra: 0 }], hit = new Map();
    for (const { triangle } of samples) hit.set(triangle, (hit.get(triangle) ?? 0) + 1);
    for (const [triangle] of [...hit].sort((a, b) => b[1] - a[1]).slice(0, 8)) choices.push({ uvs: corners.map(corner => mix(triangle.uvs, sharesOf(corner, triangle))), extra: 0 });
    for (const { uv } of samples) choices.push({ uvs: [uv, uv, uv], extra: 0.004 });
    for (const choice of choices) {
      choice.error = choice.extra;
      if (choice.uvs.some(uv => uv.some(v => v < 0 || v > 1))) choice.error = Infinity;
      else for (const { shares, colour } of samples) choice.error += difference(colourAt(picture, mix(choice.uvs, shares)), colour) / samples.length;
    }
    const best = choices.reduce((a, b) => (b.error < a.error ? b : a)), average = k => samples.reduce((sum, { look }) => sum + look[k], 0) / samples.length, gloss = average(0), painted = Math.round(average(1));
    corners.forEach((corner, k) => {
      const look = [gloss, painted, shown(corner, near, normal, picture).look[2]], key = [of[k], ...normal, ...best.uvs[k], ...look].map(v => Math.round(v * 2000)).join();
      if (!known.has(key)) {
        known.set(key, known.size);
        shape.positions.push(...corner);
        shape.normals.push(...normal);
        shape.uvs.push(...best.uvs[k]);
        shape.looks.push(look);
      }
      shape.indices.push(known.get(key));
    });
  }
  return { ...shape, positions: new Float32Array(shape.positions), normals: new Float32Array(shape.normals), uvs: new Float32Array(shape.uvs), indices: new Uint32Array(shape.indices) };
}

function trianglesOf({ positions, uvs, looks, indices }) {
  const list = [];
  for (let i = 0; i < indices.length; i += 3) {
    const of = [indices[i], indices[i + 1], indices[i + 2]], corners = of.map(j => [positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2]]), across = cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])), size = Math.hypot(...across);
    if (size < 1e-9) continue;
    const middle = mix(corners, [1 / 3, 1 / 3, 1 / 3]);
    list.push({ of, corners, normal: across.map(v => v / size), middle, reach: Math.max(...corners.map(c => distance(c, middle))), uvs: of.map(j => [uvs[j * 2], uvs[j * 2 + 1]]), looks: of.map(j => looks[j]) });
  }
  return list;
}

/** What the full shape shows at the place nearest to this point. */
function shown(point, triangles, normal, picture) {
  let least = Infinity, triangle, shares;
  for (const t of triangles) {
    if (Math.max(0, distance(t.middle, point) - t.reach) ** 2 >= least) continue;
    const at = nearest(point, t.corners), far = distance(mix(t.corners, at), point) ** 2 + 0.0006 * (1 - dot(t.normal, normal));
    if (far < least) [least, triangle, shares] = [far, t, at];
  }
  const uv = mix(triangle.uvs, shares);
  return { triangle, uv, colour: colourAt(picture, uv), look: mix(triangle.looks, shares) };
}

/** The point of a triangle that is nearest to p, as shares of its corners. */
function nearest(p, [a, b, c]) {
  const ab = minus(b, a), ac = minus(c, a), ap = minus(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = minus(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0];
  const cp = minus(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)];
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 >= d3 && d5 >= d6) return [0, 1 - (d4 - d3) / (d4 - d3 + d5 - d6), (d4 - d3) / (d4 - d3 + d5 - d6)];
  const sum = va + vb + vc;
  return [va / sum, vb / sum, vc / sum];
}

/** The same for a point outside the triangle, but in its plane: the shares can be negative. */
function sharesOf(p, { corners: [a, b, c] }) {
  const e = minus(b, a), f = minus(c, a), g = minus(p, a), ee = dot(e, e), ef = dot(e, f), ff = dot(f, f), ge = dot(g, e), gf = dot(g, f), whole = ee * ff - ef * ef, v = (ff * ge - ef * gf) / whole, w = (ee * gf - ef * ge) / whole;
  return [1 - v - w, v, w];
}

function colourAt({ width, height, data }, [u, v]) {
  const at = (Math.min(height - 1, Math.max(0, Math.floor((1 - v) * height))) * width + Math.min(width - 1, Math.max(0, Math.floor(u * width)))) * 4;
  return [data[at] / 255, data[at + 1] / 255, data[at + 2] / 255];
}

const difference = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const mix = (points, shares) => points[0].map((_, axis) => points[0][axis] * shares[0] + points[1][axis] * shares[1] + points[2][axis] * shares[2]);
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
