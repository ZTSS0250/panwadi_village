// Ways for vehicles: through the network of roads and lanes, on the left side as in India, with round corners.
// Which vehicles pass, how often and where they are parked is invented. The roads are those of the map.
//
// Points are [metres east, metres north] of the map origin.
import { distance, lengthOf, nearestOnSegment, subdivide } from './geometry.mjs';

const Joined = 2.7; // metres between the end of a road and the road it meets
const TightestBend = 6.5, RoomBeside = 1.3; // metres, for the middle of a vehicle
/** In a bend the corners of long vehicles swing out, those of a trolley by about this much divided by the radius. Metres. */
const swing = radius => Math.min(0.5, 3 / radius);
const SharpestTurn = (150 * Math.PI) / 180;
// Metres between the middles of two vehicles that pass each other: with room to move over, and at the very least.
const NeededToPass = 2.55, Narrowest = 1.7;
const RoomToWait = 14; // metres of road that a tractor with its trolley needs to wait for others
const RoomEvery = 4; // metres. Keep in step with traffic.js and TrafficManager.cs.
const Beside = 2.9; // metres between two lines, closer than that vehicles touch
/** Usual speed in metres per second. */
const Speeds = { trunk: 17, tertiary: 10, unclassified: 7, track: 4, lane: 4.2 };
/** Nobody takes a lane or a track if there is a road. */
const Effort = { trunk: 1, tertiary: 1, unclassified: 1, track: 2.5, lane: 2 };

export class RoadNetwork {
  /** @param roads [{ type, points, width, oneWay }] */
  constructor(roads) {
    this.pieces = [];
    this.nodes = [];
    for (const [i, road] of roads.entries()) {
      const { points } = road, cuts = [];
      for (const [k, other] of roads.entries()) {
        if (k === i) continue;
        for (const end of [other.points[0], other.points.at(-1)]) {
          const on = along(points, end);
          if (on.away < Joined && on.travelled > 0.5 && on.travelled < on.length - 0.5) cuts.push(on);
        }
      }

      cuts.sort((a, b) => a.travelled - b.travelled);
      let from = 0;
      for (const cut of [...cuts.filter((cut, n) => !n || cut.travelled - cuts[n - 1].travelled > 0.5), null]) {
        const part = slice(points, from, cut?.travelled ?? Infinity);
        if (lengthOf(part) > 0.3) this.pieces.push({ road, points: part, ends: [this.nodeAt(part[0]), this.nodeAt(part.at(-1))] });
        from = cut?.travelled;
      }
    }
  }

  nodeAt(p) {
    const found = this.nodes.findIndex(node => distance(node, p) < Joined);
    if (found >= 0) return found;
    this.nodes.push(p);
    return this.nodes.length - 1;
  }

  /** The easiest way past all stops, as [{ road, points }]. "allowed" tells whether a vehicle fits on a road. */
  route(stops, allowed) {
    const ways = [];
    for (let i = 1; i < stops.length; i++) ways.push(...this.connect(stops[i - 1], stops[i], allowed, ways.at(-1)));
    return ways;
  }

  connect(from, to, allowed, before) {
    // Every piece can be driven in one or two directions.
    const drives = this.pieces.flatMap(piece => (allowed(piece.road) ? [{ piece, ends: piece.ends, points: piece.points }, ...(piece.road.oneWay ? [] : [{ piece, ends: [...piece.ends].reverse(), points: [...piece.points].reverse() }])] : []));
    const nearest = p => {
      const node = this.nodes.reduce((best, q, i) => (drives.some(({ ends }) => ends.includes(i)) && distance(q, p) < distance(this.nodes[best], p) ? i : best), drives[0].ends[0]);
      if (distance(this.nodes[node], p) > 25) throw new Error(`No road for vehicles near ${p}.`);
      return node;
    };
    const start = nearest(from), end = nearest(to), cost = new Map(), last = new Map(), open = [];
    const reach = (drive, total, previous) => {
      if (total >= (cost.get(drive) ?? Infinity)) return;
      cost.set(drive, total);
      last.set(drive, previous);
      open.push(drive);
    };
    const length = drive => lengthOf(drive.points) * (Effort[drive.piece.road.type] ?? 1);
    const fits = (first, second) => turnBetween(first.points, second.points) < SharpestTurn && first.piece !== second.piece;
    for (const drive of drives) if (drive.ends[0] === start && (!before || fits(before, drive))) reach(drive, length(drive), null);
    while (open.length) {
      open.sort((a, b) => cost.get(b) - cost.get(a));
      const drive = open.pop();
      if (drive.ends[1] === end) {
        const way = [];
        for (let at = drive; at; at = last.get(at)) way.unshift(at);
        return way;
      }

      for (const next of drives) if (next.ends[0] === drive.ends[1] && fits(drive, next)) reach(next, cost.get(drive) + length(next), drive);
    }

    throw new Error(`No way for vehicles from ${from} to ${to}.`);
  }
}

