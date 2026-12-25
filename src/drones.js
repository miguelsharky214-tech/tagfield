// Draws Drone Invasion over the camera: drones, light balls, bursts and the radar. Same comic ink as the blasters.
import * as THREE from '../vendor/three.min.js';
import { mats, toneMaterial, inkMaterial, soften } from './blaster.js?v=my2zap3a';
import { KINDS, dirOf } from './invasion.js?v=my2zap3a';

// Phone video covers about this many degrees along its long side. Being a few off only makes drones slide slightly as you turn.
export const CAMERA_DEG = 64;
const m = { ...mats(), hot: toneMaterial('#ff4a1c', { glow: true }), heart: toneMaterial('#fff3c4', { glow: true }), eye: toneMaterial('#12202b', { shine: 0.6 }), lid: toneMaterial('#ff6a1f'), dead: toneMaterial('#3a4048') };
const blade = new THREE.MeshBasicMaterial({ color: 0xf6f1e7, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
const bubble = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
  vertexShader: 'varying vec3 vN, vP, vO; void main(){ vO = position; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform float t; varying vec3 vN, vP, vO; void main(){ float e = 1. - abs(dot(normalize(vN), normalize(-vP))); float band = step(.86, fract(vO.y * 3.5 - t * .5)); float rim = step(.72, e); gl_FragColor = vec4(.56, .91, 1., .16 + e * .22 + rim * .6 + band * .22); }',
});
const ball = (r, w = 26, h = 18) => new THREE.SphereGeometry(r, w, h);

// Models face +Z, towards the player, and are about one unit in radius.
function shell() {
  const g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = g, ink = true) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); parent.add(o); if (ink) { soften(geo); o.add(new THREE.Mesh(geo, inkMaterial)); } return o; };
  return { g, add };
}

function rotor(add, g, x, y, z, r) {
  const hub = new THREE.Group(); hub.position.set(x, y, z); g.add(hub);
  add(new THREE.TorusGeometry(r, r * 0.14, 8, 26).rotateX(Math.PI / 2), m.orange, 0, 0, 0, hub);
  add(new THREE.CylinderGeometry(r * 0.2, r * 0.24, r * 0.5, 12), m.black, 0, 0, 0, hub);
  const spin = new THREE.Group(); spin.name = 'spin'; hub.add(spin);
  for (const a of [0, Math.PI / 2]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.75, r * 0.3), blade); q.rotation.set(-Math.PI / 2, 0, a); q.position.y = r * 0.12; spin.add(q); }
}
function eye(add, g, x, y, z, r, cross = 0) {
  add(ball(r), m.eye, x, y, z).scale.z = 0.5;
  add(ball(r * 0.56), m.glow, x, y, z + r * 0.36, g, false).scale.z = 0.4;
  add(ball(r * 0.2, 12, 8), m.white, x + r * 0.26, y + r * 0.28, z + r * 0.55, g, false).scale.z = 0.4;
  if (cross) { const l = add(new THREE.SphereGeometry(r * 1.14, 26, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), m.orange, x, y, z); l.scale.z = 0.62; l.rotation.set(0.42, 0, cross); }
}
const charge = (add, g, z, r, y = 0) => { const c = add(ball(r), m.hot, 0, y, z); c.name = 'charge'; add(ball(r * 0.55), m.heart, 0, 0, r * 0.6, c, false); return c; };

