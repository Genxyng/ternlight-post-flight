// Ternlight Post tuning. One place for the numbers that decide how the
// little mail plane feels: speeds in metres per second, heights in metres,
// the whole archipelago about three and a half kilometres across.

export const WORLD = {
  seaLevel: 0,
  ceiling: 620,
  boundary: 2350,
};

export const PLANE = {
  cruiseSpeed: 58,
  maxSpeed: 96,
  stallSpeed: 26,
  rotateSpeed: 34,
  maxPitch: 0.62,
  maxRoll: 1.15,
  turnRate: 0.85,
  pitchRate: 0.9,
  rollRate: 2.6,
  throttleRate: 0.55,
  gravity: 9.8,
  fuelSeconds: 420,
};

export const SCORE = {
  ring: 300,
  dropBest: 500,
  landingBest: 600,
  hullBonusPerPoint: 4,
  parSeconds: 360,
  timeBonusPerSecond: 3,
};

export const KEYS_HELP = [
  ['W / S or Shift / Ctrl', 'throttle up / down'],
  ['Arrow keys or A D + Up Down', 'bank, turn, climb, dive'],
  ['Mouse move', 'steer (bank and pitch)'],
  ['Mouse wheel', 'throttle'],
  ['Space or click', 'drop the parcel'],
  ['F', 'flaps on / off'],
  ['G', 'landing gear up / down'],
  ['B', 'wheel brakes (on the ground)'],
  ['C', 'chase view / cockpit view'],
  ['P', 'pause'],
  ['M', 'sound on / off'],
  ['R', 'restart the mail run'],
  ['Enter', 'start / take off again'],
];
