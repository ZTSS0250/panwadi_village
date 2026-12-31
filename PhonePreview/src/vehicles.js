// Draws the vehicles: those that traffic.js moves, and those that are parked. Every kind is drawn at once, whatever number of it is in sight.
// Their shapes come from Assets/Models/Vehicles of the Unity project, made by tools/vehicles.mjs.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Points, Quaternion, ShaderMaterial,
  Sphere, SRGBColorSpace, Vector3
} from 'three';
import { inAir } from './air.js';
import { clamp } from './motion.js';
import { pickOne, Traffic } from './traffic.js';

// Metres from the camera. Further away a vehicle has fewer triangles, and in the end it is not drawn at all: for each kind by how large it is.
const DetailDistance = 38;
const FarthestTimesLength = 130;
const FarthestView = 620;
// Vehicles behind the camera are drawn too if they are this close, because their shadows can be seen.
const ShadowDistance = 34;
const MostNear = 14;
const MostFar = 40;
const LampsFrom = 0.25; // darkness at which drivers switch the lights on
const LightReach = 170;
/** Who sits on a vehicle: figure, posture and how far from the place for which the posture was made. */
const Crews = {
  motorcycle: [
    [['man_shirt', 'motorcycle']], [['man_young', 'motorcycle']], [['man_jacket', 'motorcycle']], [['man_turban', 'motorcycle']], [['man_old', 'motorcycle']],
    [['man_shirt', 'motorcycle'], ['woman_sari', 'sideways']], [['man_jacket', 'motorcycle'], ['woman_suit', 'sideways']], [['man_young', 'motorcycle'], ['man_turban', 'behind']], [['man_shirt', 'motorcycle'], ['man_young', 'behind']]
  ],
  scooter: [[['man_shirt', 'scooter']], [['man_old', 'scooter']], [['man_young', 'scooter']], [['man_shirt', 'scooter'], ['woman_suit', 'sideways', [-0.03, -0.04, 0.13]]], [['man_old', 'scooter'], ['woman_sari', 'sideways', [-0.03, -0.04, 0.13]]]],
  tractor: [[['man_turban', 'tractor']], [['man_shirt', 'tractor']], [['man_old', 'tractor']]],
  bike: [
    [['man_young', 'bike']], [['man_jacket', 'bike']], [['man_shirt', 'bike']], [['man_young', 'bike'], ['man_shirt', 'bikebehind']], [['man_jacket', 'bike'], ['woman_suit', 'bikesideways']], [['man_shirt', 'bike'], ['woman_sari', 'bikesideways']]
  ],
  rickshaw: inAuto('passengerlow'),
  autolpg: inAuto('passenger')
};

function inAuto(posture) {
  const [left, right, middle] = [0.25, -0.25, 0].map(x => [x, 0, 0]);
  return [
    [['man_shirt', 'auto']],
    [['man_young', 'auto'], ['woman_sari', posture, left]],
    [['man_shirt', 'auto'], ['man_turban', posture, right], ['woman_suit', posture, left]],
    [['man_old', 'auto'], ['man_turban', posture, middle]],
    [['man_young', 'auto'], ['woman_suit', posture, right], ['man_old', posture, left]]
  ];
}
const Up = new Vector3(0, 1, 0);
const Along = new Vector3(0, 0, 1);
const Across = new Vector3(1, 0, 0);

/** Reads one file made by tools/vehicles.html: length of the header, the header as JSON, then the numbers of all parts. */
export function readModel(buffer) {
  const headerLength = new Uint32Array(buffer, 0, 1)[0], header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength)));
  let at = 4 + headerLength;
  const take = (Type, length) => {
    const array = new Type(buffer, at, length);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };
  for (const part of header.parts) {
    part.levels = part.levels.map(({ vertices, indices }) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(take(Float32Array, vertices * 3), 3));
      geometry.setAttribute('normal', new BufferAttribute(take(Int8Array, vertices * 4), 4, true));
      geometry.setAttribute('uv', new BufferAttribute(take(Uint16Array, vertices * 2), 2, true));
      // Gloss, whether the paint covers it, and how much of the sky it sees.
      geometry.setAttribute('look', new BufferAttribute(take(Uint8Array, vertices * 4), 4, true));
      geometry.setIndex(new BufferAttribute(take(Uint16Array, indices), 1));
      return geometry;
    });
  }
  return header;
}

