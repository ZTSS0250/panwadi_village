// Phone preview of PANWADI: THE HOMECOMING. Shows the Unity project's village, character and controls without Unity.
import { Matrix4, PerspectiveCamera, WebGLRenderer } from 'three';
import { FollowCamera } from './followCamera.js';
import { FootShadows } from './footShadows.js';
import { Hero } from './hero.js';
import { MaxSensitivity, MinSensitivity, onTap, TouchInput } from './input.js';
import { clamp } from './motion.js';
import { Picture } from './picture.js';
import { arrivalPoint, positionText, satelliteLink, streetViewLink } from './place.js';
import { Player } from './player.js';
import { Sounds } from './sounds.js';
import { VillageMap } from './villageMap.js';
import { getFile, World } from './world.js';

const TitleSeconds = 3;
const FadeSeconds = 1;
// Screens faster than 90 Hz show every second frame: smoother than the phone's battery is worth.
const ShortestFrame = 10.5;
const LongestStep = 0.1;
const SaveEverySeconds = 5;
const SensitivityKey = 'look_sensitivity';
const PositionKey = 'last_position';
const RecoveredKey = 'recovered_at';
// What a tap on the buttons for time, weather and sound goes through.
const Choices = {
  time: [['auto', 'Time: goes by'], ['morning', 'Time: morning'], ['day', 'Time: midday'], ['evening', 'Time: evening'], ['night', 'Time: night']],
  weather: [['auto', 'Weather: changes'], ['clear', 'Weather: clear'], ['cloudy', 'Weather: cloudy'], ['rain', 'Weather: rain']],
  sound: [['on', 'Sound: on'], ['off', 'Sound: off']]
};
// In the middle of the old village. The preview adds this short cut because the walk from the bus stop takes minutes.
const AmongHouses = { x: 52, z: 3 };

const element = id => document.getElementById(id);
/** The phone threw the page out of memory and it was opened again. */
const afterCrash = location.search.includes('recover');
// Provided by MainActivity.java; missing when the page is opened in a normal browser.
const android = window.PanwadiApp;

class Game {
  state = 'loading';
  titleTime = Infinity;
  lastFrame = 0;
  sinceSave = 0;

  constructor(renderer, world, hero, recordings) {
    this.renderer = renderer;
    renderer.shadowMap.enabled = true;
    this.world = world;
    this.hero = hero;
    this.camera = new PerspectiveCamera(60, 1, 0.1, 900);
    this.player = new Player(world.solids);
    this.follow = new FollowCamera(this.camera, world.solids, this.player);
    this.input = new TouchInput();
    this.picture = new Picture(renderer, this.camera, world, afterCrash);
    this.map = new VillageMap(world.place, world.plan, world.outlines, world.satellite, world.solids, spot => this.travel(spot));
    this.footShadows = new FootShadows(hero, world.solids);
    this.sounds = new Sounds(recordings, world);
    this.footShadows.onStep = () => this.sounds.step(this.player.speed);
    world.scene.add(hero.root, hero.bag, this.footShadows.root);

    this.connectMenus();
    this.goTo(arrivalPoint(world.place));
    this.prepareEverything();
  }

  /**
   * Sends everything to the graphics chip now, while the menu covers the view, or the picture would stop for a moment when something first appears:
   * lights that only burn at night, the rain, and all surfaces once with and once without shadows.
   */
  prepareEverything() {
    const { daylight, weather, sun, vehicles } = this.world, { hour } = daylight, { rain } = weather;
    vehicles.move(0, this.player.position, daylight);
    daylight.hour = 20;
    weather.rain = 1;
    for (let i = 0; i < 2; i++) {
      sun.castShadow = !sun.castShadow;
      this.draw(0);
      this.showUnseen();
    }

    daylight.hour = hour;
    weather.rain = rain;
    this.draw(0);
  }

  /** Draws every kind of vehicle and person that is not in sight just now, but as small as a point. */
  showUnseen() {
    const { scene } = this.world, point = new Matrix4().makeScale(0, 0, 0), unseen = [];
    scene.traverse(mesh => {
      if (!mesh.visible && (mesh.isInstancedMesh || mesh.isPoints)) unseen.push(mesh);
    });
    for (const mesh of unseen) {
      mesh.visible = true;
      if (!mesh.isInstancedMesh) continue;
      mesh.count = 1;
      mesh.setMatrixAt(0, point);
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.needsUpdate = true;
    }

    this.renderer.render(scene, this.camera);
    for (const mesh of unseen) mesh.visible = false;
  }

