// Instruments and screens. The HUD is drawn big and plain on purpose:
// speed and altitude tapes at the edges, a compass ribbon up top, the job
// card top-left, throttle, fuel and hull bottom-left, and a little chart
// of the archipelago bottom-right with the next job marked in gold.

import { ISLANDS, STRIPS } from './world.js';
import { KEYS_HELP } from './config.js';
import { clamp, wrapAngle } from './rng.js';

const INK = '#fff6e3';
const PANEL = 'rgba(18,24,42,0.66)';
const GOLD = '#ffc454';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,227,0.28)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 'bold') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawTape(ctx, x, y, h, value, step, label, unit, dangerBelow) {
  panel(ctx, x, y, 86, h);
  const centreY = y + h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, 80, h - 6, 9);
  ctx.clip();
  const pxPerUnit = h / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = centreY + (value - v) * pxPerUnit;
    const danger = dangerBelow !== null && v < dangerBelow;
    ctx.strokeStyle = danger ? '#ff6a55' : 'rgba(255,246,227,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 10, ty);
    ctx.lineTo(x + 26, ty);
    ctx.stroke();
    text(ctx, String(Math.round(v)), x + 52, ty, 17, danger ? '#ff8a76' : INK, 'center');
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = '#10182c';
  ctx.beginPath();
  ctx.roundRect(x + 8, centreY - 21, 70, 42, 8);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + 43, centreY - 6, 25, '#ffffff', 'center');
  text(ctx, unit, x + 43, centreY + 13, 11, GOLD, 'center');
  text(ctx, label, x + 43, y - 14, 13, INK, 'center');
}

function drawCompass(ctx, w, heading) {
  const cw = 380;
  const x = w / 2 - cw / 2;
  const y = 16;
  panel(ctx, x, y, cw, 46);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, cw - 6, 40, 9);
  ctx.clip();
  const deg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -90; d <= 90; d += 15) {
    let mark = Math.round((deg + d) / 15) * 15;
    const offset = mark - deg;
    mark = ((mark % 360) + 360) % 360;
    const mx = w / 2 + offset * 3.4;
    if (names[mark]) {
      text(ctx, names[mark], mx, y + 23, mark % 90 === 0 ? 21 : 15,
        mark === 0 ? '#ff8a76' : INK, 'center');
    } else {
      ctx.strokeStyle = 'rgba(255,246,227,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx, y + 14);
      ctx.lineTo(mx, y + 26);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 2);
  ctx.lineTo(w / 2 + 8, y + 2);
  ctx.lineTo(w / 2, y + 14);
  ctx.closePath();
  ctx.fill();
}

