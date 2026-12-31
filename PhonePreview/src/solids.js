// Everything the player and the camera can bump into or stand on.
// x is metres east, z is metres south (three.js is right-handed), y is up.

const CellSize = 8;
// Items are listed in every cell within this distance, so one lookup is enough for any smaller radius.
const Margin = 0.5;
const None = [];

class Grid {
  cells = new Map();

  static key(i, j) {
    return (i + 512) * 1024 + j + 512;
  }

  add(item, minX, minZ, maxX, maxZ) {
    for (let i = Math.floor((minX - Margin) / CellSize); i <= Math.floor((maxX + Margin) / CellSize); i++) {
      for (let j = Math.floor((minZ - Margin) / CellSize); j <= Math.floor((maxZ + Margin) / CellSize); j++) {
        const key = Grid.key(i, j);
        const cell = this.cells.get(key);
        if (cell) cell.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  at(x, z) {
    return this.cells.get(Grid.key(Math.floor(x / CellSize), Math.floor(z / CellSize))) || None;
  }
}

/** An upright block: house walls or one part of the bus shelter. */
class Outline {
  constructor(bottom, top, points) {
    this.bottom = bottom;
    this.top = top;
    this.points = points;
  }

  /** Distance to the outline, negative inside. Writes the way out to `away`. */
  probe(x, z, away) {
    const p = this.points;
    let nearest = Infinity;
    let inside = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j], az = p[j + 1], ex = p[i] - ax, ez = p[i + 1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const dx = x - ax - ex * t, dz = z - az - ez * t;
      const distance = dx * dx + dz * dz;
      if (distance < nearest) {
        nearest = distance;
        away.x = dx;
        away.z = dz;
      }

      if (az > z !== p[i + 1] > z && x < ax + (ex * (z - az)) / ez) inside = !inside;
    }

    nearest = Math.sqrt(nearest);
    const scale = (inside ? -1 : 1) / (nearest || 1);
    away.x *= scale;
    away.z *= scale;
    return inside ? -nearest : nearest;
  }
}

class Trunk {
  bottom = -Infinity;

  constructor(x, z, radius, top) {
    this.x = x;
    this.z = z;
    this.radius = radius;
    this.top = top;
  }

  probe(x, z, away) {
    const dx = x - this.x, dz = z - this.z, length = Math.hypot(dx, dz);
    away.x = dx / (length || 1);
    away.z = dz / (length || 1);
    return length - this.radius;
  }
}

/** A vehicle under way: a box that is measured anew each time. */
class Mover {
  probe(x, z, away) {
    // The block of a trolley reaches up to its tractor. Who got between them would be dragged along.
    const { part: { x: middleX, z: middleZ, heading, shape: { width, front: nose, back, middle, pull } } } = this, front = pull || nose, sin = Math.sin(heading), cos = -Math.cos(heading), dx = x - middleX, dz = z - middleZ;
    const along = dx * sin + dz * cos + middle - (front - back) / 2, side = dx * cos - dz * sin, outAlong = Math.abs(along) - (front + back) / 2, outSide = Math.abs(side) - width / 2;
    // The way out in the vehicle's own directions, then in those of the map.
    let a = 0, s = 0, distance;
    if (outAlong > 0 && outSide > 0) {
      distance = Math.sqrt(outAlong * outAlong + outSide * outSide);
      a = (Math.sign(along) * outAlong) / distance;
      s = (Math.sign(side) * outSide) / distance;
    } else if (outAlong > outSide) {
      distance = outAlong;
      a = Math.sign(along) || 1;
    } else {
      distance = outSide;
      s = Math.sign(side) || 1;
    }
    away.x = a * sin + s * cos;
    away.z = a * cos - s * sin;
    return distance;
  }

  get bottom() {
    return this.part.y - 0.5;
  }

  /** As high as the vehicle, or trucks would drive through the camera. */
  get top() {
    return this.part.y + Math.max(1.7, this.part.shape.height || 0);
  }
}

export class Solids {
  blocks = new Grid();
  /** Vehicles under way, from traffic.js. */
  movers = [];
  near = [];
  mover = [new Mover(), new Mover(), new Mover(), new Mover(), new Mover(), new Mover()];
  surfaces = new Grid();
  away = { x: 0, z: 0 };

  /** @param heights ground heights in millimetres, 1025 rows from south to north, each from west to east */
  constructor(place, heights, { shapes, trunks }) {
    this.place = place;
    this.heights = heights;
    this.size = Math.sqrt(heights.length);
    this.spacing = (place.east - place.west) / (this.size - 1);

    for (const { b: bottom, t: top, p } of shapes) this.addBlock(bottom, top, p.map((value, i) => (i % 2 ? -value : value)));

    for (const [x, north, radius, top] of trunks) {
      this.blocks.add(new Trunk(x, -north, radius, top), x - radius, -north - radius, x + radius, -north + radius);
    }
  }

  /** Adds the triangles of a road or railway bank as ground to stand on. */
  addSurface(positions, indices) {
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
      const ax = positions[a], az = positions[a + 2], bx = positions[b], bz = positions[b + 2], cx = positions[c], cz = positions[c + 2];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;

      this.surfaces.add(
        { ax, az, ay: positions[a + 1], abx: bx - ax, abz: bz - az, aby: positions[b + 1] - positions[a + 1], acx: cx - ax, acz: cz - az, acy: positions[c + 1] - positions[a + 1], area },
        Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz));
    }
  }