/** All vehicles of one model. */
class Fleet {
  constructor(scene, model, map) {
    this.model = model;
    this.colours = model.colours.map(colour => new Color().setStyle(colour, SRGBColorSpace));
    this.farthest = Math.min(FarthestView, model.size[2] * FarthestTimesLength);
    this.reach = Math.hypot(...model.size) / 2;
    const material = vehicleMaterial(map);
    this.parts = model.parts.map(({ name, levels, places = [null], radius }) => ({
      name, places, radius,
      meshes: levels.map((geometry, level) => {
        const mesh = new InstancedMesh(geometry, material, (level ? MostFar : MostNear) * places.length);
        mesh.name = `${model.kind}_${name}_${level}`;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        // White for wheels. Without it they would need a shader program of their own, and changing between the two takes time.
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.count * 3).fill(1), 3).setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.receiveShadow = !level;
        mesh.castShadow = !level && !places[0];
        mesh.count = 0;
        mesh.visible = false;
        scene.add(mesh);
        return mesh;
      })
    }));
    this.front = Math.max(...this.parts.flatMap(({ places }) => places.map(place => (place ? place[2] : -Infinity))));
  }

  begin() {
    for (const { meshes } of this.parts) for (const mesh of meshes) mesh.count = 0;
  }

  /** @param show which of the parts are there that not all have, for example its load */
  add(level, matrix, { colour, rolled = 0, steering = 0, show = '' }) {
    for (const { name, places, radius, meshes } of this.parts) {
      const mesh = meshes[level];
      if (!places[0]) {
        if ((name !== 'body' && !show.includes(name)) || mesh.count >= mesh.instanceMatrix.count) continue;
        mesh.setMatrixAt(mesh.count, matrix);
        mesh.setColorAt(mesh.count++, this.colours[colour % this.colours.length]);
        continue;
      }

      for (const [x, y, z] of places) {
        if (mesh.count >= mesh.instanceMatrix.count) break;
        // One shape for both sides: on the other side it is turned round, and rolls the other way.
        const isTurned = x * places[0][0] < 0, turn = (isTurned ? Math.PI : 0) - (z === this.front || Math.abs(z - this.front) < 0.1 ? steering : 0);
        wheelTurn.setFromAxisAngle(Up, turn);
        wheelTurn.multiply(spin.setFromAxisAngle(Across, ((isTurned ? -rolled : rolled) / radius) % (2 * Math.PI)));
        wheel.compose(place.set(x, y, z), wheelTurn, one);
        mesh.setMatrixAt(mesh.count++, wheel.premultiply(matrix));
      }
    }
  }

  finish() {
    for (const { places, meshes } of this.parts) for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      // Only what is in use goes to the graphics chip.
      send(mesh.instanceMatrix, mesh.count * 16);
      if (!places[0]) send(mesh.instanceColor, mesh.count * 3);
    }
  }
}

function send(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count);
  attribute.needsUpdate = true;
}

const one = new Vector3(1, 1, 1);
const place = new Vector3();
const wheel = new Matrix4();
const wheelTurn = new Quaternion();
const spin = new Quaternion();
const turn = new Quaternion();
const tilt = new Quaternion();
const ahead = new Vector3();
const towardsEye = new Vector3();
const frustum = new Frustum();
const view = new Matrix4();
const ball = new Sphere();

export class Vehicles {
  /** @param track wraps each promise to show progress */
  static async load(track, getFile, loadTexture) {
    const kinds = await (await getFile('vehicles.json')).json();
    const [plan, ...files] = await Promise.all([
      track(getFile('traffic.json').then(answer => answer.json())),
      ...kinds.map(kind => track(Promise.all([getFile(`vehicle_${kind}.bin`).then(answer => answer.arrayBuffer()), loadTexture(`vehicle_${kind}`)])))
    ]);
    return { plan, models: files.map(([buffer, map]) => ({ ...readModel(buffer), map })) };
  }

