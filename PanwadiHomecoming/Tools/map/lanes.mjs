// Open data only contains some of the lanes inside the village: those that computers could see in satellite images.
// The rest is worked out from the houses: a lane runs where the gaps between the houses carry most of the ways
// from the front doors to the main road and to each other.
// The result is an estimate that somebody from the village still has to check. It is not a survey.
//
// Points are [metres east, metres north] of the map origin.
import { boxAround, distance, distanceToLine, lengthOf, nearestOnSegment, simplify } from './geometry.mjs';

const Cell = 0.5; // metres
const PlayerRadius = 0.33; // a lane through a gap that is too narrow for the player would be a dead end
const NarrowestGap = 0.45; // distance from the middle of a gap to where the player would touch the houses
const Scale = 8; // costs are whole numbers, in eighths of a metre
const Buckets = 1024;
const Never = 1e9;
const SeenReach = 8; // a lane seen in satellite images may be this far beside the gap it belongs to

/**
 * @param area      { minX, maxX, minZ, maxZ }
 * @param houses    outlines, without the closing point
 * @param roads     [{ points, width }] roads that are already known; ways may use them, and they are where the lanes begin
 * @param barriers  [{ points, reach }] lines nobody can cross, such as the railway
 * @param crossings [{ at, reach }] places where known roads lead over a barrier
 * @param seen      lines of lanes that were seen in satellite images; they are used, but moved between the houses
 * @param entries   points where the village is entered, if no known road leads into the area
 * @returns { lanes: [{ points, width, traffic, isSeen }], doors: [the spot where the ways of each house begin, or null] }
 */
export function findLanes({ area, houses, roads = [], barriers = [], crossings = [], seen = [], entries = [] }, { leastTraffic = 16, shortestDeadEnd = 11, travellers = 36 } = {}) {
  const grid = createGrid(area, houses);
  markRoads(grid, roads);
  setCosts(grid, barriers, crossings);
  const seenWays = seen.map(line => followLine(grid, line)).filter(Boolean);
  // Easy to walk, so that other ways join them instead of running beside them.
  for (const cell of seenWays.flat()) grid.cost[cell] = Scale;
  const doors = countWays(grid, houses, entries, travellers);
  for (const cell of seenWays.flat()) grid.traffic[cell] = Math.max(grid.traffic[cell], leastTraffic);
  const strip = joinNeighbours(grid, leastTraffic);
  thin(grid, strip);
  const lines = withoutShortEnds(grid, strip, shortestDeadEnd);
  const lanes = lines.map(cells => toLane(grid, cells, seenWays)).filter(Boolean);
  for (const lane of lanes) joinToRoad(grid, lane, roads);
  // A strip that is joined to nothing at either end is only a gap between houses.
  const ends = lanes.flatMap(({ points }) => [points[0], points.at(-1)]);
  const isJoined = end => roads.some(({ points, width }) => distanceToLine(end, points) <= width / 2 + 0.5) || ends.filter(other => distance(end, other) < 0.1).length > 1;
  return { lanes: lanes.filter(({ points }) => (isJoined(points[0]) || isJoined(points.at(-1))) && !isRoadside(points, roads)), doors: doors.map(cell => (cell < 0 ? null : pointAt(grid, cell))) };
}

/**
 * Surveyed roads can be several metres off and would then run through houses. This finds the way between the houses
 * that stays closest to the survey.
 * @returns { points, room, farthest } room is the free width in the narrowest quarter, farthest the largest shift in metres
 */
