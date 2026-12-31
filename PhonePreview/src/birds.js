// The birds of the village: flocks that fly over, pigeons and kites that circle, birds on wires and poles, and birds that look for food on the ground and fly up when he comes near.
// Their shapes come from Assets/Models/Village/birds.json of the Unity project, where BirdManager.cs does the same.
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { inAir } from './air.js';
import { angleBetween, clamp } from './motion.js';

const Degrees = Math.PI / 180;
// A little larger than in life, or the small ones would be lost on a phone's screen.
const Size = 1.2;
// Flocks appear and vanish this far from the player, too small to be seen. Metres.
const FarAway = 230;
// Whoever moves this far at once has not walked but travelled, and everything around him is new.
const Travelled = 50;
// Flocks that fly over: how many birds, how high, how far apart, and the seconds between two flocks.
const Flocks = [
  { kind: 'parakeet', count: 13, low: 8, high: 15, spread: 3, pause: [5, 22], isLine: false },
  { kind: 'egret', count: 5, low: 16, high: 30, spread: 5, pause: [30, 80], isLine: true }
];
const Circles = [
  { kind: 'pigeon', count: 9, height: 15, radius: 26, spread: 4, isGliding: false },
  { kind: 'kite', count: 2, height: 42, radius: 34, spread: 16, isGliding: true }
];
// The middle of a circle moves along with him when he gets this far away, and so fast.
const CircleNear = 70;
const CircleSpeed = 7;
// Birds on wires and poles, and groups of birds on the ground.
const Sitting = [['crow', 6], ['parakeet', 4], ['myna', 4]];
const Feeding = [['sparrow', 7], ['myna', 3], ['pigeon', 5]];
// Distances from the player: where birds sit, where they come from when he has walked on, and where they look for food.
const SitNear = [10, 55];
const SitAhead = [60, 105];
const TooFarToSit = 110;
const FeedNear = [9, 24];
const TooFarToFeed = 45;
// Closer than this he frightens them.
const ShyOnWire = 7;
const ShyOnGround = 5.5;
// Small birds this far away are hardly seen any more.
const Vanishing = 60;
// Birds rest from dusk to dawn, and most of them when it rains.
const Dawn = 6.2;
const Dusk = 18.5;
const TooWet = 0.3;

const between = ([low, high]) => low + (high - low) * Math.random();
const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

class Bird {
  position = new Vector3(0, -1000, 0);
  velocity = new Vector3();
  heading = 0;
  pitch = 0;
  bank = 0;
  /** Never changes, so that each bird has its own way. */
  seed = Math.random() * 7;
  /** Where the wings are in their beat, in radians. */
  beat = Math.random() * 7;
  /** 1 while the wings beat with full strength, 0 while gliding. */
  effort = 1;
  /** 0 spread out, 1 folded. */
  fold = 0;
  isShown = false;
  /** Seconds until it does something else. */
  wait = 0;

  constructor(kind) {
    this.kind = kind;
  }

  appear(position, fold) {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.fold = fold;
    this.pitch = this.bank = 0;
    this.isShown = true;
  }

  /** Flies towards a spot. Returns the distance that is left. */
  flyTo(target, speed, seconds, agility) {
    const left = way.subVectors(target, this.position).length();
    this.velocity.lerp(way.multiplyScalar(speed / Math.max(left, 0.001)), Math.min(1, agility * seconds));
    this.position.addScaledVector(this.velocity, seconds);
    this.turnAlong(seconds);
    return left;
  }

  /** Puts it on a spot of its path and turns it the way it has moved. */
  moveTo(spot, seconds) {
    if (seconds > 0) this.velocity.subVectors(spot, this.position).divideScalar(seconds);
    this.position.copy(spot);
    this.turnAlong(seconds);
  }

  turnAlong(seconds) {
    const { x, y, z } = this.velocity, level = Math.hypot(x, z);
    this.fold = Math.max(0, this.fold - 6 * seconds);
    if (level < 0.05) return;
    const turn = angleBetween(this.heading, Math.atan2(x, -z));
    this.heading += turn * Math.min(1, 6 * seconds);
    this.bank += (clamp(turn * 1.6, -0.9, 0.9) - this.bank) * Math.min(1, 4 * seconds);
    this.pitch += (Math.atan2(y, level) * 0.6 - this.pitch) * Math.min(1, 5 * seconds);
  }

  /** Folds its wings and holds its body at this angle. */
  rest(pitch, seconds) {
    this.fold = Math.min(1, this.fold + 5 * seconds);
    this.effort *= 1 - Math.min(1, 6 * seconds);
    this.pitch += (pitch - this.pitch) * Math.min(1, 9 * seconds);
    this.bank *= 1 - Math.min(1, 5 * seconds);
  }
}

