// What makes the village a living one: temples, and later vehicles, people and animals.
// The map data shows none of it. Where these things are in the game is invented and only follows from the free space,
// until somebody from Panwadi marks the real places.
//
// Points are [metres east, metres north] of the map origin. Headings are degrees clockwise from north.
import { contains, distance, distanceToLine, isInside, lengthOf } from './geometry.mjs';

/** Width and length of the platform of each kind of temple, and the length of its stairs. Keep in step with TempleMesh.Plans in TempleMesh.cs. */
const TempleSizes = { hall: [5, 8.6, 1.3], dome: [6.4, 10.6, 1.3], porch: [3.7, 5, 1.2] };

/** The rectangle in front of which people climb the stairs: a point so many metres to the right and forward of its middle. */
export const beside = ({ at, heading }, right, forward) => {
  const angle = (heading * Math.PI) / 180, [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return [at[0] + cos * right + sin * forward, at[1] - sin * right + cos * forward];
};

export const templeOutline = ({ kind, ...place }, margin = 0) => {
  const [width, length, stairs] = TempleSizes[kind], side = width / 2 + margin;
  return [[-side, -length / 2 - margin], [-side, length / 2 + stairs + margin], [side, length / 2 + stairs + margin], [side, -length / 2 - margin]].map(([right, forward]) => beside(place, right, forward));
};

/**
 * Finds a free, level spot beside a road or lane for each temple, with its front to the road.
 * @param wishes       temples of village.json: { kind, near: [x, z], reach } for a guess, or { kind, x, z, heading } if the place is known
 * @param ways         [{ points, width }] roads and lanes that a temple may face
 * @param surroundings houses, all roads and railways, doors
 * @param isBlocked    whether a point lies in water and the like
 */
export function placeTemples({ wishes, ways, surroundings, trees, settlements, heightAt, isBlocked }) {
  const chosen = [];
  for (const wish of wishes) {
    if (wish.heading !== undefined) {
      chosen.push({ kind: wish.kind, at: [wish.x, wish.z], heading: wish.heading, verified: true });
      continue;
    }

    const spots = ways.flatMap(way => alongside(way, wish)).sort((a, b) => a.cost - b.cost);
    const best = spots.find(spot => isFree(spot));
    if (!best) throw new Error(`No room for the temple "${wish.kind}" within ${wish.reach} m of ${wish.near}.`);
    chosen.push({ kind: wish.kind, at: best.at, heading: best.heading, verified: false });
  }

  return chosen;

  function alongside({ points, width }, { kind, near, reach }) {
    const spots = [], [, length, stairs] = TempleSizes[kind], step = 2, trunks = trees.map(tree => tree.at).filter(at => distance(at, near) < reach + 30);
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]], part = distance(a, b), along = [(b[0] - a[0]) / part, (b[1] - a[1]) / part];
      for (let s = step / 2; s < part; s += step) {
        const on = [a[0] + along[0] * s, a[1] + along[1] * s];
        if (distance(on, near) > reach) continue;
        for (const side of [1, -1]) {
          const away = [along[1] * side, -along[0] * side], heading = (Math.atan2(-away[0], -away[1]) * 180 / Math.PI + 360) % 360;
          for (const gap of [2.2, 3.5, 5, 7, 10]) {
            const far = width / 2 + gap + stairs + length / 2, at = [on[0] + away[0] * far, on[1] + away[1] * far];
            // Nearer to the wish, on open ground and not too far from the road.
            spots.push({ kind, at, heading, cost: distance(at, near) + gap * 2 + trunks.filter(trunk => distance(trunk, at) < length && contains(templeOutline({ kind, at, heading }, 0.6), trunk)).length * 12 });
          }
        }
      }
    }

    return spots;
  }

  function isFree(spot) {
    const [width, length, stairs] = TempleSizes[spot.kind], spacing = 0.9, heights = [];
    for (let right = -width / 2; right <= width / 2 + 0.01; right += width / Math.ceil(width / spacing)) {
      for (let forward = -length / 2; forward <= length / 2 + stairs + 0.01; forward += (length + stairs) / Math.ceil((length + stairs) / spacing)) {
        const p = beside(spot, right, forward);
        if (surroundings.toHouse(p) < 1.4 || surroundings.toRoad(p) < 1.6 || surroundings.isKeptFree(p) || isBlocked(p) || !settlements.some(area => isInside(p, area))) return false;
        heights.push(heightAt(p));
      }
    }

    return Math.max(...heights) - Math.min(...heights) < 0.55 && chosen.every(other => distance(other.at, spot.at) > 60);
  }
}

/** A small shrine on one of the platforms around the big trees, with its front to the nearest lane. */
export function placeWaysideShrines(platforms, ways, count) {
  const away = 1.02; // from the middle of the tree
  return platforms.map(platform => {
    const nearest = ways.map(({ points }) => ({ points, far: distanceToLine(platform.at, points) })).sort((a, b) => a.far - b.far)[0];
    return { platform, ...nearest };
  }).sort((a, b) => a.far - b.far).slice(0, count).map(({ platform: { at }, points }) => {
    const target = nearestPoint(at, points), heading = (Math.atan2(target[0] - at[0], target[1] - at[1]) * 180 / Math.PI + 360) % 360;
    return { kind: 'wayside', at: beside({ at, heading }, 0, away), heading, verified: false };
  });
}

function nearestPoint(p, points) {
  let best = points[0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], steps = Math.ceil(lengthOf([a, b]) / 0.5);
    for (let k = 0; k <= steps; k++) {
      const q = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      if (distance(q, p) < distance(best, p)) best = q;
    }
  }
  return best;
}
