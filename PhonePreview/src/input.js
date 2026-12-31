// Touch controls. Same layout and behaviour as MobileInputManager.cs, VirtualJoystick.cs and TouchLookArea.cs in the Unity project.
import { clamp } from './motion.js';

const DeadZone = 0.12;
// Dragging across the full screen height turns the camera this far, on every screen size.
const DegreesPerScreenHeight = 180;
export const MinSensitivity = 0.3;
export const MaxSensitivity = 2.5;

const element = id => document.getElementById(id);

/** Calls `action` when a finger is lifted on the button. Browsers send no "click" while another finger is on the screen, for example on the joystick. */
export function onTap(id, action) {
  const button = element(id);
  button.addEventListener('pointerup', event => {
    const { left, top, right, bottom } = button.getBoundingClientRect();
    const inside = event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom;
    if (inside && !button.disabled) action();
  });
}

export class TouchInput {
  /** Joystick, length 0 to 1. y is forwards. */
  move = { x: 0, y: 0 };
  run = false;
  sensitivity = 1;

  jumpRequested = false;
  look = { x: 0, y: 0 };
  stickFinger = null;
  /** Where each finger on the look area was last seen. */
  lookFingers = new Map();

  constructor() {
    this.zone = element('stick-zone');
    this.stick = element('stick');
    this.knob = element('knob');
    this.runButton = element('run');

    this.follow(this.zone, event => this.placeStick(event), event => {
      if (event.pointerId === this.stickFinger) this.moveKnob(event);
    }, event => {
      if (event.pointerId === this.stickFinger) this.releaseStick();
    });
    this.follow(element('look'), event => this.lookFingers.set(event.pointerId, event), event => this.turnCamera(event), event => this.lookFingers.delete(event.pointerId));
    this.press(this.runButton, () => this.setRun(!this.run));
    this.press(element('jump'), () => (this.jumpRequested = true));
  }

  /** Reports every finger that lands on an area until it is lifted or the phone takes it away, even when it slides off the area. */
  follow(area, down, move, up) {
    area.addEventListener('pointerdown', event => {
      area.setPointerCapture(event.pointerId);
      down(event);
    });
    area.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) area.addEventListener(type, up);
  }

  press(button, action) {
    this.follow(button, () => {
      button.classList.add('held');
      action();
    }, () => {}, () => button.classList.remove('held'));
  }

  /** Every finger counts, so a hand resting on the edge of the screen does not block the thumb. */
  turnCamera(event) {
    const last = this.lookFingers.get(event.pointerId);
    if (!last) return;
    this.look.x += event.clientX - last.clientX;
    this.look.y += last.clientY - event.clientY;
    this.lookFingers.set(event.pointerId, event);
  }

  /** The stick jumps to wherever the thumb lands, so there is no need to look for it. */
  placeStick(event) {
    if (this.stickFinger !== null) return;
    this.stickFinger = event.pointerId;
    const zone = this.zone.getBoundingClientRect(), radius = this.stick.offsetWidth / 2;
    this.radius = radius;
    this.centre = {
      x: clamp(event.clientX, zone.left + radius, Math.max(zone.left + radius, zone.right - radius)),
      y: clamp(event.clientY, zone.top + radius, Math.max(zone.top + radius, zone.bottom - radius))
    };
    this.stick.style.left = `${this.centre.x - zone.left}px`;
    this.stick.style.top = `${this.centre.y - zone.top}px`;
    this.moveKnob(event);
  }

  moveKnob(event) {
    let x = (event.clientX - this.centre.x) / this.radius, y = (this.centre.y - event.clientY) / this.radius;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }

    this.knob.style.transform = `translate(-50%, -50%) translate(${x * this.radius}px, ${-y * this.radius}px)`;
    const reach = Math.min(1, length);
    const strength = reach <= DeadZone ? 0 : (reach - DeadZone) / (1 - DeadZone) / reach;
    this.move.x = x * strength;
    this.move.y = y * strength;
  }

  /** Run is a switch, so the right thumb stays free for the camera. Lifting the thumb off the stick switches it off. */
  releaseStick() {
    this.stickFinger = null;
    this.move.x = this.move.y = 0;
    this.knob.style.transform = '';
    this.stick.style.left = this.stick.style.top = '';
    this.setRun(false);
  }

  setRun(on) {
    this.run = on;
    this.runButton.classList.toggle('on', on);
  }

  /** Camera turn since the last call, in degrees. */
  takeLook() {
    const scale = (DegreesPerScreenHeight / window.innerHeight) * this.sensitivity;
    const turn = { x: this.look.x * scale, y: this.look.y * scale };
    this.look.x = this.look.y = 0;
    return turn;
  }

  /** True once for each jump press. */
  takeJump() {
    const requested = this.jumpRequested;
    this.jumpRequested = false;
    return requested;
  }

  /** Lets go of everything, for example when the game is paused under the player's thumbs. */
  release() {
    this.releaseStick();
    this.lookFingers.clear();
    this.jumpRequested = false;
    this.look.x = this.look.y = 0;
  }
}
