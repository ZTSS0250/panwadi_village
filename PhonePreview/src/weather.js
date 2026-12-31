// The weather: how many clouds there are, when it rains, how wet the ground is, and lightning.
import { air } from './air.js';
import { clamp } from './motion.js';
import { Rain } from './rain.js';

// Share of the sky that the clouds cover, and how hard it rains. Keep in step with WeatherController.cs in the Unity project.
const Kinds = {
  clear: { cover: 0.22, rain: 0 },
  cloudy: { cover: 0.62, rain: 0 },
  rain: { cover: 1, rain: 1 }
};
// Seconds that each kind lasts when it changes by itself, and what comes next.
const Course = [['clear', 200, 320], ['cloudy', 60, 110], ['rain', 80, 130], ['cloudy', 40, 80]];
const SecondsToCloudOver = 25;
const SecondsToStartRaining = 8;
const SecondsToGetWet = 14;
const SecondsToDry = 75;
// It rains only once the sky is nearly covered.
const RainyCover = 0.86;
const LightningEvery = [14, 40];

export class Weather {
  cover = Kinds.clear.cover;
  rain = 0;
  /** Lightning, 0 to 1. */
  flash = 0;
  /** Set by whoever wants to hear about lightning. */
  onLightning = null;

  constructor(scene, solids) {
    this.drops = new Rain(scene, solids);
    this.choose('auto');
  }

  /** @param choice one of the names in Kinds, or anything else to let the weather change by itself */
  choose(choice) {
    this.isHeld = choice in Kinds;
    this.step = 0;
    this.begin(this.isHeld ? choice : Course[0][0]);
  }

  begin(kind) {
    this.kind = kind;
    const [, shortest, longest] = Course[this.step];
    this.left = shortest + (longest - shortest) * Math.random();
    this.untilLightning = LightningEvery[0];
  }

  /** Chosen weather is there at once, without waiting for clouds to come. */
  settle() {
    Object.assign(this, Kinds[this.kind]);
    air.wet.value = this.rain;
  }

  update(seconds, camera, player) {
    this.left -= seconds;
    if (!this.isHeld && this.left < 0) {
      this.step = (this.step + 1) % Course.length;
      this.begin(Course[this.step][0]);
    }

    const { cover, rain } = Kinds[this.kind];
    this.cover = approach(this.cover, cover, seconds / SecondsToCloudOver);
    this.rain = approach(this.rain, this.cover > RainyCover ? rain : 0, seconds / SecondsToStartRaining);
    const { wet } = air;
    wet.value = this.rain > 0.2 ? approach(wet.value, 1, (seconds * this.rain) / SecondsToGetWet) : approach(wet.value, 0, seconds / SecondsToDry);
    air.clock.value += seconds;
    this.thunder(seconds);
    this.drops.update(seconds, this.rain, camera, player);
  }

  thunder(seconds) {
    this.flash = Math.max(0, this.flash - seconds * 4);
    if (this.rain < 0.9) return;
    this.untilLightning -= seconds;
    if (this.untilLightning > 0) return;
    this.untilLightning = LightningEvery[0] + (LightningEvery[1] - LightningEvery[0]) * Math.random();
    this.flash = 0.35 + 0.4 * Math.random();
    this.onLightning?.();
  }
}

const approach = (value, target, step) => value + clamp(target - value, -step, step);