  constructor(scene, { plan, models }, solids, people) {
    this.solids = solids;
    this.people = people;
    this.fleets = Object.fromEntries(models.map(({ map, ...model }) => [model.kind, new Fleet(scene, model, map)]));
    const shapes = {};
    for (const { kind, as, share, shape, size } of models) (shapes[as] ||= []).push({ model: kind, share, shape: { ...shape, height: size[1] } });
    this.traffic = new Traffic(plan, shapes, solids);
    this.parked = plan.parked.map((vehicle, i) => this.park(vehicle, i, shapes));
    this.shadows = new BlobShadows(scene, 60);
    this.lights = new Lights(scene);
  }

  /** Stands on its wheels, and nobody can walk through it. */
  park({ kind, x, z: north, heading }, i, shapes) {
    const { model, shape } = pickOne(shapes[kind], (i * 0.618) % 1), z = -north, angle = (heading * Math.PI) / 180, [sin, cos] = [Math.sin(angle), -Math.cos(angle)], half = shape.width / 2, length = Math.max(1, shape.axles || shape.pull);
    const height = (along, side) => this.solids.surfaceHeight(x + sin * along + cos * side, z + cos * along - sin * side), [front, back, left, right] = [height(length / 2, 0), height(-length / 2, 0), height(0, half), height(0, -half)];
    const corners = [[shape.front, half], [shape.front, -half], [-shape.back, -half], [-shape.back, half]].flatMap(([along, side]) => [x + sin * (along - shape.middle) + cos * side, z + cos * (along - shape.middle) - sin * side]);
    const y = (front + back + left + right) / 4;
    this.solids.addBlock(y - 0.5, y + Math.max(1.7, shape.height), corners);
    // Two-wheelers lean on their stands.
    const lean = shape.width < 1 ? -0.16 : 0;
    return { model, x, y, z, heading: angle, pitch: Math.atan2(front - back, length), roll: Math.atan2(left - right, 2 * half) + lean, lean: 0, colour: i * 7 + 3, shape, show: kind === 'trolley' ? (i % 2 ? 'leg load' : 'leg') : '', isParked: true };
  }

  /** Lets the vehicles drive. Comes before the player and the camera, so that both know where the vehicles are in the next picture. */
  move(seconds, player, { look }) {
    this.traffic.update(seconds, player, look.lamps);
    this.solids.movers = this.traffic.vehicles;
  }

  update(camera, { look }, { rain }) {
    const night = look.lamps;
    for (const fleet of Object.values(this.fleets)) fleet.begin();
    this.shadows.begin();
    this.lights.begin(Math.max(night > LampsFrom ? 1 : 0, rain > 0.5 ? 0.5 : 0), night);
    // The camera has just moved, and three.js would take that over only when it draws.
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const vehicle of this.traffic.vehicles) {
      this.draw(vehicle, vehicle, camera, 'crew');
      const { trolley } = vehicle;
      if (trolley) this.draw(trolley, trolley, camera, trolley.isLoaded ? 'load' : '');
    }
    for (const vehicle of this.parked) this.draw(vehicle, vehicle, camera, vehicle.show);
    for (const fleet of Object.values(this.fleets)) fleet.finish();
    this.shadows.finish();
    this.lights.finish();
  }

  /** The people on a vehicle. */
  seat({ colour }, crews, away) {
    crews[colour % crews.length].forEach(([name, posture, offset], i) => {
      seat.copy(wheelMatrix);
      if (offset) seat.multiply(wheel.makeTranslation(...offset));
      garments[0] = colour * 3 + i * 5 + 1;
      garments[1] = colour + i * 3;
      this.people.add(name, seat, posture, 0, garments, away);
    });
  }

  draw({ model, x, y, z, heading, pitch, roll, shape }, vehicle, camera, show) {
    const fleet = this.fleets[model], eye = camera.position, away = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2);
    if (away > fleet.farthest) return;
    ball.center.set(x, y + 1, z);
    ball.radius = fleet.reach;
    const isSeen = frustum.intersectsSphere(ball);
    if (!isSeen && away > ShadowDistance) return;

    turn.setFromAxisAngle(Up, Math.PI - heading).multiply(tilt.setFromAxisAngle(Across, -pitch)).multiply(tilt.setFromAxisAngle(Along, roll + (vehicle.lean || 0)));
    wheelMatrix.compose(place.set(x, y, z), turn, one);
    fleet.add(away < DetailDistance ? 0 : 1, wheelMatrix, { colour: vehicle.colour, rolled: vehicle.rolled, steering: vehicle.steering, show });
    if (!vehicle.isParked && Crews[model]) this.seat(vehicle, Crews[model], away);
    if (away < 90) this.shadows.add(wheelMatrix, fleet.model.size);
    if (!vehicle.isParked && shape.axles && away < LightReach * 2.5) this.lights.add(wheelMatrix, fleet.model, vehicle, eye, away);
  }
}

