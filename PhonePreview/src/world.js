// Draws the village: ground, houses, roads and trees, in the light and the weather of the moment.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Fog, FrontSide, LinearFilter, LinearMipmapLinearFilter, LinearMipmapNearestFilter, Mesh,
  MeshLambertMaterial, MirroredRepeatWrapping, RepeatWrapping, RGBAFormat, Scene, ShaderChunk, SRGBColorSpace, Texture, Vector3
} from 'three';
import { air, inAir } from './air.js';
import { Birds } from './birds.js';
import { Daylight } from './daylight.js';
import { Lamps, readLampPicture } from './lamps.js';
import { People } from './people.js';
import { Solids } from './solids.js';
import { Trees } from './trees.js';
import { Vehicles } from './vehicles.js';
import { Weather } from './weather.js';

const HeightSamples = 1025;
const CoverSamples = 1024;
const GroundLayers = [['ground_crop', 8], ['ground_soil', 8], ['ground_dirt', 6], ['ground_scrub', 8]];
// Roads whose colour has to fit the ground beside them.
const DustyRoads = ['road_lane', 'road_village'];
// How strongly the satellite picture colours the ground, 0 to 1.
const SeenColours = 0.65;
// Groups of houses further away than this are drawn without slabs, steel rods and other small parts, as in the Unity project.
const DetailDistance = 170;
// Ground further away than this gets fewer triangles, and cables are no longer drawn. Metres to the edge of the group.
const FineGroundDistance = 200;
// Haze hides everything beyond this.
const FarthestView = 870;
const CableDistance = 90;
// The shadow map covers a square around the player, mostly in front of the camera.
const ShadowReach = 30;
const ShadowAhead = 16;
// Towards its border the shadows get lighter, over this share of its width. Otherwise they would end in a straight line that turns with the camera.
const ShadowFade = 0.12;
// The picture of the walls shows this many metres. Close to the camera its dots become visible, so fine grain is added that repeats every GrainSize metres.
const AtlasMetres = 24;
const GrainSize = 0.7;
const GrainDots = 256;

// Whatever casts shadows has to keep a little distance from them, or it would shade itself. Other surfaces set SHADOW_GAP to 0, so that shadows begin right where somebody stands.
const changeChunk = (name, from, to) => { ShaderChunk[name] = ShaderChunk[name].replace(from, to); };
changeChunk('shadowmap_vertex', 'directionalLightShadows[ i ].shadowNormalBias', '$& * SHADOW_GAP');
changeChunk('lights_fragment_begin', 'directionalLightShadow.shadowBias', '$& * SHADOW_GAP');
changeChunk('shadowmap_pars_fragment', 'return mix( 1.0, shadow, shadowIntensity );', `vec2 border = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
			return mix( 1.0, shadow, shadowIntensity * smoothstep( 0.0, ${ShadowFade}, min( border.x, border.y ) ) );`);
for (const name of ['shadowmap_pars_vertex', 'shadowmap_pars_fragment']) changeChunk(name, /^/, '#ifndef SHADOW_GAP\n#define SHADOW_GAP 1.0\n#endif\n');

