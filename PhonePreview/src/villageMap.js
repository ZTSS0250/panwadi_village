// The village map behind the pause menu, on a satellite picture or as a plan: shows where the player stands, and a tap picks a place to go to.
import { onTap } from './input.js';
import { clamp } from './motion.js';
import { positionText } from './place.js';

// Page pixels per metre.
const Farthest = 0.3;
const Closest = 14;
// A finger that moves further than this many page pixels drags the plan, otherwise it taps.
const TapReach = 9;
// Taps lead to the nearest road or lane within this many metres.
const RoadReach = 15;
// Metres from the edge of the map to where the player can stand, see player.js.
const EdgeRoom = 9;
// A little more than the player in player.js.
const BodyRadius = 0.36;
const BodyHeight = 1.8;
const StepHeight = 0.35;
const Land = '#dde3cc';
// Areas of the plan. On the satellite picture they can be seen anyway.
const Areas = { crop: '#cbdca4', grass: '#d8dcb0', trees: '#a9c78f', bare: '#e8dcc0', pond: '#8db4c4' };
// From bottom to top. Edges are drawn below all fillings, so crossings stay open.
const Lines = {
  river: { fill: '#6fa3bb' },
  stream: { fill: '#8fb3c2', dash: [7, 5] },
  railway: { fill: '#4b515b', dash: [6, 4] },
  lane: { fill: '#fffdf6', edge: '#a99f8b' },
  road: { fill: '#fffdf6', edge: '#7d7461' },
  highway: { fill: '#f3c35c', edge: '#8d6a1c' }
};

const element = id => document.getElementById(id);

export class VillageMap {
  zoom = 1;
  centre = { x: 0, z: 0 };
  fingers = new Map();
  tap = null;
  chosen = null;
  hasBeenOpen = false;
  onPicture = true;

  /**
   * @param plan    roads, railway, river, fields and pond: [{ kind, name, width, points }], points are metres east and north
   * @param houses  outlines, also as metres east and north
   * @param picture satellite picture of the whole map
   * @param travel  called with { x, z, heading } when the player wants to go somewhere
   */
  constructor(place, plan, houses, picture, solids, travel) {
    this.place = place;
    this.picture = picture;
    this.solids = solids;
    this.canvas = element('plan');
    this.pen = this.canvas.getContext('2d');
    this.lines = plan.filter(({ kind }) => Lines[kind]).map(line => ({ ...line, points: toPoints(line.points) }));
    this.areas = Object.entries(Areas).map(([use, fill]) => {
      const path = new Path2D();
      for (const { kind, name, points } of plan) if (use === (kind === 'field' ? name : kind)) addLine(path, toPoints(points), true);
      return { fill, path };
    });
    this.ways = this.lines.filter(({ kind }) => kind === 'lane' || kind === 'road' || kind === 'highway');
    this.houses = new Path2D();
    for (const outline of houses) addLine(this.houses, toPoints(outline), true);
    this.strokes = Object.keys(Lines).map(kind => ({ ...Lines[kind], widths: groupByWidth(this.lines.filter(line => line.kind === kind)) }));

    this.canvas.addEventListener('pointerdown', event => this.fingerDown(event));
    this.canvas.addEventListener('pointermove', event => this.fingerMove(event));
    this.canvas.addEventListener('pointerup', event => this.fingerUp(event, true));
    this.canvas.addEventListener('pointercancel', event => this.fingerUp(event, false));
    window.addEventListener('resize', () => this.draw());
    onTap('go-here', () => travel(this.chosen));
    onTap('map-style', () => {
      this.onPicture = !this.onPicture;
      element('map-style').textContent = this.onPicture ? 'Plan' : 'Satellite';
      this.draw();
    });
  }

  open({ position, heading }) {
    this.player = { x: position.x, z: position.z, heading };
    this.fingers.clear();
    this.choose(null);
    if (!this.hasBeenOpen) this.showVillage();
    else if (!this.isInView(this.toPage(this.player))) this.centre = { x: position.x, z: position.z };
    this.hasBeenOpen = true;
    this.draw();
  }