export class Birds {
  kinds = {};
  last = { x: Infinity, z: Infinity };

  /** @param perches metres east, height and metres north of spots on wires and poles */
  constructor(scene, { birds }, perches, solids) {
    this.solids = solids;
    this.perches = [];
    for (let i = 0; i < perches.length; i += 3) this.perches.push(new Vector3(perches[i], perches[i + 1], -perches[i + 2]));

    const wanted = {};
    const some = (kind, count) => {
      wanted[kind] = (wanted[kind] || 0) + count;
      return Array.from({ length: count }, () => new Bird(kind));
    };
    this.flocks = Flocks.map(plan => ({ ...plan, birds: some(plan.kind, plan.count), wait: 2 + Math.random() * plan.pause[0], from: new Vector3(), to: new Vector3(), travelled: 0 }));
    this.circles = Circles.map(plan => ({ ...plan, birds: some(plan.kind, plan.count), centre: new Vector3(), turn: Math.random() * 6 }));
    this.sitting = Sitting.flatMap(([kind, count]) => some(kind, count));
    this.feeding = Feeding.map(([kind, count]) => ({ birds: some(kind, count), spot: null, wait: Math.random() * 3 }));
    this.all = [...this.flocks, ...this.circles, ...this.feeding].flatMap(group => group.birds).concat(this.sitting);

    for (const model of birds) {
      if (!wanted[model.name]) continue;
      const mesh = birdMesh(model, wanted[model.name]);
      this.kinds[model.name] = { model, mesh, pose: mesh.geometry.attributes.pose };
      scene.add(mesh);
    }
  }

  /** @param player { x, y, z, heading } */
  update(seconds, player, { hour }, { rain }) {
    this.isResting = hour < Dawn || hour > Dusk;
    this.isTooWet = rain > TooWet;
    this.hasTravelled = !(flatDistance(this.last, player) < Travelled);
    this.last = { x: player.x, z: player.z };
    for (const flock of this.flocks) this.flyOver(flock, player, seconds);
    for (const circle of this.circles) this.circle(circle, player, seconds);
    for (const bird of this.sitting) this.sit(bird, player, seconds);
    for (const group of this.feeding) this.feed(group, player, seconds);
    this.show(seconds);
  }

  speedOf(bird) {
    return this.kinds[bird.kind].model.speed;
  }

  /** From far away on one side to far away on the other. */
  flyOver(flock, player, seconds) {
    const { birds, from, to, spread } = flock;
    if (this.hasTravelled && flock.wait <= 0) {
      flock.wait = 3;
      for (const bird of birds) bird.isShown = false;
    }

    if (flock.wait > 0) {
      flock.wait -= seconds;
      if (flock.wait > 0) return;
      if (this.isResting || this.isTooWet) {
        flock.wait = 5;
        return;
      }

      const angle = Math.random() * 2 * Math.PI, sin = Math.sin(angle), cos = Math.cos(angle), aside = (Math.random() - 0.5) * 50;
      const height = this.solids.groundHeight(player.x, player.z) + between([flock.low, flock.high]);
      from.set(player.x - sin * FarAway + cos * aside, height + 6, player.z + cos * FarAway + sin * aside);
      to.set(player.x + sin * FarAway + cos * aside, height, player.z - cos * FarAway + sin * aside);
      flock.travelled = 0;
      flock.heading = angle;
      birds.forEach((bird, i) => {
        // To the right, up and ahead: a slanting line or a loose bunch.
        bird.place = flock.isLine ? new Vector3(i * 0.45, 0.2 * Math.random(), -i * 0.55) : new Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 0.7, -2.4 * Math.random());
        bird.place.multiplyScalar(spread);
        bird.heading = angle;
        bird.isNew = true;
      });
    }

    const length = from.distanceTo(to), sin = Math.sin(flock.heading), cos = Math.cos(flock.heading);
    flock.travelled += this.speedOf(birds[0]) * seconds;
    for (const bird of birds) {
      const wave = flock.travelled * 0.05 + bird.seed * 3, ahead = (flock.travelled + bird.place.z + Math.sin(wave) * 0.8) / length;
      const aside = bird.place.x + Math.sin(wave * 0.7) * 1.1 + Math.sin(ahead * 5 + from.y) * 9;
      spot.lerpVectors(from, to, ahead);
      spot.set(spot.x + cos * aside, spot.y + bird.place.y + Math.sin(wave * 1.3) * 0.5, spot.z + sin * aside);
      if (bird.isNew) bird.appear(spot, 0);
      else bird.moveTo(spot, seconds);
      bird.isNew = false;
      // Parakeets beat their wings in bursts.
      bird.effort = flock.isLine ? 1 : 0.55 + 0.45 * Math.sign(Math.sin(wave * 6));
    }

