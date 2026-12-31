// Vehicles on the roads: who drives where, keeps a distance, waits at narrow places and stops for people. Only numbers here, vehicles.js draws them.
// The routes come from Tools/map/traffic.mjs of the Unity project, where TrafficManager.cs follows the same rules.
// Lengths are metres, "at" is how far the rear axle has come along the route, sideways is positive to the left.
import { angleBetween, clamp } from './motion.js';

/** Usual speed in metres per second, and how quickly it picks up speed. */
const Drivers = {
  motorcycle: { speed: 13, pull: 2 }, scooter: { speed: 11, pull: 1.6 }, auto: { speed: 9.5, pull: 1.1 }, hatchback: { speed: 21, pull: 1.8 }, suv: { speed: 21, pull: 1.7 },
  tractor: { speed: 6.5, pull: 0.8 }, truck: { speed: 14.5, pull: 0.6 }, bus: { speed: 15, pull: 0.7 }
};
const TrolleyShare = 0.6; // of the tractors
const LoadShare = 0.55; // of the trolleys
const FastLane = 1.25; // times the usual speed
const LaneWidth = 3.6;
const RoomEvery = 4; // metres for which there is one number in "room"
const HighwayLimit = 15; // where one drives faster than this there is a second lane
const OvertakingRoom = 260; // metres; nobody begins to overtake closer than this to the end of the highway or to the own stop

// A comfortable driver.
const Braking = 1.5;
const HardestBraking = 8;
const TimeGap = 1.1;
const StandingGap = 1.4;
const SidewaysPull = 2; // metres per second squared in a bend
const SidewaysShare = 0.2; // metres that one can move over for each metre driven
const ThinkEvery = 0.12; // seconds
const ThinkFarAway = 0.24; // for those further from the player than this:
const FarAway = 350;
const Neighbours = 76; // metres
const Farthest = 60; // nobody looks further ahead than this

const Margin = 0.22; // between two vehicles that pass each other
const PersonMargin = 0.5;
const Patience = 6; // seconds until a driver squeezes past another vehicle
const HornAfter = 1.3;
const HornAgain = [5, 9];
const GiveUpAfter = 50; // seconds; then a vehicle that hangs somewhere vanishes when nobody is near
const NearPlayer = 90;

/** The line of one route with a sample every metre. */
class Route {
  constructor({ points, limits, room, waits, ...rest }, solids) {
    Object.assign(this, rest, { solids });
    const xs = [], zs = [], speeds = [];
    // x is east and z is south here, the map counts metres east and north.
    const corner = i => [points[2 * i], -points[2 * i + 1]];
    let travelled = 0;
    for (let i = 1; i < limits.length; i++) {
      const [a, b] = [corner(i - 1), corner(i)], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let at = xs.length; at < travelled + length; at++) {
        const share = (at - travelled) / length;
        xs.push(a[0] + (b[0] - a[0]) * share);
        zs.push(a[1] + (b[1] - a[1]) * share);
        speeds.push(limits[i - 1]);
      }
      travelled += length;
    }