function drawMinimap(ctx, w, h, state) {
  const size = 196;
  const x = w - size - 18;
  const y = h - size - 18;
  panel(ctx, x, y, size, size, 14);
  const scale = size / 4700;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 - wz * scale];
  // Sea tint and islands.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 11);
  ctx.clip();
  ctx.fillStyle = 'rgba(38,84,128,0.85)';
  ctx.fillRect(x, y, size, size);
  for (const island of ISLANDS) {
    const [ix, iy] = toMap(island.x, island.z);
    ctx.fillStyle = '#e8cf9e';
    ctx.beginPath();
    ctx.arc(ix, iy, island.radius * scale * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7fae62';
    ctx.beginPath();
    ctx.arc(ix, iy, island.radius * scale * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const strip of STRIPS) {
    const [sx, sy] = toMap(strip.x, strip.z);
    ctx.strokeStyle = '#f6ead2';
    ctx.lineWidth = 2.4;
    const dx = Math.sin(strip.heading) * 9;
    const dy = -Math.cos(strip.heading) * 9;
    ctx.beginPath();
    ctx.moveTo(sx - dx, sy - dy);
    ctx.lineTo(sx + dx, sy + dy);
    ctx.stroke();
  }
  // Objective marker.
  if (state.target) {
    const [tx, ty] = toMap(state.target.x, state.target.z);
    const pulse = 5 + Math.sin(state.time * 4) * 1.6;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(tx, ty, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // The plane.
  const [px, py] = toMap(state.plane.x, state.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = '#ff5a48';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'TERNLIGHT CHART', x + size / 2, y + 15, 11, 'rgba(255,246,227,0.85)', 'center');
  // North arrow.
  text(ctx, 'N', x + size - 16, y + 30, 13, '#ff8a76', 'center');
}

function drawBars(ctx, h, state) {
  const { plane } = state;
  const x = 18;
  const y = h - 132;
  panel(ctx, x, y, 238, 114);
  const rows = [
    ['THROTTLE', plane.throttle, '#ffc454'],
    ['FUEL', plane.fuel, plane.fuel < 0.18 ? '#ff6a55' : '#7fd08a'],
    ['HULL', plane.hull / 100, plane.hull < 35 ? '#ff6a55' : '#8ac6e8'],
  ];
  rows.forEach(([label, frac, color], i) => {
    const ry = y + 24 + i * 34;
    text(ctx, label, x + 14, ry, 13, INK);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(x + 92, ry - 8, 128, 16, 7);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 92, ry - 8, Math.max(6, 128 * clamp(frac, 0, 1)), 16, 7);
    ctx.fill();
    text(ctx, `${Math.round(frac * 100)}%`, x + 156, ry + 1, 13, '#10182c', 'center');
  });
  // Gear and flaps telltales.
  const tell = (label, on, tx) => {
    ctx.fillStyle = on ? '#7fd08a' : 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.roundRect(tx, y - 34, 74, 26, 8);
    ctx.fill();
    text(ctx, label, tx + 37, y - 20, 13, on ? '#10240f' : INK, 'center');
  };
  tell('GEAR', plane.gear || plane.onGround, x);
  tell('FLAPS', plane.flaps, x + 84);
  tell('BRAKE', plane.brakes, x + 168);
}

export function drawHud(ctx, w, h, state) {
  const { plane, mission, score, elapsed, target, wind } = state;
  drawCompass(ctx, w, plane.heading);
  drawTape(ctx, 18, h / 2 - 150, 300, plane.speed * 1.94, 20, 'SPEED', 'knots', 52);
  drawTape(ctx, w - 104, h / 2 - 150, 300, plane.y * 3.28, 100, 'ALTITUDE', 'feet', null);
  drawBars(ctx, h, state);
  drawMinimap(ctx, w, h, state);

  // Job card, top-left.
  if (mission) {
    panel(ctx, 18, 16, 392, 104);
    text(ctx, mission.title.toUpperCase(), 36, 40, 19, GOLD);
    wrapText(ctx, mission.brief, 36, 66, 360, 16, 20);
  }
  // Score and clock, top-right.
  panel(ctx, w - 238, 16, 220, 72);
  text(ctx, 'SCORE', w - 218, 36, 12, 'rgba(255,246,227,0.8)');
  text(ctx, String(score), w - 218, 62, 27, '#ffffff');
  text(ctx, 'TIME', w - 118, 36, 12, 'rgba(255,246,227,0.8)');
  text(ctx, formatTime(elapsed), w - 118, 62, 27, '#ffffff');

  // Centre reticle and flight-path marker.
  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = 'rgba(255,246,227,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 19, cy);
  ctx.moveTo(cx + 19, cy); ctx.lineTo(cx + 30, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 19);
  ctx.stroke();
  const fpmY = cy - clamp(plane.vy, -18, 18) * 2.2;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, fpmY, 8, 0, Math.PI * 2);
  ctx.moveTo(cx - 20, fpmY); ctx.lineTo(cx - 9, fpmY);
  ctx.moveTo(cx + 9, fpmY); ctx.lineTo(cx + 20, fpmY);
  ctx.stroke();

  // Objective direction arrow and distance.
  if (target && !plane.onGround) {
    const dx = target.x - plane.x;
    const dz = target.z - plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const rel = wrapAngle(bearing - plane.heading);
    const ax = cx + Math.sin(rel) * 118;
    const ay = cy - 118 + (1 - Math.cos(rel)) * 26;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(11, 10);
    ctx.lineTo(0, 4);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, `${Math.round(dist)} m`, ax, ay + 30, 16, GOLD, 'center');
  }

  // Wind readout under the compass.
  if (wind) {
    const windDeg = Math.round(((wind.dir * 180 / Math.PI) % 360 + 360) % 360);
    text(ctx, `WIND ${String(windDeg).padStart(3, '0')}° · ${Math.round(wind.strength * 1.94)} kt`,
      cx, 82, 14, 'rgba(255,246,227,0.92)', 'center');
  }

  // Warnings.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff6a55']);
  if (plane.fuel <= 0.001 && !plane.onGround) warnings.push(['ENGINE OUT — GLIDE TO A STRIP', '#ff6a55']);
  else if (plane.fuel < 0.15) warnings.push(['LOW FUEL — LAND TO REFUEL', GOLD]);
  if (mission && mission.kind === 'land' && !plane.onGround && !plane.gear
      && target && Math.hypot(target.x - plane.x, target.z - plane.z) < 520) {
    warnings.push(['GEAR UP — PRESS G', GOLD]);
  }
  if (state.boundaryWarn) warnings.push(['OPEN SEA — TURN BACK TO THE ISLANDS', GOLD]);
  warnings.forEach(([msg, color], i) => {
    const y = h * 0.2 + i * 40;
    const flash = Math.sin(state.time * 7) > -0.25;
    if (!flash && color === '#ff6a55') return;
    panel(ctx, cx - 240, y - 18, 480, 36, 10);
    text(ctx, msg, cx, y, 19, color, 'center');
  });

  // Toast message.
  if (state.toast && state.time < state.toast.until) {
    const remain = state.toast.until - state.time;
    ctx.globalAlpha = clamp(remain / 0.5, 0, 1);
    panel(ctx, cx - 300, h - 104, 600, 48, 12);
    text(ctx, state.toast.text, cx, h - 80, 20, '#ffffff', 'center');
    ctx.globalAlpha = 1;
  }
  // Vertical speed, small, beside the altitude tape.
  const vs = Math.round(plane.vy * 196.85);
  text(ctx, `${vs >= 0 ? '▲' : '▼'} ${Math.abs(vs)} ft/min`, w - 61, h / 2 + 178, 14,
    vs >= 0 ? '#7fd08a' : '#ffb08a', 'center');
}