export async function getFile(name) {
  const response = await fetch(name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response;
}

export async function loadTexture(name, { repeat = false, color = true, sharpness = 4 } = {}) {
  const image = new Image();
  image.src = `${name}.jpg`;
  await image.decode();
  const texture = new Texture(image);
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = sharpness;
  texture.needsUpdate = true;
  return texture;
}

export class World {
  scene = new Scene();
  houses = [];
  ground = [];
  cables = [];

  /** Loads every file at once. `track` wraps each promise to show progress. */
  static async load(track) {
    const buffer = async name => (await getFile(name)).arrayBuffer();
    const json = async name => (await getFile(name)).json();
    const [vehicles, people, place, plan, solids, trees, daylight, lamps, birds, perches, ground, village, night, mask, clouds, ...images] = await Promise.all([
      Vehicles.load(track, getFile, loadTexture), People.load(track, getFile, loadTexture),
      ...['place.json', 'plan.json', 'solids.json', 'trees.json', 'daylight.json', 'lamps.json', 'birds.json', 'perches.json'].map(name => track(json(name))), ...['ground.bin', 'village.bin', 'night.bin'].map(name => track(buffer(name))),
      track(loadTexture('foliage_mask', { color: false })), track(loadTexture('clouds', { repeat: true, color: false })),
      ...['building_atlas', 'temple_atlas', 'foliage', 'sign_bus_stop', 'satellite', 'window_light'].map(name => track(loadTexture(name))),
      ...['road_highway', 'road_village', 'road_lane', 'rail_ballast', 'concrete'].map(name => track(loadTexture(name, { repeat: true, sharpness: 6 }))),
      ...GroundLayers.map(([name]) => track(loadTexture(name, { repeat: true })))
    ]);
    const names = ['building_atlas', 'temple_atlas', 'foliage', 'sign_bus_stop', 'satellite', 'window_light', 'road_highway', 'road_village', 'road_lane', 'rail_ballast', 'concrete', ...GroundLayers.map(([name]) => name)];
    const textures = { foliage_mask: mask };
    names.forEach((name, i) => { textures[name] = images[i]; });
    air.clouds.value = clouds;
    readLampPicture(night);
    return new World({ place, plan, solids, trees, daylight, lamps, birds, perches, ground, village, vehicles, people }, textures);
  }

  constructor({ place, plan, solids, trees, daylight, lamps, birds, perches, ground, village, vehicles, people }, textures) {
    this.place = place;
    this.plan = plan;
    // Without the bus shelter and the bridges.
    this.outlines = solids.shapes.slice(0, solids.houses).map(({ p }) => p);
    this.satellite = textures.satellite.image;
    this.solids = new Solids(place, new Int16Array(ground, 0, HeightSamples * HeightSamples), solids);
    this.scene.fog = new Fog(0xffffff, 150, FarthestView);
    this.daylight = new Daylight(this.scene, daylight);
    this.weather = new Weather(this.scene, this.solids);
    this.lamps = new Lamps(this.scene, lamps);
    this.sun = this.daylight.sun;
    this.castShadows();

    const colourAsSeen = seenColours(place, new Uint8Array(ground, HeightSamples * HeightSamples * 2), textures);
    const materials = new Map();
    const material = (surface, castsShadow) => {
      // The simple houses cast the shadows of the detailed ones.
      const isFlat = !castsShadow && surface !== 'building_atlas', key = `${surface} ${isFlat}`;
      if (!materials.has(key)) materials.set(key, surfaceMaterial(surface, isFlat, textures, colourAsSeen));
      return materials.get(key);
    };
    const treeShapes = {};
    for (const { name, material: surface, solid, shadow, near, geometry } of readMeshes(village)) {
      const tree = /^(Tree_.+)_(Near|Far)$/.exec(name);
      if (tree) (treeShapes[tree[1]] ||= {})[tree[2].toLowerCase()] = geometry;
      else if (near) this.addGround(geometry, near, material(surface, shadow));
      else if (/^(Lamps_glass|Windows_)/.test(name)) this.lamps.add(this.scene, name, geometry, textures.window_light);
      else if (surface === 'temple_flag') this.addMesh(name, geometry, flagMaterial(textures.temple_atlas, geometry), solid, shadow);
      else this.addMesh(name, geometry, material(surface, shadow), solid, shadow);
    }

    this.trees = new Trees(this.scene, place, trees, treeShapes, textures);
    this.birds = new Birds(this.scene, birds, perches, this.solids);
    this.people = new People(this.scene, people);
    this.vehicles = new Vehicles(this.scene, vehicles, this.solids, this.people);
  }

  castShadows() {
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.set(1024, 1024);
    Object.assign(shadow.camera, { left: -ShadowReach, right: ShadowReach, top: ShadowReach, bottom: -ShadowReach, near: 1, far: 220 });
    shadow.bias = -0.0006;
    shadow.normalBias = 0.05;
  }

  addMesh(name, geometry, material, solid, castShadow) {
    const mesh = this.add(name, geometry, material);
    mesh.receiveShadow = !name.startsWith('Water_');
    mesh.castShadow = castShadow;
    if (/^Houses_.*_Near$/.test(name)) this.houses.push({ near: mesh });
    if (/^Houses_.*_Far$/.test(name)) this.useForShadows(Object.assign(this.houses[this.houses.length - 1], { far: mesh, isNear: false }));
    if (name.startsWith('Cables_')) this.cables.push(mesh);
    if (solid && /^(Road|Lanes|Ballast)_/.test(name)) this.solids.addSurface(geometry.attributes.position.array, geometry.index.array);
  }

  add(name, geometry, material) {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** The simple houses are good enough for the shadows of the detailed ones. Close to the camera they are left out of the picture itself. */
  useForShadows(group) {
    const { geometry } = group.far, all = geometry.index.count;
    group.far.onBeforeShadow = () => geometry.setDrawRange(0, all);
    group.far.onAfterShadow = () => geometry.setDrawRange(0, group.isNear ? 0 : all);
  }

  /** The index lists the triangles for the foreground first, then the fewer ones for the distance. */
  addGround(geometry, near, material) {
    const mesh = this.add('Ground', geometry, material);
    mesh.receiveShadow = true;
    this.ground.push({ mesh, near });
    const distant = new BufferGeometry();
    Object.assign(distant, { attributes: geometry.attributes, index: geometry.index, boundingSphere: geometry.boundingSphere });
    distant.setDrawRange(near, Infinity);
    this.mirrorBeyondEdges(distant, material);
  }

  /** The mapped area ends in a straight cut. Its mirror image carries the fields on into the haze, as a backdrop nobody can reach. */
  mirrorBeyondEdges(geometry, material) {
    const { west, east, south, north } = this.place;
    const { center, radius } = geometry.boundingSphere;
    const mirrors = [[2 * west, 0], [2 * east, 0], [0, -2 * north], [0, -2 * south], [2 * west, -2 * north], [2 * west, -2 * south], [2 * east, -2 * north], [2 * east, -2 * south]];
    for (const [x, z] of mirrors) {
      const beyond = Math.max(
        x === 0 ? 0 : x < 0 ? west - (x - center.x) : x - center.x - east,
        z === 0 ? 0 : z < 0 ? -north - (z - center.z) : z - center.z + south);
      if (beyond - radius > FarthestView) continue;

      const copy = this.add('Backdrop', geometry, material);
      copy.scale.set(x === 0 ? 1 : -1, 1, z === 0 ? 1 : -1);
      copy.position.set(x, 0, z);
      copy.updateMatrix();
    }
  }

  /** Call before drawing: lets time pass, picks how much detail is drawn and keeps the sky and the shadows around the camera. */
  update(camera, player, heading, yaw, seconds) {
    const awayFrom = ({ geometry: { boundingSphere } }) => boundingSphere.distanceToPoint(camera.position);
    this.weather.update(seconds, camera, player);
    this.daylight.update(seconds, this.weather);
    this.daylight.sky.position.copy(camera.position);
    this.lamps.update(this.daylight, this.scene.fog);
    this.birds.update(seconds, { x: player.x, y: player.y, z: player.z, heading }, this.daylight, this.weather);
    this.people.begin();
    this.vehicles.update(seconds, camera, player, this.daylight, this.weather);
    this.people.finish();
    this.trees.update(camera.position);
    for (const { mesh, near } of this.ground) {
      if (awayFrom(mesh) < FineGroundDistance) mesh.geometry.setDrawRange(0, near);
      else mesh.geometry.setDrawRange(near, Infinity);
    }

    for (const mesh of this.cables) mesh.visible = awayFrom(mesh) < CableDistance;
    for (const group of this.houses) {
      group.isNear = group.near.geometry.boundingSphere.center.distanceTo(camera.position) < DetailDistance;
      group.near.visible = group.far.castShadow = group.isNear;
      group.far.onAfterShadow();
    }

    if (!this.sun.castShadow) return;

    const target = this.sun.target.position.set(player.x + Math.sin(yaw) * ShadowAhead, player.y, player.z - Math.cos(yaw) * ShadowAhead), { towardsLight } = this.daylight;
    snapToTexels(target, towardsLight, (2 * ShadowReach) / this.sun.shadow.mapSize.x);
    this.sun.position.copy(target).addScaledVector(towardsLight, 110);
  }
}

const right = new Vector3();
const up = new Vector3();

/** Moves the shadow map in whole texels, otherwise shadow edges crawl while walking. */
function snapToTexels(point, towardsLight, texel) {
  right.set(-towardsLight.z, 0, towardsLight.x).normalize();
  up.crossVectors(right, towardsLight);
  const x = point.dot(right), y = point.dot(up);
  point.addScaledVector(right, Math.round(x / texel) * texel - x).addScaledVector(up, Math.round(y / texel) * texel - y);
}

function* readMeshes(buffer) {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength)));
  let at = 4 + headerLength;
  const take = (Type, length) => {
    const array = new Type(buffer, at, length);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };

  for (const { name, material, solid, shadow, near, vertices, uv, indices, small } of header) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(take(Float32Array, vertices * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(take(Int8Array, vertices * 4), 4, true));
    if (uv !== 'none') geometry.setAttribute('uv', new BufferAttribute(take(uv === 'unit' ? Uint16Array : Float32Array, vertices * 2), 2, uv === 'unit'));
    geometry.setIndex(new BufferAttribute(take(small ? Uint16Array : Uint32Array, indices), 1));
    geometry.computeBoundingSphere();
    yield { name, material, solid, shadow, near, geometry };
  }
}