  addBlock(bottom, top, points) {
    const xs = points.filter((_, i) => i % 2 === 0), zs = points.filter((_, i) => i % 2 === 1);
    this.blocks.add(new Outline(bottom, top, points), Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
  }

  /** All blocks around a spot: those that stand, and vehicles that pass. */
  blocksAt(x, z) {
    const standing = this.blocks.at(x, z);
    let count = 0;
    for (const vehicle of this.movers) {
      for (let part = vehicle; part; part = part === vehicle ? vehicle.trolley : null) {
        const dx = part.x - x, dz = part.z - z;
        if (dx * dx + dz * dz > 80 || count >= this.mover.length) continue;
        if (!count) {
          this.near.length = 0;
          for (const block of standing) this.near.push(block);
        }
        this.mover[count].part = part;
        this.near.push(this.mover[count++]);
      }
    }
    return count ? this.near : standing;
  }

  groundHeight(x, z) {
    const last = this.size - 1;
    const column = Math.max(0, Math.min(last - 1e-3, (x - this.place.west) / this.spacing));
    const row = Math.max(0, Math.min(last - 1e-3, (-z - this.place.south) / this.spacing));
    const i = Math.floor(column), j = Math.floor(row), u = column - i, v = row - j, at = j * this.size + i, h = this.heights;
    const southWest = h[at], southEast = h[at + 1], northWest = h[at + this.size], northEast = h[at + this.size + 1];
    // Every square is drawn as two triangles, and the way it is cut alternates like a chessboard.
    if ((i + j) % 2 === 0) {
      return (u > v ? southWest + u * (southEast - southWest) + v * (northEast - southEast) : southWest + v * (northWest - southWest) + u * (northEast - northWest)) / 1000;
    }

    return (u + v < 1 ? southWest + u * (southEast - southWest) + v * (northWest - southWest) : northEast + (1 - u) * (northWest - northEast) + (1 - v) * (southEast - northEast)) / 1000;
  }

  /** Ground, road or railway bank, whichever is highest. Bridges higher than `reach` do not count: they pass overhead. */
  surfaceHeight(x, z, reach = Infinity) {
    let highest = this.groundHeight(x, z);
    for (const t of this.surfaces.at(x, z)) {
      const dx = x - t.ax, dz = z - t.az;
      const v = (dx * t.acz - t.acx * dz) / t.area, w = (t.abx * dz - dx * t.abz) / t.area;
      if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) continue;
      const height = t.ay + v * t.aby + w * t.acy;
      if (height > highest && height <= reach) highest = height;
    }

    return highest;
  }

  /** Where somebody belongs who is put on this spot: on the road that passes under a bridge rather than on top of the bridge. */
  standingHeight(x, z) {
    const headroom = 1.8, ground = this.groundHeight(x, z);
    let height = this.surfaceHeight(x, z);
    for (;;) {
      const below = this.surfaceHeight(x, z, height - headroom);
      // Nothing but bare ground: this is a bridge over water or over a slope.
      if (below <= ground + 0.001) return height;
      height = below;
    }
  }

  /** Height to stand on, counting blocks under any part of the feet whose top is not above `reach`. */
  floor(x, z, reach, radius) {
    let highest = this.surfaceHeight(x, z, reach);
    for (const block of this.blocksAt(x, z)) {
      if (block.top <= reach && block.top > highest && block.probe(x, z, this.away) < radius) highest = block.top;
    }

    return highest;
  }

  /** Lowest underside above `head`, for bumping into a roof while jumping. */
  ceiling(x, z, head, radius) {
    let lowest = Infinity;
    for (const block of this.blocksAt(x, z)) {
      if (block.bottom >= head && block.bottom < lowest && block.probe(x, z, this.away) < radius) lowest = block.bottom;
    }

    return lowest;
  }

  /** Moves the point out of every block between the two heights. False if there is no room for it. */
  pushOut(point, radius, bottom, top) {
    for (let round = 0; round < 5; round++) {
      let clear = true;
      for (const block of this.blocksAt(point.x, point.z)) {
        if (block.top <= bottom || block.bottom >= top) continue;

        const overlap = radius - block.probe(point.x, point.z, this.away);
        if (overlap <= 1e-4) continue;
        point.x += this.away.x * overlap;
        point.z += this.away.z * overlap;
        clear = false;
      }

      if (clear) return true;
    }

    return false;
  }

  /** Whether a ball at this point touches the ground or a block. */
  touches(x, y, z, radius) {
    if (y - radius < this.surfaceHeight(x, z, y + radius)) return true;
    for (const block of this.blocksAt(x, z)) {
      if (y + radius > block.bottom && y - radius < block.top && block.probe(x, z, this.away) < radius) return true;
    }

    return false;
  }
}
