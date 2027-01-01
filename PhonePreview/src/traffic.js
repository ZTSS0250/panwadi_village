// Vehicles on the roads: who drives where, keeps a distance, waits at narrow places and stops for people. Only numbers here, vehicles.js draws them.
// The routes come from Tools/map/traffic.mjs of the Unity project, where Assets/Scripts/Vehicle/Traffic.cs follows the same rules.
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
const OvertakingRoom = 260; // metres; nobody begins to overtake closer than this to the own exit from the highway or to the own stop
const MissedStop = 40; // metres; who still drives in the fast lane so close to the own stop goes on without stopping
const DropBack = 3; // metres per second slower than those beside it, to get back behind them before the exit or the stop

// A comfortable driver.
const Braking = 1.5;
const HardestBraking = 8;
const TimeGap = 1.1;
const StandingGap = 1.4;
const SlowDown = 4; // seconds that it takes to become as slow as somebody in the other lane
const SidewaysPull = 2; // metres per second squared in a bend
const SidewaysShare = 0.2; // metres that one can move over for each metre driven
const SidewaysSpeed = 1.5; // metres per second, never faster than this
const SidewaysPush = 2.5; // metres per second squared
const ThinkEvery = 0.12; // seconds
const ThinkFarAway = 0.24; // for those further from the player than this:
const FarAway = 350;
const Neighbours = 76; // metres
const Farthest = 60; // nobody looks further ahead than this

const Margin = 0.22; // between two vehicles that pass each other
const PersonMargin = 0.5;
const Patience = 6; // seconds until a driver squeezes past another vehicle
const Creeping = 1.2; // metres per second, while it squeezes past
const FreeAgain = 2; // metres per second; who drives as fast as this has come out of the crowd
const HornAfter = 1.3;
const HornAgain = [5, 9];
const GiveUpAfter = 50; // seconds; then a vehicle that hangs somewhere vanishes when nobody is near
const NearPlayer = 200; // metres
const MostVehicles = 90; // when somebody blocks the road for a long time
const SameLevel = 2.5; // metres; whoever stands so far below a bridge is not on the road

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
    /** Where it leaves the highway for a smaller road. */
    this.exit = this.limits.findIndex((limit, i) => limit <= HighwayLimit && this.limits[i - 1] > HighwayLimit);
    if (this.exit < 0) this.exit = Infinity;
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

  /** How far one can move over to the left everywhere between two places. A look at the ends alone would miss a tree in between. */
  roomBetween(from, to) {
    const cell = at => clamp(Math.floor(at / RoomEvery), 0, this.room.length - 1);
    let least = Infinity;
    for (let i = cell(from); i <= cell(to); i++) least = Math.min(least, this.room[i]);
    return least;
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
    // Beyond both ends of the line it goes straight on.
    return out.at > from - 1 && out.at < to + 1;
  }
}