/**
 * The line that the middle of a vehicle follows: beside the middle of the road, with round corners.
 * @param obstacles walls, poles and trunks
 * @param shift metres further to the right, for the fast lane of the highway
 * @returns { points, limits } a point every few metres, and how fast one drives there
 */
export function drivingLine(ways, { obstacles, shift = 0, step = 1.5 }) {
  const line = [];
  for (const { piece: { road }, points } of ways) {
    // The highway has two lanes in each direction, 1.75 m to the left and to the right of its middle.
    const left = road.type === 'trunk' ? 1.75 - shift : Math.max(0.9, road.width / 2 - 0.95), fine = subdivide(points, step);
    for (const [i, p] of fine.entries()) if (i || !line.length) line.push({ p, left, speed: Speeds[road.type] ?? Speeds.unclassified });
  }

  // From the middle of the road over to its left side.
  let offsets = line.map(({ left }) => left);
  for (let round = 0; round < 6; round++) offsets = offsets.map((_, i) => (offsets[Math.max(0, i - 2)] + offsets[Math.max(0, i - 1)] + offsets[i] + offsets[Math.min(offsets.length - 1, i + 1)] + offsets[Math.min(offsets.length - 1, i + 2)]) / 5);
  const middle = rounded(line.map(({ p }) => p), 2);
  const aside = middle.map((p, i) => {
    const a = middle[Math.max(0, i - 1)], b = middle[Math.min(middle.length - 1, i + 1)], length = distance(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / length) * offsets[i], p[1] + ((b[0] - a[0]) / length) * offsets[i]];
  });
  return { points: relaxed(rounded(aside, 3), obstacles), limits: line.map(({ speed }) => speed) };
}

/** Widens tight bends and keeps away from walls. In a gap that is too narrow the line ends up in its middle. */
function relaxed(points, obstacles) {
  const line = points.map(p => [...p]), arm = 3, last = line.length - 1;
  // How far each point can still move before it could be too close to a wall.
  const free = new Float64Array(line.length), move = (i, dx, dz) => {
    if (i <= 0 || i >= last) return;
    line[i][0] += dx;
    line[i][1] += dz;
    free[i] -= Math.hypot(dx, dz);
  };
  for (let round = 0; round < 260; round++) {
    let isFine = true;
    const tight = new Set();
    for (let i = arm; i <= last - arm; i++) if (radiusOf(line[i - arm], line[i], line[i + arm]) < TightestBend) for (let k = i - 1; k <= i + 1; k++) tight.add(k);
    for (const i of tight) if (i > 0 && i < last) move(i, ...[0, 1].map(axis => 0.6 * ((line[i - 1][axis] + line[i + 1][axis]) / 2 - line[i][axis])));
    if (tight.size) isFine = false;

    for (let i = 1; i < last; i++) {
      if (free[i] > 0) continue;
      const { at, away } = obstacles.nearestWall(line[i]), wanted = RoomBeside + (i < arm || i > last - arm ? 0 : swing(radiusOf(line[i - arm], line[i], line[i + arm])));
      free[i] = away - wanted;
      if (away >= wanted) continue;
      const far = distance(at, line[i]) || 0.01, push = Math.min(0.2, (wanted - away) * 0.5) * (away < 0 ? -1 : 1);
      const step = [0, 1].map(axis => ((line[i][axis] - at[axis]) / far) * push);
      for (let k = i - 3; k <= i + 3; k++) move(k, ...step.map(v => v * (1 - Math.abs(k - i) / 4)));
      if (away < wanted - 0.05) isFine = false;
    }

    if (isFine) break;
  }
  return line;
}

/** Radius of the circle through three points. */
function radiusOf(a, b, c) {
  const doubleArea = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return doubleArea < 1e-6 ? Infinity : (distance(a, b) * distance(b, c) * distance(a, c)) / (2 * doubleArea);
}

