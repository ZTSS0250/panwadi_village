// Draws people: riders on the vehicles, and everybody who walks, sits or talks in the village. Everyone of one figure is drawn at once.
// The figures come from Assets/Models/People of the Unity project, made by tools/people.mjs. How the bones stand in each picture of a movement is kept in a texture, so that the graphics chip moves the bodies.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DynamicDrawUsage, FloatType, FrontSide, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial, MeshLambertMaterial, NearestFilter,
  Quaternion, RGBADepthPacking, RGBAFormat, SRGBColorSpace, Vector3
} from 'three';
import { inAir } from './air.js';

// Metres from the camera up to which a body has all its triangles.
const DetailDistance = 17;
const MostNear = 16;
const MostFar = 48;
const NumbersPerBone = 12;

/** Reads a file with a header as JSON, followed by numbers. */
function reader(buffer) {
  const headerLength = new Uint32Array(buffer, 0, 1)[0];
  let at = 4 + headerLength;
  return {
    header: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))),
    take(Type, length) {
      const array = new Type(buffer, at, length);
      at += Math.ceil(array.byteLength / 4) * 4;
      return array;
    }
  };
}

const readClips = (clips, bones, take) => clips.map(clip => ({ ...clip, places: take(Float32Array, clip.frames * 3), turns: take(Int16Array, clip.frames * bones * 4) }));

/** The recorded movements that all figures share. */
export function readMovements(buffer) {
  const { header, take } = reader(buffer);
  return readClips(header.clips, header.bones.length, take);
}

