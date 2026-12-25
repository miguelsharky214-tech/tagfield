// Which way is the phone pointing? Uses the motion sensors where allowed, and dragging where not.
import * as THREE from '../vendor/three.min.js';

const RAD = Math.PI / 180, E = new THREE.Euler(), FLIP = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

/** Sensor angles to a camera orientation. `turn` is the extra quarter turn of a sideways stage. */
export function fromSensors({ alpha, beta, gamma }, screenAngle, turn) {
  return new THREE.Quaternion().setFromEuler(E.set(beta * RAD, alpha * RAD, -gamma * RAD, 'YXZ')).multiply(FLIP)
    .multiply(new THREE.Quaternion().setFromAxisAngle(Z, -(screenAngle + turn) * RAD));
}
export const yawOf = (q) => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); return Math.atan2(f.x, -f.z); };

export class Look {
  constructor() {
    this.q = new THREE.Quaternion(); this.raw = null; this.at = -1e9; this.zero = null; this.yaw = 0; this.pitch = 0.08; this.on = false; this.half = 0; this.wrongSince = 0;
    this.listen = (e) => { if (e.alpha === null || e.beta === null) return; this.raw = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }; this.at = performance.now(); };
  }
  /** Must be called from a tap: iPhones ask the player first. Never throws; without motion, dragging still works. */
  async start() {
    try { if ((await DeviceOrientationEvent.requestPermission?.()) === 'denied') this.denied = true; } catch { this.denied = true; }
    if (!this.on) { addEventListener('deviceorientation', this.listen); this.on = true; }
  }
  stop() { removeEventListener('deviceorientation', this.listen); this.on = false; this.raw = null; this.at = -1e9; }
  get moving() { return !!this.raw && performance.now() - this.at < 1500; }
  /** Straight ahead is wherever the phone points now. */
  centre() { this.zero = null; this.yaw = 0; this.pitch = 0.08; }
  drag(dx, dy, perPixel) { this.yaw -= dx * perPixel; if (!this.moving) this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + dy * perPixel)); }
  update(screenAngle, turn) {
    if (this.raw && this.at > 0) {
      const q = fromSensors(this.raw, screenAngle + this.half, turn), now = performance.now();
      // Upside down for half a second: the player turned the phone round, or the browser gave the wrong screen angle.
      if (1 - 2 * (q.x * q.x + q.z * q.z) > -0.6) this.wrongSince = now;
      else if (now - (this.seenAt ?? now) > 300) this.wrongSince = now; // first reading after a pause
      else if (now - this.wrongSince > 500) { this.wrongSince = now; if (turn) this.onUpsideDown?.(); else this.half = 180 - this.half; return this.q; }
      this.seenAt = now;
      this.zero ??= yawOf(q);
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, this.zero - this.yaw));
      this.q.slerp(q, 0.6); // takes the tremble out of the sensors
    } else this.q.setFromEuler(E.set(this.pitch, -this.yaw, 0, 'YXZ'));
    return this.q;
  }
  get dir() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.q); return [f.x, f.y, f.z]; }
}