/** How far a vehicle can move over to the left, to let another one pass: one number for each RoomEvery metres of a line. */
export function roomToTheLeft(points, obstacles) {
  const rooms = [], fine = subdivide(points, 1.5), arm = 3;
  // How far the corners of a vehicle swing out at each of the points in between.
  const swings = fine.map((p, i) => (i < arm || i >= fine.length - arm ? 0 : swing(radiusOf(fine[i - arm], p, fine[i + arm]))));
  let travelled = 0, nearest = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], length = distance(a, b) || 1, ahead = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    for (let s = Math.ceil(travelled) - travelled; s < length; s++) {
      const p = [a[0] + ahead[0] * s, a[1] + ahead[1] * s], cell = Math.floor((travelled + s + 0.01) / RoomEvery);
      while (nearest + 1 < fine.length && distance(fine[nearest + 1], p) <= distance(fine[nearest], p)) nearest++;
      if (rooms[cell] !== 0) rooms[cell] = Math.min(rooms[cell] ?? 1, [0.6, 0.45, 0.3, 0.15].find(far => obstacles.nearestWall([p[0] - ahead[1] * far, p[1] + ahead[0] * far]).away >= RoomBeside + swings[nearest]) ?? 0);
    }
    travelled += length;
  }
  return rooms;
}

/**
 * Where vehicles have to wait for each other, for routes with { points, limits, room }. All places are metres from the start of a route.
 * - narrows: vehicles that come towards each other cannot pass there. "conflicts" lists the pairs of routes that must not be in it at the same time.
 * - waits: the part of a route that lies in a narrow place.
 * - joins: a smaller road runs into a bigger one. Whoever comes on the bigger road goes first. "stop" is on the smaller road, "at" on the bigger one.
 */
export function meetings(routes) {
  const measured = routes.map(inSmallSteps), spots = [];
  for (const [a, one] of measured.entries()) {
    for (const [b, other] of measured.entries()) {
      if (b <= a) continue;
      for (let k = 1; k < one.points.length; k++) {
        const p = one.points[k];
        for (const j of other.near(p)) {
          const q = other.points[j];
          const isAgainst = (p[0] - one.points[k - 1][0]) * (q[0] - other.points[j - 1][0]) + (p[1] - one.points[k - 1][1]) * (q[1] - other.points[j - 1][1]) < 0;
          if (isAgainst && distance(p, q) < Math.max(Narrowest, NeededToPass - one.room[k] - other.room[j])) spots.push({ a, b, onA: one.travelled[k], onB: other.travelled[j], zone: spots.length });
        }
      }
    }
  }

  // Narrow places with less than a vehicle's length between them are one: nobody can wait in the middle.
  const root = i => (spots[i].zone === i ? i : (spots[i].zone = root(spots[i].zone)));
  const onRoute = routes.map((_, route) => spots.flatMap(({ a, b, onA, onB }, i) => (a === route ? [{ at: onA, i }] : b === route ? [{ at: onB, i }] : [])).sort((m, n) => m.at - n.at));
  for (const list of onRoute) for (let k = 1; k < list.length; k++) if (list[k].at - list[k - 1].at < RoomToWait) spots[root(list[k].i)].zone = root(list[k - 1].i);
  const zones = [...new Set(spots.map((_, i) => root(i)))].map(zone => spots.filter((_, i) => root(i) === zone));

  const narrows = zones.map(members => ({ conflicts: [...new Set(members.map(({ a, b }) => `${a} ${b}`))].map(pair => pair.split(' ').map(Number)) }));
  const waits = routes.map((_, route) => zones.flatMap((members, zone) => {
    const at = members.flatMap(({ a, b, onA, onB }) => (a === route ? [onA] : b === route ? [onB] : []));
    return at.length ? [{ zone, from: Math.max(0, Math.min(...at) - 2), to: Math.max(...at) + 2 }] : [];
  }).sort((m, n) => m.from - n.from));
  return { narrows, waits, joins: joinsOf(measured) };
}

function joinsOf(routes) {
  const joins = [];
  for (const [a, one] of routes.entries()) {
    for (const [b, other] of routes.entries()) {
      if (a === b) continue;
      let clear = -1;
      for (let k = 1; k < one.points.length; k++) {
        const p = one.points[k], j = other.near(p).find(n => distance(p, nearestOnSegment(p, other.points[n - 1], other.points[n])) < Beside);
        if (!j) {
          clear = k;
          continue;
        }

        const [c, d] = [other.points[j - 1], other.points[j]], isAlong = (p[0] - one.points[k - 1][0]) * (d[0] - c[0]) + (p[1] - one.points[k - 1][1]) * (d[1] - c[1]) > 0;
        // From a smaller road into a bigger one. If they are the same, whoever turns more waits.
        const [mine, theirs] = [one.limits[Math.max(0, k - 12)], other.limits[j]], isSmaller = Math.abs(mine - theirs) > 0.5 ? mine < theirs : turnAt(one.points, k) > turnAt(other.points, j);
        if (clear > 0 && clear === k - 1 && isAlong && isSmaller) joins.push({ route: a, stop: one.travelled[clear] - 0.5, other: b, at: other.travelled[j - 1] + distance(c, nearestOnSegment(p, c, d)) });
      }
    }
  }
  return joins;
}

