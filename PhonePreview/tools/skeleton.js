// A body that can be posed: puts hands and feet where they belong. Used by people.html for all postures that no recording shows, such as riding a motorcycle.
// Metres, x to the left of the body, y up, z to the front.
import { Matrix4, Quaternion, Vector3 } from 'three';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const vector = v => (v.isVector3 ? v.clone() : new Vector3(...v));

export const pitch = degrees => new Quaternion().setFromAxisAngle(X, (degrees * Math.PI) / 180); // forward
export const yaw = degrees => new Quaternion().setFromAxisAngle(Y, (degrees * Math.PI) / 180); // to the left
export const roll = degrees => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (degrees * Math.PI) / 180); // to the right

export class Body {
  /** @param bones [{ name, parent (number or -1), place: Vector3, turn: Quaternion }], each relative to its parent, in the posture of the model */
  constructor(bones) {
    this.bones = bones.map(({ name, parent, place, turn }) => ({ name, parent, place: place.clone(), turn: turn.clone(), at: new Vector3(), facing: new Quaternion() }));
    this.numbers = Object.fromEntries(bones.map(({ name }, i) => [name, i]));
    this.start = bones;
    this.update();
    /** The posture of the model: where each bone is and how it is turned. */
    this.rest = this.bones.map(({ at, facing }) => ({ at: at.clone(), facing: facing.clone() }));
  }

  reset() {
    this.bones.forEach((bone, i) => {
      bone.place.copy(this.start[i].place);
      bone.turn.copy(this.start[i].turn);
    });
    this.update();
    return this;
  }

  update() {
    for (const { parent, place, turn, at, facing } of this.bones) {
      const above = parent < 0 ? null : this.bones[parent];
      at.copy(place);
      facing.copy(turn);
      if (!above) continue;
      at.applyQuaternion(above.facing).add(above.at);
      facing.premultiply(above.facing);
    }
  }

  bone(name) {
    const bone = this.bones[this.numbers[name]];
    if (!bone) throw new Error(`No bone "${name}".`);
    return bone;
  }

  at(name) {
    return this.bone(name).at.clone();
  }

  /** Sets how a bone is turned in the world. */
  set(name, facing) {
    const bone = this.bone(name);
    bone.turn.copy(facing);
    if (bone.parent >= 0) bone.turn.premultiply(this.bones[bone.parent].facing.clone().invert());
    this.update();
  }

  /** Turns a bone and everything that hangs on it. The rotation is given in the world. */
  turn(name, rotation) {
    this.set(name, rotation.clone().multiply(this.bone(name).facing));
  }

  /** Turned like in the posture of the model, and then by this rotation. */
  hold(name, rotation) {
    this.set(name, rotation.clone().multiply(this.rest[this.numbers[name]].facing));
  }

  /** The hips at a place, the whole body turned. */
  sit(place, rotation = new Quaternion()) {
    this.hold('root', rotation);
    const { place: root } = this.bone('root');
    root.add(vector(place).sub(this.at('pelvis')));
    this.update();
  }

  /** Turns a bone so that the way to its child leads in a direction. */
  point(name, child, direction) {
    const now = this.at(child).sub(this.at(name)).normalize();
    this.turn(name, new Quaternion().setFromUnitVectors(now, vector(direction).normalize()));
  }

  /** Bends elbow or knee so that hand or foot reaches a place. `towards` is the direction to which the elbow or knee points. */
  reach(upper, lower, end, place, towards) {
    const start = this.at(upper), long = this.at(lower).distanceTo(start), short = this.at(end).distanceTo(this.at(lower)), way = vector(place).sub(start);
    const away = Math.min(long + short - 0.002, Math.max(Math.abs(long - short) + 0.002, way.length())), direction = way.normalize();
    const side = vector(towards).addScaledVector(direction, -direction.dot(vector(towards))).normalize(), cos = (long * long + away * away - short * short) / (2 * long * away);
    const joint = start.clone().addScaledVector(direction, long * cos).addScaledVector(side, long * Math.sqrt(Math.max(0, 1 - cos * cos)));
    this.point(upper, lower, joint.clone().sub(start));
    this.point(lower, end, start.addScaledVector(direction, away).sub(this.at(lower)));
  }

  arm(side, place, towards) {
    this.reach(`upperArm${side}`, `foreArm${side}`, `hand${side}`, place, towards);
  }

  leg(side, place, towards) {
    this.reach(`thigh${side}`, `calf${side}`, `foot${side}`, place, towards);
  }

  /** Where the fingers point, and where the palm looks. */
  hand(side, fingers, palm) {
    const basis = (f, n) => {
      const along = f.clone().normalize(), out = n.clone().addScaledVector(along, -n.dot(along)).normalize();
      return new Matrix4().makeBasis(along, out, new Vector3().crossVectors(along, out));
    };
    const [f, n] = this.palm(side), rotation = new Quaternion().setFromRotationMatrix(basis(vector(fingers), vector(palm)).multiply(basis(f, n).transpose()));
    this.turn(`hand${side}`, rotation);
  }

  /** The directions of fingers and palm as they are now. */
  palm(side) {
    const from = this.at(`hand${side}`), fingers = this.at(`fingers${side}`).sub(from).normalize(), thumb = this.at(`thumb${side}`).sub(from), out = side === 'L' ? new Vector3().crossVectors(fingers, thumb) : new Vector3().crossVectors(thumb, fingers);
    return [fingers, out.normalize()];
  }

  /** Closes the hand: 0 is flat, 1 is a fist. */
  close(side, share) {
    const [fingers, palm] = this.palm(side), axis = new Vector3().crossVectors(fingers, palm).normalize(), by = degrees => new Quaternion().setFromAxisAngle(axis, (degrees * share * Math.PI) / 180);
    this.turn(`fingers${side}`, by(75));
    this.turn(`fingertips${side}`, by(85));
    this.turn(`thumb${side}`, new Quaternion().setFromAxisAngle(fingers, ((side === 'L' ? 1 : -1) * 35 * share * Math.PI) / 180));
  }

  /** The sole flat on the ground, the toes in a direction. `raise` lifts the heel, in degrees. */
  foot(side, turn = 0, raise = 0) {
    this.hold(`foot${side}`, yaw(turn).multiply(pitch(raise)));
    this.hold(`toes${side}`, yaw(turn));
  }

  /** The whole posture as plain numbers: the root relative to the ground, and how every bone is turned relative to its parent. */
  numbersOf() {
    return { place: this.bones[0].place.toArray(), turns: this.bones.map(({ turn }) => turn.toArray()) };
  }
}