const build = {
  scout() {
    const { g, add } = shell();
    add(ball(0.58), m.white).scale.set(1, 0.86, 1); add(new THREE.TorusGeometry(0.57, 0.07, 8, 36).rotateX(Math.PI / 2), m.orange, 0, -0.06);
    eye(add, g, 0, 0.06, 0.45, 0.33);
    for (const s of [-1, 1]) { const arm = add(new THREE.CylinderGeometry(0.06, 0.08, 0.5, 10).rotateZ(Math.PI / 2), m.dark, s * 0.72, 0.2, 0); arm.rotation.z = s * 0.25; rotor(add, g, s * 1.02, 0.34, 0, 0.34); add(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), m.black, s * 0.26, -0.58, 0); }
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6), m.black, 0.1, 0.62, -0.1); add(ball(0.07, 12, 8), m.orange, 0.1, 0.82, -0.1);
    charge(add, g, 0.78, 0.2, -0.28); return g;
  },
  zig() {
    const { g, add } = shell();
    const body = add(new THREE.SphereGeometry(0.62, 6, 5), m.orange); body.scale.set(0.8, 0.6, 1.25);
    for (const s of [-1, 1]) { const w = add(new THREE.ConeGeometry(0.3, 1.0, 4), m.white, s * 0.72, 0.1, -0.15); w.rotation.set(0.25, 0, -s * 1.15); w.scale.z = 0.28; eye(add, g, s * 0.24, 0.1, 0.55, 0.2, s * 0.35); }
    const fin = add(new THREE.ConeGeometry(0.2, 0.6, 4), m.white, 0, 0.5, -0.4); fin.scale.x = 0.3; rotor(add, g, 0, -0.42, -0.05, 0.36);
    charge(add, g, 0.95, 0.2, -0.2); return g;
  },
  tank() {
    const { g, add } = shell();
    add(new THREE.CylinderGeometry(0.62, 0.74, 0.8, 8), m.dark); add(new THREE.CylinderGeometry(0.5, 0.64, 0.22, 8), m.white, 0, 0.48); add(new THREE.CylinderGeometry(0.76, 0.76, 0.14, 8), m.orange, 0, -0.16);
    eye(add, g, 0, 0.08, 0.62, 0.3, 0.001);
    for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.34, 0.5, 0.5), m.white, s * 0.8, -0.05, 0); rotor(add, g, s * 0.84, 0.46, 0, 0.34); }
    charge(add, g, 0.95, 0.22, -0.34);
    const s = new THREE.Mesh(ball(1.3, 30, 20), bubble); s.name = 'bubble'; g.add(s); return g;
  },
  boss() {
    const { g, add } = shell();
    add(ball(0.74, 34, 22), m.white).scale.set(1, 0.9, 0.75);
    add(new THREE.TorusGeometry(0.73, 0.13, 10, 44), m.dark, 0, 0, 0.02); add(new THREE.TorusGeometry(0.73, 0.05, 8, 44), m.orange, 0, 0, 0.14);
    eye(add, g, 0, 0.02, 0.47, 0.36, 0.001);
    for (const a of [-0.62, 0, 0.62]) { const h = add(new THREE.ConeGeometry(0.11, 0.36, 6), m.orange, Math.sin(a) * 0.95, Math.cos(a) * 0.95, -0.05); h.rotation.z = -a; }
    for (const s of [-1, 1]) { const arm = add(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 10).rotateZ(Math.PI / 2), m.dark, s * 1.0, 0.1, -0.1); arm.rotation.z = s * 0.2; rotor(add, g, s * 1.36, 0.24, -0.1, 0.36); }
    charge(add, g, 0.72, 0.16, -0.42);
    for (let i = 0; i < 3; i++) { const c = new THREE.Group(); c.name = `core${i}`; g.add(c); add(ball(0.17), m.dead, 0, 0, -0.03, c).name = 'off'; const on = add(ball(0.17), m.hot, 0, 0, 0, c); on.name = 'on'; add(ball(0.1), m.heart, 0, 0, 0.1, on, false); }
    return g;
  },
};
const shot = () => { const { g, add } = shell(); add(ball(1), m.hot); add(ball(0.62), m.heart, 0, 0, 0.55, g, false); return g; };

function star(word, fill) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
  const spikes = (R, r, f) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < 24; i++) { const q = (i % 2 ? r : R * (0.86 + 0.14 * Math.sin(i * 5))), a = (i * Math.PI) / 12; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); };
  spikes(126, 84, '#0d0b0a'); spikes(114, 76, fill); spikes(90, 62, '#fffdf6');
  g.rotate(-0.12); g.font = '700 74px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0d0b0a'; g.fillText(word, 0, 6);
  return new THREE.SpriteMaterial({ map: Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace }), transparent: true, depthTest: false, toneMapped: false });
}