const wheelMatrix = new Matrix4();
const seat = new Matrix4();
const garments = [0, 0];

/** Paint and glass that mirror the sky a little. Each vehicle has its own paint. */
function vehicleMaterial(map) {
  // The bed of the pickup and the load of the trolley have faces on one side only.
  return inAir(new MeshLambertMaterial({ map, shadowSide: DoubleSide }), { kind: 'vehicles', wetting: 0.05, change(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 look;\nvarying vec3 vLook;')
      .replace('#include <color_vertex>', `#include <color_vertex>
vLook = look.xyz;
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = mix(vec3(1.0), vColor.rgb, look.y);
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLook;\nuniform vec3 haze, low, high, glow, sunAt;\nuniform float cover;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.3, 1.0, vLook.z);')
      .replace('#include <opaque_fragment>', `vec3 towardsEye = normalize(vViewPosition), mirrored = inverseTransformDirection(reflect(-towardsEye, normal), viewMatrix);
vec3 around = mix(haze * 0.32, mix(haze, high, smoothstep(0.0, 0.7, mirrored.y)), smoothstep(-0.1, 0.08, mirrored.y));
float open = vLook.x * vLook.z;
outgoingLight = mix(outgoingLight, around, open * (0.07 + 0.7 * pow(1.0 - clamp(dot(towardsEye, normal), 0.0, 1.0), 4.0)));
outgoingLight += glow * (open * open * 1.6 * (1.0 - cover) * smoothstep(0.0, 0.1, sunAt.y) * pow(max(0.0, dot(mirrored, sunAt)), 160.0));
#include <opaque_fragment>`);
  } });
}

/** A soft dark spot below each vehicle: it stands on the ground in every weather. */
class BlobShadows {
  constructor(scene, most) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      vertexShader: `varying vec2 vSpot;
varying vec2 vEdge;
void main() {
  vSpot = position.xz * 2.0;
  // How soft the edge is, as a share of width and length.
  vEdge = 0.5 / vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
      fragmentShader: `varying vec2 vSpot;
varying vec2 vEdge;
void main() {
  vec2 inside = smoothstep(vec2(0.0), vEdge, 1.0 - abs(vSpot));
  gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * inside.x * inside.y);
}`
    });
    this.mesh = new InstancedMesh(geometry, material, most);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  begin() {
    this.mesh.count = 0;
  }

  add(matrix, [width, , length]) {
    const { mesh } = this;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    wheel.makeScale(width * 1.12, 1, length * 1.06).setPosition(0, 0.03, 0);
    mesh.setMatrixAt(mesh.count++, wheel.premultiply(matrix));
  }

  finish() {
    this.mesh.visible = this.mesh.count > 0;
    if (this.mesh.visible) send(this.mesh.instanceMatrix, this.mesh.count * 16);
  }
}

/** Headlights and tail lights as glowing dots, and the light that the headlights throw on the road. */
class Lights {
  constructor(scene) {
    const most = 200;
    this.places = new BufferAttribute(new Float32Array(most * 3), 3).setUsage(DynamicDrawUsage);
    this.colours = new BufferAttribute(new Float32Array(most * 3), 3).setUsage(DynamicDrawUsage);
    this.sizes = new BufferAttribute(new Float32Array(most), 1).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry().setAttribute('position', this.places).setAttribute('colour', this.colours).setAttribute('size', this.sizes);
    this.dots = new Points(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { halfHeight: { value: 200 } },
      vertexShader: `attribute vec3 colour;
attribute float size;
uniform float halfHeight;
varying vec3 vColour;
void main() {
  vec4 spot = modelViewMatrix * vec4(position, 1.0);
  float away = max(0.5, -spot.z), wanted = size * projectionMatrix[1][1] * halfHeight / away;
  // Closer to the eye than the skin they sit on, which would cover half of them. Their place in the picture stays the same.
  gl_Position = projectionMatrix * vec4(spot.xyz * (1.0 - 0.2 / away), 1.0);
  gl_PointSize = clamp(wanted, 3.0, 160.0);
  vColour = colour * min(1.0, wanted / 3.0 + 0.35) * exp(-away / 420.0);
}`,
      fragmentShader: `varying vec3 vColour;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColour * (0.95 * smoothstep(0.22, 0.1, away) + 0.4 * pow(max(0.0, 1.0 - away), 3.0)), 1.0);
}`
    }));
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.dots.onBeforeRender = renderer => { this.dots.material.uniforms.halfHeight.value = renderer.domElement.height / 2; };

    // A strip of road in front of the vehicle, 16 m long and 5 m wide.
    const strip = new BufferGeometry();
    strip.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, -1, 0, 1, 1, 0, 1, 1, 0, 0]), 3));
    strip.setIndex([0, 1, 2, 0, 2, 3]);
    this.cones = new InstancedMesh(strip, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12, uniforms: { strength: { value: 1 } },
      vertexShader: 'varying vec2 vSpot;\nvoid main() {\n  vSpot = position.xz;\n  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);\n}',
      fragmentShader: `uniform float strength;
