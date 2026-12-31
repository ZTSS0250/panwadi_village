// The people of the village: which figure of the Microsoft Rocketbox library each one comes from (MIT licence), how it is dressed, and how it sits.
// Read by PhonePreview/tools/people.html. Places in the pictures are shares of their width and height, counted from the upper left corner.
// Cloth is stored without its colour: red shows how bright the first garment is, green the second, blue what stays white. The game mixes the colours, so everybody has clothes of their own.

const within = ([x, y], boxes) => boxes.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
const Eyes = [[0, 0.795, 0.215, 1]]; // inside of the mouth
const Eyeball = [0.2, 0.83, 0.37, 1];
// Left and right half of a picture are laid out alike.
const both = boxes => boxes.flatMap(([x0, y0, x1, y1]) => [[x0, y0, x1, y1], [1 - x1, y0, 1 - x0, y1]]);

// What covers a place: it gets the place in the picture, its colour (hue, share of colour, brightness) and the part of the body (foot, leg, arm or trunk).
// The answer is 0 for the first garment, 1 for the second, 2 for what stays white, null for skin and shoes.

/** Men and boys: trousers in the upper corners of the picture, the shirt in its middle, arms and shoes below. @param sleeves down to where the arms are covered, @param legs down to where the legs are */
const shirtAndTrousers = (sleeves, legs = 1) => ([x, y], colour, part) => {
  const isBeside = x < 0.305 || x > 0.695;
  if (isBeside && y < 0.475 && part !== 'arm') return part === 'trunk' && y > 0.42 ? 0 : y < legs ? 1 : null;
  if (part === 'foot') return null;
  return isBeside && part === 'arm' && y > sleeves ? null : 0;
};

/** Women and girls: hands and shoes in the upper corners, then the sleeves, then the trousers. */
const longShirt = ([x, y]) => {
  const isBeside = x < 0.31 || x > 0.69;
  return !isBeside ? 0 : y < 0.33 ? null : y < 0.605 ? 0 : 1;
};

export const Movements = [
  // name, file, seconds of it (all if missing), pictures per second
  { name: 'm_stand', file: 'm_idle_neutral_02', seconds: 7, rate: 8 },
  { name: 'm_talk', file: 'm_gestic_talk_neutral_01', seconds: 9, rate: 12 },
  { name: 'm_talk_calm', file: 'm_gestic_talk_relaxed_02', seconds: 8, rate: 12 },
  { name: 'm_listen', file: 'm_gestic_listen_neutral_02', seconds: 8, rate: 10 },
  { name: 'm_laugh', file: 'm_gestic_laugh_low', rate: 12 },
  { name: 'm_sit', file: 'm_sit_chair_idle_neutral_01', seconds: 8, rate: 8 },
  { name: 'm_squat', file: 'm_crouch_idle', seconds: 6, rate: 8 },
  { name: 'm_phone', file: 'm_cell_phone_talk_01', seconds: 8, rate: 10 },
  { name: 'm_cheer', file: 'm_cheer_03', rate: 15 },
  { name: 'm_walk', file: 'm_walk_neutral_01', rate: 20, isWalk: true },
  { name: 'm_stroll', file: 'm_walk_slow_01', rate: 20, isWalk: true },
  { name: 'm_run', file: 'm_run_neutral_01', rate: 24, isWalk: true },
  { name: 'f_stand', file: 'f_idle_neutral_02', seconds: 7, rate: 8 },
  { name: 'f_talk', file: 'f_gestic_talk_neutral_01', seconds: 9, rate: 12 },
  { name: 'f_listen', file: 'f_gestic_listen_neutral_03', seconds: 8, rate: 10 },
  { name: 'f_laugh', file: 'f_gestic_laugh_low', rate: 12 },
  { name: 'f_squat', file: 'f_crouch_idle', seconds: 6, rate: 8 },
  { name: 'f_walk', file: 'f_walk_neutral_01', rate: 20, isWalk: true },
  { name: 'f_stroll', file: 'f_walk_slow_01', rate: 20, isWalk: true }
];