/** Average colour of a picture, as light. */
function averageColour({ image }) {
  const canvas = document.createElement('canvas'), size = (canvas.width = canvas.height = 32), pen = canvas.getContext('2d');
  pen.drawImage(image, 0, 0, size, size);
  const { data } = pen.getImageData(0, 0, size, size), sum = new Color(0, 0, 0), pixel = new Color();
  for (let i = 0; i < data.length; i += 4) sum.add(pixel.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, SRGBColorSpace));
  return sum.multiplyScalar(4 / data.length);
}

/**
 * Prepares the colours of the satellite picture for the ground and the roads in it. Returns a function that adds them to a shader. "paint" is the code that paints the surface itself.
 * It can use `share`, how much of each ground texture covers the spot. One pixel of the picture shows 10 m, so its colour is compared with everything that lies around the spot.
 * Dirt between fields keeps its own colour, because there the picture mostly saw plants.
 */
function seenColours(place, shares, textures) {
  const pixels = new Uint8Array(CoverSamples * CoverSamples * 4);
  for (let from = 0, to = 0; to < pixels.length; from += 3, to += 4) {
    pixels[to] = shares[from];
    pixels[to + 1] = shares[from + 1];
    pixels[to + 2] = shares[from + 2];
    pixels[to + 3] = Math.max(0, 255 - shares[from] - shares[from + 1] - shares[from + 2]);
  }

  const cover = new DataTexture(pixels, CoverSamples, CoverSamples, RGBAFormat);
  cover.magFilter = LinearFilter;
  cover.minFilter = LinearMipmapNearestFilter;
  cover.generateMipmaps = true;
  // Goes with mirrorBeyondEdges.
  cover.wrapS = cover.wrapT = MirroredRepeatWrapping;
  cover.needsUpdate = true;

  // On average the ground stays as bright as its textures.
  const colours = GroundLayers.map(([name]) => averageColour(textures[name])), brightness = ({ r, g, b }) => 0.21 * r + 0.72 * g + 0.07 * b;
  const total = [0, 0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) for (let layer = 0; layer < 4; layer++) total[layer] += pixels[i + layer];
  const usual = colours.reduce((sum, colour, layer) => sum + (brightness(colour) * total[layer]) / (pixels.length / 4) / 255, 0);
  const gain = usual / brightness(averageColour(textures.satellite));
  textures.satellite.wrapS = textures.satellite.wrapT = MirroredRepeatWrapping;

  const dirt = GroundLayers.findIndex(([name]) => name === 'ground_dirt');
  return (shader, paint) => {
    Object.assign(shader.uniforms, { cover: { value: cover }, satellite: { value: textures.satellite }, colours: { value: colours }, gain: { value: gain } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz * vec2(1.0, -1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform vec3 colours[4];\nuniform float gain;\nuniform sampler2D cover, satellite;')
      .replace('#include <map_fragment>', `vec2 spot = (vGround - vec2(${place.west.toFixed(1)}, ${place.south.toFixed(1)})) / ${(place.east - place.west).toFixed(1)};
vec2 onCover = (spot * ${(CoverSamples - 1).toFixed(1)} + 0.5) / ${CoverSamples.toFixed(1)};
// The spot itself, 8 m and 32 m around it.
vec4 share = textureLod(cover, onCover, 0.0), around = textureLod(cover, onCover, 2.0), wide = textureLod(cover, onCover, 4.0);
${paint}
diffuseColor.rgb *= mix(vec3(1.0), clamp(texture2D(satellite, spot).rgb * gain / (${mixOf('around', i => `colours[${i}]`)}), 0.4, 2.2), ${SeenColours} * mix(1.0, wide[${dirt}], share[${dirt}]));`);
  };
}

const mixOf = (shares, colourOf) => GroundLayers.map((_, i) => `${colourOf(i)} * ${shares}[${i}]`).join(' + ');

/** "surface" is the name of a texture or a colour. */
function surfaceMaterial(surface, isFlat, textures, colourAsSeen) {
  const material = surface === 'ground' ? groundMaterial(colourAsSeen, textures)
    : surface === 'building_atlas' ? wallMaterial(textures.building_atlas)
    : surface.startsWith('water') ? waterMaterial(surface.slice(5))
    : DustyRoads.includes(surface) ? dustyMaterial(colourAsSeen, textures[surface])
    : surface === 'foliage' ? inAir(new MeshLambertMaterial({ map: textures.foliage, alphaMap: textures.foliage_mask, alphaTest: 0.5, side: DoubleSide }), { kind: 'twigs' })
    : inAir(new MeshLambertMaterial(surface.startsWith('#') ? { color: surface } : { map: textures[surface] }), surface === 'road_highway' ? { puddles: '0.5' } : {});
  // Casting shadows from the sunny side closes the thin gap of light under walls.
  material.shadowSide = FrontSide;
  if (isFlat) material.defines.SHADOW_GAP = '0.0';
  return material;
}

/** Cloth that waves in the wind. The left edge of its picture is at the pole. */
function flagMaterial(map, geometry) {
  const { uv } = geometry.attributes, across = Array.from({ length: uv.count }, (_, i) => uv.getX(i)), left = Math.min(...across), width = Math.max(...across) - left;
  return inAir(new MeshLambertMaterial({ map }), { kind: 'flags', change(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float clock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float loose = (uv.x - ${left.toFixed(5)}) / ${width.toFixed(5)}, beat = clock * 5.2 + position.x * 0.7;
// The wind blows towards 118 degrees, as in TempleMesh.cs.
transformed += loose * (vec3(-0.47, 0.0, 0.88) * (0.13 * sin(beat - loose * 6.0) + 0.05 * sin(beat * 1.7 - loose * 9.0)) + vec3(0.0, 0.05 * sin(beat * 0.6 - loose * 3.0), 0.0));`);
  } });
}

/** Four repeating textures, mixed by how much of each covers the spot. */
function groundMaterial(colourAsSeen, textures) {
  return inAir(new MeshLambertMaterial(), {
    kind: 'ground', wetting: 0.42, puddles: 'share[1] * 0.6 + share[2]',
    change(shader) {
      GroundLayers.forEach(([name], i) => (shader.uniforms[`layer${i}`] = { value: textures[name] }));
      colourAsSeen(shader, `diffuseColor.rgb = ${mixOf('share', i => `texture2D(layer${i}, vGround / ${GroundLayers[i][1].toFixed(1)}).rgb`)};`);
      shader.fragmentShader = `uniform sampler2D ${GroundLayers.map((_, i) => `layer${i}`).join(', ')};\n${shader.fragmentShader}`;
    }
  });
}

/** A road full of the dust that lies beside it. */
function dustyMaterial(colourAsSeen, map) {
  return inAir(new MeshLambertMaterial({ map }), { kind: 'dusty', wetting: 0.42, puddles: '1.0', change: shader => colourAsSeen(shader, '#include <map_fragment>') });
}

/** Walls and roofs, with grain where the dots of the picture would show. */
function wallMaterial(map) {
  const size = map.image.width, grain = { value: grainTexture() };
  return inAir(new MeshLambertMaterial({ map }), { kind: 'walls', wetting: 0.22, change(shader) {
    shader.uniforms.grain = grain;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grain;')
      .replace('#include <map_fragment>', `#include <map_fragment>
// How many dots of the picture lie in one on the screen.
vec2 dots = fwidth(vMapUv) * ${size.toFixed(1)};
float most = max(dots.x, dots.y);
if (most < 0.9) diffuseColor.rgb *= 1.0 + smoothstep(0.9, 0.3, most) * (textureLod(grain, vMapUv * ${(AtlasMetres / GrainSize).toFixed(3)}, log2(most * ${((AtlasMetres / GrainSize * GrainDots) / size).toFixed(3)})).r - 0.5);`);
  } });
}

/** Repeating noise made of fine and coarser dots. */
function grainTexture() {
  const size = GrainDots, pixels = new Uint8Array(size * size * 4);
  const random = (x, y) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (x, y, spacing) => {
    const count = size / spacing, i = Math.floor(x / spacing), j = Math.floor(y / spacing), u = x / spacing - i, v = y / spacing - j;
    const at = (a, b) => random(((i + a) % count) + spacing * 97, (j + b) % count);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  for (let y = 0, at = 0; y < size; y++) {
    for (let x = 0; x < size; x++, at += 4) {
      pixels[at] = 255 * (0.4 * random(x, y) + 0.35 * smooth(x, y, 4) + 0.25 * smooth(x, y, 16));
    }
  }

  const texture = new DataTexture(pixels, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Flat water that mirrors the sky, more so the flatter you look at it. */
function waterMaterial(color) {
  return inAir(new MeshLambertMaterial({ color }), { kind: 'water', wetting: 0, change(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;\nuniform vec3 haze, high;\nuniform float clock;')
      .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
vec2 ripple = 0.012 * smoothstep(90.0, 15.0, length(vViewPosition)) * (sin(vWater.x * vec2(2.3, 1.7) + vWater.y * vec2(1.1, 2.9) + clock * 0.9) + sin(vWater.x * vec2(-3.1, 4.3) + vWater.y * vec2(4.7, -1.3) - clock * 1.3));
vec3 normal = normalize((viewMatrix * vec4(ripple.x, 1.0, ripple.y, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `vec3 eye = normalize(vViewPosition);
vec3 mirrored = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
outgoingLight = mix(outgoingLight, mix(haze, high, smoothstep(0.0, 0.6, mirrored.y)), 0.05 + 0.7 * pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 3.0));
#include <opaque_fragment>`);
  } });
}