function wrapText(ctx, str, x, y, maxWidth, size, lineHeight) {
  ctx.font = `bold ${size}px Arial, Helvetica, sans-serif`;
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, ly, size, INK, 'left', 'normal');
      line = word;
      ly += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, x, ly, size, INK, 'left', 'normal');
  return ly;
}

function bigTitle(ctx, w, h, title, subtitle) {
  ctx.fillStyle = 'rgba(14,18,36,0.42)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e3';
  ctx.font = 'bold 92px Georgia, "Times New Roman", serif';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillText(title, w / 2, h * 0.3);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  text(ctx, subtitle, w / 2, h * 0.3 + 58, 24, GOLD, 'center', 'normal');
}

export function drawTitle(ctx, w, h, state) {
  bigTitle(ctx, w, h, 'Ternlight Post', 'the evening island mail run');
  const bw = 620;
  const bx = w / 2 - bw / 2;
  const by = h * 0.545;
  panel(ctx, bx, by, bw, 238, 16);
  const lines = [
    'Six jobs before dark: thread the Gullrock ring, drop parcels',
    'on the raft and the village green, land at Brine, slalom the',
    'Palm Atoll rings, and bring the little red plane home.',
  ];
  lines.forEach((line, i) => text(ctx, line, w / 2, by + 38 + i * 27, 19, INK, 'center', 'normal'));
  text(ctx, 'W/S throttle · Arrows or mouse steer · Space drops the parcel', w / 2, by + 140, 18, GOLD, 'center');
  text(ctx, 'G gear · F flaps · C cockpit · H help · M sound', w / 2, by + 170, 17, 'rgba(255,246,227,0.85)', 'center', 'normal');
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER TO FLY', w / 2, by + 212, 25, '#ffffff', 'center');
  ctx.globalAlpha = 1;
}

export function drawEnd(ctx, w, h, state) {
  const won = state.mode === 'won';
  bigTitle(ctx, w, h, won ? 'Mail Delivered' : 'Down in the Drink',
    won ? 'every parcel home before dark' : state.crashReason || 'the sea is forgiving, mostly');
  const bw = 520;
  const bx = w / 2 - bw / 2;
  const by = h * 0.505;
  panel(ctx, bx, by, bw, 252, 16);
  const rows = [
    ['Jobs finished', `${state.jobsDone} of 6`],
    ['Flying time', formatTime(state.elapsed)],
    ['Hull remaining', `${Math.round(state.plane.hull)}%`],
    ['Score', String(state.score)],
  ];
  if (won && state.bonus) rows.push(['Time + hull bonus', `+${state.bonus}`]);
  rows.forEach(([label, value], i) => {
    text(ctx, label, bx + 44, by + 44 + i * 38, 20, 'rgba(255,246,227,0.85)', 'left', 'normal');
    text(ctx, value, bx + bw - 44, by + 44 + i * 38, 22, '#ffffff', 'right');
  });
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, won ? 'PRESS ENTER TO FLY IT AGAIN' : 'PRESS ENTER TO TRY THE JOB AGAIN',
    w / 2, by + 226, 21, GOLD, 'center');
  ctx.globalAlpha = 1;
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(14,18,36,0.55)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h * 0.42, 54, '#ffffff', 'center');
  text(ctx, 'P to keep flying · R to restart the run', w / 2, h * 0.42 + 52, 20, GOLD, 'center', 'normal');
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = 'rgba(14,18,36,0.62)';
  ctx.fillRect(0, 0, w, h);
  const bw = 640;
  const bx = w / 2 - bw / 2;
  const by = h / 2 - 300;
  panel(ctx, bx, by, bw, 600, 16);
  text(ctx, 'HOW TO FLY THE POST', w / 2, by + 44, 28, GOLD, 'center');
  KEYS_HELP.forEach(([key, what], i) => {
    const y = by + 96 + i * 34;
    text(ctx, key, bx + 48, y, 18, '#ffffff');
    text(ctx, what, bx + 320, y, 18, 'rgba(255,246,227,0.88)', 'left', 'normal');
  });
  text(ctx, 'Land slowly, lined up, gear down. Drop low and slow.', w / 2, by + 96 + KEYS_HELP.length * 34 + 14, 17, GOLD, 'center', 'normal');
  text(ctx, 'H or P to close', w / 2, by + 96 + KEYS_HELP.length * 34 + 44, 15, 'rgba(255,246,227,0.7)', 'center', 'normal');
}