export function fitRoad({ area, houses, points }, { reach = 16 } = {}) {
  const grid = createGrid(area, houses), { width, height, size, inside, room, cost } = grid;
  const squared = new Float32Array(size).fill(Never), nearest = new Int32Array(size).fill(-1);
  alongLine(grid, points, 0, cell => {
    squared[cell] = 0;
    nearest[cell] = 0;
  });
  spreadDistances(width, height, squared, nearest);
  for (let cell = 0; cell < size; cell++) {
    const row = Math.floor(cell / width), column = cell % width, away = Math.sqrt(squared[cell]) * Cell;
    if (row && column && row < height - 1 && column < width - 1 && !inside[cell] && room[cell] >= NarrowestGap && away <= reach) {
      cost[cell] = Math.round(Scale * Math.min(100, (1 + 5 / room[cell] ** 2) * (1 + (away / 4) ** 2)));
    }
  }

  const { explore, from, nearestOpen } = createSearch(grid);
  const start = nearestOpen(cellAt(grid, points[0])), end = nearestOpen(cellAt(grid, points.at(-1)));
  explore([start]);
  if (from[end] < 0) throw new Error('No way along this road between the houses.');
  const cells = [];
  for (let cell = end; cell >= 0; cell = from[cell]) cells.unshift(cell);
  const free = cells.map(cell => (room[cell] + PlayerRadius) * 2).sort((a, b) => a - b);
  return { points: [points[0], ...smooth(grid, cells, 1.4), points.at(-1)], room: free[free.length >> 2], farthest: Math.max(...cells.map(cell => Math.sqrt(squared[cell]) * Cell)) };
}

/** The way between the houses that stays closest to a line, as a list of cells, or null if houses block it. */
function followLine(grid, line) {
  const { inside, room } = grid, cost = new Uint16Array(grid.size);
  for (let reach = SeenReach; reach > 0; reach--) {
    alongLine(grid, line, reach, cell => {
      if (!inside[cell] && room[cell] >= NarrowestGap) cost[cell] = Math.round(Scale * (1 + (reach / 3) ** 2) * (1 + 1.2 / room[cell] ** 2));
    });
  }

  const { explore, from, reached, nearestOpen } = createSearch({ ...grid, cost });
  const start = nearestOpen(cellAt(grid, line[0])), end = nearestOpen(cellAt(grid, line.at(-1)));
  if (start < 0 || end < 0) return null;
  explore([start]);
  if (reached[end] >= Never) return null;
  const cells = [];
  for (let cell = end; cell >= 0; cell = from[cell]) cells.unshift(cell);
  return cells;
}

// ---------------------------------------------------------------- grid

const pointAt = ({ area, width }, cell) => [area.minX + ((cell % width) + 0.5) * Cell, area.minZ + (Math.floor(cell / width) + 0.5) * Cell];

function cellAt({ area, width, height }, [x, z]) {
  const column = Math.max(1, Math.min(width - 2, Math.floor((x - area.minX) / Cell)));
  return Math.max(1, Math.min(height - 2, Math.floor((z - area.minZ) / Cell))) * width + column;
}

/** For every cell: the room left between the player and the nearest house, and which house that is. */
function createGrid(area, houses) {
  const width = Math.ceil((area.maxX - area.minX) / Cell), height = Math.ceil((area.maxZ - area.minZ) / Cell), size = width * height;
  const nearest = new Int32Array(size).fill(-1);
  houses.forEach((ring, house) => fillPolygon(area, width, height, ring, cell => { nearest[cell] = house; }));
  houses.forEach((ring, house) => touching(area, width, height, ring, cell => { if (nearest[cell] < 0) nearest[cell] = house; }));

  const inside = Uint8Array.from(nearest, house => (house < 0 ? 0 : 1));
  const squared = Float32Array.from(nearest, house => (house < 0 ? Never : 0));
  spreadDistances(width, height, squared, nearest);

  return {
    area, width, height, size, nearest, inside, room: Float32Array.from(squared, d => Math.sqrt(d) * Cell),
    onRoad: new Uint8Array(size), cost: new Uint16Array(size), traffic: new Float32Array(size),
    around: [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]
  };
}

/** Exact distances (Felzenszwalb and Huttenlocher, 2012). Turns 0 (source) and Never (everything else) into squared distances in cells, and copies the number of the nearest source. */
function spreadDistances(width, height, squared, nearest) {
  const longest = Math.max(width, height) + 1;
  const hull = new Int32Array(longest), border = new Float64Array(longest + 1), value = new Float64Array(longest), owner = new Int32Array(longest);
  const pass = (count, start, stride) => {
    let last = -1;
    for (let q = 0; q < count; q++) {
      const cell = start + q * stride;
      value[q] = squared[cell];
      owner[q] = nearest[cell];
      if (value[q] >= Never) continue;
      let from = -Infinity;
      while (last >= 0) {
        const p = hull[last];
        from = (value[q] + q * q - value[p] - p * p) / (2 * q - 2 * p);
        if (from > border[last]) break;
        last--;
      }

      hull[++last] = q;
      border[last] = last ? from : -Infinity;
      border[last + 1] = Infinity;
    }

    if (last < 0) return;
    for (let q = 0, k = 0; q < count; q++) {
      while (border[k + 1] < q) k++;
      const cell = start + q * stride;
      squared[cell] = (q - hull[k]) ** 2 + value[hull[k]];
      nearest[cell] = owner[hull[k]];
    }
  };
  for (let row = 0; row < height; row++) pass(width, row * width, 1);
  for (let column = 0; column < width; column++) pass(height, column, width);
}

