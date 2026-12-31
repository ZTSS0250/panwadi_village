// Falling drops around the camera and small splashes on the ground around the player.
import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';
import { air } from './air.js';

const Drops = 2600;
// The drops fill a box around the camera: this far to each side, and this high.
const Reach = 9;
const Height = 8;
const Speed = 9;
const Splashes = 110;
const SplashSeconds = 0.28;
const SplashReach = 9;
// Ground up to this much higher than the player's feet counts.
const StepHeight = 1.5;

export class Rain {
  /** Share of the drops that this phone can draw, 0 to 1. */
  share = 1;
  next = 0;
  owed = 0;

  constructor(scene, solids) {
    this.solids = solids;
    this.streaks = streaks();
    this.splashes = splashes();
    scene.add(this.streaks, this.splashes);
  }

  update(seconds, strength, camera, player) {
    this.streaks.visible = this.splashes.visible = strength > 0;
    if (strength === 0) return;

    this.streaks.geometry.instanceCount = Math.round(Drops * strength * this.share);
    this.streaks.material.uniforms.eye.value.copy(camera.position);
    // They get lighter or darker with the sky behind them.
    this.streaks.material.uniforms.strength.value = this.splashes.material.uniforms.strength.value = strength;

    const at = this.splashes.geometry.attributes.at;
    this.owed += (seconds * strength * Splashes) / SplashSeconds;
    for (; this.owed >= 1; this.owed--) {
      const angle = Math.random() * 2 * Math.PI, away = Math.sqrt(Math.random()) * SplashReach;
      const x = player.x + Math.cos(angle) * away, z = player.z + Math.sin(angle) * away;
      at.setXYZW(this.next, x, this.solids.floor(x, z, player.y + StepHeight, 0.01) + 0.015, z, air.clock.value);
      this.next = (this.next + 1) % Splashes;
    }

    at.needsUpdate = true;
  }
}

function streaks() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: Drops * 4 }, Math.random), 4));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { clock: air.clock, haze: air.haze, eye: { value: new Vector3() }, strength: { value: 0 } },
    vertexShader: `attribute vec4 seed;
uniform vec3 eye;
uniform float clock;
varying float vFade;
void main() {
  const vec3 box = vec3(${(Reach * 2).toFixed(1)}, ${Height.toFixed(1)}, ${(Reach * 2).toFixed(1)});
  float speed = ${Speed.toFixed(1)} * (0.85 + 0.3 * seed.w);
  vec3 falling = vec3(0.13, -1.0, 0.06), spot = seed.xyz * box + falling * speed * clock;
  // The box moves with the camera, the drops do not.
  spot = mod(spot - eye + 0.5 * box, box) - 0.5 * box;
  vec3 along = -normalize(falling) * (0.28 + 0.22 * seed.w), across = normalize(cross(along, spot)) * 0.0065;
  float away = length(spot);
  vFade = smoothstep(${Reach.toFixed(1)}, ${(Reach * 0.45).toFixed(1)}, away) * smoothstep(0.5, 1.6, away) * (1.0 - 0.7 * position.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (spot + along * position.y + across * position.x), 1.0);
}`,
    fragmentShader: `uniform vec3 haze;
uniform float strength;
varying float vFade;
void main() {
  gl_FragColor = vec4(haze * 1.25 + 0.03, vFade * (0.25 + 0.3 * strength));
  #include <colorspace_fragment>
}`
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/** Rings that grow on the ground and vanish. */
function splashes() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const at = new InstancedBufferAttribute(new Float32Array(Splashes * 4).fill(-1e3), 4);
  at.setUsage(DynamicDrawUsage);
  geometry.setAttribute('at', at);
  geometry.instanceCount = Splashes;
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { clock: air.clock, haze: air.haze, strength: { value: 0 } },
    vertexShader: `attribute vec4 at;
uniform float clock;
varying vec2 vPlace;
varying float vAge;
void main() {
  vAge = (clock - at.w) / ${SplashSeconds.toFixed(2)};
  vPlace = position.xz;
  gl_Position = projectionMatrix * viewMatrix * vec4(at.xyz + position * (0.02 + 0.07 * vAge) * step(vAge, 1.0), 1.0);
}`,
    fragmentShader: `uniform vec3 haze;
uniform float strength;
varying vec2 vPlace;
varying float vAge;
void main() {
  float ring = smoothstep(0.55, 0.85, length(vPlace)) * smoothstep(1.0, 0.9, length(vPlace));
  gl_FragColor = vec4(haze * 1.3 + 0.03, ring * (1.0 - vAge) * 0.75 * strength);
  #include <colorspace_fragment>
}`
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}
