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
    this.half = 0; // 180 when the browser gives the screen angle the opposite way round
    this.votes = 0; this.turned = 0; this.slid = 0; this.up = 1;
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
  slide(x, y) { if (this.raw) return; this.yaw -= x; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + y)); }
  /**
   * Checks the sensors against the picture, which can't be wrong about which way the phone turned. `x` is how far the picture slid (radians).
   * Holding the phone upright, gravity already settles it. Looking up from a bed it can't, so there the picture decides.
   */
  check(x) {
    const d = this.dir, yaw = Math.atan2(d[0], -d[2]), step = Math.atan2(Math.sin(yaw - (this.was ?? yaw)), Math.cos(yaw - (this.was ?? yaw))); this.was = yaw;
    if (!this.moving || !this.reclined) { this.votes = this.turned = this.slid = 0; return; }
    this.turned += step; this.slid -= x;
    if (Math.abs(this.turned) < 0.14) return;
    if (Math.abs(this.slid) > 0.05) this.votes = Math.max(-4, Math.min(4, this.votes + (this.turned * this.slid > 0 ? 1 : -1)));
    this.turned = this.slid = 0;
    if (this.votes <= -3) { this.votes = 0; this.half = 180 - this.half; this.base = null; this.yaw = 0; this.was = undefined; this.onReversed?.(); }
  }
  drag(dx, dy, perPixel) { this.yaw -= dx * perPixel; if (!this.moving) this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + dy * perPixel)); }
  update(screenAngle, turn) {
    const now = performance.now();
    if (this.raw && !this.base && this.at < this.since && now - this.since < 500) return this.q; // wait for a fresh reading
    if (this.raw && (this.base || this.at >= this.since)) {
      let q = fromSensors(this.raw, screenAngle + this.half, turn), up = upness(q);
      if (!this.base) {
        // Clearly upside down at the start: the browser's screen angle is the wrong way round, or a sideways stage is.
        if (up < -0.5) { if (turn) this.onUpsideDown?.(); else { this.half = 180 - this.half; q = fromSensors(this.raw, screenAngle + this.half, turn); up = upness(q); } if (turn) return this.q; }
        this.reclined = up < 0.8; this.wrongSince = now;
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
