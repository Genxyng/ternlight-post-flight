// Keyboard and mouse, both first-class. Arrows or A/D bank the plane,
// Up climbs and Down dives, W/S is the throttle quadrant, and the mouse
// steers by where it sits on screen: right to bank right, up to climb.

import { clamp } from './rng.js';

export class Input {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseActive = false;
    this.wheelThrottle = null;
    this.onAction = onAction;

    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (key === ' ') this.onAction('drop');
        else if (key === 'f') this.onAction('flaps');
        else if (key === 'g') this.onAction('gear');
        else if (key === 'b') this.onAction('brakes');
        else if (key === 'c') this.onAction('camera');
        else if (key === 'p' || key === 'escape') this.onAction('pause');
        else if (key === 'm') this.onAction('mute');
        else if (key === 'r') this.onAction('restart');
        else if (key === 'enter') this.onAction('confirm');
        else if (key === 'h') this.onAction('help');
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = (e.clientY / window.innerHeight) * 2 - 1;
      this.mouseActive = true;
    });
    canvas.addEventListener('mousedown', () => this.onAction('drop'));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.06 : -0.06;
      this.wheelThrottle = clamp((this.wheelThrottle ?? this.currentThrottle ?? 0.62) + delta, 0, 1);
    }, { passive: false });
    canvas.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      this.mouseX = (t.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = (t.clientY / window.innerHeight) * 2 - 1;
      this.mouseActive = true;
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      this.mouseX = (t.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = (t.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });
  }

  // The stick position for this frame: roll -1..1 (right positive),
  // pitch -1..1 (nose up positive).
  stick() {
    let roll = 0;
    let pitch = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) roll -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) roll += 1;
    if (this.keys.has('arrowup')) pitch += 1;
    if (this.keys.has('arrowdown')) pitch -= 1;
    if (roll === 0 && pitch === 0 && this.mouseActive) {
      roll = clamp(this.mouseX * 1.5, -1, 1);
      pitch = clamp(-this.mouseY * 1.3, -1, 1);
      if (Math.abs(roll) < 0.08) roll = 0;
      if (Math.abs(pitch) < 0.08) pitch = 0;
    }
    return { roll, pitch };
  }

  throttleKeys() {
    return {
      up: this.keys.has('w') || this.keys.has('shift'),
      down: this.keys.has('s') || this.keys.has('control'),
    };
  }
}
