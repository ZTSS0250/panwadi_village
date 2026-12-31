// Small helpers for lines and outlines. Points are [metres east, metres north] of the map origin.

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lengthOf = points => points.reduce((sum, p, i) => sum + (i ? distance(p, points[i - 1]) : 0), 0);
export const centreOf = ring => [0, 1].map(axis => ring.reduce((sum, p) => sum + p[axis], 0) / ring.length);
export const areaOf = ring => Math.abs(signedArea(ring));
export const isInside = (p, box, margin = 0) => p[0] > box.minX - margin && p[0] < box.maxX + margin && p[1] > box.minZ - margin && p[1] < box.maxZ + margin;

/** Positive when the points run counter-clockwise on the map. */
function signedArea(ring) {
  return ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return sum + a[0] * b[1] - a[1] * b[0];
  }, 0) / 2;
}

/** Clockwise on the map and without points on top of each other, as Polygon.cs wants it. */
export function clockwise(ring) {
  const points = ring.filter((p, i) => distance(p, ring[(i + 1) % ring.length]) > 0.06);
  return signedArea(points) > 0 ? points.reverse() : points;
}

export function contains(ring, [x, z]) {
  let inside = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  });
  return inside;
}

export function boxAround(points, margin = 0) {
  const x = points.map(p => p[0]), z = points.map(p => p[1]);
  return { minX: Math.min(...x) - margin, maxX: Math.max(...x) + margin, minZ: Math.min(...z) - margin, maxZ: Math.max(...z) + margin };
}

export function nearestOnSegment(p, a, b) {
  const along = [b[0] - a[0], b[1] - a[1]], squared = along[0] ** 2 + along[1] ** 2;
  const t = squared ? Math.max(0, Math.min(1, ((p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]) / squared)) : 0;
  return [a[0] + along[0] * t, a[1] + along[1] * t];
}

export const distanceToLine = (p, line) => distance(p, nearestOnLine(p, line));

export function nearestOnLine(p, line) {
  let best = line[0];
  for (let i = 1; i < line.length; i++) {
    const spot = nearestOnSegment(p, line[i - 1], line[i]);
    if (distance(p, spot) < distance(p, best)) best = spot;
  }

  return best;
}

/** Where two lines meet: [{ at, from, to }] with the numbers of the segments, in the order of the first line. */
export function crossingsOf(first, second) {
  const found = [];
  for (let i = 1; i < first.length; i++) {
    const here = [];
    for (let j = 1; j < second.length; j++) {
      const [a, b, c, d] = [first[i - 1], first[i], second[j - 1], second[j]];
      const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]], w = [c[0] - a[0], c[1] - a[1]], turn = u[0] * v[1] - u[1] * v[0];
      if (!turn) continue;
      const s = (w[0] * v[1] - w[1] * v[0]) / turn, t = (w[0] * u[1] - w[1] * u[0]) / turn;
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1) here.push({ at: [a[0] + u[0] * s, a[1] + u[1] * s], from: i, to: j, s });
    }
    found.push(...here.sort((p, q) => p.s - q.s));
  }

  return found;
}

/** The same line with a point at least every `step` metres. */
export function subdivide(line, step) {
  return line.flatMap((p, i) => {
    if (!i) return [p];
    const from = line[i - 1], steps = Math.max(1, Math.ceil(distance(from, p) / step));
    return Array.from({ length: steps }, (_, k) => [0, 1].map(axis => from[axis] + ((p[axis] - from[axis]) * (k + 1)) / steps));
  });
}

/** Whether at least this share of a line runs within `reach` metres of one of the other lines. */
export function runsAlong(line, others, reach, share) {
  const points = subdivide(line, 2);
  return points.filter(p => others.some(other => distanceToLine(p, other) < reach)).length >= points.length * share;
}

