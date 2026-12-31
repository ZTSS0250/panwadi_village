// What stands between the houses: power poles, platforms around big trees, and the free room in front of each wall.
// Villages of the region have such things. Where they stand in Panwadi is not known: the places are invented and only follow from the free space.
//
// Points are [metres east, metres north] of the map origin.
import { boxAround, contains, distance, isInside, lengthOf, nearestOnSegment } from './geometry.mjs';

const CellSize = 16; // metres
const Reach = 3; // distances are exact up to so many metres
const PoleSpacing = 36, LongestSpan = 62;

/** Finds the houses, roads and other things near a spot. */
export class Surroundings {
  cells = new Map();

  /** @param spots [{ at, reach }] places to keep free, such as doors */
  constructor({ houses, roads, spots = [] }) {
    for (const ring of houses) this.put({ ring }, boxAround(ring));
    for (const { points, width } of roads) for (let i = 1; i < points.length; i++) this.put({ line: [points[i - 1], points[i]], half: width / 2 }, boxAround([points[i - 1], points[i]], width / 2));
    for (const { at, reach } of spots) this.put({ at, reach }, boxAround([at], reach));
  }

  put(item, box) {
    for (let i = Math.floor((box.minX - Reach) / CellSize); i <= Math.floor((box.maxX + Reach) / CellSize); i++) {
      for (let j = Math.floor((box.minZ - Reach) / CellSize); j <= Math.floor((box.maxZ + Reach) / CellSize); j++) {
        const key = `${i}_${j}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(item);
      }
    }
  }

  near(p) {
    return this.cells.get(`${Math.floor(p[0] / CellSize)}_${Math.floor(p[1] / CellSize)}`) ?? [];
  }

  /** Metres to the nearest wall, 0 inside a house. */
  toHouse(p, except = null) {
    return Math.min(Infinity, ...this.near(p).filter(({ ring }) => ring && ring !== except).map(({ ring }) => (contains(ring, p) ? 0 : Math.min(...ring.map((a, i) => distance(p, nearestOnSegment(p, a, ring[(i + 1) % ring.length])))))));
  }

  /** The nearest spot on a wall: { at, away }, with a negative distance inside a house. Only sees walls that are not much further away than 3 m. */
  nearestWall(p) {
    let best = { at: null, away: Infinity };
    for (const { ring } of this.near(p)) {
      if (!ring) continue;
      const inside = contains(ring, p);
      let at = null, away = Infinity;
      ring.forEach((a, i) => {
        const on = nearestOnSegment(p, a, ring[(i + 1) % ring.length]), far = distance(p, on);
        if (far < away) [at, away] = [on, far];
      });
      if (inside ? -away < best.away : away < best.away) best = { at, away: inside ? -away : away };
    }

    return best;
  }

  /** Metres to the edge of the nearest road or lane, negative on it. */
  toRoad(p) {
    return Math.min(Infinity, ...this.near(p).filter(({ line }) => line).map(({ line, half }) => distance(p, nearestOnSegment(p, ...line)) - half));
  }

  isKeptFree(p) {
    return this.near(p).some(({ at, reach }) => at && distance(p, at) < reach);
  }
}

/**
 * For each wall of a house: metres in front of it where a platform may stand. Roads, lanes, poles and trunks stay clear,
 * and people can still pass between the platform and the next house in most places.
 */
export function yardsOf(ring, surroundings) {
  const passage = 1.5, most = 1.5, step = 0.25, spacing = 0.4;
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], length = distance(a, b), out = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    const inFront = (share, far) => [0, 1].map(axis => a[axis] + (b[axis] - a[axis]) * share + out[axis] * far);
    let free = most;
    for (const share of [0.06, 0.28, 0.5, 0.72, 0.94]) {
      for (let far = step; far <= free + passage; far += step) {
        const p = inFront(share, far);
        if (surroundings.toHouse(p, ring) < 0.1 || (far > step && contains(ring, p))) free = Math.min(free, far - step - passage);
      }
    }

    // Narrow things would slip through between so few lines of sight.
    const pieces = Math.max(1, Math.ceil(length / spacing));
    for (let k = 0; k <= pieces; k++) for (let far = step; far <= free; far += step) if (surroundings.toRoad(inFront(k / pieces, far)) < 0.15) free = far - step;

    return Math.max(0, Math.round(free * 10) / 10);
  });
}

/**
 * Power poles along the village roads and the busier lanes, on the side with more room.
 * @param lines [{ points, width }]
 */
export function placePoles(lines, surroundings, areas) {
  const poles = [];
  for (const { points, width } of [...lines].sort((a, b) => lengthOf(b.points) - lengthOf(a.points))) {
    const [right, left] = [1, -1].map(side => polesAlong(points, side * width / 2, side));
    poles.push(...(right.length >= left.length ? right : left));
  }

  return poles;

  function polesAlong(points, edge, side) {
    const found = [], length = lengthOf(points);
    for (let at = Math.min(PoleSpacing / 2, length / 2); at < length; at += PoleSpacing) {
      const pole = [0, 2, -2, 4, -4, 6, -6, 9, -9].flatMap(shift => [0.45, 0.8, 1.2].map(gap => beside(points, at + shift, edge + side * gap))).find(isFree);
      if (pole) found.push(pole);
    }

    return found;
  }

  function isFree(p) {
    return p && areas.some(area => isInside(p, area)) && surroundings.toHouse(p) > 0.35 && surroundings.toRoad(p) > 0.3 && !surroundings.isKeptFree(p) && poles.every(other => distance(other, p) > PoleSpacing * 0.6);
  }
}

/**
 * Joins neighbouring poles with as little wire as possible (Kruskal's algorithm).
 * @returns { poles, wires } without the poles that nothing leads to; the wires are pairs of numbers
 */
export function joinPoles(poles, isBlocked, hasHouse) {
  const spans = poles.flatMap((a, i) => poles.slice(i + 1).map((b, k) => ({ i, j: i + 1 + k, length: distance(a, b) }))).filter(({ length }) => length < LongestSpan).sort((a, b) => a.length - b.length);
  const group = poles.map((_, i) => i), wires = [];
  for (const { i, j } of spans) {
    if (group[i] === group[j] || isBlocked(poles[i], poles[j])) continue;
    const [from, to] = [group[i], group[j]];
    group.forEach((number, k) => { if (number === from) group[k] = to; });
    wires.push([poles[i], poles[j]]);
  }

  const used = new Set(wires.flat()), kept = poles.filter(pole => used.has(pole) || hasHouse(pole));
  return { poles: kept, wires: wires.map(pair => pair.map(pole => kept.indexOf(pole))) };
}

/** The spot so many metres along a line and beside it, positive to the right. */
function beside(points, travelled, sideways) {
  for (let i = 1; i < points.length && travelled >= 0; i++) {
    const [a, b] = [points[i - 1], points[i]], length = distance(a, b);
    if (travelled > length) {
      travelled -= length;
      continue;
    }

    const along = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    return [a[0] + along[0] * travelled + along[1] * sideways, a[1] + along[1] * travelled - along[0] * sideways];
  }

  return null;
}

/** Big trees on open spots among the houses get a round platform to sit on. */
export function placeTreePlatforms(trees, houses, surroundings, { most = 6, radius = 2, apart = 90 } = {}) {
  const candidates = trees.filter(({ at, height, crownRadius }) => height >= 8 && crownRadius >= 3.5 && surroundings.toHouse(at) > radius + 1.2 && surroundings.toRoad(at) > radius + 0.3 && !surroundings.isKeptFree(at))
    .map(tree => ({ ...tree, neighbours: houses.filter(({ centre }) => distance(centre, tree.at) < 40).length })).filter(({ neighbours }) => neighbours >= 12).sort((a, b) => b.neighbours - a.neighbours);
  const chosen = [];
  for (const tree of candidates) if (chosen.length < most && chosen.every(({ at }) => distance(at, tree.at) > apart)) chosen.push(tree);
  return chosen.map(({ at, crownRadius }) => ({ at, radius, crownRadius }));
}
