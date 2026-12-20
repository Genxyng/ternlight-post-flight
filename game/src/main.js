// Ternlight Post — the evening island mail run.
// Fly the little red plane through six jobs before dark: thread sky rings,
// drop parcels by parachute, land on graded island strips, mind the wind,
// the fuel and the stall, and bring her home to Ternlight Strip.

import { Renderer } from './render.js';
import { drawHud, drawTitle, drawEnd, drawPause, drawHelp } from './hud.js';
import { buildScenery, STRIPS, terrainHeight } from './world.js';
import { buildMissions, missionTarget, dropScore, landingScore, landingGrade } from './missions.js';
import { newPlane, stepPlane, newParcel, stepParcel, windAt } from './physics.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { SCORE } from './config.js';
import { clamp } from './rng.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const sound = new SoundBank();
const scenery = buildScenery(seed);

const state = {
  mode: 'title', // title | flying | won | crashed
  paused: false,
  help: false,
  plane: newPlane(240, 175, -760, -0.35, 56),
  missions: buildMissions(),
  missionIndex: 0,
  ringIndex: 0,
  parcels: [],
  particles: [],
  score: 0,
  elapsed: 0,
  time: 0,
  jobsDone: 0,
  bonus: 0,
  cameraMode: 'chase',
  toast: null,
  crashReason: '',
  boundaryWarn: false,
  wind: windAt(0),
  parcelReady: true,
  prevRingSide: null,
};

function mission() {
  return state.missions[state.missionIndex] || null;
}

function toast(text, seconds = 4.2) {
  state.toast = { text, until: state.time + seconds };
  statusEl.textContent = text;
}

function announceJob() {
  const m = mission();
  if (m) statusEl.textContent = `${m.title}. ${m.brief}`;
}

function burst(x, y, z, count, color, size, speed, life, alpha = 0.8) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 0.9;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * speed * Math.random(),
      vy: up * speed,
      vz: Math.sin(a) * speed * Math.random(),
      age: 0,
      life: life * (0.6 + Math.random() * 0.7),
      size: size * (0.6 + Math.random() * 0.8),
      color,
      alpha,
    });
  }
}

function completeJob(points, message) {
  state.score += points;
  state.jobsDone += 1;
  state.missionIndex += 1;
  state.ringIndex = 0;
  state.prevRingSide = null;
  state.parcelReady = true;
  const p = state.plane;
  burst(p.x, p.y + 4, p.z, 42, 'rgba(255,196,84,A)', 1.5, 15, 1.4, 0.95);
  burst(p.x, p.y + 4, p.z, 26, 'rgba(127,208,138,A)', 1.2, 11, 1.2, 0.9);
  sound.chime();
  if (state.missionIndex >= state.missions.length) {
    finishRun();
  } else {
    toast(`${message}  +${points}`, 5);
    announceJob();
  }
}

function finishRun() {
  const timeBonus = Math.max(0, Math.round((SCORE.parSeconds - state.elapsed) * SCORE.timeBonusPerSecond));
  const hullBonus = Math.round(state.plane.hull * SCORE.hullBonusPerPoint);
  state.bonus = timeBonus + hullBonus;
  state.score += state.bonus;
  state.mode = 'won';
  sound.fanfare();
  statusEl.textContent = `Mail delivered. Final score ${state.score}.`;
}

function crash(kind) {
  if (state.mode !== 'flying') return;
  state.mode = 'crashed';
  const reasons = {
    splash: 'a very wet arrival',
    ditched: 'floating, but the mail is soggy',
    belly: 'gear up, belly down',
    wrecked: 'the ground crew will need a crane',
  };
  state.crashReason = reasons[kind] || 'the sea is forgiving, mostly';
  renderer.shake = 14;
  const p = state.plane;
  if (kind === 'splash' || kind === 'ditched') {
    burst(p.x, 2, p.z, 70, 'rgba(220,242,255,A)', 2.2, 17, 1.5, 0.9);
    sound.splash();
  } else {
    burst(p.x, p.y + 2, p.z, 55, 'rgba(190,170,150,A)', 2.4, 13, 1.6, 0.85);
    sound.thud();
  }
  statusEl.textContent = `Crashed: ${state.crashReason}. Press Enter to try the job again.`;
}

function startRun() {
  state.missions = buildMissions();
  state.missionIndex = 0;
  state.ringIndex = 0;
  state.score = 0;
  state.elapsed = 0;
  state.jobsDone = 0;
  state.bonus = 0;
  state.parcels = [];
  state.particles = [];
  state.parcelReady = true;
  state.plane = newPlane(150, 175, -790, -0.35, 58);
  state.mode = 'flying';
  state.paused = false;
  toast('Evening post run — follow the gold arrow to the Gullrock ring', 5);
  announceJob();
}

