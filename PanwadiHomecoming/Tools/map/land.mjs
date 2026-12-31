// The shape of the land: heights, river bed and pond level. Heights in the game are metres above `zero` in village.json.
import { distance, nearestOnSegment, subdivide } from './geometry.mjs';

/** Rounds the corners of a line (Chaikin), then sets points at even steps. Both ends stay. */
export function flowing(line, step) {
  let points = line;
  for (let round = 0; round < 3; round++) {
    points = [points[0], ...points.slice(1).flatMap((b, i) => {
      const a = points[i];
      return [0.25, 0.75].map(share => [0, 1].map(axis => a[axis] + (b[axis] - a[axis]) * share));
    }), points.at(-1)];
  }

  const fine = subdivide(points, step / 4), result = [fine[0]];
  for (const p of fine) if (distance(p, result.at(-1)) >= step) result.push(p);
  if (distance(result.at(-1), fine.at(-1)) < step / 2) result.pop();
  return [...result, fine.at(-1)];
}

export class Land {
  /** @param ground source/ground.json */
  constructor(ground, zero) {
    this.ground = ground;
    this.zero = zero;
  }

  /** Metres above zero, straight between the points of the grid. */
  heightAt([x, z]) {
    const { size, step, west, south, heights } = this.ground;
    const column = Math.min(size - 1.001, Math.max(0, (x - west) / step)), row = Math.min(size - 1.001, Math.max(0, (z - south) / step));
    const i = Math.floor(column), j = Math.floor(row), u = column - i, v = row - j, at = j * size + i;
    return (heights[at] * (1 - u) + heights[at + 1] * u) * (1 - v) + (heights[at + size] * (1 - u) + heights[at + size + 1] * u) * v - this.zero;
  }

  /** The measured height next to each point. A profile is [[east, north, height], ...]. */
  heightsAlong(points, profiles) {
    return points.map(p => {
      let best = Infinity, height = 0;
      for (const profile of profiles) {
        for (let i = 1; i < profile.length; i++) {
          const [a, b] = [profile[i - 1], profile[i]], on = nearestOnSegment(p, a, b), away = distance(p, on);
          if (away >= best) continue;
          best = away;
          height = a[2] + (b[2] - a[2]) * (distance(a, on) / (distance(a, b) || 1));
        }
      }

      return height - this.zero;
    });
  }

  /** Height of a river bed next to each point, downstream. */
  bedAlong(points, profile) {
    let last = Infinity;
    // Water never runs uphill.
    return this.heightsAlong(points, [profile]).map(height => last = Math.min(last, height));
  }

  /** The water of a pond stands a little below the flat parts of its shore. Higher parts are banks. */
  waterLevel(shore) {
    const heights = subdivide([...shore, shore[0]], 5).map(p => this.heightAt(p)).sort((a, b) => a - b);
    return heights[Math.floor(heights.length * 0.1)] - 0.1;
  }
}