varying vec2 vSpot;
void main() {
  float wide = 0.35 + 0.65 * vSpot.y, light = smoothstep(wide, wide * 0.2, abs(vSpot.x)) * smoothstep(0.0, 0.16, vSpot.y) * pow(max(0.0, 1.0 - vSpot.y), 1.4);
  gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * (0.34 * strength * light), 1.0);
}`
    }), 24);
    this.cones.instanceMatrix.setUsage(DynamicDrawUsage);
    this.cones.frustumCulled = false;
    this.cones.renderOrder = 2;
    scene.add(this.dots, this.cones);
  }

  begin(on, night) {
    this.on = on;
    this.night = night;
    this.count = this.cones.count = 0;
  }

  add(matrix, { size, lamps, tails }, { acceleration, standing, shape }, eye, away) {
    const isBraking = acceleration < -0.7 || standing > 0;
    if (!this.on && !isBraking) return;
    ahead.setFromMatrixColumn(matrix, 2);
    towardsEye.set(eye.x - matrix.elements[12], eye.y - matrix.elements[13], eye.z - matrix.elements[14]).normalize();
    const facing = ahead.dot(towardsEye), isNarrow = shape.width < 1;
    if (this.on && facing > 0.05) for (const lamp of lamps) this.dot(matrix, lamp, Math.min(1, facing * 1.6) * this.on, 1, 0.92, 0.74, 1.3);
    const red = Math.max(this.on * 0.4, isBraking ? 0.8 : 0);
    if (facing < -0.05 && red) for (const lamp of tails) this.dot(matrix, lamp, Math.min(1, -facing * 1.6) * red, 1, 0.09, 0.05, 0.75);
    if (this.night > LampsFrom && away < LightReach && this.cones.count < this.cones.instanceMatrix.count) {
      wheel.makeScale(isNarrow ? 1.8 : 2.8, 1, isNarrow ? 11 : 17).setPosition(0, 0.06, size[2] * 0.45);
      this.cones.setMatrixAt(this.cones.count++, wheel.premultiply(matrix));
    }
  }

  dot(matrix, [x, y, z], strength, r, g, b, size) {
    if (this.count >= this.sizes.count) return;
    place.set(x, y, z).applyMatrix4(matrix);
    this.places.setXYZ(this.count, place.x, place.y, place.z);
    this.colours.setXYZ(this.count, r * strength, g * strength, b * strength);
    this.sizes.setX(this.count++, size);
  }

  finish() {
    this.dots.visible = this.count > 0;
    this.cones.visible = this.cones.count > 0;
    if (this.dots.visible) {
      this.dots.geometry.setDrawRange(0, this.count);
      send(this.places, this.count * 3);
      send(this.colours, this.count * 3);
      send(this.sizes, this.count);
    }
    if (!this.cones.visible) return;
    this.cones.material.uniforms.strength.value = clamp((this.night - LampsFrom) * 2, 0, 1);
    send(this.cones.instanceMatrix, this.cones.count * 16);
  }
}