/** How much a line turns around one of its points, in radians. */
function turnAt(points, i) {
  const direction = (from, to) => {
    const [a, b] = [from, to].map(k => points[Math.min(points.length - 1, Math.max(0, k))]);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const turn = Math.abs(direction(i + 2, i + 5) - direction(i - 14, i - 11)) % (2 * Math.PI);
  return Math.min(turn, 2 * Math.PI - turn);
}

/** A point every 1.5 m or less, with its distance from the start. "near" lists the points around a spot. */
function inSmallSteps({ points, limits, room }) {
  const line = { points: [points[0]], travelled: [0], limits: [limits[0]], room: [room[0]] }, roomAt = metres => room[Math.min(room.length - 1, Math.floor(metres / RoomEvery))];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], length = distance(a, b), steps = Math.ceil(length / 1.5), start = line.travelled.at(-1);
    for (let k = 1; k <= steps; k++) {
      line.points.push([0, 1].map(axis => a[axis] + ((b[axis] - a[axis]) * k) / steps));
      line.travelled.push(start + (length * k) / steps);
      line.limits.push(limits[i - 1]);
      line.room.push(roomAt(line.travelled.at(-1)));
    }
  }

  // Squares of 4 m, each with the points in it and in those around it.
  const cells = new Map(), key = (i, j) => i * 100003 + j, cell = v => Math.floor(v / 4);
  line.points.forEach(([x, z], n) => {
    if (n) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.set(key(cell(x) + i, cell(z) + j), [...(cells.get(key(cell(x) + i, cell(z) + j)) ?? []), n]);
  });
  line.near = ([x, z]) => cells.get(key(cell(x), cell(z))) ?? [];
  return line;
}

/** Takes the edge off all corners. Both ends stay. */
function rounded(points, rounds) {
  let line = points;
  for (let round = 0; round < rounds; round++) {
    line = line.map((p, i) => {
      const reach = Math.min(3, i, line.length - 1 - i), near = line.slice(i - reach, i + reach + 1);
      return [0, 1].map(axis => near.reduce((sum, q) => sum + q[axis], 0) / near.length);
    });
  }
  return line;
}

/** Where a point lies along a line: metres from its start, and metres beside it. */
export function along(line, p) {
  let travelled = 0, best = { away: Infinity, travelled: 0 };
  for (let i = 1; i < line.length; i++) {
    const on = nearestOnSegment(p, line[i - 1], line[i]), away = distance(p, on);
    if (away < best.away) best = { away, travelled: travelled + distance(line[i - 1], on) };
    travelled += distance(line[i - 1], line[i]);
  }
  return { ...best, length: travelled };
}

/** The part of a line from so many metres after its start to so many. */
function slice(line, from, to) {
  const part = [];
  let travelled = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], length = distance(a, b), at = metres => [0, 1].map(axis => a[axis] + ((b[axis] - a[axis]) * (metres - travelled)) / length);
    if (travelled + length > from && travelled < to) {
      if (!part.length) part.push(at(Math.max(from, travelled)));
      part.push(at(Math.min(to, travelled + length)));
    }
    travelled += length;
  }
  return part;
}

