// A soft dark spot on the ground under each shoe. It shows where he stands in the shade too, and on phones that are too slow for the shadows of the sun.
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';

const Width = 0.34;
const Length = 0.52;
const Darkest = 0.6;
// Metres that a shoe is above the ground when its spot has gone.
const Gone = 0.14;
// A shoe that comes down on its heel from this height makes a step. In between the toes nearly touch the ground too, that is none.
const Lifted = 0.02;
// Only a jump lifts it so high.
const Jumped = 0.25;
// Heights of the two bones above the sole of a standing shoe.
const Ankle = 0.1;
const Toes = 0.04;
// Ground up to this much higher than his feet counts, as in player.js.
const StepHeight = 0.35;
// Just above the ground, so that both do not flicker.
const Above = 0.012;
// Beside an edge the spot stays level.
const Steepest = 0.6;

export class FootShadows {
  root = new Group();
  ankle = new Vector3();
  toes = new Vector3();
  across = new Vector3();
  along = new Vector3();
  up = new Vector3();
  /** Called whenever a shoe touches the ground. */
  onStep = () => {};

  constructor(hero, solids) {
    this.solids = solids;
    const picture = softSpot(), plane = new PlaneGeometry(Width, Length).rotateX(-Math.PI / 2);
    this.spots = ['L', 'R'].map(side => {
      const spot = new Mesh(plane, new MeshBasicMaterial({ color: 0x000000, alphaMap: picture, transparent: true, depthWrite: false }));
      spot.matrixAutoUpdate = false;
      this.root.add(spot);
      return { spot, ankle: hero.feet[`Bip01_${side}_Foot`], toes: hero.feet[`Bip01_${side}_Toe0`] };
    });
  }

  /** Call after the pose of the character has changed. */
  update(position, heading) {
    const { ankle, toes, across, along, up } = this, east = Math.sin(heading), south = -Math.cos(heading);
    for (const foot of this.spots) {
      foot.ankle.getWorldPosition(ankle);
      foot.toes.getWorldPosition(toes);
      const x = (ankle.x + toes.x) / 2, z = (ankle.z + toes.z) / 2;
      const ground = (forward, right) => this.solids.floor(x + east * forward - south * right, z + south * forward + east * right, position.y + StepHeight, 0.01);
      const middle = ground(0, 0), heel = ankle.y - Ankle - middle, lift = Math.min(heel, toes.y - Toes - middle);
      if (lift > Jumped || (lift > Lifted && lift === heel)) foot.isComing = true;
      else if (foot.isComing && lift < 0) {
        foot.isComing = false;
        this.onStep();
      }

      foot.spot.material.opacity = Darkest * Math.max(0, Math.min(1, 1 - lift / Gone));
      foot.spot.visible = foot.spot.material.opacity > 0;
      if (!foot.spot.visible) continue;

      const slope = (forward, right, distance) => {
        const rise = (ground(forward, right) - ground(-forward, -right)) / (2 * distance);
        return Math.abs(rise) > Steepest ? 0 : rise;
      };
      along.set(east, slope(Length * 0.4, 0, Length * 0.4), south);
      across.set(-south, slope(0, Width * 0.4, Width * 0.4), east);
      up.crossVectors(across, along).normalize();
      foot.spot.matrix.makeBasis(across, up, along.negate()).setPosition(x, middle + Above, z);
    }
  }
}

function softSpot() {
  const canvas = document.createElement('canvas'), size = (canvas.width = canvas.height = 64), pen = canvas.getContext('2d');
  const fade = pen.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.5, '#888');
  fade.addColorStop(1, '#000');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}