function fillPolygon(area, width, height, ring, paint) {
  const north = ring.map(p => p[1]);
  const first = Math.max(0, Math.floor((Math.min(...north) - area.minZ) / Cell)), last = Math.min(height - 1, Math.ceil((Math.max(...north) - area.minZ) / Cell));
  for (let row = first; row <= last; row++) {
    const z = area.minZ + (row + 0.5) * Cell, crossings = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (a[1] > z !== b[1] > z) crossings.push(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]));
    });
    crossings.sort((p, q) => p - q);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k] - area.minX) / Cell - 0.5)), to = Math.min(width - 1, Math.floor((crossings[k + 1] - area.minX) / Cell - 0.5));
      for (let column = from; column <= to; column++) paint(row * width + column);
    }
  }
}

/** Calls paint for every cell where the player would touch the walls of a house. */
function touching(area, width, height, ring, paint) {
  const cellOf = (metres, least, count) => Math.min(count - 1, Math.max(0, Math.floor((metres - least) / Cell)));
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], near = boxAround([a, b], PlayerRadius);
    for (let row = cellOf(near.minZ, area.minZ, height); row <= cellOf(near.maxZ, area.minZ, height); row++) {
      for (let column = cellOf(near.minX, area.minX, width); column <= cellOf(near.maxX, area.minX, width); column++) {
        const p = [area.minX + (column + 0.5) * Cell, area.minZ + (row + 0.5) * Cell];
        if (distance(p, nearestOnSegment(p, a, b)) < PlayerRadius) paint(row * width + column);
      }
    }
  });
}

/** Calls paint for every cell within `reach` metres of the line. */
function alongLine({ area, width, height }, points, reach, paint) {
  const radius = Math.ceil(reach / Cell);
  const stamp = (x, z) => {
    const column = Math.floor((x - area.minX) / Cell), row = Math.floor((z - area.minZ) / Cell);
    for (let j = Math.max(0, row - radius); j <= Math.min(height - 1, row + radius); j++) {
      for (let i = Math.max(0, column - radius); i <= Math.min(width - 1, column + radius); i++) {
        if (Math.hypot(i - column, j - row) * Cell <= reach) paint(j * width + i);
      }
    }
  };
  if (points.length === 1) stamp(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], steps = Math.max(1, Math.ceil(distance(a, b) / Math.max(Cell, reach / 2)));
    for (let k = 0; k <= steps; k++) stamp(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps);
  }
}

function markRoads(grid, roads) {
  for (const { points, width } of roads) alongLine(grid, points, width / 2 + 0.5, cell => { grid.onRoad[cell] = 1; });
}

/** Cost of crossing a cell; 0 is closed. Narrow gaps and open fields cost more, so the ways gather in the lanes. */
function setCosts(grid, barriers, crossings) {
  const { width, height, inside, room, nearest, onRoad, cost } = grid;
  for (let row = 1; row < height - 1; row++) {
    for (let column = 1; column < width - 1; column++) {
      const cell = row * width + column, free = room[cell];
      if (onRoad[cell]) {
        cost[cell] = Scale;
      } else if (!inside[cell] && free >= NarrowestGap && free < 24) {
        // Where the nearest house changes, the cell is in the middle of a gap.
        const middle = nearest[cell] !== nearest[cell + 1] || nearest[cell] !== nearest[cell + width] || nearest[cell] !== nearest[cell + width + 1];
        cost[cell] = Math.round(Scale * Math.min(8, (1 + 1.6 / (free * free)) * (middle ? 1 : 1.3) * (1 + Math.max(0, free - 5) / 5)));
      }
    }
  }

  const open = new Set();
  for (const { at, reach } of crossings) alongLine(grid, [at], reach, cell => { if (onRoad[cell]) open.add(cell); });
  for (const { points, reach } of barriers) alongLine(grid, points, reach, cell => { if (!open.has(cell)) cost[cell] = 0; });
}

