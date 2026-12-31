// Same rules and numbers as ThirdPersonCameraController.cs and ThirdPersonCameraSettings.cs in the Unity project.
import { clamp, smoothDamp } from './motion.js';

const Degrees = Math.PI / 180;
const Distance = 3.6;
const PivotHeight = 1.5;
const Shoulder = 0.35;
const FollowTime = 0.05;
const MinPitch = -25 * Degrees;
const MaxPitch = 60 * Degrees;
const StartPitch = 12 * Degrees;
const BallRadius = 0.2;
// Closer than the player's own radius: with his back to a wall there is no more room than this.
const MinDistance = 0.1;
// The player would fill the screen when the camera is closer than this.
const HideDistance = 0.8;
const ReturnTime = 0.25;

const ArmLength = Math.hypot(Distance, Shoulder);
const ProbeStep = 0.1;

export class FollowCamera {
  /** Compass direction the camera looks in, in radians. */
  yaw = 0;
  /** Positive looks down. */
  pitch = StartPitch;
  distance = ArmLength;
  pivot = { x: 0, y: 0, z: 0 };
  speeds = { x: 0, y: 0, z: 0, distance: 0 };
  arm = { x: 0, y: 0, z: 0 };

  constructor(camera, solids, player) {
    this.camera = camera;
    this.solids = solids;
    this.player = player;
    camera.rotation.order = 'YXZ';
  }

  /** Places the camera directly behind the player without any smoothing. */
  snapBehindPlayer() {
    const { position, heading } = this.player;
    this.yaw = heading;
    this.pitch = StartPitch;
    this.pivot.x = position.x;
    this.pivot.y = position.y + PivotHeight;
    this.pivot.z = position.z;
    this.speeds = { x: 0, y: 0, z: 0, distance: 0 };
    this.distance = ArmLength;
    this.place(0);
  }

  /** @param look turn since the last frame in degrees: x to the right, y upwards */
  update(look, seconds) {
    this.yaw += look.x * Degrees;
    this.pitch = clamp(this.pitch - look.y * Degrees, MinPitch, MaxPitch);
    const { position } = this.player;
    this.pivot.x = smoothDamp(this.pivot.x, position.x, this.speeds, 'x', FollowTime, seconds);
    this.pivot.y = smoothDamp(this.pivot.y, position.y + PivotHeight, this.speeds, 'y', FollowTime, seconds);
    this.pivot.z = smoothDamp(this.pivot.z, position.z, this.speeds, 'z', FollowTime, seconds);
    this.place(seconds);
  }

  place(seconds) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), level = Math.cos(this.pitch);
    // From the pivot to the camera: to the right of the shoulder, then back.
    this.arm.x = (cos * Shoulder - sin * level * Distance) / ArmLength;
    this.arm.y = (Math.sin(this.pitch) * Distance) / ArmLength;
    this.arm.z = (sin * Shoulder + cos * level * Distance) / ArmLength;

    // Move in at once so a wall is never crossed; ease back out so the view does not jump.
    const clear = Math.max(this.clearLength(), MinDistance);
    if (clear <= this.distance) {
      this.distance = clear;
      this.speeds.distance = 0;
    } else if (seconds > 0) {
      this.distance = smoothDamp(this.distance, clear, this.speeds, 'distance', ReturnTime, seconds);
    }

    const { pivot, arm, distance } = this;
    this.camera.position.set(pivot.x + arm.x * distance, pivot.y + arm.y * distance, pivot.z + arm.z * distance);
    this.camera.rotation.set(-this.pitch, -this.yaw, 0);
  }

  /** Whether there is room to see the player from behind. */
  get seesPlayer() {
    return this.distance > HideDistance;
  }

  clearLength() {
    for (let length = ProbeStep; length < ArmLength + ProbeStep; length += ProbeStep) {
      if (!this.touchesAt(Math.min(length, ArmLength))) continue;

      let free = length - ProbeStep, blocked = Math.min(length, ArmLength);
      for (let i = 0; i < 6; i++) {
        const middle = (free + blocked) / 2;
        if (this.touchesAt(middle)) blocked = middle;
        else free = middle;
      }

      return free;
    }

    return ArmLength;
  }

  touchesAt(length) {
    const { pivot, arm } = this;
    return this.solids.touches(pivot.x + arm.x * length, pivot.y + arm.y * length, pivot.z + arm.z * length, BallRadius);
  }
}