/** Angle between the end of one line and the start of the next, in radians. */
function turnBetween(first, second) {
  const direction = (line, reach) => {
    const at = slice(line, Math.max(0, reach), reach + 6), a = at[0], b = at.at(-1);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const turn = Math.abs(direction(second, 0) - direction(first, lengthOf(first) - 6)) % (2 * Math.PI);
  return Math.min(turn, 2 * Math.PI - turn);
}

// ---------------------------------------------------------------- parked vehicles

/** Width and length in metres, with a little room around. */
const Sizes = {
  hatchback: [1.75, 3.9], suv: [1.95, 4.5], tractor: [2, 3.6], trolley: [2.2, 4.6], truck: [2.6, 7.6], motorcycle: [0.8, 2.1], scooter: [0.75, 1.9], auto: [1.4, 2.8], bicycle: [0.65, 1.9], cart: [1.7, 4]
};

/**
 * Finds room for parked vehicles, beside walls or beside a road.
 * @param wishes [{ kind, near: [x, z], reach, count, by: "wall" or "road" }]
 * @returns [{ kind, at, heading }], headings in degrees clockwise from north
 */
export function parkVehicles({ wishes, houses, roads, surroundings, settlements, heightAt }) {
  const parked = [];
  for (const { kind, near, reach, count = 1, by = 'wall' } of wishes) {
    const spots = (by === 'wall' ? besideWalls(kind, near, reach) : besideRoads(kind, near, reach)).sort((a, b) => a.order - b.order);
    let found = 0;
    for (const spot of spots) {
      if (found >= count) break;
      if (!isFree(spot) || parked.some(other => distance(other.at, spot.at) < (Sizes[other.kind][1] + Sizes[spot.kind][1]) / 2 + 0.6 || (other.kind === kind && kind !== 'motorcycle' && distance(other.at, spot.at) < 25))) continue;
      parked.push(spot);
      found++;
    }
    if (found < count) console.log(`Parked vehicles: room for only ${found} of ${count} times "${kind}" near ${near}.`);
  }
  return parked.map(({ kind, at, heading }) => ({ kind, at, heading }));

  function besideWalls(kind, near, reach) {
    const [width, length] = Sizes[kind], isNarrow = width < 1;
    return houses.filter(({ centre }) => distance(centre, near) < reach).flatMap(({ ring, door }, h) => ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length], wall = distance(a, b), out = [(a[1] - b[1]) / wall, (b[0] - a[0]) / wall], along = [(b[0] - a[0]) / wall, (b[1] - a[1]) / wall];
      if (wall < (isNarrow ? 1.8 : length * 0.8)) return [];
      const places = [];
      for (let s = isNarrow ? 0.7 : length / 2; s <= wall - (isNarrow ? 0.7 : length / 2); s += 0.9) {
        // Two-wheelers stand across or along the wall, others along it.
        const isAcross = isNarrow && dice(h * 31 + i, s) > 0.45, far = (isAcross ? length : width) / 2 + 0.3, at = [0, 1].map(axis => a[axis] + along[axis] * s + out[axis] * far);
        const facing = isAcross ? out.map(v => -v) : dice(h, i) > 0.5 ? along : along.map(v => -v);
        places.push({ kind, at, heading: headingOf(facing) + (isNarrow ? (dice(i, s * 7) - 0.5) * 16 : 0), order: dice(h * 7 + i, s * 3) * reach + distance(at, near) * 0.6 + (door && distance(door, at) < 6 ? 0 : 12) });
      }
      return places;
    }));
  }

  function besideRoads(kind, near, reach) {
    const [width] = Sizes[kind], spots = [];
    for (const { points, width: road } of roads) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]], part = distance(a, b), along = [(b[0] - a[0]) / part, (b[1] - a[1]) / part];
        for (let s = 1; s < part; s += 2) {
          const on = [a[0] + along[0] * s, a[1] + along[1] * s];
          if (distance(on, near) > reach) continue;
          for (const side of [1, -1]) for (const gap of [0.5, 1.2, 2.5]) {
            const far = road / 2 + gap + width / 2, at = [on[0] + along[1] * far * side, on[1] - along[0] * far * side];
            // On the left side one looks along the road, on the right side against it.
            spots.push({ kind, at, heading: headingOf(side < 0 ? along : along.map(v => -v)), order: distance(at, near) + gap * 3 });
          }
        }
      }
    }
    return spots;
  }

  function isFree({ kind, at, heading }) {
    const [width, length] = Sizes[kind], angle = (heading * Math.PI) / 180, [sin, cos] = [Math.sin(angle), Math.cos(angle)], heights = [];
    const across = Math.max(1, Math.ceil(width / 0.5)), lengthwise = Math.ceil(length / 0.5);
    for (let i = 0; i <= across; i++) {
      for (let k = 0; k <= lengthwise; k++) {
        const right = (i / across - 0.5) * width, forward = (k / lengthwise - 0.5) * length, p = [at[0] + cos * right + sin * forward, at[1] - sin * right + cos * forward];
        if (surroundings.toHouse(p) < 0.22 || surroundings.toRoad(p) < 0.25 || surroundings.isKeptFree(p)) return false;
        heights.push(heightAt(p));
      }
    }
    return settlements.some(area => at[0] > area.minX - 60 && at[0] < area.maxX + 60 && at[1] > area.minZ - 60 && at[1] < area.maxZ + 60 || kind === 'truck') && Math.max(...heights) - Math.min(...heights) < length * 0.09;
  }
}

const headingOf = ([x, z]) => ((Math.atan2(x, z) * 180) / Math.PI + 360) % 360;

/** A number between 0 and 1 that is always the same for the same two numbers. */
function dice(a, b) {
  let h = Math.imul(Math.round(a * 97) + 11, 374761393) ^ Math.imul(Math.round(b * 89) + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