function respawnAtJob() {
  const m = mission();
  const target = missionTarget(m, state.ringIndex);
  // Come back in airborne, a little way out from the job, pointed at it.
  const back = 620;
  const heading = Math.atan2(target.x - state.plane.x, target.z - state.plane.z);
  const x = target.x - Math.sin(heading) * back;
  const z = target.z - Math.cos(heading) * back;
  const y = Math.max(150, terrainHeight(x, z) + 110, (target.y || 0) + 25);
  const hull = 75;
  const fuel = Math.max(state.plane.fuel, 0.45);
  state.plane = newPlane(x, y, z, heading, 58);
  state.plane.hull = hull;
  state.plane.fuel = fuel;
  state.parcels = [];
  state.parcelReady = true;
  state.prevRingSide = null;
  state.mode = 'flying';
  toast('Back in the air — the post must go through', 4);
}

function dropParcel() {
  if (state.mode !== 'flying' || state.paused) return;
  const m = mission();
  if (!m || m.kind !== 'drop') {
    toast('No parcel for this job — save the spacebar', 2.6);
    return;
  }
  if (!state.parcelReady || state.plane.onGround) return;
  state.parcels.push(newParcel(state.plane));
  state.parcelReady = false;
  sound.drop();
  toast('Parcel away…', 2.2);
}

function handleAction(action) {
  sound.ensure();
  if (action === 'confirm') {
    if (state.mode === 'title' || state.mode === 'won') startRun();
    else if (state.mode === 'crashed') respawnAtJob();
    return;
  }
  if (action === 'restart') { startRun(); return; }
  if (action === 'pause') {
    if (state.help) state.help = false;
    else if (state.mode === 'flying') state.paused = !state.paused;
    return;
  }
  if (action === 'help') { state.help = !state.help; return; }
  if (action === 'mute') {
    sound.setMuted(!sound.muted);
    toast(sound.muted ? 'Sound off' : 'Sound on', 1.8);
    return;
  }
  if (state.mode !== 'flying' || state.paused) return;
  if (action === 'drop') dropParcel();
  else if (action === 'flaps') {
    state.plane.flaps = !state.plane.flaps;
    sound.clunk();
    toast(state.plane.flaps ? 'Flaps down — slower, steeper, steadier' : 'Flaps up', 2);
  } else if (action === 'gear') {
    if (state.plane.onGround) { toast('Gear stays down on the ground', 2); return; }
    state.plane.gear = !state.plane.gear;
    sound.clunk();
    toast(state.plane.gear ? 'Gear down — three greens' : 'Gear up', 2);
  } else if (action === 'brakes') {
    state.plane.brakes = !state.plane.brakes;
    toast(state.plane.brakes ? 'Brakes on' : 'Brakes off', 1.6);
  } else if (action === 'camera') {
    state.cameraMode = state.cameraMode === 'chase' ? 'cockpit' : 'chase';
    toast(state.cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.8);
  }
}

const input = new Input(canvas, handleAction);
window.addEventListener('keydown', () => sound.ensure());
canvas.addEventListener('mousedown', () => {
  sound.ensure();
  if (state.mode === 'title' || state.mode === 'won') startRun();
  else if (state.mode === 'crashed') respawnAtJob();
});
window.addEventListener('resize', () => renderer.resize());
renderer.resize();

function checkRing() {
  const m = mission();
  if (!m || m.kind !== 'ring') return;
  const ring = m.rings[state.ringIndex];
  if (!ring) return;
  const p = state.plane;
  const dirX = Math.sin(ring.heading);
  const dirZ = Math.cos(ring.heading);
  const dx = p.x - ring.x;
  const dy = p.y - ring.y;
  const dz = p.z - ring.z;
  const axial = dx * dirX + dz * dirZ;
  const side = Math.sign(axial);
  if (state.prevRingSide !== null && side !== 0 && side !== state.prevRingSide) {
    const radial = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - axial * axial));
    if (radial < ring.radius) {
      sound.ring();
      if (state.ringIndex + 1 < m.rings.length) {
        state.ringIndex += 1;
        state.score += SCORE.ring;
        toast(`Through the ring! +${SCORE.ring} — next one ahead`, 3.6);
        burst(p.x, p.y, p.z, 30, 'rgba(255,214,110,A)', 1.3, 12, 1.1, 0.9);
      } else {
        completeJob(SCORE.ring, 'Ring threaded clean');
      }
      state.prevRingSide = null;
      return;
    }
    if (Math.abs(axial) < 60 && radial < ring.radius * 2.2) {
      toast('So close — clip the hoop next time', 2.6);
    }
  }
  if (Math.abs(axial) < 400) state.prevRingSide = side;
  else state.prevRingSide = null;
}