    if (flock.travelled < length) return;
    flock.wait = between(flock.pause);
    for (const bird of birds) bird.isShown = false;
  }

  /** Round and round above the houses. The circle moves along with the player, and leaves in the evening and when it rains. */
  circle(circle, player, seconds) {
    const { birds, centre, spread } = circle, isLeaving = this.isResting || this.isTooWet;
    if (this.hasTravelled) {
      const angle = Math.random() * 2 * Math.PI, away = isLeaving ? FarAway : between([25, 50]);
      centre.set(player.x + Math.cos(angle) * away, 0, player.z + Math.sin(angle) * away);
    }

    const away = flatDistance(centre, player), towardsHim = isLeaving ? -1 : away > CircleNear ? 1 : 0;
    centre.x += ((player.x - centre.x) / away) * towardsHim * CircleSpeed * seconds;
    centre.z += ((player.z - centre.z) / away) * towardsHim * CircleSpeed * seconds;
    const height = this.solids.groundHeight(centre.x, centre.z) + circle.height;
    centre.y = this.hasTravelled ? height : centre.y + (height - centre.y) * Math.min(1, 0.5 * seconds);
    if (away > FarAway) {
      if (isLeaving) centre.x += (player.x - centre.x) * (1 - FarAway / away), centre.z += (player.z - centre.z) * (1 - FarAway / away);
      for (const bird of birds) bird.isShown = false;
      return;
    }

    circle.turn += (this.speedOf(birds[0]) / circle.radius) * seconds;
    birds.forEach((bird, i) => {
      // Kites stay apart, pigeons in a bunch.
      const behind = circle.isGliding ? i * 2.4 : (i * spread * 0.3) / circle.radius, angle = circle.turn - behind, wave = circle.turn * 1.7 + bird.seed;
      const radius = circle.radius + Math.sin(wave) * spread * 0.5 + ((i % 3) - 1) * spread * 0.4;
      spot.set(centre.x + Math.cos(angle) * radius, centre.y + Math.sin(wave * 0.6) * spread * 0.3 + (i % 4) * 0.5, centre.z + Math.sin(angle) * radius);
      if (this.hasTravelled || !bird.isShown) {
        bird.appear(spot, 0);
        bird.heading = angle + Math.PI;
      } else {
        bird.moveTo(spot, seconds);
      }

      if (circle.isGliding) bird.bank = 0.35;
      bird.effort = circle.isGliding ? Math.max(0, Math.sin(circle.turn * 1.3 + i * 2) * 4 - 3) : 0.4 + 0.6 * Math.max(0, Math.sin(circle.turn * 5 + bird.seed));
    });
  }

  /** On a wire or a pole, until he comes near or it gets bored. */
  sit(bird, player, seconds) {
    const away = flatDistance(bird.position, player);
    if (!bird.perch || away > TooFarToSit) {
      bird.perch = this.freePerch(player, bird, this.hasTravelled ? SitNear : SitAhead);
      bird.isShown = false;
      if (!bird.perch) return;
      bird.appear(bird.perch, 1);
      bird.isSitting = true;
      bird.wait = 15 + Math.random() * 50;
      bird.heading = Math.random() * 6;
    }

    if (bird.isSitting) {
      bird.rest(0.55, seconds);
      if (!this.isResting) bird.wait -= seconds;
      if (bird.wait > 0 && (away > ShyOnWire || bird.position.y - player.y > 5)) return;
      const next = this.freePerch(player, bird, SitNear);
      if (!next) {
        bird.wait = 5;
        return;
      }

      bird.perch = next;
      bird.isSitting = false;
      // First up, then over there.
      bird.rise = Math.max(bird.position.y, next.y) + 1.5 + Math.random() * 3;
      bird.velocity.set(0, 2, 0);
      return;
    }

    bird.effort = 1;
    const left = flatDistance(bird.perch, bird.position);
    spot.copy(bird.perch);
    if (left > 6) spot.y = bird.rise;
    if (bird.flyTo(spot, clamp(left * 1.4, 1.6, this.speedOf(bird)), seconds, left > 6 ? 1.6 : 5) > 0.25) return;
    bird.position.copy(bird.perch);
    bird.isSitting = true;
    bird.wait = 15 + Math.random() * 60;
  }

  freePerch(player, bird, [nearest, farthest]) {
    for (let i = 0; i < 40; i++) {
      const perch = this.perches[Math.floor(Math.random() * this.perches.length)], away = flatDistance(perch, player);
      if (away > nearest && away < farthest && !this.sitting.some(other => other !== bird && other.perch === perch)) return perch;
    }

    return null;
  }

  /** A few birds come down to pick up grains ahead of him, and fly up when he comes. */
  feed(group, player, seconds) {
    const { birds } = group, isLeaving = this.isResting || this.isTooWet;
    if (this.hasTravelled) {
      group.spot = null;
      for (const bird of birds) bird.isShown = false;
    }

    if (!group.spot) {
      group.wait -= seconds;
      if (group.wait > 0) return;
      group.wait = 2;
      if (!isLeaving) this.comeDown(group, player);
      return;
    }

    const away = flatDistance(group.spot, player);
    if (!group.isLeaving && (away < ShyOnGround || away > TooFarToFeed || isLeaving)) {
      group.isLeaving = true;
      // Away from him.
      const angle = Math.atan2(group.spot.x - player.x, group.spot.z - player.z) + Math.random() - 0.5;
      for (const bird of birds) {
        bird.isDown = false;
        bird.wait = Math.random() * 0.35;
        bird.airborne = 0;
        bird.place.set(group.spot.x + Math.sin(angle) * 85 + Math.sin(bird.seed) * 6, group.spot.y + 20 + Math.random() * 6, group.spot.z + Math.cos(angle) * 85 + Math.cos(bird.seed * 2) * 6);
      }
    }

    for (const bird of birds) {
      if (!bird.isShown) continue;
      if (bird.isDown) this.peck(bird, group.spot, seconds);
      else if (group.isLeaving) this.flyOff(bird, player, seconds);
      else this.land(bird, seconds);
    }

    if (birds.some(bird => bird.isShown)) return;
    group.spot = null;
    group.wait = 4 + Math.random() * 8;
  }

  comeDown(group, player) {
    group.spot = this.openGround(player);
    if (!group.spot) return;
    group.isLeaving = false;
    // From behind the spot, as he sees it.
    const angle = Math.atan2(group.spot.x - player.x, group.spot.z - player.z) + (Math.random() - 0.5) * 2;
    for (const bird of group.birds) {
      const x = group.spot.x + (Math.random() - 0.5) * 3, z = group.spot.z + (Math.random() - 0.5) * 3;
      bird.place = new Vector3(x, this.solids.surfaceHeight(x, z), z);
      bird.appear(spot.set(x + Math.sin(angle) * 65, bird.place.y + 14 + Math.random() * 2, z + Math.cos(angle) * 65), 0);
      bird.heading = -angle;
      bird.isDown = false;
    }
  }

  /** High up until it is nearly there, then steeply down. */
  land(bird, seconds) {
    const left = flatDistance(bird.position, bird.place);
    spot.copy(bird.place);
    spot.y += clamp((left - 0.6) * 0.9, 0, 13);
    bird.effort = 1;
    if (bird.flyTo(spot, clamp(left * 1.3, 1.2, this.speedOf(bird)), seconds, 4) > 0.15) return;
    bird.position.copy(bird.place);
    bird.velocity.set(0, 0, 0);
    bird.isDown = true;
    bird.wait = Math.random();
    bird.hop = 0;
  }

  /** Steeply up until it is above the roofs, then away until he can no longer see it. */
  flyOff(bird, player, seconds) {
    bird.wait -= seconds;
    if (bird.wait > 0) return;
    bird.airborne += seconds;
    bird.effort = 1;
    spot.copy(bird.place);
    if (bird.airborne < 1.2) spot.set(bird.position.x + (spot.x - bird.position.x) * 0.06, bird.position.y + 7, bird.position.z + (spot.z - bird.position.z) * 0.06);
    const left = bird.flyTo(spot, this.speedOf(bird) * clamp(bird.airborne * 2, 0.5, 1), seconds, 5);
    if (bird.airborne < 1.2 || left > 6) return;
    if (flatDistance(bird.position, player) > Vanishing) bird.isShown = false;
    else bird.place.addScaledVector(bird.velocity, 4);
  }

  /** Pecks with the whole body, and hops a little further now and then. */
  peck(bird, middle, seconds) {
    bird.rest(bird.wait > 0.35 ? -0.75 * Math.max(0, Math.sin(bird.wait * 9)) : 0, seconds);
    const { position } = bird;
    if (bird.hop > 0) {
      bird.hop -= seconds;
      position.x += Math.sin(bird.heading) * 0.5 * seconds;
      position.z -= Math.cos(bird.heading) * 0.5 * seconds;
      position.y = this.solids.surfaceHeight(position.x, position.z) + 0.03 * Math.abs(Math.sin(bird.hop * 20));
    }

    bird.wait -= seconds;
    if (bird.wait > 0) return;
    bird.wait = 0.8 + Math.random() * 2;
    bird.hop = 0.35;
    // Back to the others when it has gone too far.
    bird.heading = flatDistance(position, middle) > 2 ? Math.atan2(middle.x - position.x, position.z - middle.z) : bird.heading + (Math.random() - 0.5) * 2.4;
  }

  /** A free spot on the ground ahead of the player, where he can see it. */
  openGround(player) {
    for (let i = 0; i < 20; i++) {
      const angle = player.heading + (Math.random() - 0.5) * 1.6, away = between(FeedNear);
      const x = player.x + Math.sin(angle) * away, z = player.z - Math.cos(angle) * away, y = this.solids.surfaceHeight(x, z);
      if (Math.abs(y - player.y) > 2 || [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([i, j]) => this.solids.touches(x + i, y + 0.9, z + j, 0.4))) continue;
      const found = new Vector3(x, y, z);
      if (this.isInSight(player, found)) return found;
    }

    return null;
  }

  isInSight(player, { x, y, z }) {
    const steps = Math.ceil(flatDistance(player, { x, z }));
    for (let i = 1; i < steps; i++) {
      const share = i / steps;
      if (this.solids.touches(player.x + (x - player.x) * share, player.y + 1.5 + (y - player.y - 1) * share, player.z + (z - player.z) * share, 0.05)) return false;
    }

    return true;
  }

  /** Hands the birds that can be seen to the graphics chip. */
  show(seconds) {
    const kinds = Object.values(this.kinds);
    for (const { mesh } of kinds) mesh.count = 0;
    for (const bird of this.all) {
      if (!bird.isShown) continue;
      const { mesh, pose, model } = this.kinds[bird.kind], i = mesh.count++;
      bird.beat = (bird.beat + seconds * model.beats * 2 * Math.PI * (0.9 + 0.03 * bird.seed)) % (2 * Math.PI);
      turn.setFromEuler(euler.set(-bird.pitch, Math.PI - bird.heading, bird.bank));
      mesh.setMatrixAt(i, matrix.compose(bird.position, turn, size));
      pose.setXYZ(i, bird.beat, model.swing * Degrees * bird.effort, bird.fold);
    }

    for (const { mesh, pose } of kinds) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = pose.needsUpdate = true;
    }
  }
}