    this.x = Float32Array.from(xs);
    this.z = Float32Array.from(zs);
    this.room = room;
    this.length = xs.length - 1;
    this.limits = Float32Array.from(speeds);
    /** Heights of the road in the middle and how much it rises to the left, filled in where somebody drives. */
    this.y = new Float32Array(xs.length).fill(NaN);
    this.tilt = new Float32Array(xs.length);
    this.speeds = this.slowInBends(rest.isFast ? FastLane : 1);
    this.waits = waits;
  }

  /** Slower in bends, and braking in time before them. */
  slowInBends(hurry) {
    const speeds = this.limits.map(limit => limit * hurry), arm = 4;
    for (let i = arm; i <= this.length - arm; i++) {
      const ax = this.x[i] - this.x[i - arm], az = this.z[i] - this.z[i - arm], bx = this.x[i + arm] - this.x[i], bz = this.z[i + arm] - this.z[i];
      const turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      if (turn > 0.01) speeds[i] = Math.min(speeds[i], Math.sqrt((SidewaysPull * arm) / turn));
    }
    for (let i = this.length - 1; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * Braking));
    return speeds;
  }

  isHighway(at) {
    return this.limits[clamp(Math.round(at), 0, this.length)] > HighwayLimit;
  }

  /** How far one can move over to the left there. */
  roomAt(at) {
    return this.room[clamp(Math.floor(at / RoomEvery), 0, this.room.length - 1)];
  }

  valueAt(list, at) {
    const i = clamp(Math.floor(at), 0, this.length - 1), share = clamp(at - i, 0, 1);
    return list[i] + (list[i + 1] - list[i]) * share;
  }

  /** Writes x, z and the direction (dx, dz) to `out`. Beyond both ends the line goes straight on. */
  place(at, sideways, out) {
    const i = clamp(Math.floor(at), 0, this.length - 1), dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i], length = Math.sqrt(dx * dx + dz * dz) || 1, share = at - i;
    out.dx = dx / length;
    out.dz = dz / length;
    // Left of the direction, with z pointing south.
    out.x = this.x[i] + dx * share + out.dz * sideways;
    out.z = this.z[i] + dz * share - out.dx * sideways;
    return out;
  }

  /** Height of the road, and to `out.tilt` how much it rises to the left for each metre. */
  height(at, out) {
    const i = clamp(Math.floor(at), 0, this.length - 1), share = clamp(at - i, 0, 1);
    this.measure(i);
    this.measure(i + 1);
    out.tilt = this.tilt[i] + (this.tilt[i + 1] - this.tilt[i]) * share;
    return this.y[i] + (this.y[i + 1] - this.y[i]) * share;
  }

  measure(i) {
    if (!Number.isNaN(this.y[i])) return;
    const { x, z, dx, dz } = this.place(i, 0, spot), { solids } = this;
    this.y[i] = solids.surfaceHeight(x, z);
    const left = solids.surfaceHeight(x + dz * 0.7, z - dx * 0.7), right = solids.surfaceHeight(x - dz * 0.7, z + dx * 0.7);
    this.tilt[i] = clamp((left - right) / 1.4, -0.12, 0.12);
  }

  /** Where a point lies beside the part of the line between two distances. Writes `at` and `side` (positive to the left), false if it lies before or behind that part. */
  find(x, z, from, to, out) {
    const first = clamp(Math.floor(from), 0, this.length), last = clamp(Math.ceil(to), 0, this.length);
    let best = Infinity, nearest = first;
    for (let i = first; i <= last; i += 4) {
      const away = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (away < best) [best, nearest] = [away, i];
    }
    for (let i = Math.max(first, nearest - 3); i <= Math.min(last, nearest + 3); i++) {
      const away = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (away < best) [best, nearest] = [away, i];
    }

    const { x: px, z: pz, dx, dz } = this.place(nearest, 0, spot), ahead = (x - px) * dx + (z - pz) * dz;
    out.at = nearest + ahead;
    out.side = (x - px) * dz - (z - pz) * dx;
    return !(nearest === first && ahead < -0.7) && !(nearest === last && ahead > 0.7);
  }
}

const spot = { x: 0, z: 0, dx: 0, dz: 0, at: 0, side: 0, tilt: 0 };
const found = { at: 0, side: 0 };
const nearest = { gap: Infinity, speed: 0, byPerson: false, isPersonNear: false };
const rearAxle = { x: 0, z: 0, dx: 0, dz: 0, tilt: 0 };
const frontAxle = { x: 0, z: 0, dx: 0, dz: 0, tilt: 0 };

let lastId = 0;

/** One vehicle under way. `shape`: width, and the distances of front, back and front axle from the rear axle, and for a tractor its hitch. */
class Vehicle {
  id = lastId++;
  speed = 0;
  /** Sideways from the line, where it is and where it wants to be. */
  sideways = 0;
  aim = 0;
  drift = 0;
  acceleration = 0;
  thinkIn = 0;
  standing = 0;
  hornIn = 0;
  blocked = 0;
  nextWait = 0;
  /** Narrow places it is in: [{ zone, to }]. */
  zones = [];
  joined = -1;
  halted = false;
  haltFor = 0;
  rolled = 0;
  steering = 0;
  lean = 0;
  nod = 0;
  /** Middle of the vehicle on the road, compass direction, and slopes. */
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  pitch = 0;
  roll = 0;

