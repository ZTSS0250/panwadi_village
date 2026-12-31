// The businessman: model, idle / walk / run animation and the travel bag.
import { AnimationMixer, BoxGeometry, FrontSide, Group, Mesh, MeshLambertMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inAir } from './air.js';
import { clamp } from './motion.js';
import { getFile, loadTexture } from './world.js';

const WalkSpeed = 1.6;
const RunSpeed = 4;
// Speed at which each clip's feet stay planted, measured from the original clips.
const WalkClipSpeed = 1.4;
const RunClipSpeed = 3.07;
// Slower than this he stands still.
const MovingSpeed = 0.15;
const BlendTime = 0.12;
const BagOffset = 0.05;

export class Hero {
  /** Follows the player's feet and heading. */
  root = new Group();
  bag = new Group();
  materials = [];
  /** The bones at his ankles and toes. */
  feet = {};
  smoothSpeed = 0;
  moving = 0;
  step = 0;

  static async load(track) {
    const parse = async () => new GLTFLoader().parseAsync(await (await getFile('businessman.glb')).arrayBuffer(), '');
    const [model, ...textures] = await Promise.all([
      track(parse()),
      ...['body_color', 'body_normal', 'head_color', 'head_normal'].map(name => track(loadTexture(`businessman_${name}`, { color: name.endsWith('color') })))
    ]);
    return new Hero(model, { m016_body: textures.slice(0, 2), m016_head: textures.slice(2, 4) });
  }

  constructor({ scene: model, animations }, textures) {
    model.traverse(part => {
      if (part.name === 'Bip01_R_Finger2') this.grip = part;
      if (/^Bip01_[LR]_(Foot|Toe0)$/.test(part.name)) this.feet[part.name] = part;
      if (!part.isMesh) return;
      const [map, normalMap] = textures[part.material.name];
      // His sunny side casts the shadow, so that it begins right at his shoes.
      part.material = inAir(new MeshStandardMaterial({ map, normalMap, roughness: 0.75, shadowSide: FrontSide }));
      this.materials.push(part.material);
      part.castShadow = part.receiveShadow = true;
      // He is always in view, and his bounds would have to follow the animation.
      part.frustumCulled = false;
    });
    // The model is in centimetres and faces south.
    model.scale.setScalar(0.01);
    model.rotation.y = Math.PI;
    this.root.add(model);
    this.buildBag();

    this.mixer = new AnimationMixer(model);
    this.actions = {};
    for (const clip of animations) this.actions[clip.name] = this.mixer.clipAction(clip).play();
    this.actions.Walk.timeScale = this.actions.Run.timeScale = 0;
    this.update({ x: 0, y: 0, z: 0 }, 0, 0, 0);
  }

  buildBag() {
    // Without any shine: on sides this flat it would cover the whole bag at once.
    const leather = inAir(new MeshLambertMaterial({ color: 0x49352a, shadowSide: FrontSide }));
    this.materials.push(leather);
    for (const [x, y, z, width, height, depth] of [[0, -0.3, 0, 0.17, 0.3, 0.46], [0, -0.01, 0, 0.025, 0.025, 0.2], [0, -0.08, 0.09, 0.02, 0.15, 0.02], [0, -0.08, -0.09, 0.02, 0.15, 0.02]]) {
      const part = new Mesh(new BoxGeometry(width, height, depth), leather);
      part.position.set(x, y, z);
      part.castShadow = part.receiveShadow = true;
      this.bag.add(part);
    }
  }

  update(position, heading, speed, seconds) {
    this.root.position.set(position.x, position.y, position.z);
    this.root.rotation.y = -heading;
    this.animate(speed, seconds);

    // The bag hangs from the hand but stays upright, like a real held bag.
    this.root.updateMatrixWorld(true);
    this.grip.getWorldPosition(this.bag.position);
    this.bag.position.x += Math.cos(heading) * BagOffset;
    this.bag.position.z += Math.sin(heading) * BagOffset;
    this.bag.rotation.y = -heading;
  }

  /** Hidden, he still casts his shadow. */
  setVisible(visible) {
    for (const material of this.materials) material.colorWrite = material.depthWrite = visible;
  }

  animate(speed, seconds) {
    const { Idle, Walk, Run } = this.actions;
    const share = seconds / BlendTime;
    this.smoothSpeed += (speed - this.smoothSpeed) * Math.min(1, share);
    this.moving = clamp(this.moving + (speed > MovingSpeed ? share : -share), 0, 1);

    // Walking and running share one step cycle, so the feet always agree while one fades into the other.
    const running = clamp((this.smoothSpeed - WalkSpeed) / (RunSpeed - WalkSpeed), 0, 1);
    const walkCycle = (Walk.getClip().duration * WalkClipSpeed) / WalkSpeed, runCycle = (Run.getClip().duration * RunClipSpeed) / RunSpeed;
    const slowness = clamp(this.smoothSpeed / WalkSpeed, 0.4, 1);
    this.step = (this.step + (seconds * slowness) / (walkCycle + (runCycle - walkCycle) * running)) % 1;
    Walk.time = this.step * Walk.getClip().duration;
    Run.time = this.step * Run.getClip().duration;

    Idle.weight = 1 - this.moving;
    Walk.weight = this.moving * (1 - running);
    Run.weight = this.moving * running;
    this.mixer.update(seconds);
  }
}