export const Figures = [
  {
    // Shirt with rolled up sleeves and trousers.
    name: 'man_shirt', file: 'Male_Adult_08', code: 'm014', scale: 0.945,
    skin: '#8a5b3e', face: [0.4, 0.42, 0.6, 0.48], bare: both([[0, 0.72, 0.31, 1]]), moustache: 1, eyes: 'brown',
    hair: { boxes: [...both([[0, 0, 0.33, 0.5]]), [0.33, 0, 0.67, 0.145], [0.36, 0.22, 0.64, 0.263]], from: 0.62, to: 0.42, light: 0.3 },
    cloth: shirtAndTrousers(0.735),
    colours: { first: ['#dfe3e6', '#9db8d6', '#d9cfae', '#7f98a8', '#b86f5b', '#c9d4c0', '#5f7f9c', '#e3d7c3'], second: ['#2c2d33', '#4a4236', '#39404a', '#6b5f4b', '#23252b'] }
  },
  {
    // Short sleeves and jeans.
    name: 'man_young', file: 'Male_Adult_11', code: 'm001', scale: 0.95,
    skin: '#8f6143', face: [0.4, 0.42, 0.6, 0.48], bare: both([[0, 0.58, 0.31, 1]]), moustache: 0.7, eyes: 'brown',
    hair: { boxes: [...both([[0, 0, 0.33, 0.45]]), [0.33, 0, 0.67, 0.175], [0.36, 0.22, 0.64, 0.263]], from: 0.66, to: 0.46, light: 0.26 },
    cloth: shirtAndTrousers(0.6),
    colours: { first: ['#a8402f', '#37506e', '#d8d5cb', '#3d5b45', '#c08a3a', '#202227', '#7a3f58', '#6f8fa8'], second: ['#46597a', '#31425e', '#5d6f8a', '#2a2b30'] }
  },
  {
    name: 'man_old', file: 'Male_Adult_14', code: 'm012', scale: 0.92,
    skin: '#7f5338', face: [0.4, 0.42, 0.6, 0.48], bare: both([[0, 0.83, 0.31, 1]]), moustache: 1.15, moustacheColour: [0.72, 0.7, 0.67], eyes: 'brown',
    hair: { boxes: [...both([[0, 0, 0.36, 0.46]]), [0.36, 0.2, 0.64, 0.262]], from: 0.6, to: 0.42, light: 0.8, grey: true },
    cloth: shirtAndTrousers(0.84),
    colours: { first: ['#eeeae0', '#e4dcc8', '#cfd6da', '#eeeae0', '#d6c49c'], second: ['#efece4', '#d9d2c2', '#5a5348', '#efece4'] }
  },
  {
    // A farmer: long white shirt, wide white trousers and a turban.
    name: 'man_turban', file: 'Male_Adult_15', code: 'm204', scale: 0.935,
    skin: '#7d5034', face: [0.42, 0.34, 0.58, 0.42], bare: both([[0, 0.83, 0.31, 1]]), eyes: 'brown', turban: true,
    cloth: (uv, colour, part) => (shirtAndTrousers(0.845)(uv, colour, part) === null ? null : 0),
    colours: { first: ['#efece3', '#f2efe8', '#e2dac6', '#efece3', '#cdd8df'], second: ['#c8321f', '#e07b1f', '#f0ede4', '#d9a62b', '#b3225a', '#efe9db', '#2f6f52'] }
  },
  {
    // Zipped jacket and jeans.
    name: 'man_jacket', file: 'Male_Adult_17', code: 'm022', scale: 0.95,
    skin: '#875a3d', face: [0.42, 0.33, 0.58, 0.4], bare: both([[0, 0.84, 0.23, 1]]), eyes: 'brown',
    cloth: (uv, [h, s], part) => {
      const garment = shirtAndTrousers(0.845)(uv, null, part);
      // Only what is blue gets another colour, the rest is white and black.
      return garment === 0 && !(s > 0.45 && Math.abs(h - 0.61) < 0.09) ? 2 : garment;
    },
    colours: { first: ['#8d2323', '#24466e', '#2f5a3c', '#b8892b', '#4b4f57'], second: ['#3a4a63', '#2b2d33', '#55627a'] }
  },
  {
    // Long shirt, wide trousers and a scarf.
    name: 'woman_suit', file: 'Female_Adult_06', code: 'f202', scale: 0.905,
    skin: '#9a6a49', face: [0.44, 0.44, 0.56, 0.5], bare: both([[0, 0, 0.2, 0.3], [0.2, 0.13, 0.29, 0.25]]), bindi: true, eyes: 'brown',
    cloth: longShirt, dots: { every: 0.036, size: 0.0042 },
    // Everything that is almost white.
    scarf: (uv, [, s, v]) => !within(uv, [...Eyes, Eyeball]) && s < 0.16 && v > 0.3,
    colours: { first: ['#b3285a', '#d98a1f', '#2f6f8f', '#7b3f98', '#1f7a5a', '#c43c2e', '#dba0a8'], second: ['#f0dfae', '#e9d7e0', '#d7e6df', '#f3e3c0', '#e8b23c', '#f1ede3'] }
  },
  {
    // The wrap covers the head, as village women wear the end of their sari.
    name: 'woman_sari', file: 'Female_Adult_10', code: 'f201', scale: 0.895,
    skin: '#94633f', face: [0.44, 0.42, 0.56, 0.48], bare: both([[0, 0, 0.17, 0.3], [0.15, 0.13, 0.32, 0.33]]), bindi: true, eyes: 'brown',
    // Everything that is almost black, but not the shoes.
    cloth: (uv, [, s, v], part) => (part !== 'foot' && v < 0.4 && s < 0.4 ? 0 : null), hem: 0.045, floor: 0.115, dots: { every: 0.05, size: 0.0062 }, soft: 0.55,
    colours: { first: ['#b3122f', '#d9480f', '#b81f6b', '#1f6f5c', '#e0a012', '#6a2c8c', '#1d5b9c', '#c22a2a'], second: ['#e9c25a', '#f3e2a6', '#f0a63a', '#e9c25a', '#d8433b'] }
  },
  {
    name: 'girl', file: 'Female_Child_02', code: 'cf011', scale: 0.93,
    skin: '#96674a', face: [0.44, 0.41, 0.56, 0.47], bare: both([[0, 0, 0.2, 0.3], [0.2, 0.13, 0.29, 0.25]]), eyes: 'brown',
    cloth: longShirt,
    // Everything that is dark red.
    scarf: (uv, [h, s, v]) => !within(uv, [...Eyes, Eyeball]) && ((h > 0.88 && s > 0.2) || (s < 0.2 && v > 0.45)),
    colours: { first: ['#8fb6d8', '#d4587a', '#e2a53a', '#5b9a6a', '#8a5fb0'], second: ['#f0efe9', '#f0efe9', '#c9403a', '#efe3c4', '#f0d9e2'] }
  },
  {
    name: 'boy', file: 'Male_Child_01', code: 'cm001', scale: 0.93,
    skin: '#91624a', face: [0.44, 0.42, 0.56, 0.47], bare: both([[0, 0.83, 0.23, 1]]), eyes: 'brown', hair: { boxes: [...both([[0, 0, 0.34, 0.45]]), [0.34, 0, 0.66, 0.16]], from: 0.5, to: 0.3, light: 0.5 },
    print: [0.42, 0.52, 0.58, 0.7], cloth: shirtAndTrousers(0.845),
    colours: { first: ['#e9edf0', '#c0452f', '#e0b23a', '#3f7f9f', '#5f9a55'], second: ['#27334d', '#4b5a72', '#6b5a42', '#2b2d33'] }
  },
  {
    // T-shirt and shorts.
    name: 'boy_shorts', file: 'Male_Child_02', code: 'cm012', scale: 0.93, hair: { boxes: [[0, 0, 1, 0.13], ...both([[0, 0, 0.19, 0.42], [0, 0, 0.31, 0.27]])], from: 2, to: 1, light: 0.55 },
    skin: '#7d5138', face: [0.44, 0.42, 0.56, 0.47], bare: both([[0, 0.23, 0.31, 0.43], [0, 0.6, 0.31, 1], [0.2, 0.83, 0.36, 1]]), eyes: 'brown',
    cloth: (uv, [, s, v], part) => {
      const garment = shirtAndTrousers(0.605, 0.225)(uv, null, part);
      // The number on the chest stays white.
      return garment === 0 && s < 0.3 && v > 0.5 ? 2 : garment;
    },
    colours: { first: ['#c9541f', '#2f62a8', '#d3b02a', '#3a8a55', '#a32a3a'], second: ['#4c463c', '#2e3a52', '#6d6a60'] }
  }
];