function checkParcels(dt) {
  for (const parcel of state.parcels) {
    const wasLanded = parcel.landed;
    stepParcel(parcel, dt, state.wind);
    if (!wasLanded && parcel.landed) {
      const m = mission();
      if (m && m.kind === 'drop') {
        const dist = Math.hypot(parcel.x - m.target.x, parcel.z - m.target.z);
        const points = dropScore(dist, m.target.radius);
        if (parcel.splash && dist > m.target.radius) {
          toast(`Splash — ${Math.round(dist)} m from ${m.target.label}. Another parcel is loaded`, 4.4);
          sound.splash();
          state.parcelReady = true;
        } else if (points > 0) {
          sound.thud();
          burst(parcel.x, parcel.y + 2, parcel.z, 26, 'rgba(255,214,110,A)', 1.2, 9, 1, 0.9);
          completeJob(points, dist < m.target.radius * 0.35
            ? 'Dead centre on the target'
            : `Delivered, ${Math.round(dist)} m out`);
        } else {
          toast(`Missed by ${Math.round(dist)} m — lower and slower, into the wind`, 4.4);
          sound.thud();
          state.parcelReady = true;
        }
      }
    }
  }
  state.parcels = state.parcels.filter((parcel) => parcel.age < 26);
}

function handleEvents(events) {
  if (events.crash) { crash(events.crash); return; }
  if (events.tookOff) toast('Airborne — gear up with G when ready', 3);
  if (events.refuelling && !state.refuelToasted) {
    state.refuelToasted = true;
    toast('Ground crew is refuelling…', 3);
  }
  if (events.hardLanding) {
    renderer.shake = 9;
    sound.thud();
    toast(`Hard arrival — hull at ${Math.round(state.plane.hull)}%`, 3.4);
  }
  if (events.landed) {
    const { strip, sink, speed, alignment } = events.landed;
    sound.thud();
    burst(state.plane.x, state.plane.y, state.plane.z, 24,
      'rgba(220,205,180,A)', 1.8, 8, 1.1, 0.7);
    const m = mission();
    if (m && m.kind === 'land' && strip && strip.id === m.stripId) {
      const points = landingScore(sink, speed, alignment);
      const grade = landingGrade(points);
      if (m.stripId === 'home') {
        completeJob(points, `Home — ${grade}`);
      } else {
        completeJob(points, `${strip.name}: ${grade}. Throttle up and pull back to take off`);
      }
    } else if (strip) {
      toast(`Down at ${strip.name} — refuel here, throttle up to leave`, 4);
    } else if (speed > 8) {
      toast('Rough field landing — mind the hull', 3.4);
    }
    state.refuelToasted = false;
  }
}