  /** Lanes are only known inside the village, so together they frame it. */
  showVillage() {
    // Without flatMap, which phones with a very old WebView do not know.
    const points = [].concat(...this.lines.filter(({ kind }) => kind === 'lane').map(({ points }) => points));
    const xs = points.map(({ x }) => x), zs = points.map(({ z }) => z);
    const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...zs), south = Math.max(...zs);
    this.centre = { x: (west + east) / 2, z: (north + south) / 2 };
    this.zoom = clamp(Math.min(this.canvas.clientWidth / (east - west), this.canvas.clientHeight / (south - north)) * 0.95, Farthest, Closest);
  }

  // ---------------------------------------------------------------- fingers

  fingerDown(event) {
    this.canvas.setPointerCapture(event.pointerId);
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.tap = this.fingers.size === 1 ? { x: event.clientX, y: event.clientY } : null;
  }

  /** One finger drags; two drag and zoom at once. */
  fingerMove(event) {
    if (!this.fingers.has(event.pointerId)) return;

    const before = gripOf(this.fingers);
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = gripOf(this.fingers), under = this.toPlace(before);
    if (this.tap && Math.hypot(event.clientX - this.tap.x, event.clientY - this.tap.y) > TapReach) this.tap = null;
    if (before.spread) this.zoom = clamp((this.zoom * after.spread) / before.spread, Farthest, Closest);
    // What was between the fingers stays between them.
    const now = this.toPlace(after), { west, east, south, north } = this.place;
    this.centre = { x: clamp(this.centre.x + under.x - now.x, west, east), z: clamp(this.centre.z + under.z - now.z, -north, -south) };
    this.draw();
  }

  fingerUp(event, lifted) {
    if (!this.fingers.delete(event.pointerId) || !this.tap) return;
    const spot = this.tap;
    this.tap = null;
    if (!lifted) return;
    this.choose(this.standNear(this.toPlace(spot)));
    this.draw();
  }

  choose(spot) {
    this.chosen = spot;
    element('go-here').disabled = !spot;
    element('chosen').textContent = spot ? positionText(this.place, spot) : 'Drag to move, pinch to zoom, tap a place to go there';
  }

  // ---------------------------------------------------------------- places

  toPage({ x, z }) {
    return { x: (x - this.centre.x) * this.zoom + this.canvas.clientWidth / 2, y: (z - this.centre.z) * this.zoom + this.canvas.clientHeight / 2 };
  }

  toPlace({ x, y }) {
    return { x: (x - this.canvas.clientWidth / 2) / this.zoom + this.centre.x, z: (y - this.canvas.clientHeight / 2) / this.zoom + this.centre.z };
  }

  isInView({ x, y }, margin = 30) {
    return x > margin && y > margin && x < this.canvas.clientWidth - margin && y < this.canvas.clientHeight - margin;
  }

  /** A free spot to stand near a place: on the nearest road, looking along its longer part, or in the open, looking towards the road. */
  standNear(tapped) {
    const { west, east, south, north } = this.place;
    const spot = { x: clamp(tapped.x, west + EdgeRoom, east - EdgeRoom), z: clamp(tapped.z, EdgeRoom - north, -south - EdgeRoom) };
    const roads = this.ways.map(way => nearestOn(way, spot)).sort((a, b) => a.distance - b.distance);
    const free = { ...spot, heading: Math.atan2(roads[0].x - spot.x, spot.z - roads[0].z) };
    return roads.find(road => road.distance < RoadReach && this.makeRoom(road)) || (this.makeRoom(free) ? free : roads.find(road => this.makeRoom(road)));
  }

  /** Moves the spot out of everything that is in the way. The ground can be lower or higher there, so it looks again until the spot stays. */
  makeRoom(spot) {
    for (let round = 0; round < 5; round++) {
      const { x, z } = spot, ground = this.solids.standingHeight(x, z);
      if (!this.solids.pushOut(spot, BodyRadius, ground + StepHeight, ground + BodyHeight)) return false;
      if (Math.hypot(spot.x - x, spot.z - z) < 0.01) return true;
    }

    return false;
  }

  // ---------------------------------------------------------------- drawing

  draw() {
    const { pen, canvas, zoom } = this, { clientWidth: width, clientHeight: height } = canvas;
    if (!width) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }

    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.fillStyle = Land;
    pen.fillRect(0, 0, width, height);
    const corner = this.toPage({ x: 0, z: 0 });
    pen.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * corner.x, ratio * corner.y);
    pen.lineJoin = 'round';
    this.drawLand();
    if (this.onPicture) pen.globalAlpha = 0.75;
    for (const { edge, widths } of this.strokes) {
      if (!edge) continue;
      pen.strokeStyle = edge;
      for (const [metres, path] of widths) {
        pen.lineWidth = Math.max(metres, 1.4 / zoom) + 1.6 / zoom;
        pen.stroke(path);
      }
    }
    for (const { fill, dash, widths } of this.strokes) {
      pen.strokeStyle = fill;
      pen.setLineDash((dash || []).map(length => length / zoom));
      for (const [metres, path] of widths) {
        pen.lineWidth = Math.max(metres, 1.4 / zoom);
        pen.stroke(path);
      }
    }

    pen.setLineDash([]);
    pen.globalAlpha = 1;
    pen.fillStyle = this.onPicture ? 'rgba(255, 236, 214, .55)' : '#c0967a';
    pen.fill(this.houses);
    pen.lineWidth = 0.7 / zoom;
    pen.strokeStyle = this.onPicture ? '#4a2f20' : '#7c5a45';
    pen.stroke(this.houses);

    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawNames();
    if (this.chosen) this.drawPin(this.toPage(this.chosen));
    this.drawPlayer(this.toPage(this.player), this.player.heading);
  }

  drawLand() {
    const { pen, place: { west, east, south, north } } = this;
    if (this.onPicture) {
      pen.drawImage(this.picture, west, -north, east - west, north - south);
      return;
    }

    pen.lineWidth = 0.6 / this.zoom;
    pen.strokeStyle = 'rgba(120, 130, 90, .6)';
    for (const { fill, path } of this.areas) {
      pen.fillStyle = fill;
      pen.fill(path);
      pen.stroke(path);
    }
  }

  drawNames() {
    const middle = this.centre, names = new Map(), taken = [];
    for (const { x, north } of this.place.landmarks) {
      const at = this.toPage({ x, z: -north });
      this.pen.beginPath();
      this.pen.arc(at.x, at.y, 5, 0, Math.PI * 2);
      this.pen.fillStyle = '#1f4e8c';
      this.pen.fill();
      this.pen.lineWidth = 1.5;
      this.pen.strokeStyle = '#fff';
      this.pen.stroke();
    }
    for (const { x, north } of this.place.temples) this.drawTemple(this.toPage({ x, z: -north }));

    // The most important places come first. Names that would cover another one wait until the player zooms in.
    for (const { label, x, north, verified, accuracy } of this.place.landmarks) {
      const at = this.toPage({ x, z: -north });
      this.write(verified || !accuracy ? label : `${label} (±${accuracy} m)`, { x: at.x, y: at.y - 14 }, 'bold 13px', taken);
    }
    for (const { x, north, verified } of this.place.temples) {
      const at = this.toPage({ x, z: -north });
      this.write(verified ? 'Temple' : 'Temple (place guessed)', { x: at.x, y: at.y + 16 }, 'bold 13px', taken);
    }

    // Each road is named once, at the spot closest to the middle of the view.
    for (const { name, points } of this.lines) {
      if (!name) continue;
      for (const point of points) {
        const away = Math.hypot(point.x - middle.x, point.z - middle.z);
        if (!names.has(name) || away < names.get(name).away) names.set(name, { away, point });
      }
    }

    for (const [name, { point }] of names) this.write(name, this.toPage(point), 'italic 13px', taken);
  }

  write(text, at, font, taken) {
    if (!this.isInView(at, 0)) return;
    const { pen } = this;
    pen.font = `${font} Roboto, Arial, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    const half = pen.measureText(text).width / 2 + 6, x = clamp(at.x, half, Math.max(half, this.canvas.clientWidth - half));
    if (taken.some(other => Math.abs(other.x - x) < other.half + half && Math.abs(other.y - at.y) < 16)) return;
    taken.push({ x, y: at.y, half });
    pen.lineWidth = 4;
    pen.strokeStyle = 'rgba(255, 255, 255, .9)';
    pen.strokeText(text, x, at.y);
    pen.fillStyle = '#232a35';
    pen.fillText(text, x, at.y);
  }

  /** A small tower with a flag. */
  drawTemple({ x, y }) {
    const { pen } = this;
    pen.beginPath();
    pen.moveTo(x - 8, y + 6);
    pen.lineTo(x - 8, y);
    pen.quadraticCurveTo(x - 3, y - 4, x, y - 12);
    pen.quadraticCurveTo(x + 3, y - 4, x + 8, y);
    pen.lineTo(x + 8, y + 6);
    pen.closePath();
    pen.fillStyle = '#d9641c';
    pen.fill();
    pen.lineWidth = 1.5;
    pen.strokeStyle = '#fff';
    pen.stroke();
    pen.beginPath();
    pen.moveTo(x, y - 12);
    pen.lineTo(x, y - 20);
    pen.lineTo(x + 8, y - 17);
    pen.lineTo(x, y - 14);
    pen.fill();
  }

  drawPin({ x, y }) {
    const { pen } = this;
    pen.beginPath();
    pen.arc(x, y - 22, 11, Math.PI * 0.85, Math.PI * 0.15);
    pen.lineTo(x, y);
    pen.closePath();
    pen.fillStyle = '#c4281c';
    pen.fill();
    pen.lineWidth = 2;
    pen.strokeStyle = '#fff';
    pen.stroke();
  }

  drawPlayer({ x, y }, heading) {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(heading);
    pen.beginPath();
    pen.moveTo(0, -14);
    pen.lineTo(10, 11);
    pen.lineTo(0, 5);
    pen.lineTo(-10, 11);
    pen.closePath();
    pen.fillStyle = '#1769d2';
    pen.fill();
    pen.lineWidth = 2.5;
    pen.strokeStyle = '#fff';
    pen.stroke();
    pen.restore();
  }
}

/** [east, north, east, north, ...] to points in the game world, where z points south. */
function toPoints(values) {
  const points = [];
  for (let i = 0; i < values.length; i += 2) points.push({ x: values[i], z: -values[i + 1] });
  return points;
}

/** The spot on a road that is closest to a place, looking along the longer part of the road. */
function nearestOn({ points, width }, { x, z }) {
  let best = { distance: Infinity }, before = 0, whole = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], ex = b.x - a.x, ez = b.z - a.z, length = Math.hypot(ex, ez);
    const share = length ? clamp(((x - a.x) * ex + (z - a.z) * ez) / (length * length), 0, 1) : 0;
    const at = { x: a.x + ex * share, z: a.z + ez * share }, distance = Math.max(0, Math.hypot(at.x - x, at.z - z) - width / 2);
    if (distance < best.distance) {
      best = { ...at, distance, heading: Math.atan2(ex, -ez) };
      before = whole + length * share;
    }

    whole += length;
  }

  if (before > whole / 2) best.heading += Math.PI;
  return best;
}

function addLine(path, points, closed) {
  points.forEach(({ x, z }, i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
  if (closed) path.closePath();
}

function groupByWidth(lines) {
  const widths = new Map();
  for (const { width, points } of lines) {
    if (!widths.has(width)) widths.set(width, new Path2D());
    addLine(widths.get(width), points, false);
  }

  return [...widths];
}

/** The middle of all fingers, and how far they are from it on average. */
function gripOf(fingers) {
  const all = [...fingers.values()], mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
  const x = mean(all.map(finger => finger.x)), y = mean(all.map(finger => finger.y));
  return { x, y, spread: mean(all.map(finger => Math.hypot(finger.x - x, finger.y - y))) };
}
