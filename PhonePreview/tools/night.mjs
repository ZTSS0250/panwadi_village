// Works out once and for all where the light of the lamps falls, so that a phone can show hundreds of them at the price of one look into a picture.
// The picture shows the village from above. Red, green and blue hold the direction to the lamps (east, up, south) times the root of their strength, alpha holds the height of the ground.
import { Buffer } from 'node:buffer';

// Keep in step with src/air.js.
const LowestGround = -16;
const GroundRange = 32;
const TexelsPerMetre = 0.5;
// Each dot of the picture is the average of so many spots in each direction.
const Spots = 2;
// The light is measured so far above the ground.
const Above = 0.8;
// Strength right below a lamp on a pole, and in front of a bulb.
const Brightest = 0.95;

/**
 * @param lamps  metres east, height, metres north and reach of each lamp
 * @param ground height of the ground in metres at a spot (east, north)
 * @param houses outlines (east, north) with the height of their top: { p, t }
 */
export function lampPicture(lamps, ground, houses) {
  const list = [];
  for (let i = 0; i < lamps.length; i += 4) list.push({ x: lamps[i], y: lamps[i + 1], north: lamps[i + 2], reach: lamps[i + 3] });
  const west = Math.floor(Math.min(...list.map(({ x, reach }) => x - reach))) - 2, south = Math.floor(Math.min(...list.map(({ north, reach }) => north - reach))) - 2;
  const width = Math.ceil((Math.max(...list.map(({ x, reach }) => x + reach)) + 2 - west) * TexelsPerMetre), depth = Math.ceil((Math.max(...list.map(({ north, reach }) => north + reach)) + 2 - south) * TexelsPerMetre);
  const east = west + width / TexelsPerMetre, north = south + depth / TexelsPerMetre, light = new Float32Array(width * depth * 3);
  const boxes = houses.map(({ p, t }) => {
    const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2 === 1);
    return { p, t, west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
  });

  for (const lamp of list) {
    const near = boxes.filter(box => box.west < lamp.x + lamp.reach && box.east > lamp.x - lamp.reach && box.south < lamp.north + lamp.reach && box.north > lamp.north - lamp.reach);
    const first = Math.max(0, Math.floor((lamp.x - lamp.reach - west) * TexelsPerMetre)), last = Math.min(width - 1, Math.ceil((lamp.x + lamp.reach - west) * TexelsPerMetre));
    const top = Math.max(0, Math.floor((north - lamp.north - lamp.reach) * TexelsPerMetre)), bottom = Math.min(depth - 1, Math.ceil((north - lamp.north + lamp.reach) * TexelsPerMetre));
    const tall = lamp.y - ground(lamp.x, lamp.north) - Above;
    for (let row = top; row <= bottom; row++) {
      for (let column = first; column <= last; column++) {
        for (let k = 0; k < Spots * Spots; k++) {
          const x = west + (column + ((k % Spots) + 0.5) / Spots) / TexelsPerMetre, spot = north - (row + (Math.floor(k / Spots) + 0.5) / Spots) / TexelsPerMetre, y = ground(x, spot) + Above;
          const dx = lamp.x - x, dy = lamp.y - y, dn = lamp.north - spot, away = Math.hypot(dx, dy, dn);
          if (away >= lamp.reach || near.some(house => isBehind(house, lamp, x, spot, y))) continue;
          // As light falls off, and gone at the end of its reach.
          const strength = Brightest * (tall * tall / Math.max(tall * tall, away * away)) * (1 - (away / lamp.reach) ** 4) ** 2 / (Spots * Spots), at = (row * width + column) * 3;
          light[at] += (dx / away) * strength;
          light[at + 1] += (dy / away) * strength;
          light[at + 2] -= (dn / away) * strength;
        }
      }
    }
  }

  // What lies below a roof gets the light from outside, because walls look up the spots right in front of them.
  const isInside = new Uint8Array(width * depth);
  for (const box of boxes) {
    for (let row = Math.max(0, Math.floor((north - box.north) * TexelsPerMetre)); row <= Math.min(depth - 1, (north - box.south) * TexelsPerMetre); row++) {
      for (let column = Math.max(0, Math.floor((box.west - west) * TexelsPerMetre)); column <= Math.min(width - 1, (box.east - west) * TexelsPerMetre); column++) {
        if (contains(box.p, west + (column + 0.5) / TexelsPerMetre, north - (row + 0.5) / TexelsPerMetre)) isInside[row * width + column] = 1;
      }
    }
  }

  for (let round = 0; round < 2; round++) {
    const before = light.slice(), wasInside = isInside.slice();
    for (let i = 0; i < isInside.length; i++) {
      if (!wasInside[i]) continue;
      const open = [i - 1, i + 1, i - width, i + width, i - width - 1, i - width + 1, i + width - 1, i + width + 1].filter(k => k >= 0 && k < wasInside.length && !wasInside[k]);
      if (!open.length) continue;
      for (let k = 0; k < 3; k++) light[i * 3 + k] = open.reduce((sum, other) => sum + before[other * 3 + k], 0) / open.length;
      isInside[i] = 0;
    }
  }

  const pixels = Buffer.alloc(width * depth * 4);
  for (let i = 0; i < width * depth; i++) {
    const [x, y, z] = light.subarray(i * 3, i * 3 + 3), strength = Math.hypot(x, y, z), share = strength > 0 ? Math.sqrt(Math.min(1, strength)) / strength : 0;
    [x, y, z].forEach((value, k) => { pixels[i * 4 + k] = Math.round((value * share * 0.5 + 0.5) * 255); });
    pixels[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, (ground(west + (i % width + 0.5) / TexelsPerMetre, north - (Math.floor(i / width) + 0.5) / TexelsPerMetre) - LowestGround) / GroundRange)) * 255);
  }

  const header = Buffer.alloc(24);
  [width, depth].forEach((value, i) => header.writeInt32LE(value, i * 4));
  [west, -north, east - west, north - south].forEach((value, i) => header.writeFloatLE(value, 8 + i * 4));
  return Buffer.concat([header, pixels]);
}

/** Whether a wall of the house stands between the lamp and the spot. */
function isBehind({ p, t }, lamp, x, north, y) {
  const ax = lamp.x, ay = lamp.north, bx = x - ax, by = north - ay;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ex = p[i] - p[j], ey = p[i + 1] - p[j + 1], cross = bx * ey - by * ex;
    if (Math.abs(cross) < 1e-9) continue;
    const along = ((p[j] - ax) * ey - (p[j + 1] - ay) * ex) / cross, side = ((p[j] - ax) * by - (p[j + 1] - ay) * bx) / cross;
    if (along > 0 && along < 1 && side >= 0 && side <= 1 && lamp.y + (y - lamp.y) * along < t) return true;
  }

  return false;
}

function contains(p, x, y) {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > y !== p[j + 1] > y && x < p[j] + ((p[i] - p[j]) * (y - p[j + 1])) / (p[i + 1] - p[j + 1])) inside = !inside;
  }

  return inside;
}