  /** A button that goes on to the next choice with each tap. The choice is kept for the next start. */
  connectChoice(id, apply) {
    const choices = Choices[id], key = `choice_${id}`;
    let at = Math.max(0, choices.findIndex(([name]) => name === localStorage.getItem(key)));
    const show = isTapped => {
      const [name, label] = choices[at];
      element(id).textContent = label;
      localStorage.setItem(key, name);
      apply(name, isTapped);
    };
    onTap(id, () => {
      at = (at + 1) % choices.length;
      show(true);
      // The picture behind the menu shows what has been chosen.
      this.draw(0);
    });
    show(false);
  }

  connectMenus() {
    const { world } = this;
    for (const line of document.querySelectorAll('.attribution')) line.textContent = this.world.place.attribution;
    onTap('play', () => this.arrive());
    onTap('quit', () => android?.quit());
    onTap('show-sources', () => this.show('sources'));
    onTap('close-sources', () => this.show('menu'));
    onTap('pause', () => this.pause());
    onTap('resume', () => this.show('exploring'));
    onTap('to-menu', () => this.show('menu'));
    onTap('to-stop', () => this.travel(arrivalPoint(this.world.place)));
    onTap('to-village', () => this.travel(this.map.standNear(AmongHouses)));
    onTap('open-map', () => this.openMap());
    onTap('close-map', () => this.show('paused'));
    onTap('street-view', () => openMaps(streetViewLink(this.world.place, this.player.position, this.follow.yaw)));
    onTap('satellite', () => openMaps(satelliteLink(this.world.place, this.player.position)));

    this.connectChoice('time', choice => world.daylight.choose(choice));
    this.connectChoice('weather', (choice, isTapped) => {
      world.weather.choose(choice);
      if (choice !== 'auto' || isTapped) world.weather.settle();
    });
    this.connectChoice('sound', choice => this.sounds.switch(choice === 'on'));

    const slider = element('sensitivity');
    slider.min = MinSensitivity;
    slider.max = MaxSensitivity;
    slider.value = this.input.sensitivity = clamp(Number(localStorage.getItem(SensitivityKey)) || 1, MinSensitivity, MaxSensitivity);
    slider.oninput = () => {
      this.input.sensitivity = Number(slider.value);
      localStorage.setItem(SensitivityKey, slider.value);
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
  }

  show(state) {
    this.state = state;
    element('menu').hidden = state !== 'menu';
    element('controls').hidden = state !== 'exploring';
    element('paused').hidden = state !== 'paused';
    element('map').hidden = state !== 'map';
    element('sources').hidden = state !== 'sources';
    this.input.release();
    this.picture.restart();
    this.lastFrame = 0;
    this.renderer.setAnimationLoop(state === 'exploring' ? time => this.frame(time) : null);
    if (state === 'exploring') this.sounds.play();
    else this.sounds.rest();
    android?.setPlaying(state === 'exploring');
  }

  arrive() {
    this.goTo(arrivalPoint(this.world.place));
    this.titleTime = 0;
    this.show('exploring');
  }

  travel(spot) {
    this.goTo(spot);
    this.titleTime = TitleSeconds + FadeSeconds;
    this.show('exploring');
  }

  openMap() {
    this.show('map');
    this.map.open(this.player);
  }

  goTo({ x, y, z, heading }) {
    this.player.teleport(x, z, heading, y);
    this.follow.snapBehindPlayer();
  }

  pause() {
    if (this.state !== 'exploring') return;
    this.save();
    element('location').textContent = `You are at ${positionText(this.world.place, this.player.position)}`;
    element('details').textContent = `${element('guessed').textContent}. ${this.picture.describe()}`;
    this.show('paused');
  }

  /** Android's back button. Returns false when the app should close. */
  back() {
    if (this.state === 'exploring') this.pause();
    else if (this.state === 'map') this.show('paused');
    else if (this.state === 'sources') this.show('menu');
    else if (this.state === 'paused') this.show('exploring');
    else return false;
    return true;
  }

  frame(time) {
    const elapsed = time - this.lastFrame;
    if (elapsed < ShortestFrame) return;
    if (this.lastFrame) this.picture.measure(elapsed);
    const seconds = this.lastFrame ? Math.min(elapsed / 1000, LongestStep) : 1 / 60;
    this.lastFrame = time;

    this.world.vehicles.move(seconds, this.player.position, this.world.daylight);
    this.player.update(this.input.move, this.input.run, this.input.takeJump(), this.follow.yaw, seconds);
    this.follow.update(this.input.takeLook(), seconds);
    this.fadeTitle(seconds);
    this.draw(seconds);
    this.sounds.update(seconds, this.player.position, this.follow.yaw);
    this.showClock();

    this.sinceSave += seconds;
    if (this.sinceSave > SaveEverySeconds) this.save();
  }

  draw(seconds) {
    const { position, heading, speed } = this.player;
    this.hero.update(position, heading, speed, seconds);
    this.footShadows.update(position, heading);
    this.hero.setVisible(this.follow.seesPlayer);
    this.world.update(this.camera, position, heading, this.follow.yaw, seconds);
    this.renderer.render(this.world.scene, this.camera);
  }

  showClock() {
    const { clock } = this.world.daylight;
    if (clock === this.clock) return;
    this.clock = clock;
    element('clock').textContent = ` · ${clock}`;
  }

  fadeTitle(seconds) {
    if (this.titleTime > TitleSeconds + FadeSeconds) return;
    this.titleTime += seconds;
    const left = clamp((TitleSeconds + FadeSeconds - this.titleTime) / FadeSeconds, 0, 1);
    element('title').hidden = left === 0;
    element('title').style.opacity = left;
  }

  /** The position is only used to carry on after the phone has thrown the page out of memory. */
  save() {
    this.sinceSave = 0;
    const { position: { x, y, z }, heading } = this.player;
    localStorage.setItem(PositionKey, JSON.stringify({ x, y, z, heading, hour: this.world.daylight.hour }));
  }

  carryOn() {
    const last = JSON.parse(localStorage.getItem(PositionKey));
    this.goTo(last || arrivalPoint(this.world.place));
    if (last && last.hour && !this.world.daylight.isHeld) this.world.daylight.hour = last.hour;
    this.show('exploring');
    this.draw(0);
    this.pause();
  }
}

/** The phone opens the link in the Google Maps app, or in the browser. */
function openMaps(link) {
  if (android) android.openMaps(link);
  else window.open(link);
}

/** The graphics chip may need a moment to come back after a crash, so this tries a few times. */
async function createRenderer() {
  const canvas = element('view');
  const options = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' };
  let reason = '';
  canvas.addEventListener('webglcontextcreationerror', event => { reason = event.statusMessage; });
  for (let attempt = 0; attempt < 6; attempt++) {
    const context = canvas.getContext('webgl2', options);
    if (context) return new WebGLRenderer({ canvas, context, ...options });
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  throw new Error(`This phone could not start WebGL 2. Please update "Android System WebView" and "Chrome" in the Play Store, then open the preview again. ${reason}`);
}

/** Loads the page afresh when the phone has taken the graphics memory away, for example after a long stay in the background. */
function recoverFromLostPicture() {
  const reload = () => {
    const now = Date.now(), last = Number(localStorage.getItem(RecoveredKey));
    localStorage.setItem(RecoveredKey, now);
    if (now - last < 30000) window.showProblem('The phone keeps running out of graphics memory. Please press Back, close other apps, then open the preview again.');
    else location.replace('index.html?recover');
  };
  element('view').addEventListener('webglcontextlost', () => {
    // In the background the phone needs its memory for another app.
    if (document.hidden) document.addEventListener('visibilitychange', reload, { once: true });
    else reload();
  });
}

async function start() {
  const renderer = await createRenderer();
  recoverFromLostPicture();

  let wanted = 0, arrived = 0;
  const track = promise => {
    wanted++;
    return promise.then(value => {
      arrived++;
      element('play').textContent = `Loading ${Math.round((arrived / wanted) * 100)}%`;
      return value;
    });
  };
  const [world, hero, recordings, licences] = await Promise.all([World.load(track), Hero.load(track), Sounds.load(track, getFile), track(getFile('LICENSES.txt').then(answer => answer.text()))]);
  element('licences').textContent = licences;
  const game = new Game(renderer, world, hero, recordings);
  element('play').textContent = 'Explore the village';
  element('play').disabled = false;
  game.show('menu');
  if (afterCrash) game.carryOn();

  // Called by MainActivity.java.
  window.goBack = () => element('problem').hidden && game.back();
  window.pauseGame = () => game.pause();
  return game;
}

window.game = start();
window.game.catch(error => window.showProblem(error.message, error.stack));
