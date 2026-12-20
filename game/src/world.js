// The Ternlight archipelago: six islands in a warm sea at the end of the
// day. Terrain height is a sum of soft island domes with a little ridge
// noise, flattened where a landing strip has been graded into the grass.
// Everything the renderer and the physics need to agree on lives here.

import { makeRng, hash2, clamp, lerp, smoothstep } from './rng.js';

export const ISLANDS = [
  { name: 'Home Isle', x: 0, z: -150, radius: 560, height: 46, hue: 0 },
  { name: 'Gullrock', x: -980, z: 780, radius: 430, height: 78, hue: 1 },
  { name: 'Brine Village', x: 940, z: 700, radius: 520, height: 40, hue: 2 },
  { name: 'Palm Atoll', x: -760, z: -920, radius: 470, height: 30, hue: 3 },
  { name: 'Ember Peak', x: 1120, z: -820, radius: 540, height: 150, hue: 4 },
  { name: 'Tern Cay', x: 180, z: 1620, radius: 380, height: 34, hue: 5 },
];

// Landing strips: centre, heading (radians, 0 = north), length, width.
// The ground under each strip is graded flat at `elev`.
export const STRIPS = [
  { id: 'home', name: 'Ternlight Strip', x: 0, z: -150, heading: 0, length: 340, width: 34, elev: 14 },
  { id: 'brine', name: 'Brine Strip', x: 940, z: 700, heading: Math.PI / 2, length: 320, width: 34, elev: 12 },
  { id: 'palm', name: 'Palm Strip', x: -760, z: -920, heading: -0.5, length: 300, width: 32, elev: 10 },
];

function islandHeight(island, x, z) {
  const dx = x - island.x;
  const dz = z - island.z;
  const d = Math.sqrt(dx * dx + dz * dz) / island.radius;
  if (d >= 1.25) return 0;
  const dome = Math.max(0, 1 - d * d);
  let h = island.height * dome * dome * (3 - 2 * dome);
  // Ridge noise so the domes read as hills, not billiard balls.
  const n = hash2(Math.floor(x / 130), Math.floor(z / 130));
  const n2 = hash2(Math.floor(x / 47) + 91, Math.floor(z / 47) - 37);
  h += (n - 0.5) * 14 * dome + (n2 - 0.5) * 4 * dome;
  return h;
}

export function stripLocal(strip, x, z) {
  const dx = x - strip.x;
  const dz = z - strip.z;
  const s = Math.sin(strip.heading);
  const c = Math.cos(strip.heading);
  return { along: dx * s + dz * c, across: dx * c - dz * s };
}

export function onStrip(x, z, margin = 0) {
  for (const strip of STRIPS) {
    const { along, across } = stripLocal(strip, x, z);
    if (Math.abs(along) <= strip.length / 2 + margin && Math.abs(across) <= strip.width / 2 + margin) {
      return strip;
    }
  }
  return null;
}

export function terrainHeight(x, z) {
  let h = -6;
  for (const island of ISLANDS) {
    h = Math.max(h, islandHeight(island, x, z) - 4);
  }
  // Grade the ground flat around each strip so landings are fair.
  for (const strip of STRIPS) {
    const { along, across } = stripLocal(strip, x, z);
    const da = Math.max(0, Math.abs(along) - strip.length / 2);
    const dc = Math.max(0, Math.abs(across) - strip.width / 2);
    const dist = Math.sqrt(da * da + dc * dc);
    const t = smoothstep(190, 30, dist);
    if (t > 0) h = lerp(h, strip.elev, t);
  }
  return h;
}

export function isWater(x, z) {
  return terrainHeight(x, z) < 0.6;
}

// ---- Scenery: trees, houses, the lighthouse, boats, clouds, birds ----

export function buildScenery(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const trees = [];
  const houses = [];
  for (const island of ISLANDS) {
    const treeCount = island.name === 'Ember Peak' ? 90 : 150;
    for (let i = 0; i < treeCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * island.radius * 0.92;
      const x = island.x + Math.cos(a) * r;
      const z = island.z + Math.sin(a) * r;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 95) continue;
      if (onStrip(x, z, 26)) continue;
      trees.push({ x, z, h, size: 7 + rng() * 8, pine: rng() < 0.55, tone: rng() });
    }
    const houseCount = island.name === 'Brine Village' ? 26
      : island.name === 'Home Isle' ? 14
      : island.name === 'Ember Peak' ? 12 : 6;
    for (let i = 0; i < houseCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * island.radius * 0.55;
      const x = island.x + Math.cos(a) * r;
      const z = island.z + Math.sin(a) * r;
      const h = terrainHeight(x, z);
      if (h < 4 || h > 70) continue;
      if (onStrip(x, z, 55)) continue;
      houses.push({ x, z, h, size: 9 + rng() * 7, rot: rng() * Math.PI, tone: rng() });
    }
  }
  const lighthouse = { x: -980, z: 780, h: terrainHeight(-980, 780) };
  const boats = [];
  for (let i = 0; i < 9; i++) {
    const x = (rng() - 0.5) * 3400;
    const z = (rng() - 0.5) * 3400;
    if (!isWater(x, z)) continue;
    boats.push({ x, z, rot: rng() * Math.PI * 2, tone: rng() });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() - 0.5) * 5200,
      z: (rng() - 0.5) * 5200,
      y: 300 + rng() * 260,
      size: 130 + rng() * 240,
      tone: rng(),
    });
  }
  const birds = [];
  for (let i = 0; i < 14; i++) {
    birds.push({
      cx: (rng() - 0.5) * 2600,
      cz: (rng() - 0.5) * 2600,
      y: 120 + rng() * 130,
      radius: 60 + rng() * 120,
      speed: 0.12 + rng() * 0.15,
      phase: rng() * Math.PI * 2,
    });
  }
  return { trees, houses, lighthouse, boats, clouds, birds };
}

export function islandAt(x, z) {
  let best = null;
  let bestD = Infinity;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z);
    if (d < bestD) { bestD = d; best = island; }
  }
  return best;
}

export { clamp };
