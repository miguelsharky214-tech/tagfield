// Gloved hands and sleeves for the first-person view, in the blaster's own space: x right, y up, z back towards the player.
import * as THREE from '../vendor/three.min.js';
import { toneMaterial, inkMaterial, soften } from './blaster.js?v=my32xoma';

let looks = null;
const mats = () => (looks ??= { glove: toneMaterial('#59636f', { shine: 0.25 }), pad: toneMaterial('#2b3038', { shine: 0.3 }), cuff: toneMaterial('#ff6a1f'), sleeve: toneMaterial('#2c3a52'), trim: toneMaterial('#f6f1e7') });

/**
 * A smooth, round-ended limb through `pts`. `size` is [half thickness, half width] at each point; `flat` is the way the thin side faces.
 */
function limb(pts, size, flat = [1, 0, 0], { rings = 22, sides = 14, open = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), pos = [], idx = [], T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const at = (t) => { const f = t * (size.length - 1), i = Math.min(size.length - 2, Math.floor(f)), u = f - i, s = u * u * (3 - 2 * u); return [0, 1].map((k) => size[i][k] + (size[i + 1][k] - size[i][k]) * s); };
  const row = (t, grow, push) => {
    curve.getPoint(t, C); curve.getTangent(t, T); N.set(...flat).addScaledVector(T, -N.set(...flat).dot(T)).normalize(); B.crossVectors(T, N);
    const [a, b] = at(t); C.addScaledVector(T, push * Math.min(a, b));
    for (let j = 0; j < sides; j++) { const q = (j / sides) * Math.PI * 2, x = Math.cos(q) * a * grow, y = Math.sin(q) * b * grow; pos.push(C.x + N.x * x + B.x * y, C.y + N.y * x + B.y * y, C.z + N.z * x + B.z * y); }
  };
  const caps = open ? [] : [0.02, 0.38, 0.7, 0.92];
  for (const s of caps) row(0, Math.sin(s * Math.PI / 2), -Math.cos(s * Math.PI / 2));
  for (let i = 0; i <= rings; i++) row(i / rings, 1, 0);
  for (const s of [...caps].reverse()) row(1, Math.sin(s * Math.PI / 2), Math.cos(s * Math.PI / 2));
  const n = pos.length / 3 / sides;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + ((j + 1) % sides); idx.push(a, b, a + sides, b, b + sides, a + sides); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); soften(g);
  return g;
}
function maker(group) { return (mat, ...a) => { const geo = limb(...a), o = new THREE.Mesh(geo, mat); o.add(new THREE.Mesh(geo, inkMaterial)); group.add(o); return o; }; }
const round = (r, n = 2) => Array.from({ length: n }, () => [r, r]);

