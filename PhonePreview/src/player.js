// Same rules and numbers as PlayerController.cs and PlayerMovementSettings.cs in the Unity project.
import { angleBetween, clamp, smoothDamp } from './motion.js';

const WalkSpeed = 1.6;
const RunSpeed = 4;
const Acceleration = 8;
const Deceleration = 12;
const TurnTime = 0.12;
const JumpHeight = 0.9;
const Gravity = -20;
const GroundedGrace = 0.12;
// Small downward push that keeps the character on the ground when walking down slopes.
const GroundStick = -4;

const Radius = 0.33;
// Slightly less than the body, so standing against a block never counts as standing on it.
const Support = Radius - 0.02;
const Height = 1.8;
const StepHeight = 0.35;
const LongestStep = 0.1;
// Distance from the edge of the map to the inside of the invisible wall.
const EdgeWall = 8;

export class Player {
  /** Feet. x is east, z is south. */
  position = { x: 0, y: 0, z: 0 };
  /** Compass direction in radians: 0 is north, a quarter turn is east. */
  heading = 0;
  /** Real speed after collisions, so the legs stop when a wall stops the player. */
  speed = 0;

  velocity = { x: 0, y: 0, z: 0 };
  turning = { speed: 0 };
  grounded = true;
  sinceGrounded = 0;

  constructor(solids) {
    this.solids = solids;
  }

  /** @param y height of the feet, if it is known */
  teleport(x, z, heading, y) {
    const p = this.position;
    this.moveTo(x, z);
    p.y = this.solids.floor(p.x, p.z, (y === undefined ? this.solids.standingHeight(p.x, p.z) : y) + StepHeight, Support);
    this.heading = heading;
    this.speed = 0;
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.turning.speed = 0;
    this.grounded = true;
    this.sinceGrounded = 0;
  }

  /** @param move joystick, length 0 to 1, y is forwards */
  update(move, run, jump, cameraYaw, seconds) {
    const sin = Math.sin(cameraYaw), cos = Math.cos(cameraYaw);
    const x = cos * move.x + sin * move.y, z = sin * move.x - cos * move.y;

    this.steer(x, z, run ? RunSpeed : WalkSpeed, seconds);
    if (x * x + z * z < 0.0001) this.turning.speed = 0;
    else this.heading = smoothDamp(this.heading, this.heading + angleBetween(this.heading, Math.atan2(x, -z)), this.turning, 'speed', TurnTime, seconds);

    const fromX = this.position.x, fromZ = this.position.z;
    this.walk(this.velocity.x * seconds, this.velocity.z * seconds);
    this.speed = Math.hypot(this.position.x - fromX, this.position.z - fromZ) / seconds;
    this.fall(jump, seconds);
  }

  steer(x, z, speed, seconds) {
    const v = this.velocity;
    const speedingUp = (x * x + z * z) * speed * speed > v.x * v.x + v.z * v.z;
    const dx = x * speed - v.x, dz = z * speed - v.z, distance = Math.hypot(dx, dz);
    const step = (speedingUp ? Acceleration : Deceleration) * seconds;
    const share = distance <= step ? 1 : step / distance;
    v.x += dx * share;
    v.z += dz * share;
  }

  /** Not beyond the invisible walls around the map. */
  moveTo(x, z) {
    const { place } = this.solids;
    this.position.x = clamp(x, place.west + EdgeWall + Radius, place.east - EdgeWall - Radius);
    this.position.z = clamp(z, -place.north + EdgeWall + Radius, -place.south - EdgeWall - Radius);
  }

  walk(dx, dz) {
    const p = this.position;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / LongestStep));
    for (let i = 0; i < steps; i++) {
      const x = p.x, y = p.y, z = p.z;
      this.moveTo(p.x + dx / steps, p.z + dz / steps);
      if (!this.solids.pushOut(p, Radius, p.y + StepHeight, p.y + Height)) {
        p.x = x;
        p.z = z;
        return;
      }

      // Climb with each small step, so a slope never turns into a wall.
      if (this.grounded) p.y = Math.max(y, this.solids.floor(p.x, p.z, y + StepHeight, Support));
    }
  }

  fall(jump, seconds) {
    const p = this.position, v = this.velocity;
    if (this.grounded) {
      this.sinceGrounded = 0;
      if (v.y < 0) v.y = GroundStick;
    } else {
      this.sinceGrounded += seconds;
    }

    if (jump && this.sinceGrounded <= GroundedGrace) {
      v.y = Math.sqrt(-2 * Gravity * JumpHeight);
      this.sinceGrounded = Infinity;
    }

    v.y += Gravity * seconds;
    const head = p.y + Height;
    p.y += v.y * seconds;
    if (v.y > 0) {
      const ceiling = this.solids.ceiling(p.x, p.z, head, Support);
      if (p.y + Height > ceiling) {
        p.y = ceiling - Height;
        v.y = 0;
      }
    }

    const floor = this.solids.floor(p.x, p.z, Math.max(p.y, head - Height) + StepHeight, Support);
    this.grounded = v.y <= 0 && p.y <= floor;
    if (p.y < floor) p.y = floor;
  }
}
