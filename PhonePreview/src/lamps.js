// The lights of the village at night: lit windows, bulbs and lamps with their glow. Their light on walls and ground comes from a picture made by tools/night.mjs, see air.js.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, LinearFilter, Mesh, MeshBasicMaterial, Points, RGBAFormat, ShaderMaterial } from 'three';
import { air } from './air.js';

// Lamps on poles reach further than bulbs.
const StreetReach = 10;
const GlassByDay = new Color(0xb9b9b2);
const GlassAtNight = new Color(0xfff0d2);
// People switch the light on one after the other, and go to bed one after the other: for each group of windows the darkness at which it is lit, and the hours in between which it is dark.
const Windows = [{ from: 0.45, darkFrom: 25, darkTo: 25 }, { from: 0.7, darkFrom: 23.2, darkTo: 4.9 }, { from: 0.9, darkFrom: 21.8, darkTo: 5.6 }];

const fogUniforms = { near: { value: 0 }, far: { value: 1 } };

/** Reads the picture that says how much light of the lamps falls on each spot. */
export function readLampPicture(buffer) {
  const header = new DataView(buffer), width = header.getInt32(0, true), depth = header.getInt32(4, true);
  const texture = new DataTexture(new Uint8Array(buffer, 24), width, depth, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  air.lampMap.value = texture;
  air.lampArea.value.set(header.getFloat32(8, true), header.getFloat32(12, true), 1 / header.getFloat32(16, true), 1 / header.getFloat32(20, true));
}

export class Lamps {
  windows = [];

  /** @param lamps metres east, height, metres north and reach of each lamp */
  constructor(scene, lamps) {
    const count = lamps.length / 4, positions = new Float32Array(count * 3), sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions.set([lamps[i * 4], lamps[i * 4 + 1], -lamps[i * 4 + 2]], i * 3);
      sizes[i] = lamps[i * 4 + 3] > StreetReach ? 4.2 : 2.2;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('size', new BufferAttribute(sizes, 1));
    this.glow = new Points(geometry, glowMaterial());
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 2;
    this.glow.onBeforeRender = renderer => { this.glow.material.uniforms.halfHeight.value = renderer.domElement.height / 2; };
    scene.add(this.glow);
  }

  /** The glass of all lamps in one mesh, or one group of lit windows. */
  add(scene, name, geometry, picture) {
    const isGlass = name === 'Lamps_glass';
    const mesh = new Mesh(geometry, isGlass ? (this.glass = new MeshBasicMaterial({ color: GlassByDay })) : windowMaterial(picture));
    mesh.matrixAutoUpdate = false;
    if (!isGlass) {
      mesh.renderOrder = 2;
      this.windows.push(mesh);
    }

    scene.add(mesh);
  }

  update({ look, hour }, { near, far }) {
    fogUniforms.near.value = near;
    fogUniforms.far.value = far;
    const on = look.lamps;
    this.glow.visible = on > 0;
    this.glow.material.uniforms.strength.value = on;
    this.glass.color.copy(GlassByDay).lerp(GlassAtNight, on);
    this.windows.forEach((mesh, i) => {
      const { from, darkFrom, darkTo } = Windows[i];
      mesh.visible = on > from && !(hour > darkFrom || (darkTo < 12 && hour < darkTo));
    });
  }
}

function glowMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { ...fogUniforms, strength: { value: 0 }, halfHeight: { value: 200 } },
    vertexShader: `attribute float size;
uniform float halfHeight, near, far;
varying float vShare;
void main() {
  vec4 spot = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * spot;
  float away = max(0.5, -spot.z), wanted = size * projectionMatrix[1][1] * halfHeight / away;
  // From afar a lamp stays a small dot and gets weaker instead of smaller.
  gl_PointSize = clamp(wanted, 2.5, 220.0);
  vShare = min(1.0, wanted / 2.5) * (1.0 - smoothstep(near, far, away));
}`,
    fragmentShader: `uniform float strength;
varying float vShare;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float glow = 0.9 * smoothstep(0.07, 0.03, away) + 0.34 * pow(max(0.0, 1.0 - away), 3.5);
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * (glow * vShare * strength), 1.0);
}`
  });
}

/** Light that is added to the painted window behind it. */
function windowMaterial(picture) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { ...fogUniforms, picture: { value: picture } },
    vertexShader: `uniform float near, far;
varying vec2 vPlace;
varying float vShare;
void main() {
  vec4 spot = modelViewMatrix * vec4(position, 1.0);
  vPlace = uv;
  vShare = 1.0 - smoothstep(near, far, -spot.z);
  gl_Position = projectionMatrix * spot;
}`,
    fragmentShader: `uniform sampler2D picture;
varying vec2 vPlace;
varying float vShare;
void main() {
  gl_FragColor = vec4(texture2D(picture, vPlace).rgb * (vShare * 0.85), 1.0);
}`
  });
}