/** One figure made by tools/people.html. */
export function readFigure(buffer) {
  const { header, take } = reader(buffer);
  const levels = header.levels.map(({ vertices, indices }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(take(Float32Array, vertices * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(take(Int8Array, vertices * 4), 4, true));
    geometry.setAttribute('uv', new BufferAttribute(take(Uint16Array, vertices * 2), 2, true));
    // Whether it is cloth, and how much of the sky it sees.
    geometry.setAttribute('look', new BufferAttribute(take(Uint8Array, vertices * 4), 4, true));
    geometry.setAttribute('bones', new BufferAttribute(take(Uint8Array, vertices * 4), 4));
    geometry.setAttribute('shares', new BufferAttribute(take(Uint8Array, vertices * 4), 4, true));
    geometry.setIndex(new BufferAttribute(take(Uint16Array, indices), 1));
    return geometry;
  });
  return { ...header, levels, clips: readClips(header.clips, header.bones.length, take) };
}

const place = new Vector3();
const turn = new Quaternion();
const one = new Vector3(1, 1, 1);

/** All people of one figure. */
class Crowd {
  constructor(scene, { name, height, legs, bones, levels, clips, colours, map }, movements) {
    Object.assign(this, { name, height, legs, bones });
    this.colours = Object.values(colours).map(list => list.map(colour => new Color().setStyle(colour, SRGBColorSpace)));
    this.clips = {};
    const all = [...clips, ...movements], rows = all.reduce((sum, { frames }) => sum + frames, 0);
    let row = 0;
    for (const { name: clip, frames, rate, speed } of all) {
      this.clips[clip] = { row, frames, rate, speed: speed && speed * legs };
      row += frames;
    }
    this.postures = new Float32Array(rows * bones.length * NumbersPerBone);
    all.forEach(clip => this.stand(clip, this.clips[clip.name].row));
    const moves = new DataTexture(this.postures, bones.length * 3, rows, RGBAFormat, FloatType);
    moves.minFilter = moves.magFilter = NearestFilter;
    moves.needsUpdate = true;

    const material = clothMaterial(map, moves), shadow = shadowMaterial(moves);
    this.meshes = levels.map((geometry, level) => {
      const most = level ? MostFar : MostNear, mesh = new InstancedMesh(geometry, material, most);
      mesh.name = `${name}_${level}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      for (const [attribute, size] of [['moment', 4], ['first', 3], ['second', 3]]) geometry.setAttribute(attribute, new InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(DynamicDrawUsage));
      mesh.frustumCulled = false;
      mesh.receiveShadow = !level;
      mesh.castShadow = true;
      mesh.customDepthMaterial = shadow;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
  }

  /** Works out for every picture of a movement what each bone does to the skin around it. */
  stand({ frames, places, turns }, firstRow) {
    const { bones, legs, postures } = this;
    this.backs ||= (() => {
      const world = bones.map(() => new Matrix4());
      return bones.map(({ parent, place: at, turn: facing }, i) => {
        world[i].compose(place.fromArray(at), turn.fromArray(facing), one);
        if (parent >= 0) world[i].premultiply(world[parent]);
        return world[i].clone().invert();
      });
    })();
    const world = bones.map(() => new Matrix4()), skin = new Matrix4();
    for (let frame = 0; frame < frames; frame++) {
      bones.forEach(({ parent, place: at }, i) => {
        const from = (frame * bones.length + i) * 4;
        // The root is where the movement puts it, the other bones keep their lengths.
        if (parent < 0) place.fromArray(places, frame * 3).multiplyScalar(legs);
        else place.fromArray(at);
        world[i].compose(place, turn.set(turns[from], turns[from + 1], turns[from + 2], turns[from + 3]).normalize(), one);
        if (parent >= 0) world[i].premultiply(world[parent]);
        const { elements: e } = skin.multiplyMatrices(world[i], this.backs[i]), to = ((firstRow + frame) * bones.length + i) * NumbersPerBone;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) postures[to + r * 4 + c] = e[c * 4 + r];
      });
    }
  }

  begin() {
    for (const mesh of this.meshes) mesh.count = 0;
  }

  /** The rows of the texture for a moment of a movement, and how far it is from the first to the second. */
  momentOf(name, seconds, out) {
    const { row, frames, rate } = this.clips[name], at = (seconds * rate) % frames, first = Math.floor(at);
    out[0] = row + first;
    out[1] = row + ((first + 1) % frames);
    out[2] = at - first;
    return out;
  }

  add(level, matrix, moment, [first, second]) {
    const mesh = this.meshes[level], { count } = mesh, { attributes } = mesh.geometry;
    if (count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(count, matrix);
    attributes.moment.setXYZ(count, moment[0], moment[1], moment[2]);
    const [a, b] = this.colours, [c, d] = [a[first % a.length], b[second % b.length]];
    attributes.first.setXYZ(count, c.r, c.g, c.b);
    attributes.second.setXYZ(count, d.r, d.g, d.b);
    mesh.count++;
  }

  finish() {
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      // Only what is in use goes to the graphics chip.
      for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.geometry.attributes.moment, 4], [mesh.geometry.attributes.first, 3], [mesh.geometry.attributes.second, 3]]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * size);
        attribute.needsUpdate = true;
      }
    }
  }
}

const moment = [0, 0, 0];

export class People {
  /** @param track wraps each promise to show progress */
  static async load(track, getFile, loadTexture) {
    // So far only riders are shown: no children, and nobody who walks. Their postures are in their own files.
    const names = (await (await getFile('people.json')).json()).filter(name => !/^(boy|girl)/.test(name)), buffer = async name => (await getFile(name)).arrayBuffer();
    const files = await Promise.all(names.map(name => track(Promise.all([buffer(`person_${name}.bin`), loadTexture(`person_${name}`)]))));
    return { movements: [], figures: files.map(([file, map]) => ({ ...readFigure(file), map })) };
  }

  constructor(scene, { movements, figures }) {
    this.crowds = Object.fromEntries(figures.map(figure => [figure.name, new Crowd(scene, figure, movements.filter(({ name }) => name.startsWith(figure.name.startsWith('woman') || figure.name === 'girl' ? 'f_' : 'm_')))]));
  }

  begin() {
    for (const crowd of Object.values(this.crowds)) crowd.begin();
  }

  /** @param clothes two numbers that choose the colours of the garments */
  add(name, matrix, movement, seconds, clothes, away) {
    const crowd = this.crowds[name];
    crowd.add(away < DetailDistance ? 0 : 1, matrix, crowd.momentOf(movement, seconds, moment), clothes);
  }

  finish() {
    for (const crowd of Object.values(this.crowds)) crowd.finish();
  }
}

/** Moves each corner with up to four bones, between two pictures of a movement. */
function moving(shader, moves) {
  shader.uniforms.moves = { value: moves };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
attribute vec4 bones, shares, moment;
uniform highp sampler2D moves;
vec4 along, upward, outward;
void takePosture() {
  along = upward = outward = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float share = shares[i];
    if (share == 0.0) continue;
    int x = int(bones[i] + 0.5) * 3, one = int(moment.x + 0.5), other = int(moment.y + 0.5);
    along += share * mix(texelFetch(moves, ivec2(x, one), 0), texelFetch(moves, ivec2(x, other), 0), moment.z);
    upward += share * mix(texelFetch(moves, ivec2(x + 1, one), 0), texelFetch(moves, ivec2(x + 1, other), 0), moment.z);
    outward += share * mix(texelFetch(moves, ivec2(x + 2, one), 0), texelFetch(moves, ivec2(x + 2, other), 0), moment.z);
  }
}`)
    .replace('#include <begin_vertex>', `#ifndef USE_POSTURE
  takePosture();
#endif
  vec4 still = vec4(position, 1.0);
  vec3 transformed = vec3(dot(along, still), dot(upward, still), dot(outward, still));`);
}

/** Cloth has no colour in the picture: red is how bright the first garment is, green the second, blue what stays white. */
function clothMaterial(map, moves) {
  return inAir(new MeshLambertMaterial({ map, shadowSide: FrontSide }), { kind: 'people', wetting: 0.12, change(shader) {
    moving(shader, moves);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n#define USE_POSTURE\nattribute vec4 look;\nattribute vec3 first, second;\nvarying vec2 vCloth;\nvarying vec3 vFirst, vSecond;')
      .replace('#include <beginnormal_vertex>', `takePosture();
vec3 objectNormal = vec3(dot(along.xyz, normal), dot(upward.xyz, normal), dot(outward.xyz, normal));
vCloth = look.xz;
vFirst = first;
vSecond = second;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCloth;\nvarying vec3 vFirst, vSecond;')
      .replace('#include <map_fragment>', `vec3 seen = texture2D(map, vMapUv).rgb;
// Cloth of usual brightness is stored at half of the light.
vec3 cloth = min(vec3(1.0), 2.0 * (seen.r * vFirst + seen.g * vSecond + seen.b * vec3(0.86)));
diffuseColor.rgb *= mix(seen, cloth, step(0.5, vCloth.x)) * mix(0.42, 1.0, vCloth.y);`);
  } });
}

function shadowMaterial(moves) {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.onBeforeCompile = shader => moving(shader, moves);
  material.customProgramCacheKey = () => 'people in the shadow';
  return material;
}
