// Flight model for a forgiving little mail plane. It is not a simulator:
// it is the feeling of one. Throttle buys speed, speed buys climb, banking
// turns you and bleeds a little speed, flying too slowly stalls the wing,
// and the evening wind off the sea is always pushing somewhere.

import { PLANE, WORLD } from './config.js';
import { terrainHeight, onStrip, stripLocal } from './world.js';
import { clamp, wrapAngle } from './rng.js';

export function newPlane(x, y, z, heading, speed) {
  return {
    x, y, z,
    heading,
    pitch: 0,
    roll: 0,
    speed,
    throttle: 0.62,
    vy: 0,
    gear: false,
    flaps: false,
    brakes: false,
    onGround: false,
    stalled: false,
    fuel: 1,
    hull: 100,
    propAngle: 0,
    groundStrip: null,
  };
}

export function windAt(time) {
  // A slow veering breeze with gusts, stronger up high.
  const dir = 0.8 + Math.sin(time * 0.021) * 0.7;
  const strength = 4.5 + Math.sin(time * 0.37) * 1.8 + Math.sin(time * 1.13) * 0.9;
  return { x: Math.sin(dir) * strength, z: Math.cos(dir) * strength, dir, strength };
}

export function stepPlane(plane, input, dt, time, events) {
  const wind = windAt(time);
  plane.propAngle += dt * (6 + plane.throttle * 46);

  if (input.throttleUp) plane.throttle = clamp(plane.throttle + PLANE.throttleRate * dt, 0, 1);
  if (input.throttleDown) plane.throttle = clamp(plane.throttle - PLANE.throttleRate * dt, 0, 1);
  if (input.throttleSet !== null && input.throttleSet !== undefined) {
    plane.throttle = clamp(input.throttleSet, 0, 1);
  }
  if (plane.fuel <= 0) plane.throttle = 0;
  else plane.fuel = Math.max(0, plane.fuel - dt / PLANE.fuelSeconds * (0.35 + plane.throttle));

  const ground = terrainHeight(plane.x, plane.z);
  const heightAbove = plane.y - Math.max(ground, 0);

  if (plane.onGround) {
    stepGroundRoll(plane, input, dt, events);
    return wind;
  }

  // --- Controls: stick asks for pitch and roll, the plane eases toward it.
  const rollTarget = clamp(input.roll, -1, 1) * PLANE.maxRoll;
  plane.roll += clamp(rollTarget - plane.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);
  const pitchTarget = clamp(input.pitch, -1, 1) * PLANE.maxPitch;
  plane.pitch += clamp(pitchTarget - plane.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);

  // --- Energy: engine pushes, drag and climbing take it back.
  const flapDrag = plane.flaps ? 7 : 0;
  const gearDrag = plane.gear ? 4 : 0;
  const turnDrag = Math.abs(Math.sin(plane.roll)) * 9;
  const targetSpeed = 18 + plane.throttle * (PLANE.maxSpeed - 18) - flapDrag - gearDrag;
  plane.speed += (targetSpeed - plane.speed) * 0.35 * dt;
  plane.speed -= Math.sin(plane.pitch) * PLANE.gravity * 1.55 * dt;
  plane.speed -= turnDrag * dt * 0.35;
  plane.speed = clamp(plane.speed, 8, 118);

  const stallLine = PLANE.stallSpeed - (plane.flaps ? 5 : 0);
  plane.stalled = plane.speed < stallLine && heightAbove > 6;
  if (plane.stalled) {
    plane.pitch = clamp(plane.pitch - 0.85 * dt, -0.75, PLANE.maxPitch);
    plane.roll += Math.sin(time * 7) * 0.35 * dt;
    if (events) events.stall = true;
  }

  // Banking is turning. The tighter the bank, the faster the nose swings.
  const turn = Math.tan(clamp(plane.roll, -1.2, 1.2)) * PLANE.turnRate
    * clamp(plane.speed / PLANE.cruiseSpeed, 0.45, 1.25);
  plane.heading = wrapAngle(plane.heading + turn * dt);

  const climb = Math.sin(plane.pitch) * plane.speed
    - (plane.stalled ? 7.5 : 0)
    - (plane.speed < stallLine + 6 ? 1.6 : 0);
  plane.vy += (climb - plane.vy) * Math.min(1, dt * 3.2);

  const fx = Math.sin(plane.heading) * Math.cos(plane.pitch);
  const fz = Math.cos(plane.heading) * Math.cos(plane.pitch);
  const windFactor = clamp(heightAbove / 140, 0.15, 1);
  plane.x += (fx * plane.speed + wind.x * windFactor) * dt;
  plane.z += (fz * plane.speed + wind.z * windFactor) * dt;
  plane.y += plane.vy * dt;
  if (plane.y > WORLD.ceiling) {
    plane.y = WORLD.ceiling;
    plane.vy = Math.min(plane.vy, 0);
  }

  // Soft world edge: a friendly nudge back toward the islands.
  const distHome = Math.hypot(plane.x, plane.z);
  if (distHome > WORLD.boundary && events) events.boundary = true;

  // --- Meeting the ground.
  const groundNow = terrainHeight(plane.x, plane.z);
  const floor = Math.max(groundNow, 0);
  if (plane.y <= floor + 1.6) {
    touchDown(plane, floor, groundNow, events);
  }
  return wind;
}