export class DroneView {
  constructor(canvas, radar) {
    this.canvas = canvas; this.radar = radar; this.rg = radar.getContext('2d');
    this.live = new Map(); this.bits = []; this.pops = []; this.t = 0;
  }
  // Made on first use, so people who only play with friends never pay for it.
  #setup() {
    if (this.r) return;
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
    this.models = Object.fromEntries(Object.entries(build).map(([k, f]) => [k, f()])); this.models.shot = shot();
    this.stars = ['POP!', 'ZAP!', 'BONK!'].map((w, i) => star(w, ['#ff6a1f', '#8fe9ff', '#ffc53d'][i])); this.blank = star('', '#ff6a1f');
    this.chunk = new THREE.BoxGeometry(0.16, 0.1, 0.22); soften(this.chunk); this.w = 0;
  }
  resize(w, h) {
    this.size = [w, h]; if (!this.r) return;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false); this.w = w; this.h = h;
  }
  clear() { for (const o of this.live.values()) this.scene.remove(o); this.live.clear(); for (const b of [...this.bits, ...this.pops]) this.scene.remove(b.o); this.bits = []; this.pops = []; if (this.r) this.r.clear(); this.rg.clearRect(0, 0, 999, 999); }
  #place(o, yaw, pitch, dist) { const [x, y, z] = dirOf(yaw, pitch); o.position.set(x * dist, y * dist, z * dist); }

  burst({ yaw, pitch, dist }, size, big) {
    this.#setup(); const at = new THREE.Vector3(...dirOf(yaw, pitch)).multiplyScalar(dist);
    const s = new THREE.Sprite(big ? this.stars[Math.floor(Math.random() * 3)] : this.blank); s.position.copy(at).multiplyScalar(0.92); s.material = s.material.clone(); this.scene.add(s);
    this.pops.push({ o: s, age: 0, life: big ? 0.6 : 0.22, size: size * (big ? 3.4 : 2) });
    for (let i = 0; i < (big ? 10 : 0); i++) {
      const o = new THREE.Mesh(this.chunk, [m.white, m.orange, m.dark][i % 3]); o.add(new THREE.Mesh(this.chunk, inkMaterial)); o.position.copy(at); o.scale.setScalar(size * (0.7 + Math.random())); this.scene.add(o);
      this.bits.push({ o, age: 0, life: 0.9, v: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(size * 9), s: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
    }
  }
  /** Where a direction is on screen, in stage pixels. Behind the player it is pushed off the edge. */
  project(dir) {
    const v = new THREE.Vector3(...dir).applyQuaternion(this.cam.quaternion.clone().invert()), z = Math.max(0.02, -v.z);
    return { x: this.w / 2 + (v.x / z) * this.focal, y: this.h / 2 - (v.y / z) * this.focal, ahead: v.z < 0 };
  }
  render(match, q, focal, dt) {
    this.#setup(); if (this.w !== this.size[0] || this.h !== this.size[1]) this.resize(...this.size);
    this.t += dt; bubble.uniforms.t.value = this.t; this.focal = focal;
    this.cam.quaternion.copy(q); this.cam.aspect = this.w / this.h; this.cam.fov = (2 * Math.atan(this.h / 2 / focal) * 180) / Math.PI; this.cam.updateProjectionMatrix();
    const seen = new Set();
    for (const d of match.drones) {
      seen.add(d.id); let o = this.live.get(d.id);
      if (!o) { o = this.models[d.kind].clone(); this.live.set(d.id, o); this.scene.add(o); o.userData.parts = {}; o.traverse((c) => { if (c.name && !['on', 'off', 'spin'].includes(c.name)) o.userData.parts[c.name] = c; }); o.userData.spin = []; o.traverse((c) => { if (c.name === 'spin') o.userData.spin.push(c); }); }
      const size = KINDS[d.kind].size, parts = o.userData.parts, dazed = match.elapsed < d.stun;
      this.#place(o, d.yaw, d.pitch, d.dist); o.lookAt(0, 0, 0);
      const was = o.userData.yaw ?? d.yaw, lean = dt ? ((d.yaw - was) / dt) * 0.9 : 0; o.userData.yaw = d.yaw; o.userData.lean = (o.userData.lean ?? 0) * 0.85 + lean * 0.15;
      o.rotateZ(dazed ? Math.sin(this.t * 7) * 0.45 : -Math.max(-0.5, Math.min(0.5, o.userData.lean))); if (d.bump) o.rotateX(-d.bump * 0.35);
      o.scale.setScalar(size * (1 + d.bump * 0.12));
      for (const s of o.userData.spin) s.rotation.y += dt * (dazed ? 5 : 34);
      parts.charge.visible = d.charge > 0.02; parts.charge.scale.setScalar(Math.max(0.01, d.charge) * (1 + Math.sin(this.t * 40) * 0.08));
      if (parts.bubble) parts.bubble.visible = d.up;
      if (d.cores) for (const c of match.cores(d)) { const p = parts[`core${c.i}`], a = d.t * 0.55 + (c.i * 2 * Math.PI) / 3, r = 1.28 / size; p.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.24); for (const x of p.children) x.visible = (x.name === 'on') === c.alive; p.scale.setScalar(c.alive ? 1.25 + Math.sin(this.t * 6 + c.i) * 0.1 : 1); }
    }
    for (const b of match.balls) {
      seen.add(b.id); let o = this.live.get(b.id); if (!o) { o = this.models.shot.clone(); this.live.set(b.id, o); this.scene.add(o); }
      this.#place(o, b.yaw, b.pitch, b.dist); o.lookAt(0, 0, 0); o.scale.setScalar(0.2 + Math.sin(this.t * 26 + b.id) * 0.018);
    }
    for (const [id, o] of this.live) if (!seen.has(id)) { this.scene.remove(o); this.live.delete(id); }
    for (const b of this.bits) { b.age += dt; b.v.y -= dt * 9; b.o.position.addScaledVector(b.v, dt); b.o.rotation.x += b.s.x * dt; b.o.rotation.y += b.s.y * dt; if (b.age > b.life) this.scene.remove(b.o); }
    for (const p of this.pops) { p.age += dt; const f = p.age / p.life; p.o.scale.setScalar(p.size * Math.min(1, 0.35 + f * 4) * (1 - Math.max(0, f - 0.7) * 2)); p.o.material.opacity = f > 0.7 ? Math.max(0, (1 - f) / 0.3) : 1; if (f >= 1) { this.scene.remove(p.o); p.o.material.dispose(); } }
    this.bits = this.bits.filter((b) => b.age <= b.life); this.pops = this.pops.filter((p) => p.age < p.life);
    this.r.render(this.scene, this.cam);
  }
  /** Seen from above, the way you face is up. Drones are dots, light balls are small and hot. */
  drawRadar(match, yaw) {
    const c = this.radar, d = Math.min(devicePixelRatio || 1, 2), S = 92, g = this.rg, R = S / 2 - 3; if (c.width !== S * d) c.width = c.height = S * d;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S); g.translate(S / 2, S / 2);
    g.fillStyle = 'rgba(20,17,15,.62)'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.fillStyle = 'rgba(246,241,231,.2)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.fill();
    g.strokeStyle = '#f6f1e7'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    const at = (o) => { const a = o.yaw - yaw, r = Math.min(1, o.dist / 13) * (R - 7); return [Math.sin(a) * r, -Math.cos(a) * r]; };
    for (const o of match.drones) { const [x, y] = at(o); g.fillStyle = o.kind === 'boss' ? '#ffc53d' : '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, o.kind === 'boss' ? 7 : 4.5, 0, 7); g.fill(); g.stroke(); }
    for (const o of match.balls) { const [x, y] = at(o); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
    g.fillStyle = '#8fe9ff'; g.beginPath(); g.moveTo(0, -5); g.lineTo(4, 4); g.lineTo(-4, 4); g.fill();
  }
}
