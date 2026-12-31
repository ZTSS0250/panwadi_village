// Finds room for the trees of source/trees.geojson. Their positions are good to about 3 m, and houses, roads and lanes have errors of their own,
// so a trunk can end up inside a wall or on a road. Such a tree moves to the nearest free spot, or is left out.
import { boxAround, contains, distance, isInside, nearestOnSegment } from './geometry.mjs';

const CellSize = 12; // metres
const FarthestMove = 4;
/** Distances from the trunk, in metres. */
const Room = { house: 0.35, door: 1.6, road: 0.4, highway: 1.6, railway: 4 };

export const trunkRadius = crownRadius => Math.min(0.6, Math.max(0.1, crownRadius * 0.06));

/**
 * @param trees     [{ at: [x, z], height, crownRadius }]
 * @param outlines  houses and ponds
 * @param lines     [{ points, reach }] roads, railways and rivers; trunks keep further away than `reach`
 * @param spots     [{ at, reach }] doors and other places to keep free
 */
export function placeTrees({ trees, outlines, lines, spots, bounds }) {
  const cells = new Map();
  const put = (item, box, margin) => {
    for (let i = Math.floor((box.minX - margin) / CellSize); i <= Math.floor((box.maxX + margin) / CellSize); i++) {
      for (let j = Math.floor((box.minZ - margin) / CellSize); j <= Math.floor((box.maxZ + margin) / CellSize); j++) {
        const key = `${i}_${j}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(item);
      }
    }
  };
  for (const ring of outlines) put({ ring, reach: Room.house }, boxAround(ring), 1.5);
  for (const { points, reach } of lines) for (let i = 1; i < points.length; i++) put({ line: [points[i - 1], points[i]], reach }, boxAround([points[i - 1], points[i]]), reach + 1);
  for (const { at, reach } of spots) put({ line: [at, at], reach }, boxAround([at]), reach + 1);

  const result = { placed: [], moved: 0, dropped: 0 };
  for (const tree of trees) {
    const at = findRoom(tree.at, trunkRadius(tree.crownRadius));
    if (!at || !isInside(at, bounds, -10)) {
      result.dropped++;
      continue;
    }

    if (distance(at, tree.at) > 0.01) result.moved++;
    result.placed.push({ ...tree, at });
  }

  return result;

  function findRoom(from, trunk) {
    let at = from;
    for (let round = 0; round < 12; round++) {
      const obstacle = (cells.get(`${Math.floor(at[0] / CellSize)}_${Math.floor(at[1] / CellSize)}`) ?? [])
        .map(item => wayOut(item, at)).filter(({ gap, reach }) => gap < reach + trunk - 0.01).sort((a, b) => a.gap - a.reach - (b.gap - b.reach))[0];
      if (!obstacle) return at;
      const step = obstacle.reach + trunk - obstacle.gap;
      at = [at[0] + obstacle.away[0] * step, at[1] + obstacle.away[1] * step];
      if (distance(at, from) > FarthestMove) return null;
    }

    return null;
  }
}

/** Distance to an obstacle, negative inside an outline, and the direction that leads away from it. */
function wayOut({ ring, line, reach }, at) {
  const inside = Boolean(ring) && contains(ring, at);
  const corners = ring ? [...ring, ring[0]] : line;
  let nearest = null, gap = Infinity;
  for (let i = 1; i < corners.length; i++) {
    const p = nearestOnSegment(at, corners[i - 1], corners[i]), d = distance(at, p);
    if (d < gap) [nearest, gap] = [p, d];
  }

  const sign = inside ? -1 : 1, away = gap > 0.001 ? [((at[0] - nearest[0]) / gap) * sign, ((at[1] - nearest[1]) / gap) * sign] : [1, 0];
  return { gap: gap * sign, reach, away };
}

/** What `lines` needs for a road, a railway and a river. */
export const keepOff = {
  road: ({ points, width, type }) => ({ points, reach: width / 2 + (type === 'trunk' ? Room.highway : Room.road) }),
  railway: ({ points }) => ({ points, reach: Room.railway }),
  water: ({ points, width }) => ({ points, reach: width / 2 + 0.8 }),
  door: at => ({ at, reach: Room.door })
};