// ---------------------------------------------------------------- traffic

/** Cheapest ways from any set of cells: Dijkstra's algorithm. The queue is a ring of buckets, because all costs are small whole numbers (Dial, 1969). */
function createSearch({ width, size, cost, around }) {
  const reached = new Int32Array(size), from = new Int32Array(size), first = new Int32Array(Buckets), pool = size * 4;
  const waitingCell = new Int32Array(pool), nextWaiting = new Int32Array(pool);

  const explore = starts => {
    reached.fill(Never);
    from.fill(-1);
    first.fill(-1);
    let used = 0, waiting = 0;
    const add = (cell, total, origin) => {
      if (total >= reached[cell] || used >= pool) return;
      reached[cell] = total;
      from[cell] = origin;
      const bucket = total & (Buckets - 1);
      waitingCell[used] = cell;
      nextWaiting[used] = first[bucket];
      first[bucket] = used++;
      waiting++;
    };
    for (const cell of starts) add(cell, 0, -1);
    for (let total = 0; waiting; total++) {
      const bucket = total & (Buckets - 1);
      while (first[bucket] >= 0) {
        const entry = first[bucket], cell = waitingCell[entry];
        first[bucket] = nextWaiting[entry];
        waiting--;
        if (reached[cell] !== total) continue;
        for (let k = 0; k < 8; k++) {
          const neighbour = cell + around[k];
          if (cost[neighbour]) add(neighbour, total + Math.floor(((cost[cell] + cost[neighbour]) * (k < 4 ? 5 : 7)) / 10), cell);
        }
      }
    }
  };

  const nearestOpen = cell => {
    if (cost[cell]) return cell;
    for (let radius = 1; radius < 80; radius++) {
      for (let j = -radius; j <= radius; j++) {
        for (let i = -radius; i <= radius; i++) {
          const other = cell + j * width + i;
          if (Math.max(Math.abs(i), Math.abs(j)) === radius && other > 0 && other < size && cost[other]) return other;
        }
      }
    }

    return -1;
  };

  return { reached, from, explore, nearestOpen };
}

/** Sends somebody from every house to the entries, and a number of travellers to all the other houses. Returns the cell of each front door. */
function countWays(grid, houses, entries, travellers) {
  const { size, cost, traffic, room, onRoad } = grid, { reached, from, explore, nearestOpen } = createSearch(grid);
  const walk = (cell, people) => {
    for (; cell >= 0; cell = from[cell]) traffic[cell] += people;
  };

  const starts = entries.map(point => nearestOpen(cellAt(grid, point))).filter(cell => cell >= 0);
  for (let cell = 0; cell < size; cell++) if (onRoad[cell] && cost[cell]) starts.push(cell);
  if (!starts.length) throw new Error('No road or entry leads into this part of the village.');
  explore(starts);
  // Courtyards that nobody can leave are not lanes.
  const reachable = Uint8Array.from(reached, total => (total < Never ? 1 : 0));

  const doors = houses.map(ring => frontDoor(ring, reachable));
  const homes = doors.filter(cell => cell >= 0);
  for (const cell of homes) walk(cell, 1);
  const step = Math.max(1, Math.floor(homes.length / travellers));
  for (let i = 0; i < homes.length; i += step) {
    explore([homes[i]]);
    for (const cell of homes) if (cell !== homes[i]) walk(cell, 6 / travellers);
  }

  return doors;

  /** The open cell with the most room in front of any wall. */
  function frontDoor(ring, allowed) {
    let best = -1, most = 0;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], length = distance(a, b);
      if (length < 1.5) return;
      const out = [(b[1] - a[1]) / length, (a[0] - b[0]) / length], middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const reach of [-3, -2, -1.5, -1, 1, 1.5, 2, 3]) {
        const cell = cellAt(grid, [middle[0] + out[0] * reach, middle[1] + out[1] * reach]), space = Math.min(3, room[cell]);
        if (cost[cell] && allowed[cell] && space > most) {
          most = space;
          best = cell;
        }
      }
    });
    return best;
  }
}