// ---------------------------------------------------------------- how they sit

/** Looks ahead, whatever the back does. */
const lookAhead = (body, { pitch, yaw }, down = 0, side = 0) => body.hold('head', yaw(side).multiply(pitch(down)));

/** Bends the back forward by some degrees in all. */
const bend = (body, { pitch }, degrees) => {
  for (const name of ['spine', 'spine1', 'spine2']) body.turn(name, pitch(degrees / 3));
};

/** Hands on a bar that goes from side to side. */
function holdBar(body, places, elbows, fingers = [0, -0.25, 1]) {
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const [x, y, z] = places[side] ?? places.map((v, axis) => (axis ? v : v * sign));
    body.arm(side, [x, y, z], [elbows[0] * sign, elbows[1], elbows[2]]);
    body.hand(side, [fingers[0] * sign, fingers[1], fingers[2]], [0, -1, -0.2]);
    body.close(side, 1);
  }
}

/** Hands on the own thighs. */
function restHands(body, ahead = 0.3, height = 0.1) {
  const hips = body.at('pelvis');
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    body.arm(side, [hips.x + 0.15 * sign, hips.y + height, hips.z + ahead - 0.08], [0.7 * sign, -0.3, -0.8]);
    body.hand(side, [-0.25 * sign, -0.15, 1], [0, -1, 0]);
    body.close(side, 0.35);
  }
}

