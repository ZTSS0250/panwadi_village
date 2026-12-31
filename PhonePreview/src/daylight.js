// The course of the day: where the sun and the moon stand, and how bright and of which colour everything is.
// The numbers come from Assets/Settings/daylight.json of the Unity project, where DayCycle.cs does the same.
import { Color, DirectionalLight, HemisphereLight, Vector3 } from 'three';
import { air } from './air.js';
import { clamp } from './motion.js';
import { createSky, skyLook } from './sky.js';

const Degrees = Math.PI / 180;
// Hours of the day for the choices in the pause menu.
export const Times = { morning: 7.75, day: 12, evening: 17.45, night: 21.5 };
const Colours = ['light', 'above', 'below', 'haze', 'low', 'high', 'glow'];
const Numbers = ['strength', 'clear', 'end', 'stars', 'lamps'];
// The moon takes over once the sun is so far below the horizon, as the sine of the angle.
const MoonTakesOver = -0.157;
// Lower light would stretch the shadows too far.
const LowestLight = Math.sin(8 * Degrees);

export class Daylight {
  hour;
  /** The clock stands still at the time chosen in the pause menu. */
  isHeld = false;
  look = {};
  /** Where the light comes from: the sun, or the moon at night. */
  towardsLight = new Vector3();
  sun = new DirectionalLight();
  ambient = new HemisphereLight();
  sky = createSky();

  constructor(scene, table) {
    this.table = table;
    this.hour = table.start;
    this.looks = table.looks.map(look => ({ ...look, ...Object.fromEntries(Colours.map(name => [name, new Color(look[name])])) }));
    for (const name of Colours) this.look[name] = new Color();
    this.scene = scene;
    scene.add(this.ambient, this.sun, this.sun.target, this.sky);
  }

  /** 1 in the dark, 0 by day. */
  get darkness() {
    return this.look.lamps;
  }

  /** For example "5:07 pm". */
  get clock() {
    const minutes = Math.floor(this.hour * 60) % 1440, hour = Math.floor(minutes / 60);
    return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
  }

  /** @param choice one of the names in Times, or anything else to let the time run */
  choose(choice) {
    this.isHeld = choice in Times;
    if (this.isHeld) this.hour = Times[choice];
  }

  update(seconds, { cover, rain, flash }) {
    if (!this.isHeld) this.hour = (this.hour + (seconds / 60) * (this.isNight ? this.table.nightHoursPerMinute : this.table.hoursPerMinute)) % 24;
    this.mixLooks();

    const { look, sun, ambient, scene } = this, { sunAt, moonAt } = air;
    sunDirection(this.table, this.hour, sunAt.value);
    // Full moon: it stands opposite the sun.
    moonAt.value.copy(sunAt.value).negate();
    const isMoon = sunAt.value.y < MoonTakesOver;
    this.towardsLight.copy(isMoon ? moonAt.value : sunAt.value);
    if (this.towardsLight.y < LowestLight) this.towardsLight.setY(0).normalize().multiplyScalar(Math.sqrt(1 - LowestLight * LowestLight)).setY(LowestLight);

    // Thick clouds take the sun and the colours away.
    const gloom = clamp((cover - 0.55) / 0.4, 0, 1), dark = 1 - 0.3 * gloom - 0.22 * rain;
    for (const name of ['haze', 'low', 'high', 'above', 'below']) dull(look[name], 0.75 * gloom, name === 'above' || name === 'below' ? 1 + 0.22 * gloom - 0.2 * rain : dark);
    look.glow.multiplyScalar(1 - gloom);
    // three.js divides the light by pi, Unity does not.
    sun.color.copy(look.light);
    sun.intensity = look.strength * (1 - 0.12 * cover) * (1 - 0.95 * gloom) * Math.PI;
    ambient.color.copy(look.above);
    ambient.groundColor.copy(look.below);
    // Without the moon there would be too little left to find the way on a phone.
    ambient.intensity = Math.PI * (1 + 0.45 * gloom * look.stars + 5 * flash);

    air.haze.value.copy(look.haze);
    air.low.value.copy(look.low);
    air.high.value.copy(look.high);
    air.glow.value.copy(look.glow);
    air.cover.value = cover;
    scene.fog.color.copy(look.haze);
    scene.fog.near = look.clear * (1 - 0.85 * rain);
    scene.fog.far = look.end * (1 - 0.45 * rain);
    skyLook.stars.value = look.stars * (1 - gloom);
    skyLook.flash.value = flash;
    skyLook.cloudLight.value.copy(look.light).multiplyScalar(look.strength * (isMoon ? 0.1 : 0.4) * (1 - 0.6 * gloom)).add(look.haze);
    skyLook.cloudShade.value.copy(look.haze).lerp(look.high, 0.4).multiplyScalar(0.82 - 0.2 * rain);
    air.lampLight.value.set(0xffdfae).multiplyScalar(look.lamps * 2.2);
  }

  get isNight() {
    const { nightFrom, nightTo } = this.table;
    return this.hour > nightFrom || this.hour < nightTo;
  }

  /** The two entries of the table around the hour, mixed. */
  mixLooks() {
    const next = Math.max(1, this.looks.findIndex(({ hour }) => hour > this.hour)), a = this.looks[next - 1], b = this.looks[next];
    const share = (this.hour - a.hour) / (b.hour - a.hour);
    for (const name of Colours) this.look[name].copy(a[name]).lerp(b[name], share);
    for (const name of Numbers) this.look[name] = a[name] + (b[name] - a[name]) * share;
  }
}

/** Direction to the sun at this place and season. x is east, y is up, z is south. */
function sunDirection({ latitude, declination, noon }, hour, result) {
  const turn = (hour - noon) * 15 * Degrees, phi = latitude * Degrees, delta = declination * Degrees;
  return result.set(
    -Math.cos(delta) * Math.sin(turn),
    Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(turn),
    Math.sin(phi) * Math.cos(delta) * Math.cos(turn) - Math.cos(phi) * Math.sin(delta));
}

/** Towards a cool grey of the same brightness. */
function dull(colour, share, brightness) {
  const grey = 0.21 * colour.r + 0.72 * colour.g + 0.07 * colour.b;
  colour.r += (grey * 0.96 - colour.r) * share;
  colour.g += (grey - colour.g) * share;
  colour.b += (grey * 1.06 - colour.b) * share;
  colour.multiplyScalar(brightness);
}