/** The first `length` metres of a line. */
export function firstMetres(line, length) {
  const part = [line[0]];
  for (let i = 1, left = length; i < line.length && left > 0; i++) {
    const [a, b] = [line[i - 1], line[i]], step = distance(a, b), share = Math.min(1, left / step);
    part.push([0, 1].map(axis => a[axis] + (b[axis] - a[axis]) * share));
    left -= step;
  }

  return part;
}

/** The connected part of a line around `at` where `belongs` holds. */
export function partAround(line, at, belongs) {
  const points = subdivide(line, 1);
  const middle = points.reduce((best, p, i) => (distance(p, at) < distance(points[best], at) ? i : best), 0);
  let first = middle, last = middle;
  while (first > 0 && belongs(points[first - 1])) first--;
  while (last < points.length - 1 && belongs(points[last + 1])) last++;
  return simplify(points.slice(first, last + 1), 0.05);
}

/** Cuts a line at the edge of a box; one line can become several pieces. */
export function clipLine(points, box) {
  const pieces = [];
  let current = null;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], d = [b[0] - a[0], b[1] - a[1]];
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-d[0], a[0] - box.minX], [d[0], box.maxX - a[0]], [-d[1], a[1] - box.minZ], [d[1], box.maxZ - a[1]]]) {
      if (p === 0) {
        if (q < 0) t0 = 2;
      } else if (p < 0) {
        t0 = Math.max(t0, q / p);
      } else {
        t1 = Math.min(t1, q / p);
      }
    }

    if (t0 > t1) {
      current = null;
      continue;
    }

    const start = [a[0] + d[0] * t0, a[1] + d[1] * t0], end = [a[0] + d[0] * t1, a[1] + d[1] * t1];
    if (!current || distance(current.at(-1), start) > 0.01) pieces.push(current = [start]);
    if (distance(start, end) > 0.01) current.push(end);
  }

  return pieces.filter(piece => piece.length > 1);
}

/**
 * Takes out points that stand so close together in a bend that the inner edge of a strip along the line would run backwards.
 * The edges are worked out as in RibbonMesh.cs. Both ends stay.
 */
export function withoutFolds(points, halfWidth) {
  const direction = (a, b) => [(b[0] - a[0]) / distance(a, b), (b[1] - a[1]) / distance(a, b)];
  let line = points.filter((p, i) => !i || distance(p, points[i - 1]) > 0.1);
  while (line.length > 2) {
    const sections = line.map((p, i) => {
      const next = direction(line[Math.min(i, line.length - 2)], line[Math.min(i, line.length - 2) + 1]), before = direction(line[Math.max(i, 1) - 1], line[Math.max(i, 1)]);
      const sum = [before[0] + next[0], before[1] + next[1]], size = Math.hypot(...sum) || 1, along = [sum[0] / size, sum[1] / size];
      const reach = halfWidth * Math.min(2, 1 / Math.max(0.01, along[0] * next[0] + along[1] * next[1]));
      return [1, -1].map(side => [p[0] + along[1] * reach * side, p[1] - along[0] * reach * side]);
    });
    const at = line.findIndex((p, i) => i && [0, 1].some(side => (sections[i][side][0] - sections[i - 1][side][0]) * (p[0] - line[i - 1][0]) + (sections[i][side][1] - sections[i - 1][side][1]) * (p[1] - line[i - 1][1]) <= 0));
    if (at < 0) break;
    const offset = i => (i < 1 || i > line.length - 2 ? Infinity : distance(line[i], nearestOnSegment(line[i], line[i - 1], line[i + 1])));
    const drop = offset(at) < offset(at - 1) ? at : at - 1;
    line = line.filter((_, i) => i !== drop);
  }

  return line;
}

/** Leaves out points that lie less than `tolerance` metres beside the line (Douglas and Peucker). */
export function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  let farthest = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const offset = distance(points[i], nearestOnSegment(points[i], a, b));
    if (offset > farthest) {
      farthest = offset;
      at = i;
    }
  }

  return farthest <= tolerance ? [a, b] : [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}
