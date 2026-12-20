// A hand-rolled 3D renderer on a 2D canvas. The archipelago is a height
// field drawn as shaded quads, the sea is the same grid at zero, and every
// tree, house, ring and runway is projected through one camera. No library,
// no images: the sunset is arithmetic.

import { ISLANDS, STRIPS, terrainHeight, stripLocal } from './world.js';
import { clamp, lerp } from './rng.js';

function mix(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}
function css(c, alpha = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

// Sunset palette, deepening as the mail run goes on (dusk 0..1).
function palette(dusk) {
  return {
    skyTop: mix([58, 84, 160], [24, 30, 74], dusk),
    skyMid: mix([240, 150, 110], [120, 70, 110], dusk),
    horizon: mix([255, 205, 150], [235, 130, 110], dusk),
    sun: mix([255, 236, 180], [255, 170, 120], dusk),
    seaFar: mix([64, 110, 160], [34, 52, 96], dusk),
    seaNear: mix([28, 92, 128], [18, 46, 78], dusk),
    sand: mix([238, 205, 150], [190, 150, 118], dusk),
    grass: mix([96, 166, 84], [58, 104, 66], dusk),
    grassDry: mix([168, 186, 96], [116, 124, 78], dusk),
    rock: mix([128, 112, 104], [92, 80, 84], dusk),
    peak: mix([236, 226, 216], [200, 190, 200], dusk),
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 1280;
    this.h = 800;
    this.cam = { x: 0, y: 0, z: 0 };
    this.shake = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Build the camera basis for this frame and return a projector.
  makeCamera(plane, mode, time) {
    const fh = { x: Math.sin(plane.heading), z: Math.cos(plane.heading) };
    let camPos;
    let look;
    if (mode === 'cockpit') {
      camPos = { x: plane.x + fh.x * 2, y: plane.y + 2.2, z: plane.z + fh.z * 2 };
      look = {
        x: plane.x + fh.x * 120,
        y: plane.y + 2.2 + Math.sin(plane.pitch) * 120,
        z: plane.z + fh.z * 120,
      };
    } else {
      const back = plane.onGround ? 34 : 30;
      const up = plane.onGround ? 11 : 9.5;
      camPos = {
        x: plane.x - fh.x * back,
        y: plane.y + up - Math.sin(plane.pitch) * 6,
        z: plane.z - fh.z * back,
      };
      const ground = Math.max(terrainHeight(camPos.x, camPos.z), 0);
      if (camPos.y < ground + 3) camPos.y = ground + 3;
      look = {
        x: plane.x + fh.x * 90,
        y: plane.y + 1 + Math.sin(plane.pitch) * 55,
        z: plane.z + fh.z * 90,
      };
    }
    let fx = look.x - camPos.x;
    let fy = look.y - camPos.y;
    let fz = look.z - camPos.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    // right = up x forward, camUp = forward x right
    let rx = fz;
    let rz = -fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = fy * rz - fz * 0;
    const uy = fz * rx - fx * rz;
    const uz = fx * 0 - fy * rx;
    const focal = this.h * 0.98;
    const cx = this.w / 2;
    const cy = this.h / 2;
    const rollTilt = -plane.roll * (mode === 'cockpit' ? 0.85 : 0.5);
    const cosT = Math.cos(rollTilt);
    const sinT = Math.sin(rollTilt);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    this.cam = camPos;
    this.focal = focal;
    const project = (x, y, z) => {
      const dx = x - camPos.x;
      const dy = y - camPos.y;
      const dz = z - camPos.z;
      const depth = dx * fx + dy * fy + dz * fz;
      if (depth < 1.2) return null;
      let px = (dx * rx + dz * rz) / depth;
      let py = (dx * ux + dy * uy + dz * uz) / depth;
      const tx = px * cosT - py * sinT;
      const ty = px * sinT + py * cosT;
      return {
        x: cx + tx * focal + shakeX,
        y: cy - ty * focal + shakeY,
        depth,
        scale: focal / depth,
      };
    };
    project.camPos = camPos;
    project.forward = { x: fx, y: fy, z: fz };
    return project;
  }

  drawSky(pal, project, plane, dusk, time) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, css(pal.skyTop));
    grad.addColorStop(0.42, css(pal.skyMid));
    grad.addColorStop(0.58, css(pal.horizon));
    grad.addColorStop(1, css(pal.seaFar));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);

    // The sun sits low in the west; project its direction.
    const sunDir = { x: -0.82, y: 0.16 - dusk * 0.07, z: 0.45 };
    const sp = project(
      project.camPos.x + sunDir.x * 6000,
      project.camPos.y + sunDir.y * 6000,
      project.camPos.z + sunDir.z * 6000,
    );
    if (sp) {
      const r = this.h * 0.085;
      const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r * 4.2);
      glow.addColorStop(0, css(pal.sun, 0.95));
      glow.addColorStop(0.25, css(pal.sun, 0.45));
      glow.addColorStop(1, css(pal.sun, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(sp.x - r * 4.2, sp.y - r * 4.2, r * 8.4, r * 8.4);
      ctx.fillStyle = css(pal.sun);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Early stars as dusk deepens.
    if (dusk > 0.35) {
      ctx.fillStyle = `rgba(255,255,255,${(dusk - 0.35) * 0.9})`;
      for (let i = 0; i < 70; i++) {
        const sx = ((i * 173.3) % this.w);
        const sy = ((i * 97.7) % (this.h * 0.4));
        ctx.fillRect(sx, sy, 1.6, 1.6);
      }
    }
  }

  terrainColor(h, slope, pal, checker) {
    if (h < 1.4) return pal.sand;
    if (h > 118) return pal.peak;
    if (slope > 0.85 || h > 86) return pal.rock;
    const base = checker ? mix(pal.grass, pal.grassDry, 0.38) : mix(pal.grassDry, pal.grass, 0.42);
    return mix(base, pal.grassDry, clamp(h / 90, 0, 0.5));
  }

  // A flat apron under the height field so the near ground never shows
  // sky through the gap where quads clip behind the camera.
  drawGroundFill(project, plane, pal) {
    const ctx = this.ctx;
    const ground = terrainHeight(plane.x, plane.z);
    const y = Math.min(ground, 0) - 0.6;
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const p = project(plane.x + Math.cos(a) * 2600, y, plane.z + Math.sin(a) * 2600);
      if (p) pts.push(p);
    }
    if (pts.length < 3) return;
    ctx.fillStyle = css(ground > 1 ? mix(pal.grass, pal.horizon, 0.25) : pal.seaNear);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, this.h * 0.64, this.w, this.h * 0.36);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(-60, this.h + 60);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(this.w + 60, this.h + 60);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawTerrain(pal, project, plane) {
    const ctx = this.ctx;
    const step = 80;
    const radius = 2050;
    const cx = Math.round(plane.x / step) * step;
    const cz = Math.round(plane.z / step) * step;
    const cells = [];
    const n = Math.ceil(radius / step);
    for (let i = -n; i < n; i++) {
      for (let j = -n; j < n; j++) {
        const x0 = cx + i * step;
        const z0 = cz + j * step;
        const mx = x0 + step / 2;
        const mz = z0 + step / 2;
        const dist = Math.hypot(mx - plane.x, mz - plane.z);
        if (dist > radius) continue;
        const h00 = terrainHeight(x0, z0);
        const h10 = terrainHeight(x0 + step, z0);
        const h11 = terrainHeight(x0 + step, z0 + step);
        const h01 = terrainHeight(x0, z0 + step);
        const maxH = Math.max(h00, h10, h11, h01);
        const mid = project(mx, Math.max(maxH, 0), mz);
        if (!mid) continue;
        if (mid.x < -420 || mid.x > this.w + 420 || mid.y < -420 || mid.y > this.h + 420) continue;
        cells.push({ x0, z0, h00, h10, h11, h01, maxH, depth: mid.depth, i, j });
      }
    }
    cells.sort((a, b) => b.depth - a.depth);
    for (const cell of cells) {
      const corners = [
        [cell.x0, cell.h00, cell.z0],
        [cell.x0 + step, cell.h10, cell.z0],
        [cell.x0 + step, cell.h11, cell.z0 + step],
        [cell.x0, cell.h01, cell.z0 + step],
      ];
      const pts = corners.map(([x, h, z]) => project(x, Math.max(h, 0), z));
      if (pts.some((p) => !p)) continue;
      const fog = clamp((cell.depth - 700) / 1900, 0, 0.82);
      let color;
      if (cell.maxH < 1.2) {
        const sparkle = ((cell.i * 7 + cell.j * 13) % 11 === 0) ? 0.07 : 0;
        color = mix(mix(pal.seaNear, pal.seaFar, clamp(cell.depth / 1800, 0, 1)),
          pal.horizon, sparkle + fog * 0.75);
      } else {
        const avgH = (cell.h00 + cell.h10 + cell.h11 + cell.h01) / 4;
        const slope = (Math.max(cell.h00, cell.h10, cell.h11, cell.h01)
          - Math.min(cell.h00, cell.h10, cell.h11, cell.h01)) / step;
        color = mix(this.terrainColor(avgH, slope, pal, ((cell.i + cell.j) & 1) === 0),
          pal.horizon, fog);
      }
      ctx.fillStyle = css(color);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath();
      ctx.fill();
      // A hairline of the same colour hides seams between quads.
      ctx.strokeStyle = css(color);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawStrip(project, strip, pal, time, highlighted) {
    const ctx = this.ctx;
    const s = Math.sin(strip.heading);
    const c = Math.cos(strip.heading);
    const corner = (along, across, lift = 0.4) => project(
      strip.x + s * along + c * across,
      strip.elev + lift,
      strip.z + c * along - s * across,
    );
    // Drawn in segments so the near end can clip behind the camera
    // while the rest of the strip stays visible on the ground.
    ctx.fillStyle = highlighted ? '#5a5148' : '#4c463f';
    const segments = 14;
    for (let seg = 0; seg < segments; seg++) {
      const a0 = -strip.length / 2 + (seg / segments) * strip.length;
      const a1 = -strip.length / 2 + ((seg + 1) / segments) * strip.length;
      const pts = [
        corner(a0, -strip.width / 2),
        corner(a1, -strip.width / 2),
        corner(a1, strip.width / 2),
        corner(a0, strip.width / 2),
      ];
      if (pts.some((p) => !p)) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath();
      ctx.fill();
    }
    // Centreline dashes and threshold bars.
    ctx.strokeStyle = 'rgba(255,244,214,0.92)';
    for (let a = -strip.length / 2 + 18; a < strip.length / 2 - 10; a += 34) {
      const p1 = corner(a, 0, 0.6);
      const p2 = corner(a + 17, 0, 0.6);
      if (!p1 || !p2) continue;
      ctx.lineWidth = Math.max(1, p1.scale * 1.1);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    // Edge lights, lit for the evening.
    for (let a = -strip.length / 2; a <= strip.length / 2; a += 42) {
      for (const side of [-1, 1]) {
        const p = corner(a, side * (strip.width / 2 + 2), 1.2);
        if (!p) continue;
        const blink = highlighted ? (Math.sin(time * 4 + a * 0.05) > 0 ? 1 : 0.35) : 0.8;
        ctx.fillStyle = `rgba(255,214,120,${blink})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.min(7, Math.max(1.2, p.scale * 0.55)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Windsock pole at the threshold.
    const poleBase = corner(-strip.length / 2 + 8, strip.width / 2 + 12, 0);
    const poleTop = corner(-strip.length / 2 + 8, strip.width / 2 + 12, 11);
    if (poleBase && poleTop) {
      ctx.strokeStyle = '#e8e2d4';
      ctx.lineWidth = Math.max(1, poleBase.scale * 0.4);
      ctx.beginPath();
      ctx.moveTo(poleBase.x, poleBase.y);
      ctx.lineTo(poleTop.x, poleTop.y);
      ctx.stroke();
      ctx.fillStyle = '#e8643c';
      const w = poleTop.scale * 7;
      ctx.beginPath();
      ctx.moveTo(poleTop.x, poleTop.y);
      ctx.lineTo(poleTop.x + w, poleTop.y + w * 0.16);
      ctx.lineTo(poleTop.x, poleTop.y + w * 0.34);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawProps(project, scenery, pal, time) {
    const ctx = this.ctx;
    const items = [];
    const push = (x, y, z, draw) => {
      const p = project(x, y, z);
      if (!p) return;
      if (p.x < -260 || p.x > this.w + 260 || p.y < -320 || p.y > this.h + 200) return;
      items.push({ depth: p.depth, p, draw });
    };
    for (const tree of scenery.trees) {
      push(tree.x, tree.h, tree.z, (p) => {
        const s = p.scale * tree.size;
        if (s < 1.2) return;
        ctx.fillStyle = '#5d4230';
        ctx.fillRect(p.x - s * 0.05, p.y - s * 0.32, s * 0.1, s * 0.32);
        if (tree.pine) {
          ctx.fillStyle = css(mix([34, 92, 58], [70, 140, 80], tree.tone));
          for (let tier = 0; tier < 3; tier++) {
            const wTier = s * (0.52 - tier * 0.13);
            const yBase = p.y - s * (0.22 + tier * 0.3);
            ctx.beginPath();
            ctx.moveTo(p.x - wTier / 2, yBase);
            ctx.lineTo(p.x + wTier / 2, yBase);
            ctx.lineTo(p.x, yBase - s * 0.46);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          ctx.fillStyle = css(mix([52, 128, 66], [120, 176, 84], tree.tone));
          ctx.beginPath();
          ctx.arc(p.x, p.y - s * 0.62, s * 0.42, 0, Math.PI * 2);
          ctx.arc(p.x - s * 0.3, p.y - s * 0.45, s * 0.3, 0, Math.PI * 2);
          ctx.arc(p.x + s * 0.3, p.y - s * 0.45, s * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
    for (const house of scenery.houses) {
      push(house.x, house.h, house.z, (p) => {
        const s = p.scale * house.size;
        if (s < 1.6) return;
        const wall = mix([246, 232, 204], [232, 196, 160], house.tone);
        const roof = mix([176, 74, 54], [128, 66, 76], house.tone);
        ctx.fillStyle = css(wall);
        ctx.fillRect(p.x - s * 0.5, p.y - s * 0.55, s, s * 0.55);
        ctx.fillStyle = css(roof);
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.62, p.y - s * 0.55);
        ctx.lineTo(p.x + s * 0.62, p.y - s * 0.55);
        ctx.lineTo(p.x, p.y - s * 1.05);
        ctx.closePath();
        ctx.fill();
        // Windows lit for the evening post.
        ctx.fillStyle = 'rgba(255,206,110,0.95)';
        ctx.fillRect(p.x - s * 0.3, p.y - s * 0.4, s * 0.17, s * 0.2);
        ctx.fillRect(p.x + s * 0.13, p.y - s * 0.4, s * 0.17, s * 0.2);
      });
    }
    const lh = scenery.lighthouse;
    push(lh.x, lh.h, lh.z, (p) => {
      const s = p.scale;
      const height = 52 * s;
      const width = 11 * s;
      for (let band = 0; band < 5; band++) {
        ctx.fillStyle = band % 2 === 0 ? '#f4ead8' : '#c8433a';
        const y0 = p.y - (height / 5) * (band + 1);
        const shrink = 1 - band * 0.07;
        ctx.fillRect(p.x - (width * shrink) / 2, y0, width * shrink, height / 5 + 1);
      }
      ctx.fillStyle = '#2c3444';
      ctx.fillRect(p.x - width * 0.42, p.y - height - 7 * s, width * 0.84, 7 * s);
      // The lamp, and its slow sweep over the water.
      const lampY = p.y - height - 3.5 * s;
      const beam = ctx.createRadialGradient(p.x, lampY, 0, p.x, lampY, 60 * s);
      beam.addColorStop(0, 'rgba(255,236,170,0.9)');
      beam.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(p.x - 60 * s, lampY - 60 * s, 120 * s, 120 * s);
      ctx.fillStyle = '#ffedb0';
      ctx.beginPath();
      ctx.arc(p.x, lampY, Math.max(1.6, 3.2 * s), 0, Math.PI * 2);
      ctx.fill();
    });
    for (const boat of scenery.boats) {
      push(boat.x, 0, boat.z, (p) => {
        const s = p.scale * 13;
        if (s < 1.4) return;
        ctx.fillStyle = css(mix([240, 236, 224], [190, 120, 90], boat.tone));
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.7, p.y);
        ctx.lineTo(p.x + s * 0.7, p.y);
        ctx.lineTo(p.x + s * 0.45, p.y + s * 0.22);
        ctx.lineTo(p.x - s * 0.45, p.y + s * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#4a3a2c';
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y - s * 1.15);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,250,238,0.95)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 1.15);
        ctx.lineTo(p.x + s * 0.62, p.y - s * 0.08);
        ctx.lineTo(p.x, p.y - s * 0.08);
        ctx.closePath();
        ctx.fill();
      });
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const item of items) item.draw(item.p);
  }

  drawClouds(project, scenery, pal, time) {
    const ctx = this.ctx;
    const clouds = [];
    for (const cloud of scenery.clouds) {
      const drift = (time * 3.2) % 5600;
      let x = cloud.x + drift;
      if (x > 2800) x -= 5600;
      const p = project(x, cloud.y, cloud.z);
      if (!p || p.depth < 680) continue;
      if (p.x < -500 || p.x > this.w + 500 || p.y < -300 || p.y > this.h) continue;
      clouds.push({ p, cloud });
    }
    clouds.sort((a, b) => b.p.depth - a.p.depth);
    for (const { p, cloud } of clouds) {
      const s = Math.min(p.scale * cloud.size, this.w * 0.25);
      const top = mix([255, 226, 205], [255, 244, 232], cloud.tone);
      const under = mix(pal.skyMid, [150, 110, 140], 0.4);
      ctx.fillStyle = css(under, 0.4);
      for (const [ox, oy, r] of [[-0.42, 0.05, 0.34], [0, -0.05, 0.46], [0.44, 0.04, 0.36], [0.1, 0.1, 0.4]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * s, p.y + oy * s + s * 0.05, r * s, r * s * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = css(top, 0.55);
      for (const [ox, oy, r] of [[-0.42, 0, 0.34], [0, -0.1, 0.46], [0.44, 0, 0.36]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * s, p.y + oy * s, r * s, r * s * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawRing(project, ring, time, active) {
    const ctx = this.ctx;
    const s = Math.sin(ring.heading);
    const c = Math.cos(ring.heading);
    // Ring plane faces along its heading: axes are right and up.
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const right = Math.cos(a) * ring.radius;
      const up = Math.sin(a) * ring.radius;
      const p = project(ring.x + c * right, ring.y + up, ring.z - s * right);
      if (!p) return;
      pts.push(p);
    }
    const centre = project(ring.x, ring.y, ring.z);
    const pulse = 0.75 + Math.sin(time * 3.4) * 0.25;
    ctx.lineJoin = 'round';
    const passes = active
      ? [[16, `rgba(255,176,64,${0.24 * pulse})`], [8, 'rgba(255,196,84,0.95)'], [3.5, '#fff3d0']]
      : [[6, 'rgba(255,196,84,0.4)']];
    for (const [width, style] of passes) {
      ctx.strokeStyle = style;
      ctx.lineWidth = Math.max(1.2, width * (centre ? centre.scale : 1) * 0.55);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    // Pennant flags around the hoop so it reads at a distance.
    if (active && centre) {
      for (let i = 0; i < 8; i++) {
        const p = pts[i * 5];
        const w = Math.max(3, centre.scale * 5);
        ctx.fillStyle = i % 2 ? '#c8433a' : '#f6ead2';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + w, p.y + w * 0.32);
        ctx.lineTo(p.x, p.y + w * 0.64);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawTarget(project, target, time) {
    const ctx = this.ctx;
    const groundY = Math.max(terrainHeight(target.x, target.z), 0);
    // Concentric rings on the ground or water, plus a light pillar.
    for (const [r, style, width] of [
      [target.radius, 'rgba(255,214,110,0.95)', 3],
      [target.radius * 0.62, 'rgba(255,255,255,0.9)', 2.4],
      [target.radius * 0.3, 'rgba(232,100,60,0.95)', 2.4],
    ]) {
      ctx.strokeStyle = style;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const p = project(target.x + Math.cos(a) * r, groundY + 1, target.z + Math.sin(a) * r);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = width;
      ctx.stroke();
    }
    const base = project(target.x, groundY + 1, target.z);
    const top = project(target.x, groundY + 150, target.z);
    if (base && top) {
      const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
      grad.addColorStop(0, 'rgba(255,214,110,0)');
      grad.addColorStop(1, `rgba(255,214,110,${0.34 + Math.sin(time * 3) * 0.1})`);
      ctx.fillStyle = grad;
      const w = Math.max(3, base.scale * target.radius * 0.5);
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
    }
    // A little raft with a flag when the target floats.
    if (groundY < 1) {
      const p = project(target.x, 0, target.z);
      if (p) {
        const s = p.scale * 16;
        ctx.fillStyle = '#8a6844';
        ctx.fillRect(p.x - s * 0.8, p.y - s * 0.08, s * 1.6, s * 0.16);
        ctx.fillStyle = '#e8643c';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 0.9);
        ctx.lineTo(p.x + s * 0.55, p.y - s * 0.68);
        ctx.lineTo(p.x, p.y - s * 0.46);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#4a3a2c';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y - s * 0.9);
        ctx.stroke();
      }
    }
  }

  drawParcels(project, parcels) {
    const ctx = this.ctx;
    for (const parcel of parcels) {
      const p = project(parcel.x, parcel.y, parcel.z);
      if (!p) continue;
      const s = Math.max(2, p.scale * 2.6);
      if (!parcel.landed && parcel.age > 0.7) {
        // Parachute canopy.
        ctx.fillStyle = '#e8643c';
        ctx.beginPath();
        ctx.arc(p.x, p.y - s * 2.2, s * 1.7, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,44,32,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 1.7, p.y - s * 2.2);
        ctx.lineTo(p.x, p.y - s * 0.6);
        ctx.moveTo(p.x + s * 1.7, p.y - s * 2.2);
        ctx.lineTo(p.x, p.y - s * 0.6);
        ctx.stroke();
      }
      ctx.fillStyle = '#b98a56';
      ctx.fillRect(p.x - s * 0.7, p.y - s * 0.6, s * 1.4, s * 1.1);
      ctx.strokeStyle = '#7c5a34';
      ctx.strokeRect(p.x - s * 0.7, p.y - s * 0.6, s * 1.4, s * 1.1);
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.7, p.y - s * 0.05);
      ctx.lineTo(p.x + s * 0.7, p.y - s * 0.05);
      ctx.stroke();
    }
  }

  drawParticles(project, particles) {
    const ctx = this.ctx;
    for (const particle of particles) {
      const p = project(particle.x, particle.y, particle.z);
      if (!p) continue;
      const t = particle.age / particle.life;
      ctx.fillStyle = particle.color.replace('A', String((1 - t) * particle.alpha));
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, p.scale * particle.size * (0.6 + t)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBirds(project, scenery, time) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(38,42,64,0.85)';
    ctx.lineWidth = 2;
    for (const bird of scenery.birds) {
      const a = bird.phase + time * bird.speed;
      const x = bird.cx + Math.cos(a) * bird.radius;
      const z = bird.cz + Math.sin(a) * bird.radius;
      const p = project(x, bird.y + Math.sin(time * 0.9 + bird.phase) * 6, z);
      if (!p || p.depth > 900) continue;
      const s = Math.max(3, p.scale * 3.2);
      const flap = Math.sin(time * 9 + bird.phase * 7) * s * 0.45;
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - flap);
      ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.2, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.2, p.x + s, p.y - flap);
      ctx.stroke();
    }
  }

  // The little red mail plane, drawn from behind and slightly above.
  drawPlane(plane, time, mode) {
    if (mode === 'cockpit') {
      this.drawCockpit(plane, time);
      return;
    }
    const ctx = this.ctx;
    const cx = this.w / 2;
    const cy = this.h * 0.56 + Math.sin(plane.pitch) * -this.h * 0.05;
    const S = Math.min(this.w, this.h) / 800 * 1.55;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.92);
    ctx.scale(S, S);

    // Soft shadow blob is drawn on the ground by the caller; here: the plane.
    const red = '#c8433a';
    const redDark = '#9c2f2a';
    const cream = '#f6ead2';

    // Tailplane and fin (nearest the camera).
    ctx.fillStyle = redDark;
    ctx.beginPath();
    ctx.moveTo(-58, 26); ctx.lineTo(58, 26); ctx.lineTo(46, 40); ctx.lineTo(-46, 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(-6, 34); ctx.lineTo(6, 34); ctx.lineTo(4, -6); ctx.lineTo(-4, -6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(-4, 2); ctx.lineTo(4, 2); ctx.lineTo(4, 12); ctx.lineTo(-4, 12);
    ctx.closePath(); ctx.fill();

    // Main wing, long and slightly swept, cream tips.
    const wingY = -2 + Math.sin(plane.pitch) * 6;
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(-168, wingY + 16);
    ctx.lineTo(-34, wingY - 8);
    ctx.lineTo(34, wingY - 8);
    ctx.lineTo(168, wingY + 16);
    ctx.lineTo(160, wingY + 30);
    ctx.lineTo(30, wingY + 10);
    ctx.lineTo(-30, wingY + 10);
    ctx.lineTo(-160, wingY + 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(-168, wingY + 16); ctx.lineTo(-128, wingY + 8);
    ctx.lineTo(-124, wingY + 22); ctx.lineTo(-160, wingY + 30);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(168, wingY + 16); ctx.lineTo(128, wingY + 8);
    ctx.lineTo(124, wingY + 22); ctx.lineTo(160, wingY + 30);
    ctx.closePath(); ctx.fill();
    // Aileron lines.
    ctx.strokeStyle = 'rgba(90,26,24,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-150, wingY + 24); ctx.lineTo(-52, wingY + 6);
    ctx.moveTo(150, wingY + 24); ctx.lineTo(52, wingY + 6);
    ctx.stroke();
    // Navigation lights: red left, green right, blinking strobe.
    const blink = Math.sin(time * 6) > 0.55;
    ctx.fillStyle = '#ff4a3c';
    ctx.beginPath(); ctx.arc(-166, wingY + 20, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3ce07a';
    ctx.beginPath(); ctx.arc(166, wingY + 20, 4.5, 0, Math.PI * 2); ctx.fill();
    if (blink) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(0, 36, 4, 0, Math.PI * 2); ctx.fill();
    }

    // Fuselage, tapering away from the camera toward the nose.
    const bodyGrad = ctx.createLinearGradient(0, -46, 0, 40);
    bodyGrad.addColorStop(0, '#e0584c');
    bodyGrad.addColorStop(0.55, red);
    bodyGrad.addColorStop(1, redDark);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-21, 36);
    ctx.quadraticCurveTo(-26, -6, -15, -34);
    ctx.quadraticCurveTo(0, -48, 15, -34);
    ctx.quadraticCurveTo(26, -6, 21, 36);
    ctx.quadraticCurveTo(0, 46, -21, 36);
    ctx.closePath(); ctx.fill();
    // Cream cheatline.
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(-23, 12); ctx.lineTo(23, 12); ctx.lineTo(21, 22); ctx.lineTo(-21, 22);
    ctx.closePath(); ctx.fill();
    // Mail sack bulge behind the cockpit.
    ctx.fillStyle = '#b98a56';
    ctx.beginPath();
    ctx.ellipse(0, 26, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7c5a34';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Canopy with the pilot's helmet and scarf.
    const glass = ctx.createLinearGradient(0, -44, 0, -8);
    glass.addColorStop(0, 'rgba(190,226,246,0.95)');
    glass.addColorStop(1, 'rgba(84,140,190,0.9)');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -22, 14.5, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4a2c';
    ctx.beginPath(); ctx.arc(0, -26, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.moveTo(6, -22);
    ctx.quadraticCurveTo(16 + Math.sin(time * 9) * 2, -16, 19, -8 + Math.sin(time * 7) * 2);
    ctx.quadraticCurveTo(11, -11, 5, -14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.ellipse(-5, -32, 4.5, 8, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Propeller blur disc at the nose.
    ctx.fillStyle = 'rgba(40,36,34,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, -44, 52, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,36,34,0.35)';
    ctx.lineWidth = 3;
    const pa = plane.propAngle;
    ctx.beginPath();
    ctx.moveTo(Math.cos(pa) * -50, -44 + Math.sin(pa) * -13);
    ctx.lineTo(Math.cos(pa) * 50, -44 + Math.sin(pa) * 13);
    ctx.stroke();
    ctx.fillStyle = '#3a3230';
    ctx.beginPath(); ctx.arc(0, -44, 5.5, 0, Math.PI * 2); ctx.fill();

    // Landing gear when it is down.
    if (plane.gear || plane.onGround) {
      ctx.strokeStyle = '#3a3230';
      ctx.lineWidth = 4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 16, 18);
        ctx.lineTo(side * 30, 46);
        ctx.stroke();
        ctx.fillStyle = '#26221f';
        ctx.beginPath();
        ctx.ellipse(side * 31, 52, 7, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c9c2b2';
        ctx.beginPath(); ctx.arc(side * 31, 52, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  drawCockpit(plane, time) {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(plane.roll * 0.12);
    ctx.translate(-w / 2, -h / 2);
    // Nose and spinning prop ahead.
    ctx.fillStyle = '#b03a32';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 90, h);
    ctx.quadraticCurveTo(w / 2 - 46, h * 0.72, w / 2, h * 0.7);
    ctx.quadraticCurveTo(w / 2 + 46, h * 0.72, w / 2 + 90, h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(40,36,34,0.15)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.68, w * 0.16, h * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,36,34,0.4)';
    ctx.lineWidth = 5;
    const pa = plane.propAngle;
    ctx.beginPath();
    ctx.moveTo(w / 2 + Math.cos(pa) * -w * 0.15, h * 0.68 + Math.sin(pa) * -h * 0.15);
    ctx.lineTo(w / 2 + Math.cos(pa) * w * 0.15, h * 0.68 + Math.sin(pa) * h * 0.15);
    ctx.stroke();
    // Dashboard with lit dials.
    const dashY = h * 0.84;
    ctx.fillStyle = '#232733';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, dashY + 26);
    ctx.quadraticCurveTo(w / 2, dashY - 34, w, dashY + 26);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8a6844';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, dashY + 26);
    ctx.quadraticCurveTo(w / 2, dashY - 34, w, dashY + 26);
    ctx.stroke();
    const dials = [
      ['KT', plane.speed * 1.94 / 160],
      ['ALT', clamp(plane.y / 600, 0, 1)],
      ['RPM', plane.throttle],
      ['FUEL', plane.fuel],
    ];
    dials.forEach(([label, frac], i) => {
      const dx = w / 2 + (i - 1.5) * 128;
      const dy = dashY + 52;
      ctx.fillStyle = '#10141e';
      ctx.beginPath(); ctx.arc(dx, dy, 42, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9b98a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      for (let tick = 0; tick <= 8; tick++) {
        const a = Math.PI * 0.75 + (tick / 8) * Math.PI * 1.5;
        ctx.strokeStyle = 'rgba(240,230,205,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dx + Math.cos(a) * 33, dy + Math.sin(a) * 33);
        ctx.lineTo(dx + Math.cos(a) * 39, dy + Math.sin(a) * 39);
        ctx.stroke();
      }
      const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
      ctx.strokeStyle = '#ffb040';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(na) * 32, dy + Math.sin(na) * 32);
      ctx.stroke();
      ctx.fillStyle = '#f0e6cd';
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, dx, dy + 24);
    });
    ctx.restore();
  }

  drawShadow(project, plane) {
    const ctx = this.ctx;
    const ground = Math.max(terrainHeight(plane.x, plane.z), 0);
    const heightAbove = plane.y - ground;
    if (heightAbove > 260 || plane.onGround) return;
    const p = project(plane.x + heightAbove * 0.35, ground + 0.5, plane.z);
    if (!p) return;
    const s = Math.min(p.scale * 17, 130);
    ctx.fillStyle = `rgba(20,26,40,${clamp(0.34 - heightAbove / 900, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // One full frame of the world (the HUD is drawn separately on top).
  drawWorld(state) {
    const { plane, scenery, mission, ringIndex, parcels, particles, time, cameraMode, dusk } = state;
    const pal = palette(dusk);
    const project = this.makeCamera(plane, cameraMode, time);
    this.drawSky(pal, project, plane, dusk, time);
    this.drawClouds(project, scenery, pal, time);
    this.drawGroundFill(project, plane, pal);
    this.drawTerrain(pal, project, plane);
    const highlightedStrip = mission && mission.kind === 'land' ? mission.stripId : null;
    for (const strip of STRIPS) {
      this.drawStrip(project, strip, pal, time, strip.id === highlightedStrip);
    }
    this.drawShadow(project, plane);
    if (mission && mission.kind === 'drop') this.drawTarget(project, mission.target, time);
    if (mission && mission.kind === 'ring') {
      mission.rings.forEach((ring, i) => {
        if (i >= ringIndex) this.drawRing(project, ring, time, i === ringIndex);
      });
    }
    this.drawProps(project, scenery, pal, time);
    this.drawParcels(project, parcels);
    this.drawParticles(project, particles);
    this.drawBirds(project, scenery, time);
    this.drawPlane(plane, time, cameraMode);
    return project;
  }
}

export { ISLANDS, stripLocal };