const way = new Vector3();
const spot = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
const turn = new Quaternion();
const matrix = new Matrix4();
const size = new Vector3(Size, Size, Size);

function birdMesh(model, count) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(model.points), 3));
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(model.normals), 3));
  geometry.setAttribute('color', new BufferAttribute(Float32Array.from(model.colours), 3));
  geometry.setAttribute('wing', new BufferAttribute(Float32Array.from(model.wings), 1));
  geometry.setIndex(model.triangles);
  // Where the wings are in their beat, how far they swing in radians, and how much they are folded.
  const pose = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  pose.setUsage(DynamicDrawUsage);
  geometry.setAttribute('pose', pose);
  const mesh = new InstancedMesh(geometry, birdMaterial(model), count);
  mesh.name = `Birds_${model.name}`;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

/** Bends the wings. BirdPoses.cs in the Unity project uses the same formulas. */
function birdMaterial({ shoulderAcross, shoulderHeight, joint }) {
  return inAir(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), {
    kind: 'birds', wetting: 0.1,
    change(shader) {
      shader.uniforms.shoulder = { value: new Vector3(shoulderAcross, shoulderHeight, joint) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float wing;\nattribute vec3 pose;\nuniform vec3 shoulder;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
if (wing != 0.0) {
  float side = sign(wing), along = abs(wing), inner = min(along, shoulder.z), outer = along - inner;
  float angle = pose.y * (sin(pose.x) + 0.15), bent = angle + pose.y * 0.75 * sin(pose.x - 0.9);
  transformed.x = side * (shoulder.x + inner * cos(angle) + outer * cos(bent));
  transformed.y = shoulder.y + inner * sin(angle) + outer * sin(bent);
  transformed = mix(transformed, vec3(side * (shoulder.x * 1.12 + 0.004 - along * 0.12), shoulder.y * 0.88 + position.z * 0.4, position.z * 0.35 - along * 0.55), pose.z);
}`);
    }
  });
}