function step(dt) {
  state.time += dt;
  renderer.shake = Math.max(0, renderer.shake - dt * 26);
  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= 2.2 * dt;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);

  if (state.mode === 'title') {
    const events = {};
    state.wind = stepPlane(state.plane,
      { roll: 0.34, pitch: 0.02, throttleUp: false, throttleDown: false }, dt, state.time, events);
    state.plane.y += (175 - state.plane.y) * dt * 0.4;
    return;
  }
  if (state.mode === 'won') {
    const events = {};
    state.plane.throttle = Math.max(0, state.plane.throttle - dt * 0.4);
    state.wind = stepPlane(state.plane,
      { roll: 0, pitch: 0, throttleUp: false, throttleDown: true }, dt, state.time, events);
    return;
  }
  if (state.mode !== 'flying' || state.paused || state.help) return;

  state.elapsed += dt;
  const stick = input.stick();
  const throttle = input.throttleKeys();
  input.currentThrottle = state.plane.throttle;
  const events = {};
  const sub = 2;
  for (let i = 0; i < sub; i++) {
    state.wind = stepPlane(state.plane, {
      roll: stick.roll,
      pitch: stick.pitch,
      throttleUp: throttle.up,
      throttleDown: throttle.down,
      throttleSet: input.wheelThrottle,
    }, dt / sub, state.time, events);
    if (events.crash || events.landed) break;
  }
  input.wheelThrottle = null;
  state.boundaryWarn = Boolean(events.boundary);
  handleEvents(events);
  if (state.mode !== 'flying') return;
  checkRing();
  checkParcels(dt);

  // Exhaust puffs and wingtip vapour in a hard bank.
  const p = state.plane;
  if (!p.onGround && Math.random() < 0.55) {
    const backX = p.x - Math.sin(p.heading) * 7;
    const backZ = p.z - Math.cos(p.heading) * 7;
    state.particles.push({
      x: backX, y: p.y - 0.6, z: backZ,
      vx: -Math.sin(p.heading) * 6, vy: -0.6, vz: -Math.cos(p.heading) * 6,
      age: 0, life: 0.9, size: 0.9,
      color: 'rgba(240,235,228,A)', alpha: 0.32,
    });
  }
  if (Math.abs(p.roll) > 0.72 && !p.onGround) {
    for (const side of [-1, 1]) {
      const rx = Math.cos(p.heading) * side * 16;
      const rz = -Math.sin(p.heading) * side * 16;
      state.particles.push({
        x: p.x + rx, y: p.y + Math.sin(p.roll) * side * -4, z: p.z + rz,
        vx: 0, vy: 0.4, vz: 0,
        age: 0, life: 0.7, size: 1.1,
        color: 'rgba(255,255,255,A)', alpha: 0.5,
      });
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!frame.last) frame.last = now;
  const dt = clamp((now - frame.last) / 1000, 0, 0.05);
  frame.last = now;
  if (!shot) step(dt);
  else state.time += dt;

  const dusk = clamp(state.elapsed / 560, 0, 1) * 0.75 + state.jobsDone * 0.025;
  const target = missionTarget(mission(), state.ringIndex);
  renderer.drawWorld({
    plane: state.plane,
    scenery,
    mission: state.mode === 'won' ? null : mission(),
    ringIndex: state.ringIndex,
    parcels: state.parcels,
    particles: state.particles,
    time: state.time,
    cameraMode: state.cameraMode,
    dusk: clamp(dusk, 0, 1),
  });
  const ctx = renderer.ctx;
  if (state.mode === 'flying' || state.mode === 'crashed') {
    drawHud(ctx, renderer.w, renderer.h, {
      plane: state.plane,
      mission: mission(),
      score: state.score,
      elapsed: state.elapsed,
      target,
      wind: state.wind,
      time: state.time,
      toast: state.toast,
      boundaryWarn: state.boundaryWarn,
    });
  }
  if (state.mode === 'title') drawTitle(ctx, renderer.w, renderer.h, state);
  if (state.mode === 'won' || state.mode === 'crashed') {
    drawEnd(ctx, renderer.w, renderer.h, state);
  }
  if (state.paused) drawPause(ctx, renderer.w, renderer.h);
  if (state.help) drawHelp(ctx, renderer.w, renderer.h);
  sound.update(state.plane, state.mode === 'flying' && !state.paused, dt);
}

// ---- Staged screenshot states: real renders of the game's own code ----
function stageShot(name) {
  if (name === 'cover') {
    state.mode = 'flying';
    state.plane = newPlane(-752, 164, 536, -0.72, 62);
    state.plane.roll = -0.24;
    state.plane.pitch = 0.03;
    state.plane.throttle = 0.68;
    state.elapsed = 46;
    state.score = 0;
    toast('Gullrock ring ahead — line her up', 999);
  } else if (name === 'title') {
    state.mode = 'title';
    state.plane = newPlane(330, 168, -700, -0.42, 56);
    state.plane.roll = 0.3;
    state.plane.throttle = 0.6;
    state.elapsed = 120;
  } else if (name === 'landing') {
    state.mode = 'flying';
    state.missionIndex = 2;
    state.jobsDone = 2;
    state.plane = newPlane(618, 44, 700, Math.PI / 2, 41);
    state.plane.gear = true;
    state.plane.flaps = true;
    state.plane.throttle = 0.34;
    state.plane.pitch = -0.07;
    state.plane.vy = -2.4;
    state.elapsed = 172;
    state.score = 1180;
    toast('Brine Strip ahead — gear down, flaps set, nice and gentle', 999);
  } else if (name === 'win') {
    state.mode = 'won';
    state.missionIndex = 6;
    state.jobsDone = 6;
    const home = STRIPS[0];
    state.plane = newPlane(home.x, home.elev + 1.6, home.z - 40, 0, 0);
    state.plane.onGround = true;
    state.plane.gear = true;
    state.plane.throttle = 0;
    state.plane.hull = 88;
    state.plane.fuel = 0.42;
    state.elapsed = 318;
    state.bonus = 478;
    state.score = 3428;
  }
  state.time = 12.4;
  state.wind = windAt(state.time);
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