function touchDown(plane, floor, groundNow, events) {
  const sink = -plane.vy;
  const strip = onStrip(plane.x, plane.z, 4);
  const inWater = groundNow < 0.6;
  plane.y = floor + 1.6;

  if (inWater) {
    if (events) events.crash = sink > 3 || plane.speed > 30 ? 'splash' : 'ditched';
    plane.speed = 0;
    return;
  }
  if (!plane.gear && plane.speed > 20) {
    if (events) events.crash = 'belly';
    plane.hull = Math.max(0, plane.hull - 45);
    plane.speed = 0;
    return;
  }
  const alignment = strip
    ? Math.min(Math.abs(wrapAngle(plane.heading - strip.heading)),
        Math.abs(wrapAngle(plane.heading - strip.heading - Math.PI)))
    : Math.PI;
  const hard = sink > 6.5 || Math.abs(plane.roll) > 0.5;
  if (hard) {
    plane.hull = Math.max(0, plane.hull - (sink > 9 ? 70 : 34));
    if (events) events.hardLanding = true;
    if (plane.hull <= 0) {
      if (events) events.crash = 'wrecked';
      plane.speed = 0;
      return;
    }
  }
  plane.onGround = true;
  plane.groundStrip = strip;
  plane.pitch = 0;
  plane.roll = 0;
  plane.vy = 0;
  if (events) {
    events.landed = { strip, sink, speed: plane.speed, alignment };
  }
}

function stepGroundRoll(plane, input, dt, events) {
  const strip = onStrip(plane.x, plane.z, 10);
  plane.groundStrip = strip;
  const accel = plane.throttle * 15 - plane.speed * 0.11
    - (plane.brakes ? 13 : 0) - (strip ? 0.6 : 3.2);
  plane.speed = clamp(plane.speed + accel * dt, 0, 92);
  // Rudder steering while rolling, stronger with speed.
  plane.heading = wrapAngle(plane.heading
    + clamp(input.roll, -1, 1) * 0.5 * clamp(plane.speed / 30, 0, 1) * dt);
  plane.roll *= 0.8;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  const ground = terrainHeight(plane.x, plane.z);
  plane.y = Math.max(ground, 0) + 1.6;
  if (ground < 0.6 && plane.speed > 4) {
    if (events) events.crash = 'splash';
    plane.speed = 0;
    return;
  }
  // Rotate: pull back once the wing is ready.
  if (input.pitch > 0.25 && plane.speed > PLANE.rotateSpeed - (plane.flaps ? 6 : 0)) {
    plane.onGround = false;
    plane.pitch = 0.24;
    plane.vy = 3.5;
    plane.y += 1.2;
    if (events) events.tookOff = true;
  }
  if (plane.speed < 0.6 && strip) {
    // Parked at a strip: the ground crew tops up the tank.
    if (plane.fuel < 1) {
      plane.fuel = Math.min(1, plane.fuel + dt * 0.25);
      if (events) events.refuelling = true;
    }
  }
}

export function stripApproachQuality(plane, strip) {
  const { along, across } = stripLocal(strip, plane.x, plane.z);
  return { along, across };
}

// Parcels fall with the plane's momentum and a little parachute drag.
export function newParcel(plane) {
  return {
    x: plane.x,
    y: plane.y - 2,
    z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: Math.cos(plane.heading) * plane.speed * 0.82,
    vy: plane.vy * 0.5,
    landed: false,
    splash: false,
    age: 0,
  };
}

export function stepParcel(parcel, dt, wind) {
  if (parcel.landed) return;
  parcel.age += dt;
  parcel.vy -= 9.8 * dt * (parcel.age > 0.7 ? 0.32 : 1);
  parcel.vy = Math.max(parcel.vy, -11);
  parcel.vx += (wind.x - parcel.vx) * 0.25 * dt;
  parcel.vz += (wind.z - parcel.vz) * 0.25 * dt;
  parcel.x += parcel.vx * dt;
  parcel.z += parcel.vz * dt;
  parcel.y += parcel.vy * dt;
  const ground = terrainHeight(parcel.x, parcel.z);
  if (parcel.y <= Math.max(ground, 0) + 0.8) {
    parcel.y = Math.max(ground, 0) + 0.8;
    parcel.landed = true;
    parcel.splash = ground < 0.6;
  }
}
