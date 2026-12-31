// Picture size, shadows and the number of rain drops. Steps down until the phone keeps up and remembers what worked.
// Each start tries one step sharper, so one hot or busy moment does not spoil the picture for good. After a crash
// it takes one step down instead, because the phone was short of memory.

const Levels = [
  { pixels: 2.0e6, shadows: true, drops: 1 },
  { pixels: 1.4e6, shadows: true, drops: 1 },
  { pixels: 1.0e6, shadows: true, drops: 0.8 },
  { pixels: 0.7e6, shadows: true, drops: 0.65 },
  { pixels: 0.7e6, shadows: false, drops: 0.5 },
  { pixels: 0.45e6, shadows: false, drops: 0.35 }
];
const LevelKey = 'picture_level';
// Milliseconds between frames that still feel smooth: about 42 frames per second.
const SmoothFrame = 24;
// Loading and menus are not a fair sample, so the first moments after them do not count.
const SettleMilliseconds = 400;
const CheckMilliseconds = 1000;

/** Drawn pixels per page pixel, never more than the screen has. */
function pixelRatio(level) {
  return Math.min(window.devicePixelRatio, Math.sqrt(Levels[level].pixels / (window.innerWidth * window.innerHeight)));
}

export class Picture {
  frames = [];
  time = 0;
  /** Usual time between two frames in milliseconds, for the pause menu. */
  frameTime = 0;

  constructor(renderer, camera, { sun, weather }, afterCrash) {
    this.renderer = renderer;
    this.camera = camera;
    this.sun = sun;
    this.rain = weather.drops;
    const last = Number(localStorage.getItem(LevelKey)) || 0;
    this.level = Math.max(0, Math.min(Levels.length - 1, afterCrash ? last + 1 : last - 1));
    window.addEventListener('resize', () => this.apply());
    this.apply();
  }

  apply() {
    localStorage.setItem(LevelKey, this.level);
    const width = window.innerWidth, height = window.innerHeight;
    this.renderer.setPixelRatio(pixelRatio(this.level));
    this.renderer.setSize(width, height, false);
    this.sun.castShadow = Levels[this.level].shadows;
    this.rain.share = Levels[this.level].drops;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.restart();
  }

  /** Forgets the measured frames. */
  restart() {
    this.frames.length = 0;
    this.time = 0;
  }

  /** Call for every frame drawn while playing. */
  measure(milliseconds) {
    this.time += milliseconds;
    if (this.time < SettleMilliseconds) return;
    this.frames.push(milliseconds);
    if (this.time < SettleMilliseconds + CheckMilliseconds) return;

    this.frameTime = this.frames.sort((a, b) => a - b)[this.frames.length >> 1];
    this.frames.length = 0;
    this.time = SettleMilliseconds;
    if (this.frameTime <= SmoothFrame || this.level === Levels.length - 1) return;

    const from = this.level;
    this.level += this.frameTime > SmoothFrame * 1.7 ? 2 : 1;
    // Several levels look the same on a small screen.
    while (this.level < Levels.length - 1 && pixelRatio(this.level) === pixelRatio(from) && Levels[this.level].shadows === Levels[from].shadows) this.level++;
    this.level = Math.min(Levels.length - 1, this.level);
    this.apply();
  }

  describe() {
    const { width, height } = this.renderer.domElement;
    const rate = this.frameTime ? `, ${Math.round(1000 / this.frameTime)} frames per second` : '';
    return `${width} × ${height}${rate}${this.sun.castShadow ? '' : ', no shadows'}`;
  }
}