  /** @param kind how it is driven, and which "model" is drawn */
  constructor(kind, { model, shape }, route, at, random, trolley) {
    Object.assign(this, { kind, model, shape, route, at, driver: Drivers[kind] });
    this.hurry = 0.84 + random() * 0.16;
    this.colour = Math.floor(random() * 1000);
    if (trolley) this.trolley = { ...trolley, isLoaded: random() < LoadShare, colour: Math.floor(random() * 1000), x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, rolled: 0, circles: [] };
    this.thinkIn = random() * ThinkEvery;
    this.circles = [];
    this.pose(0);
  }

  get front() {
    return this.at + this.shape.front;
  }

  get rear() {
    return this.trolley ? this.trolleyAxle - this.trolley.shape.back : this.at - this.shape.back;
  }

  /** The axle of the trolley along the route. */
  get trolleyAxle() {
    return this.at - this.shape.hitch - this.trolley.shape.pull;
  }

  get length() {
    return this.front - this.rear;
  }

  get halfWidth() {
    return Math.max(this.shape.width, this.trolley ? this.trolley.shape.width : 0) / 2;
  }

  move(seconds) {
    const before = this.speed;
    this.speed = Math.max(0, this.speed + this.acceleration * seconds);
    const travelled = ((before + this.speed) / 2) * seconds;
    this.at += travelled;
    this.rolled += travelled;
    this.standing = this.speed < 0.15 ? this.standing + seconds : 0;

    // Moves over sideways only while it drives.
    const wanted = clamp((this.aim - this.sideways) * 0.9, -1, 1) * Math.min(1.5, this.speed * SidewaysShare);
    this.drift += clamp(wanted - this.drift, -2.5 * seconds, 2.5 * seconds);
    if (this.speed < 0.1) this.drift = 0;
    this.sideways += this.drift * seconds;
    this.nod += (clamp(this.acceleration, -4, 2) * 0.011 - this.nod) * Math.min(1, seconds * 5);
    this.pose(seconds);
  }

  /** Both axles follow the line, so the body turns as a real one does. */
  pose(seconds) {
    const { route, shape, at } = this, slant = clamp(this.drift / Math.max(1.2, this.speed), -0.3, 0.3);
    route.place(at, this.sideways, rearAxle);
    route.place(at + shape.axles, this.sideways + slant * shape.axles, frontAxle);
    const low = route.height(at, rearAxle), high = route.height(at + shape.axles, frontAxle), dx = frontAxle.x - rearAxle.x, dz = frontAxle.z - rearAxle.z, length = Math.sqrt(dx * dx + dz * dz) || 1;
    const heading = Math.atan2(dx, -dz), turned = angleBetween(this.heading, heading);
    this.heading = heading;
    this.x = rearAxle.x + (dx / length) * shape.middle;
    this.z = rearAxle.z + (dz / length) * shape.middle;
    this.y = low + ((high - low) * shape.middle) / shape.axles + this.sideways * rearAxle.tilt;
    this.pitch = Math.atan2(high - low, shape.axles) + this.nod;
    this.roll = Math.atan((rearAxle.tilt + frontAxle.tilt) / 2);
    this.steering = clamp(angleBetween(heading, Math.atan2(frontAxle.dx, -frontAxle.dz)) * 1.6 + slant, -0.6, 0.6);
    // Two-wheelers lean into the bend.
    const leaning = shape.width < 1 && seconds ? clamp(Math.atan((this.speed * turned) / seconds / 9.81), -0.5, 0.5) : 0;
    this.lean += (leaning - this.lean) * Math.min(1, seconds * 4);
    circlesOf(this, shape, this.circles);

    const { trolley } = this;
    if (!trolley) return;
    const pull = trolley.shape.pull, axle = this.trolleyAxle, hitchX = rearAxle.x - (dx / length) * shape.hitch, hitchZ = rearAxle.z - (dz / length) * shape.hitch;
    route.place(axle, this.sideways, frontAxle);
    const ground = route.height(axle, frontAxle), tx = hitchX - frontAxle.x, tz = hitchZ - frontAxle.z, far = Math.hypot(tx, tz) || 1;
    trolley.heading = Math.atan2(tx, -tz);
    // Drawn from the hitch, so that no gap opens in a bend.
    trolley.x = hitchX - (tx / far) * (pull - trolley.shape.middle);
    trolley.z = hitchZ - (tz / far) * (pull - trolley.shape.middle);
    trolley.pitch = Math.atan2(low - ground, pull + shape.hitch);
    trolley.y = ground + Math.tan(trolley.pitch) * trolley.shape.middle + this.sideways * frontAxle.tilt;
    trolley.roll = Math.atan(frontAxle.tilt);
    circlesOf(trolley, trolley.shape, trolley.circles);
  }
}