const spot = { x: 0, z: 0, dx: 0, dz: 0, at: 0, side: 0, tilt: 0 };
const found = { at: 0, side: 0 };
const nearest = { gap: Infinity, speed: 0, byPerson: false, isPersonNear: false, isTight: false };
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
  /** Seconds of standing since it last drove freely. Creeping on for a few centimetres does not count. */
  stuck = 0;
  hornIn = 0;
  blocked = 0;
  nextWait = 0;
  /** Narrow places it is in: [{ zone, to }]. */
  zones = [];
  halted = false;
  haltFor = 0;
  /** How fast those drive in the own lane that keep it from coming back before its exit or its stop. */
  beside = Infinity;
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
    if (this.speed < 0.15) this.stuck += seconds;
    else if (this.speed > FreeAgain) this.stuck = 0;

    // Moves over sideways only while it drives.
    const wanted = clamp((this.aim - this.sideways) * 0.9, -1, 1) * Math.min(SidewaysSpeed, this.speed * SidewaysShare);
    this.drift += clamp(wanted - this.drift, -SidewaysPush * seconds, SidewaysPush * seconds);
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
    this.steering = clamp((angleBetween(heading, Math.atan2(frontAxle.dx, -frontAxle.dz)) - slant) * 1.6, -0.6, 0.6);
    // Two-wheelers lean into the bend.
    const leaning = shape.width < 1 && seconds ? clamp(Math.atan((this.speed * turned) / seconds / 9.81), -0.5, 0.5) : 0;
    this.lean += (leaning - this.lean) * Math.min(1, seconds * 4);
    circlesOf(this, shape, this.circles);

    const { trolley } = this;
    if (!trolley) return;
    trolley.rolled = this.rolled;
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
  /** People and animals on the road: [{ x, y, z, radius }]. The first one is the player. */
  walkers = [{ x: Infinity, y: 0, z: Infinity, radius: 0.35 }];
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
    Object.assign(this.walkers[0], { x: player.x, y: player.y, z: player.z });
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
      const vehicle = this.vehicles[i], hangs = vehicle.stuck > GiveUpAfter && vehicle.haltFor <= 0 && !vehicle.byPerson && distanceBetween(vehicle, player) > NearPlayer;
      if (hangs) this.troubles.gaveUp++;
      // Behind the end of the map they drive on, until they are far from him.
      if (hangs || vehicle.rear > vehicle.route.length + (distanceBetween(vehicle, player) < 400 ? 300 : 0)) this.vehicles.splice(i, 1);
    }
  }

  spawn(route, seconds, player, night) {
    route.spawnIn -= seconds;
    if (route.spawnIn > 0) return;
    // Nobody sees where they come from.
    const isSeen = Math.hypot(route.x[0] - player.x, route.z[0] - player.z) < 130, vehicle = this.create(route, 0);
    if (isSeen || this.vehicles.length >= MostVehicles || this.isTaken(vehicle, 9)) {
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

    if (vehicle.beside < Infinity) wanted = Math.min(wanted, Math.max(3, vehicle.beside - DropBack));
    // Nobody turns off across the lane beside it.
    if (vehicle.aim < -1) stopAt(route.exit);
    const ahead = this.lookAhead(vehicle, look);
    // What counts is not what comes first, but what asks for more braking: a place to stop can matter more than a vehicle before it that drives on.
    const room = slow => StandingGap + Math.max(0, speed * TimeGap + (speed * (speed - slow)) / (2 * Math.sqrt(driver.pull * Braking)));
    if (room(ahead.speed) / Math.max(0.05, ahead.gap) > room(slowest) / Math.max(0.05, gap)) [gap, slowest] = [ahead.gap, ahead.speed];
    if (ahead.isTight) wanted = Math.min(wanted, Creeping);
    if (ahead.isPersonNear) wanted = Math.min(wanted, route.isHighway(vehicle.at) ? 10 : 3.6);
    vehicle.byPerson = ahead.byPerson && ahead.gap < 4;
    vehicle.blocked = vehicle.byPerson && speed < 1.2 ? vehicle.blocked + ThinkEvery : 0;
    if (vehicle.blocked > HornAfter && vehicle.hornIn <= 0) {
      vehicle.hornIn = HornAgain[0] + this.random() * (HornAgain[1] - HornAgain[0]);
      this.onHorn(vehicle);
    }

    // The Intelligent Driver Model (Treiber, Hennecke and Helbing).
    const closing = speed - slowest, distance = room(slowest);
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

  mayEnter(vehicle, { zone, from, to }) {
    const { route } = vehicle, conflicts = this.conflicts[zone];
    let room = route.roomUntil[vehicle.nextWait] - to - vehicle.length - 1.6;
    // One after the other: a quick one may not book the place while a slow one in front of it still waits.
    for (const other of this.near) if (isInFront(other, zone, vehicle, from)) return false;
    for (const other of this.vehicles) {
      if (other === vehicle) continue;
      const isAgainst = conflicts.has(route.index * 1000 + other.route.index);
      if (other.zones.some(held => held.zone === zone)) {
        if (isAgainst) return false;
      } else if (isAgainst) continue;

      // The same way, in it or right behind it: needs room there too.
      const passed = other.route.waits.findIndex(held => held.zone === zone);
      if (passed < 0 || other.nextWait !== passed + 1 || other.rear >= other.route.roomUntil[passed]) continue;
      // Who came out of a side road in front of somebody goes first after all.
      if (from - vehicle.front < other.route.waits[passed].from - other.front && other.front < other.route.waits[passed].from) continue;
      room -= other.length + 1.6;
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
    if (vehicle.aim < -1 && route.halt - vehicle.front < MissedStop) {
      vehicle.halted = true;
      return;
    }

    if (route.halt - vehicle.front < 60) stopAt(route.halt);
    if (vehicle.haltFor > 0 && vehicle.haltFor <= ThinkEvery * 2) vehicle.halted = true;
    else if (vehicle.haltFor <= 0 && vehicle.speed < 0.1 && Math.abs(route.halt - vehicle.front) < 2.5) vehicle.haltFor = route.haltSeconds;
  }

  /** Moves over for those who come towards it, and overtakes on the highway. */
  passOthers(vehicle, look) {
    const { route, at, front, speed } = vehicle, room = route.roomBetween(vehicle.rear, front + speed * 0.7);
    if (route.halt > 0 && !vehicle.halted && route.halt - front < 45 && vehicle.aim > -1) {
      vehicle.aim = Math.max(0, room);
      return;
    }

    const isHighway = route.isHighway(at) && !route.isFast, goal = Math.min(route.exit, route.halt > 0 && !vehicle.halted ? route.halt : Infinity), isNearGoal = goal - front < OvertakingRoom;
    let aim = 0, isMeeting = vehicle.isWaiting === true, isSlowAhead = false;
    vehicle.isWaiting = false;
    vehicle.beside = Infinity;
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
        // Out into the fast lane if it is free and nobody else is about to go there, and back again as soon as there is room. A slow vehicle needs longer to change over.
        const seconds = clamp(11 - speed * 0.6, 4, 8), isFree = (side, behind, before) => !this.near.some(other => {
          const back = behind + Math.max(0, other.speed - speed) * seconds, ahead = before + Math.max(0, speed - other.speed) * SlowDown, turn = turnOf(other, vehicle), circles = other.trolley ? [...other.circles, ...other.trolley.circles] : other.circles;
          for (let i = 0; i < circles.length; i += 2) if (route.find(circles[i], circles[i + 1], vehicle.rear - back, front + ahead, found) && Math.min(Math.abs(found.side - side), Math.abs(found.side + turn - side)) < 1.7) return true;
          return false;
        });
        if (isOut) aim = (!isSlowAhead || isNearGoal) && isFree(0, 5, 8) ? 0 : -LaneWidth;
        // Who has just come from a village road cannot see yet who follows on the highway.
        else if (route.isHighway(at - Neighbours) && !isNearGoal && isFree(-LaneWidth, 9, 14)) aim = -LaneWidth;
        if (aim < -1 && isNearGoal) vehicle.beside = this.speedBeside(vehicle);
      }
    }
    vehicle.aim = aim;
  }

  /** Speed of the slowest vehicle in the own lane beside one that overtakes. */
  speedBeside(vehicle) {
    let slowest = Infinity;
    for (const { x, z, speed, length } of this.near) {
      if (vehicle.route.find(x, z, vehicle.rear - 8 - length / 2, vehicle.front + 8 + length / 2, found) && Math.abs(found.side) < 1.7) slowest = Math.min(slowest, speed);
    }
    return slowest;
  }

  /** The nearest thing on the way: how far, how fast it moves along, whether it is a person, and whether it is tight beside others. */
  lookAhead(vehicle, look) {
    const { route, front, halfWidth, sideways, speed, length } = vehicle, moving = vehicle.aim - sideways;
    nearest.gap = Infinity;
    nearest.speed = 0;
    nearest.byPerson = nearest.isPersonNear = nearest.isTight = false;
    // Where it will be sideways after so many metres. It takes a moment until it moves over at full speed.
    const pace = Math.min(SidewaysSpeed, speed * SidewaysShare), share = pace / Math.max(0.1, speed), late = (speed * Math.abs(Math.sign(moving) * pace - vehicle.drift)) / SidewaysPush / 2;
    const sideAt = metres => {
      const most = Math.max(0, metres - late) * share;
      return sideways + clamp(moving, -most, most);
    };
    // After a while of standing in front of each other somebody has to squeeze past.
    const margin = vehicle.stuck > Patience ? Margin - Math.min(0.7, (vehicle.stuck - Patience) * 0.12) : Margin;
    for (const other of this.near) {
      if (distanceBetween(other, vehicle) > look + 16) continue;
      const along = Math.max(0, other.speed * Math.cos(other.heading - vehicle.heading)), turn = clamp(turnOf(other, vehicle), -1.2, 1.2);
      for (let part = other; part; part = part === other ? other.trolley : null) {
        const radius = part.shape.width / 2, { circles } = part;
        for (let i = 0; i < circles.length; i += 2) {
          if (!route.find(circles[i], circles[i + 1], front - radius, front + look, found)) continue;
          const gap = found.at - radius - front, side = found.side - (gap > 0 ? sideAt(gap + 1) : sideways), away = Math.min(Math.abs(side), gap > 0 ? Math.abs(side + turn) : Infinity) - halfWidth - radius;
          if (away > Margin) continue;
          if (away > margin) {
            nearest.isTight = true;
            continue;
          }
          // Side by side already: whoever is further ahead goes on.
          if (gap >= nearest.gap || (gap < -0.3 && other.id > vehicle.id)) continue;
          nearest.gap = Math.max(0, gap);
          nearest.speed = along;
        }
      }
    }
    if (nearest.isTight && !vehicle.squeezes) this.troubles.squeezed++;
    vehicle.squeezes = nearest.isTight;

    for (const { x, y, z, radius } of this.walkers) {
      if (Math.abs(x - vehicle.x) > look + 8 || Math.abs(z - vehicle.z) > look + 8 || !route.find(x, z, front - 0.4, front + look, found)) continue;
      // While it moves over, its back passes them elsewhere than its front.
      const gap = found.at - radius - front - 0.8, first = sideAt(Math.max(0, gap)), last = sideAt(Math.max(0, gap) + length + radius * 2);
      const beside = Math.max(0, Math.min(first, last) - found.side, found.side - Math.max(first, last)) - halfWidth - radius;
      if (beside >= 1 || Math.abs(route.height(found.at, spot) - y) > SameLevel) continue;
      nearest.isPersonNear = true;
      if (beside >= PersonMargin || gap >= nearest.gap) continue;
      nearest.gap = Math.max(0, gap);
      nearest.speed = 0;
      nearest.byPerson = true;
    }
    return nearest;
  }
}

/** Whether another vehicle is on the last metres to a narrow place in front of this one and has not been let in yet. */
function isInFront(other, zone, vehicle, from) {
  const wait = other.route.waits[other.nextWait];
  return wait?.zone === zone && Math.cos(other.heading - vehicle.heading) > 0 && vehicle.route.find(other.x, other.z, vehicle.front, from + 1, found) && Math.abs(found.side) < 1.5;
}

/** How far another vehicle that goes the same way is about to move over, positive to the left. */
function turnOf(other, vehicle) {
  return Math.cos(other.heading - vehicle.heading) > 0.7 ? other.aim - other.sideways : 0;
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
