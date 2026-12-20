// The evening mail run: six jobs that teach the plane one skill at a time.
// Thread a ring, drop a parcel, land, slalom, drop medicine on a mountainside,
// then bring the little red plane home before the light goes.

export function buildMissions() {
  return [
    {
      kind: 'ring',
      title: 'Job 1 — The Gullrock Ring',
      brief: 'Thread the golden ring above the Gullrock lighthouse.',
      rings: [{ x: -980, y: 165, z: 780, radius: 30, heading: -0.7 }],
    },
    {
      kind: 'drop',
      title: 'Job 2 — Parcels for the Raft',
      brief: 'Press Space to drop the parcel onto the raft in Brine Bay. Low and slow wins.',
      target: { x: 620, z: 1080, radius: 46, label: 'the raft' },
    },
    {
      kind: 'land',
      title: 'Job 3 — Touch Down at Brine',
      brief: 'Land on Brine Strip: gear down (G), flaps (F), gentle sink, lined up with the strip.',
      stripId: 'brine',
      target: { x: 940, z: 700, radius: 60, label: 'Brine Strip' },
    },
    {
      kind: 'ring',
      title: 'Job 4 — Palm Atoll Slalom',
      brief: 'Three rings in a row down to Palm Atoll. Bank hard, keep the speed up.',
      rings: [
        { x: 250, y: 175, z: -260, radius: 30, heading: 2.6 },
        { x: -260, y: 145, z: -560, radius: 28, heading: 2.9 },
        { x: -760, y: 120, z: -920, radius: 28, heading: -0.5 },
      ],
    },
    {
      kind: 'drop',
      title: 'Job 5 — Medicine for Ember Peak',
      brief: 'Drop the medicine crate on the village green below Ember Peak. Mind the mountain.',
      target: { x: 980, z: -640, radius: 50, label: 'the village green' },
    },
    {
      kind: 'land',
      title: 'Job 6 — Home Before Dark',
      brief: 'Bring her home to Ternlight Strip on Home Isle. Any landing you walk away from counts.',
      stripId: 'home',
      target: { x: 0, z: -150, radius: 60, label: 'Ternlight Strip' },
    },
  ];
}

export function missionTarget(mission, ringIndex) {
  if (!mission) return null;
  if (mission.kind === 'ring') {
    const ring = mission.rings[Math.min(ringIndex, mission.rings.length - 1)];
    return { x: ring.x, y: ring.y, z: ring.z, label: 'the ring' };
  }
  const t = mission.target;
  return { x: t.x, y: 0, z: t.z, label: t.label };
}

export function dropScore(distance, radius) {
  if (distance > radius * 2.4) return 0;
  const t = Math.max(0, 1 - distance / (radius * 2.4));
  return Math.round(120 + 380 * t * t);
}

export function landingScore(sinkRate, speed, alignment) {
  const sinkPart = Math.max(0, 1 - Math.abs(sinkRate) / 6);
  const speedPart = Math.max(0, 1 - Math.abs(speed - 38) / 42);
  const alignPart = Math.max(0, 1 - alignment / 0.7);
  return Math.round(600 * (0.45 * sinkPart + 0.3 * speedPart + 0.25 * alignPart));
}

export function landingGrade(score) {
  if (score >= 500) return 'a feather landing';
  if (score >= 380) return 'a tidy landing';
  if (score >= 240) return 'a firm arrival';
  return 'a landing, technically';
}