/** The outline of a vehicle as a row of circles: x, z, x, z ... from back to front. */
function circlesOf({ x, z, heading }, { width, back, front, middle }, circles) {
  const length = back + front, count = Math.max(2, Math.ceil(length / width)), sin = Math.sin(heading), cos = -Math.cos(heading);
  for (let i = 0; i < count; i++) {
    const along = -back - middle + width / 2 + ((length - width) * i) / (count - 1);
    circles[i * 2] = x + sin * along;
    circles[i * 2 + 1] = z + cos * along;
  }
}

export class Traffic {
  vehicles = [];
  /** People and animals on the road: [{ x, z, radius }]. The first one is the player. */
  walkers = [{ x: Infinity, z: Infinity, radius: 0.35 }];
  /** The vehicles around the one that is thinking. */
  near = [];
  /** Called with a vehicle that sounds its horn. */
  onHorn = () => {};
  /** How often a driver had to squeeze past or gave up, for the test. */
  troubles = { squeezed: 0, gaveUp: 0 };

  /**
   * @param plan   routes, narrows, joins and parked vehicles of the map
   * @param shapes for each kind of vehicle its models: [{ model, share, shape: { width, front, back, axles, middle, and for the tractor hitch } }]
   */
  constructor(plan, shapes, solids, random = Math.random) {
    Object.assign(this, { plan, shapes, random });
    this.routes = plan.routes.map(route => new Route(route, solids));
    // For each narrow place a set of "route route" that must not be in it together.
    this.conflicts = plan.narrows.map(({ conflicts }) => {
      const pairs = new Set();
      for (let i = 0; i < conflicts.length; i += 2) pairs.add(conflicts[i] * 1000 + conflicts[i + 1]).add(conflicts[i + 1] * 1000 + conflicts[i]);
      return pairs;
    });
    this.routes.forEach((route, i) => {
      route.index = i;
      // Who has to give way waits before a narrow place, not in it.
      route.joins = plan.joins.filter(join => join.route === i).map(join => {
        const inside = route.waits.find(({ from, to }) => join.stop > from && join.stop < to);
        return { ...join, stop: inside ? inside.from - 0.4 : join.stop, meets: join.stop };
      });
      // Behind each narrow place there is room up to the next place where one may have to wait.
      route.roomUntil = route.waits.map(({ to }, k) => Math.min(route.waits[k + 1]?.from ?? Infinity, ...route.joins.map(({ stop }) => (stop > to ? stop : Infinity))));
      route.spawnIn = random() * route.every;
    });
    this.fill();
  }

  /** Vehicles that are already under way at the start. */
  fill() {
    for (const route of this.routes) {
      for (let at = route.length - 30 - this.random() * 60; at > 20; at -= route.speeds[Math.floor(at)] * 0.85 * route.every * (0.6 + this.random() * 0.8)) {
        const vehicle = this.create(route, at);
        if (route.waits.some(({ from, to }) => vehicle.front > from - 6 && vehicle.rear < to + 1) || (route.halt > 0 && Math.abs(route.halt - at) < 25) || this.isTaken(vehicle, 5)) continue;
        vehicle.nextWait = route.waits.filter(({ to }) => to < vehicle.rear).length;
        vehicle.halted = vehicle.at > route.halt;
        vehicle.speed = Math.min(route.speeds[Math.floor(at)], vehicle.driver.speed) * vehicle.hurry;
        this.vehicles.push(vehicle);
      }
    }
  }

  create(route, at) {
    const { kind } = pickOne(route.kinds.map((kind, i) => ({ kind, share: route.shares[i] })), this.random());
    return new Vehicle(kind, pickOne(this.shapes[kind], this.random()), route, at, this.random, kind === 'tractor' && this.random() < TrolleyShare ? this.shapes.trolley[0] : null);
  }

