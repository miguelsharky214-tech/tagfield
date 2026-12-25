// Which way is the phone pointing? Uses the motion sensors where allowed, and dragging where not.
import * as THREE from '../vendor/three.min.js';

const RAD = Math.PI / 180, E = new THREE.Euler(), FLIP = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

/** Sensor angles to a camera orientation. `turn` is the extra quarter turn of a sideways stage. */
export function fromSensors({ alpha, beta, gamma }, screenAngle, turn) {
  return new THREE.Quaternion().setFromEuler(E.set(beta * RAD, alpha * RAD, -gamma * RAD, 'YXZ')).multiply(FLIP)
    .multiply(new THREE.Quaternion().setFromAxisAngle(Z, -(screenAngle + turn) * RAD));
}
export const yawOf = (q) => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); return Math.atan2(f.x, -f.z); };

const upness = (q) => 1 - 2 * (q.x * q.x + q.z * q.z); // 1 when the picture is upright, 0 when it faces the ceiling or lies on its side

export class Look {
  constructor() {
    this.q = new THREE.Quaternion(); this.raw = null; this.at = -1e9; this.base = null; this.since = 0; this.yaw = 0; this.pitch = 0.08; this.on = false; this.wrongSince = 0;
    /** Lying down or leaning far back: "ahead" is then where the phone pointed at the start, not the horizon. */
    this.reclined = false;
    this.listen = (e) => { if (e.alpha === null || e.beta === null) return; this.raw = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }; this.at = performance.now(); };
  }
  /** Must be called from a tap: iPhones ask the player first. Never throws; without motion, dragging still works. */
  async start(quiet) {
    // Solo rounds and matches only use motion where the phone doesn't have to ask.
    if (quiet && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission && !this.granted) return;
    if (typeof DeviceOrientationEvent === 'undefined') return;
    try { if ((await DeviceOrientationEvent.requestPermission?.()) === 'denied') this.denied = true; else { this.granted = true; this.denied = false; } } catch { this.denied = true; }
    if (!this.on) { addEventListener('deviceorientation', this.listen); this.on = true; }
  }
  stop() { removeEventListener('deviceorientation', this.listen); this.on = false; this.raw = null; this.at = -1e9; }
  get moving() { return !!this.raw && performance.now() - this.at < 1500; }
  /** Straight ahead is wherever the phone points now. */
  centre() { this.base = null; this.since = performance.now(); this.yaw = 0; this.pitch = 0.08; this.reclined = false; }
  /** The camera picture slid this far (radians): the phone turned the other way. Stands in for motion sensors. */
  slide(x, y) { if (this.moving) return; this.yaw -= x; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + y)); }
  drag(dx, dy, perPixel) { this.yaw -= dx * perPixel; if (!this.moving) this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + dy * perPixel)); }
  update(screenAngle, turn) {
    const now = performance.now();
    if (this.raw && !this.base && this.at < this.since && now - this.since < 500) return this.q; // wait for a fresh reading
    if (this.raw && (this.base || this.at >= this.since)) {
      const q = fromSensors(this.raw, screenAngle, turn), up = upness(q);
      if (!this.base) {
        this.reclined = up < 0.8 && !(turn && up < -0.8); this.wrongSince = now;
        this.base = this.reclined ? q.clone().invert() : new THREE.Quaternion().setFromAxisAngle(Y, yawOf(q));
      }
      // Held the other way up on a sideways stage: turn the stage round. Never while reclined, where gravity can't tell.
      if (this.reclined || !turn || up > -0.85 || now - (this.seenAt ?? now) > 300) this.wrongSince = now;
      else if (now - this.wrongSince > 700) { this.wrongSince = now; this.onUpsideDown?.(); return this.q; }
      this.seenAt = now;
      q.premultiply(this.base).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, -this.yaw));
      this.q.slerp(q, 0.6); // takes the tremble out of the sensors
    } else if (this.soft) this.q.slerp(new THREE.Quaternion().setFromEuler(E.set(this.pitch, -this.yaw, 0, 'YXZ')), 0.4);
    else this.q.setFromEuler(E.set(this.pitch, -this.yaw, 0, 'YXZ'));
    return this.q;
  }
  get dir() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.q); return [f.x, f.y, f.z]; }
}