/** Places are metres in the vehicle: x to its left, y above the road, z to the front. They were measured in the models. */
/** On a motorcycle: hips, how far bent forward in degrees, left hand, left ankle. */
function astride(hips, lean, bar, [x, y, z]) {
  return (body, turns) => {
    body.sit(hips, turns.pitch(4));
    bend(body, turns, lean);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [x * sign, y, z], [0.28 * sign, 0.35, 1]);
      body.foot(side, 12 * sign, 6);
    }
    holdBar(body, bar, [1, -0.55, -0.35]);
    lookAhead(body, turns, 4);
  };
}

/** Behind the rider, one leg on each side. */
function behind(hips, [x, y, z]) {
  return (body, turns) => {
    body.sit(hips, turns.pitch(2));
    bend(body, turns, 7);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [x * sign, y, z], [0.45 * sign, 0.35, 1]);
      body.foot(side, 14 * sign, 8);
    }
    restHands(body, 0.24, 0.13);
    lookAhead(body, turns, 3, 6);
  };
}

/** Behind the rider with both legs to the left, as women in a sari sit. */
function sideways([x, y, z]) {
  return (body, turns) => {
    body.sit([x, y, z], turns.yaw(78));
    for (const [side, along] of [['L', -0.09], ['R', 0.09]]) {
      body.leg(side, [x + 0.38, y - 0.435, z + along], [1, 0.45, 0.1]);
      body.foot(side, 78, 10);
    }
    for (const name of ['spine1', 'spine2', 'neck']) body.turn(name, turns.yaw(-14));
    // The right hand holds on to the rider's shoulder, the left one lies in the lap.
    body.arm('R', [x + 0.1, y + 0.395, z + 0.23], [0.6, -0.7, 0.2]);
    body.hand('R', [-0.1, 0.1, 1], [0, -1, 0]);
    body.close('R', 0.5);
    body.arm('L', [x + 0.22, y + 0.125, z + 0.01], [0.2, -0.4, -1]);
    body.hand('L', [1, -0.2, 0.3], [0, -1, 0]);
    body.close('L', 0.4);
    lookAhead(body, turns, 4, 22);
  };
}