// ---------------------------------------------------------------- lines

/** Ways that run side by side become one strip. */
function joinNeighbours({ width, height, size, inside, room, onRoad, traffic }, leastTraffic) {
  const strip = new Uint8Array(size);
  for (let cell = 0; cell < size; cell++) {
    if (traffic[cell] < leastTraffic || onRoad[cell]) continue;
    const reach = Math.min(4, Math.max(1, room[cell] * 0.55)) / Cell, radius = Math.ceil(reach), column = cell % width, row = Math.floor(cell / width);
    for (let j = Math.max(2, row - radius); j <= Math.min(height - 3, row + radius); j++) {
      for (let i = Math.max(2, column - radius); i <= Math.min(width - 3, column + radius); i++) {
        const other = j * width + i;
        if (Math.hypot(i - column, j - row) <= reach && !inside[other] && !onRoad[other] && room[other] >= 0.35) strip[other] = 1;
      }
    }
  }

  // An island in the strip without a house on it is only the space between two ways.
  const largestIsland = 350 / (Cell * Cell), seen = new Uint8Array(size);
  for (let start = 0; start < size; start++) {
    if (strip[start] || seen[start]) continue;
    const island = [start];
    let hasHouse = false;
    seen[start] = 1;
    for (let k = 0; k < island.length; k++) {
      const cell = island[k];
      if (inside[cell] || onRoad[cell]) hasHouse = true;
      for (const other of [cell + 1, cell - 1, cell + width, cell - width]) {
        if (other < 0 || other >= size || strip[other] || seen[other]) continue;
        seen[other] = 1;
        island.push(other);
      }
    }

    if (!hasHouse && island.length < largestIsland) for (const cell of island) strip[cell] = 1;
  }

  return strip;
}

/** Thins the strip to a line one cell wide (Zhang and Suen, 1984). */
function thin({ width }, strip) {
  const ring = [width, width + 1, 1, 1 - width, -width, -width - 1, -1, width - 1];
  let cells = [];
  for (let cell = 0; cell < strip.length; cell++) if (strip[cell]) cells.push(cell);
  for (let changed = true; changed;) {
    changed = false;
    for (const second of [false, true]) {
      const remove = cells.filter(cell => {
        if (!strip[cell]) return false;
        const p = ring.map(offset => strip[cell + offset]);
        const count = p.reduce((sum, v) => sum + v, 0), starts = p.reduce((sum, v, k) => sum + (!v && p[(k + 1) % 8] ? 1 : 0), 0);
        if (count < 2 || count > 6 || starts !== 1) return false;
        return second ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6]);
      });
      for (const cell of remove) strip[cell] = 0;
      changed ||= remove.length > 0;
    }

    cells = cells.filter(cell => strip[cell]);
  }
}

/** Lines between crossings, as lists of cells. */
function traceLines({ width, around }, strip) {
  const neighbours = cell => around.filter((offset, k) => {
    if (!strip[cell + offset]) return false;
    if (k < 4) return true;
    // A diagonal step does not count when the same place can be reached by two straight ones.
    const along = offset === width + 1 || offset === 1 - width ? 1 : -1;
    return !strip[cell + along] && !strip[cell + offset - along];
  }).map(offset => cell + offset);
  const cells = [];
  for (let cell = 0; cell < strip.length; cell++) if (strip[cell]) cells.push(cell);
  const crossings = new Set(cells.filter(cell => neighbours(cell).length !== 2));
  const done = new Set(), lines = [], step = (a, b) => (a < b ? a * strip.length + b : b * strip.length + a);
  const follow = (from, to) => {
    const line = [from, to];
    done.add(step(from, to));
    while (!crossings.has(line.at(-1))) {
      const next = neighbours(line.at(-1)).find(cell => !done.has(step(cell, line.at(-1))));
      if (next === undefined) break;
      done.add(step(next, line.at(-1)));
      line.push(next);
    }

    lines.push(line);
  };
  for (const cell of [...crossings, ...cells]) for (const next of neighbours(cell)) if (!done.has(step(cell, next))) follow(cell, next);
  return lines;
}