/** Right hand on the pistol grip, first finger on the trigger. */
function right() {
  const g = new THREE.Group(), put = maker(g), m = mats();
  put(m.glove, [[0.016, -0.142, 0.205], [0.021, -0.125, 0.165], [0.026, -0.116, 0.118]], [[0.024, 0.026], [0.021, 0.038], [0.013, 0.038]]);
  [[-0.108, 0.082, 0.0102], [-0.1305, 0.09, 0.01], [-0.152, 0.099, 0.0092]].forEach(([y, f, r]) => put(m.glove, [[0.031, y, 0.122], [0.031, y, f + 0.004], [0.014, y + 0.001, f - 0.015], [-0.012, y + 0.002, f - 0.014], [-0.027, y + 0.002, f + 0.008], [-0.0255, y + 0.001, f + 0.03]], round(r)));
  put(m.glove, [[0.031, -0.09, 0.12], [0.031, -0.084, 0.082], [0.022, -0.086, 0.052], [0.003, -0.09, 0.034]], [[0.0104, 0.0104], [0.0088, 0.0088]]);
  put(m.glove, [[0.016, -0.086, 0.166], [-0.008, -0.07, 0.155], [-0.026, -0.072, 0.125], [-0.0275, -0.082, 0.088]], [[0.0165, 0.0165], [0.0135, 0.0135], [0.0105, 0.0105]]);
  put(m.pad, [[-0.029, -0.071, 0.128], [-0.0325, -0.076, 0.106]], round(0.0072));
  arm(put, m, [0.017, -0.146, 0.2], [0.045, -0.215, 0.33], [0.1, -0.34, 0.56]);
  return g;
}
/** Left hand cradling the fore-end, thumb along the side. */
function left() {
  const g = new THREE.Group(), put = maker(g), m = mats();
  put(m.glove, [[-0.07, -0.092, -0.176], [-0.047, -0.073, -0.21], [0.016, -0.063, -0.216]], [[0.024, 0.031], [0.021, 0.045], [0.012, 0.044]], [0, 1, 0]);
  [-0.2505, -0.2275, -0.2045, -0.183].forEach((z, i) => put(m.glove, [[0.01, -0.061, z], [0.034, -0.058, z], [0.0405, -0.03, z - 0.002], [0.036, -0.004 - (i === 3 ? 0.01 : 0), z - 0.003]], round([0.0104, 0.0106, 0.0102, 0.0092][i])));
  put(m.glove, [[-0.062, -0.08, -0.186], [-0.055, -0.052, -0.206], [-0.0405, -0.02, -0.222], [-0.0375, 0.0, -0.246]], [[0.024, 0.026], [0.0205, 0.0215], [0.0138, 0.0145], [0.0128, 0.0135], [0.0108, 0.0115]]);
  put(m.pad, [[-0.0555, -0.028, -0.208], [-0.052, -0.013, -0.222]], round(0.0085));
  // First knuckles, showing below the fore-end.
  [-0.246, -0.2225].forEach((z) => put(m.pad, [[-0.044, -0.083, z], [-0.018, -0.0835, z - 0.002]], round(0.0085)));
  arm(put, m, [-0.064, -0.085, -0.178], [-0.115, -0.165, -0.06], [-0.2, -0.33, 0.2]);
  return g;
}
function arm(put, m, wrist, mid, elbow) {
  const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  put(m.glove, [wrist, mixed(wrist, mid, 0.34)], [[0.0245, 0.0275], [0.027, 0.03]]);
  put(m.cuff, [mixed(wrist, mid, 0.26), mixed(wrist, mid, 0.4)], round(0.0335), [1, 0, 0], { rings: 3 });
  put(m.sleeve, [mixed(wrist, mid, 0.5), mid, elbow], [[0.036, 0.038], [0.045, 0.047], [0.062, 0.064]]);
  put(m.trim, [mixed(wrist, mid, 0.94), mixed(wrist, mid, 1.04)], round(0.0505), [1, 0, 0], { rings: 3 });
}

const ease = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
// Where each blaster's grip and fore-end sit compared with the carbine's.
const FIT = { carbine: { r: [0, 0, 0], l: [0, 0, 0], mag: [0.02, -0.13, 0.135] }, marksman: { r: [0, 0.021, 0.014], l: [0, 0.004, 0.042], mag: [0.02, -0.062, 0.13] } };

export class Hands {
  constructor() { this.all = new THREE.Group(); this.right = right(); this.left = left(); this.all.add(this.right, this.left); this.lob = 1; this.down = 0; }
  hold(blaster, weapon) { if (this.all.parent !== blaster) blaster.add(this.all); this.fit = FIT[weapon]; }
  /** Let go of the fore-end to throw; `ready` keeps the hand down while a throw is being aimed. */
  toss() { this.lob = 0; }
  update(dt, { reloadT, magOut, kick, ready }) {
    const f = this.fit; this.right.position.set(...f.r); if (this.lob < 1) this.lob = Math.min(1, this.lob + dt / 0.6);
    const want = ready ? 1 : this.lob < 1 ? 1 - ease((this.lob - 0.35) / 0.65) : 0; this.down += (want - this.down) * Math.min(1, dt * 22);
    // Reloading: the left hand goes to the magazine, takes it away and brings the new one up.
    const at = reloadT < 1 ? ease((reloadT - 0.03) / 0.13) * (1 - ease((reloadT - 0.72) / 0.16)) : 0;
    this.left.position.set(f.l[0] + (f.mag[0] - f.l[0]) * at - this.down * 0.12, f.l[1] + (f.mag[1] - f.l[1]) * at - magOut * 0.32 - this.down * 0.44, f.l[2] + (f.mag[2] - f.l[2]) * at + magOut * 0.05 + this.down * 0.1 + kick * 0.01);
    this.left.rotation.set(this.down * 0.5, 0, at * 0.18);
  }
}