/** Leaning back on a bench: hips and left ankle. */
function onBench(hips, [x, y, z]) {
  return (body, turns) => {
    body.sit(hips, turns.pitch(-8));
    bend(body, turns, 12);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [x * sign, y, z], [0.2 * sign, 0.4, 1]);
      body.foot(side, 8 * sign, 0);
    }
    restHands(body, 0.3, 0.12);
    lookAhead(body, turns, 4);
  };
}

export const Poses = {
  motorcycle: astride([0, 0.895, -0.3], 12, [0.275, 1.085, 0.155], [0.165, 0.385, -0.19]),
  behind: behind([0, 0.935, -0.63], [0.2, 0.42, -0.5]),
  sideways: sideways([0.02, 0.935, -0.63]),
  // The newer motorcycle has a higher seat.
  bike: astride([0, 0.965, -0.24], 17, [0.31, 1.07, 0.24], [0.175, 0.405, -0.14]),
  bikebehind: behind([0, 1.065, -0.6], [0.21, 0.565, -0.43]),
  bikesideways: sideways([0.02, 1.065, -0.6]),
  scooter(body, turns) {
    body.sit([-0.03, 0.89, -0.24], turns.pitch(0));
    bend(body, turns, 8);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [-0.03 + 0.12 * sign, 0.415, 0.07], [0.25 * sign, 0.3, 1]);
      body.foot(side, 6 * sign, 0);
    }
    holdBar(body, { L: [0.33, 1.04, 0.14], R: [-0.39, 1.04, 0.14] }, [1, -0.6, -0.35]);
    lookAhead(body, turns, 4);
  },
  tractor(body, turns) {
    body.sit([0, 1.365, -0.53], turns.pitch(-4));
    bend(body, turns, 14);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [0.33 * sign, 1.13, 0.1], [0.35 * sign, 1, 0.3]);
      body.foot(side, 10 * sign, -14);
    }
    holdBar(body, [0.215, 1.665, 0.005], [1, -0.7, -0.2], [-0.25, 0.1, 1]);
    lookAhead(body, turns, 5);
  },
  auto(body, turns) {
    body.sit([0, 0.815, 0.18], turns.pitch(2));
    bend(body, turns, 14);
    for (const [side, sign] of [['L', 1], ['R', -1]]) {
      body.leg(side, [0.15 * sign, 0.39, 0.5], [0.45 * sign, 0.3, 1]);
      body.foot(side, 10 * sign, -8);
    }
    holdBar(body, [0.29, 1.03, 0.55], [1, -0.7, -0.3]);
    lookAhead(body, turns, 6);
  },
  // On the back seat of the autos, which are of different height.
  passenger: onBench([0, 0.825, -0.69], [0.12, 0.49, -0.29]),
  passengerlow: onBench([0, 0.72, -0.63], [0.12, 0.455, -0.22])
};

/** Who sits on what. */
export const Riders = {
  man_shirt: ['motorcycle', 'bike', 'scooter', 'tractor', 'auto', 'behind', 'bikebehind'],
  man_young: ['motorcycle', 'bike', 'scooter', 'auto', 'behind', 'bikebehind'],
  man_old: ['motorcycle', 'scooter', 'tractor', 'auto', 'passenger', 'passengerlow'],
  man_turban: ['motorcycle', 'tractor', 'behind', 'passenger', 'passengerlow'],
  man_jacket: ['motorcycle', 'bike', 'scooter', 'behind'],
  woman_suit: ['sideways', 'bikesideways', 'passenger', 'passengerlow'],
  woman_sari: ['sideways', 'bikesideways', 'passenger', 'passengerlow']
};