/** Short dead ends are bulges of the strip, not lanes. Ends that touch a known road stay. */
function withoutShortEnds(grid, strip, shortest) {
  const touchesRoad = cell => {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (grid.onRoad[cell + j * grid.width + i]) return true;
    return false;
  };
  for (;;) {
    const lines = traceLines(grid, strip), uses = new Map();
    for (const line of lines) for (const end of [line[0], line.at(-1)]) uses.set(end, (uses.get(end) ?? 0) + 1);
    const loose = end => uses.get(end) === 1 && !touchesRoad(end);
    const short = lines.filter(line => line[0] !== line.at(-1) && (loose(line[0]) || loose(line.at(-1))) && lengthOf(line.map(cell => pointAt(grid, cell))) < shortest);
    if (!short.length) return lines;
    for (const line of short) {
      const keep = [line[0], line.at(-1)].filter(end => uses.get(end) > 1);
      for (const cell of line) if (!keep.includes(cell)) strip[cell] = 0;
    }
  }
}

const median = values => values.sort((a, b) => a - b)[values.length >> 1];

function toLane(grid, cells, seenWays) {
  if (cells.length < 3) return null;
  const { width, room, traffic } = grid, column = cell => cell % width, row = cell => Math.floor(cell / width), closeBy = 4 / Cell;
  const inner = cells.length > 12 ? cells.slice(4, -4) : cells;
  const space = (median(inner.map(cell => room[cell])) + PlayerRadius) * 2;
  const busiest = median(inner.map(cell => {
    let most = 0;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) most = Math.max(most, traffic[cell + j * width + i] ?? 0);
    return most;
  }));

  const isSeen = cells.filter(cell => seenWays.some(way => way.some(other => Math.abs(column(other) - column(cell)) <= closeBy && Math.abs(row(other) - row(cell)) <= closeBy))).length > cells.length * 0.6;
  // What can be seen from space is no footpath.
  const widest = busiest > 700 ? 4.2 : busiest > 150 || isSeen ? 3 : 2.2;
  return { points: smooth(grid, cells, Math.min(1.1, space * 0.35)), width: Math.round(Math.max(1.2, Math.min(widest, space - 0.4)) * 10) / 10, traffic: Math.round(busiest), isSeen };
}

/** Rounds off the steps of the grid, but never closer to a house than `least` metres. */
function smooth(grid, cells, least) {
  let points = cells.map(cell => pointAt(grid, cell));
  for (let round = 0; round < 14; round++) {
    points = points.map((p, i) => {
      if (i === 0 || i === points.length - 1) return p;
      const moved = [0, 1].map(axis => (points[i - 1][axis] + 2 * p[axis] + points[i + 1][axis]) / 4);
      return grid.room[cellAt(grid, moved)] >= least ? moved : p;
    });
  }

  return simplify(points, 0.35);
}

/** Whether a line only leaves a known road to come back to it a few steps later. That is the edge of the road, not a lane. */
function isRoadside(points, roads) {
  const gap = p => Math.min(...roads.map(road => distanceToLine(p, road.points) - road.width / 2));
  return lengthOf(points) < 25 && gap(points[0]) < 0.1 && gap(points.at(-1)) < 0.1 && points.every(p => gap(p) < 8);
}

/** Leads a lane that ends beside a known road onto it, unless a house stands in between. Thinning has shortened the ends by up to 4 m. */
function joinToRoad(grid, { points }, roads) {
  const isFree = (a, b) => {
    const steps = Math.ceil(distance(a, b) / Cell);
    return Array.from({ length: steps + 1 }, (_, k) => cellAt(grid, [0, 1].map(axis => a[axis] + ((b[axis] - a[axis]) * k) / steps))).every(cell => grid.room[cell] > 0.6);
  };
  for (const [end, add] of [[points[0], p => points.unshift(p)], [points.at(-1), p => points.push(p)]]) {
    let best = null;
    for (const road of roads) {
      for (let i = 1; i < road.points.length; i++) {
        const spot = nearestOnSegment(end, road.points[i - 1], road.points[i]), gap = distance(spot, end) - road.width / 2;
        if (gap < 6 && (!best || gap < best.gap) && isFree(end, spot)) best = { gap, spot };
      }
    }

    if (best) add(best.spot);
  }
}