  /** Whether anybody is closer to a vehicle than so many metres. */
  isTaken(vehicle, room) {
    const mine = [...vehicle.circles, ...(vehicle.trolley ? vehicle.trolley.circles : [])];
    return this.vehicles.some(other => {
      if (other === vehicle || Math.hypot(other.x - vehicle.x, other.z - vehicle.z) > room + 25) return false;
      const theirs = [...other.circles, ...(other.trolley ? other.trolley.circles : [])], reach = room + vehicle.halfWidth + other.halfWidth;
      for (let i = 0; i < mine.length; i += 2) for (let k = 0; k < theirs.length; k += 2) if (Math.hypot(mine[i] - theirs[k], mine[i + 1] - theirs[k + 1]) < reach) return true;
      return false;
    });
  }

  /** @param night 0 by day, 1 at night, when fewer people are on the road */
  update(seconds, player, night = 0) {
    Object.assign(this.walkers[0], { x: player.x, z: player.z });
    for (const route of this.routes) this.spawn(route, seconds, player, night);
    for (const vehicle of this.vehicles) {
      vehicle.thinkIn -= seconds;
      if (vehicle.thinkIn <= 0) {
        this.think(vehicle);
        vehicle.thinkIn += Math.max(distanceBetween(vehicle, player) > FarAway ? ThinkFarAway : ThinkEvery, seconds);
      }
      if (vehicle.haltFor > 0) vehicle.haltFor -= seconds;
      vehicle.hornIn -= seconds;
      vehicle.move(seconds);
    }

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const vehicle = this.vehicles[i], hangs = vehicle.standing > GiveUpAfter && vehicle.haltFor <= 0 && !vehicle.byPerson && distanceBetween(vehicle, player) > NearPlayer;
      if (hangs) this.troubles.gaveUp++;
      if (hangs || vehicle.rear > vehicle.route.length) this.vehicles.splice(i, 1);
    }
  }

  spawn(route, seconds, player, night) {
    route.spawnIn -= seconds;
    if (route.spawnIn > 0) return;
    // Nobody sees where they come from.
    const isSeen = Math.hypot(route.x[0] - player.x, route.z[0] - player.z) < 130, vehicle = this.create(route, 0);
    if (isSeen || this.isTaken(vehicle, 9)) {
      route.spawnIn = 2;
      return;
    }
    vehicle.speed = Math.min(route.speeds[0], vehicle.driver.speed) * vehicle.hurry;
    this.vehicles.push(vehicle);
    route.spawnIn = route.every * (0.55 + this.random() * 0.9) * (1 + 1.4 * night);
  }

  /** Decides how hard to push the pedals and where on the road to drive. */
  think(vehicle) {
    const { near } = this;
    near.length = 0;
    for (const other of this.vehicles) if (other !== vehicle && distanceBetween(other, vehicle) < Neighbours) near.push(other);

    const { route, driver, speed, front } = vehicle, look = clamp(6 + speed * 1.6 + (speed * speed) / (2 * Braking), 9, Farthest);
    let wanted = Math.min(route.valueAt(route.speeds, front), driver.speed * vehicle.hurry, route.valueAt(route.speeds, vehicle.at + vehicle.shape.axles) * vehicle.hurry);
    let gap = Infinity, slowest = 0;
    const stopAt = metres => {
      if (metres - front < gap) [gap, slowest] = [metres - front + StandingGap, 0];
    };

    this.waitAtNarrows(vehicle, look, stopAt);
    this.giveWay(vehicle, look, stopAt);
    this.halt(vehicle, stopAt);
    this.passOthers(vehicle, look);

    const ahead = this.lookAhead(vehicle, look);
    if (ahead.gap < gap) [gap, slowest] = [ahead.gap, ahead.speed];
    if (ahead.isPersonNear) wanted = Math.min(wanted, route.isHighway(vehicle.at) ? 10 : 3.6);
    vehicle.byPerson = ahead.byPerson && ahead.gap < 4;
    vehicle.blocked = vehicle.byPerson && speed < 1.2 ? vehicle.blocked + ThinkEvery : 0;
    if (vehicle.blocked > HornAfter && vehicle.hornIn <= 0) {
      vehicle.hornIn = HornAgain[0] + this.random() * (HornAgain[1] - HornAgain[0]);
      this.onHorn(vehicle);
    }

    // The Intelligent Driver Model (Treiber, Hennecke and Helbing).
    const closing = speed - slowest, distance = StandingGap + Math.max(0, speed * TimeGap + (speed * closing) / (2 * Math.sqrt(driver.pull * Braking)));
    let push = driver.pull * (1 - (speed / Math.max(0.3, wanted)) ** 4);
    if (gap < Infinity) push = Math.min(push, driver.pull * (1 - (distance / Math.max(0.05, gap)) ** 2));
    if (speed > wanted) push = Math.max(push, -2.5);
    if (gap < Infinity) {
      // What it takes to stop in time after all.
      const needed = closing > 0 ? (closing * closing) / (2 * Math.max(0.1, gap - 0.4)) : 0;
      push = needed > 2.2 ? Math.min(push, -needed) : push;
      if (gap < 0.35) push = -HardestBraking;
    }
    vehicle.acceleration = clamp(push, -HardestBraking, driver.pull);
  }

  /** Vehicles that come towards each other are never in the same narrow place, and nobody enters one without room to leave it. */
  waitAtNarrows(vehicle, look, stopAt) {
    const { route, zones } = vehicle, wait = route.waits[vehicle.nextWait];
    for (let i = zones.length - 1; i >= 0; i--) if (vehicle.rear > zones[i].to) zones.splice(i, 1);
    if (!wait || vehicle.front + look < wait.from) return;
    if (this.mayEnter(vehicle, wait)) {
      zones.push(wait);
      vehicle.nextWait++;
    } else {
      stopAt(wait.from - 0.3);
      // Makes room for whoever comes out.
      vehicle.isWaiting = true;
    }
  }

  mayEnter(vehicle, { zone, to }) {
    const { route } = vehicle, conflicts = this.conflicts[zone];
    let room = route.roomUntil[vehicle.nextWait] - to - vehicle.length - 1.6;
    for (const other of this.vehicles) {
      if (other === vehicle) continue;
      const isAgainst = conflicts.has(route.index * 1000 + other.route.index);
      if (other.zones.some(held => held.zone === zone)) {
        if (isAgainst) return false;
      } else if (isAgainst) continue;

      // The same way, in it or right behind it: needs room there too.
      const passed = other.route.waits.findIndex(held => held.zone === zone);
      if (passed >= 0 && other.nextWait === passed + 1 && other.rear < other.route.roomUntil[passed]) room -= other.length + 1.6;
    }
    return room >= 0;
  }

  /** Vehicles on the bigger road go first. */
  giveWay(vehicle, look, stopAt) {
    for (const { stop, meets, other, at } of vehicle.route.joins) {
      if (vehicle.front > meets + 0.6 || vehicle.front + look < stop) continue;
      const route = this.routes[other], mustWait = this.vehicles.some(them => them.route === route && them.rear < at + 3 && them.front > at - Math.max(12, them.speed * 4.5));
      if (mustWait) stopAt(vehicle.front > stop + 0.4 ? meets : stop);
    }
  }

  halt(vehicle, stopAt) {
    const { route } = vehicle;
    if (vehicle.halted || !(route.halt > 0)) return;
    if (route.halt - vehicle.front < 60) stopAt(route.halt);
    if (vehicle.haltFor > 0 && vehicle.haltFor <= ThinkEvery * 2) vehicle.halted = true;
    else if (vehicle.haltFor <= 0 && vehicle.speed < 0.1 && Math.abs(route.halt - vehicle.front) < 2.5) vehicle.haltFor = route.haltSeconds;
  }

  /** Moves over for those who come towards it, and overtakes on the highway. */
  passOthers(vehicle, look) {
    const { route, at, front, speed } = vehicle, room = Math.min(route.roomAt(front + speed * 0.7), route.roomAt(front), route.roomAt(at), route.roomAt(vehicle.rear));
    if (route.halt > 0 && !vehicle.halted && route.halt - front < 45 && vehicle.aim > -1) {
      vehicle.aim = Math.max(0, room);
      return;
    }

    const isHighway = route.isHighway(at) && route.isHighway(at + 40) && !route.isFast;
    let aim = 0, isMeeting = vehicle.isWaiting === true, isSlowAhead = false;
    vehicle.isWaiting = false;
    for (const other of this.near) {
      const isSameWay = Math.cos(other.heading - vehicle.heading) > 0;
      if (!isSameWay && other.route.index !== route.index && distanceBetween(other, vehicle) < 32 && !route.isHighway(at)) isMeeting = true;
      if (isHighway && isSameWay && route.find(other.x, other.z, at - 5, front + 60, found) && Math.abs(found.side) < 1.6 && other.speed < vehicle.driver.speed * vehicle.hurry - 1.5) {
        const gap = found.at - other.shape.middle - (other.at - other.rear) - front;
        // Who stands right behind it cannot get out any more.
        if (gap < 14 + speed * 2.2 && (vehicle.aim < -1 ? found.at + other.shape.front > at : gap > 7)) isSlowAhead = true;
      }
    }

    if (isMeeting) aim = room;
    if (isHighway) {
      const isOut = vehicle.aim < -1;
      if (isSlowAhead || isOut) {
        // Out into the fast lane if it is free, and back again as soon as there is room.
        const isFree = (side, behind, before) => !this.near.some(other => {
          const back = behind + Math.max(0, other.speed - speed) * 3.5, circles = other.trolley ? [...other.circles, ...other.trolley.circles] : other.circles;
          for (let i = 0; i < circles.length; i += 2) if (route.find(circles[i], circles[i + 1], vehicle.rear - back, front + before, found) && Math.abs(found.side - side) < 1.7) return true;
          return false;
        });
        if (isOut) aim = !isSlowAhead && isFree(0, 5, 8) ? 0 : -LaneWidth;
        else if (route.isHighway(at + OvertakingRoom) && !(route.halt > 0 && !vehicle.halted && route.halt - front < OvertakingRoom) && isFree(-LaneWidth, 9, 14)) aim = -LaneWidth;
      }
    }
    vehicle.aim = aim;
  }

  /** The nearest thing on the way: how far, how fast it moves along, and whether it is a person. */
  lookAhead(vehicle, look) {
    const { route, front, halfWidth, sideways } = vehicle, moving = vehicle.aim - sideways;
    nearest.gap = Infinity;
    nearest.speed = 0;
    nearest.byPerson = nearest.isPersonNear = false;
    // Where it will be sideways after so many metres.
    const sideAt = metres => sideways + clamp(moving, -SidewaysShare * metres, SidewaysShare * metres);
    // After a while of standing in front of each other somebody has to squeeze past.
    const margin = vehicle.standing > Patience ? Margin - Math.min(0.7, (vehicle.standing - Patience) * 0.12) : Margin;
    let squeezes = false;
    for (const other of this.near) {
      if (distanceBetween(other, vehicle) > look + 16) continue;
      const along = Math.max(0, other.speed * Math.cos(other.heading - vehicle.heading));
      for (let part = other; part; part = part === other ? other.trolley : null) {
        const radius = part.shape.width / 2, { circles } = part;
        for (let i = 0; i < circles.length; i += 2) {
          if (!route.find(circles[i], circles[i + 1], front - radius, front + look, found)) continue;
          const gap = found.at - radius - front, away = Math.abs(found.side - (gap > 0 ? sideAt(gap + 1) : sideways)) - halfWidth - radius;
          if (away > margin) continue;
          if (margin < Margin) squeezes = true;
          // Side by side already: whoever is further ahead goes on.
          if (gap >= nearest.gap || (gap < -0.3 && other.id > vehicle.id)) continue;
          nearest.gap = Math.max(0, gap);
          nearest.speed = along;
        }
      }
    }
    if (squeezes && vehicle.standing > 0 && vehicle.standing - Patience < ThinkEvery) this.troubles.squeezed++;

    for (const { x, z, radius } of this.walkers) {
      if (Math.abs(x - vehicle.x) > look + 8 || Math.abs(z - vehicle.z) > look + 8 || !route.find(x, z, front - 0.4, front + look, found)) continue;
      const gap = found.at - radius - front - 0.8, beside = Math.abs(found.side - sideAt(Math.max(0, gap))) - halfWidth - radius;
      if (beside < 1) nearest.isPersonNear = true;
      if (beside >= PersonMargin || gap >= nearest.gap) continue;
      nearest.gap = Math.max(0, gap);
      nearest.speed = 0;
      nearest.byPerson = true;
    }
    return nearest;
  }
}

/** One of several things with a "share". `dice` is a number from 0 to 1. */
export function pickOne(choices, dice) {
  let left = dice * choices.reduce((sum, { share }) => sum + share, 0);
  return choices.find(({ share }) => (left -= share) <= 0) ?? choices[choices.length - 1];
}

/** For anything with x and z. Much quicker than Math.hypot. */
function distanceBetween(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}
