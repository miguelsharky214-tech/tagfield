// Draws Drone Invasion over the camera: drones, light balls, bursts and the radar. Same comic ink as the blasters.
import * as THREE from '../vendor/three.min.js';
import { mats, toneMaterial, inkMaterial, soften } from './blaster.js?v=my32m242';
import { FLOOR, REACH } from './toss.js?v=my32m242';
import { KINDS, dirOf } from './invasion.js?v=my32m242';

// Phone video covers about this many degrees along its long side. Being a few off only makes drones slide slightly as you turn.
export const CAMERA_DEG = 64;
const m = { ...mats(), hot: toneMaterial('#ff4a1c', { glow: true }), heart: toneMaterial('#fff3c4', { glow: true }), eye: toneMaterial('#12202b', { shine: 0.6 }), lid: toneMaterial('#ff6a1f'), dead: toneMaterial('#3a4048'), smoke: toneMaterial('#5b5650'), ash: toneMaterial('#8d867c'), fire: toneMaterial('#ffb02e', { glow: true }), dust: toneMaterial('#d8cdb8'), olive: toneMaterial('#4d5a3c', { shine: 0.3 }) };
const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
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
// Thrown gear, one unit tall. Spins about its middle.
const gearModel = {
  grenade() {
    const { g, add } = shell(); add(ball(0.42, 22, 16), m.olive).scale.set(1, 1.08, 1);
    for (const y of [-0.2, 0.02, 0.24]) add(new THREE.TorusGeometry(Math.sqrt(Math.max(0.01, 0.185 - y * y)) + 0.01, 0.035, 6, 26).rotateX(Math.PI / 2), m.dark, 0, y, 0, g, false);
    add(new THREE.TorusGeometry(0.44, 0.06, 8, 30).rotateX(Math.PI / 2), m.orange, 0, 0.02);
    add(new THREE.CylinderGeometry(0.13, 0.17, 0.2, 14), m.dark, 0, 0.5); add(new THREE.BoxGeometry(0.12, 0.07, 0.4), m.white, 0, 0.62, 0.1); const l = add(new THREE.BoxGeometry(0.12, 0.6, 0.06), m.white, 0, 0.34, 0.42); l.rotation.x = -0.22;
    add(new THREE.TorusGeometry(0.11, 0.026, 8, 18), m.orange, 0.22, 0.52, 0); return g;
  },
  flash() {
    const { g, add } = shell(); add(new THREE.CylinderGeometry(0.27, 0.27, 0.86, 20), m.white);
    for (const y of [-0.42, 0.42]) add(new THREE.CylinderGeometry(0.31, 0.31, 0.13, 6), m.dark, 0, y);
    add(new THREE.CylinderGeometry(0.285, 0.285, 0.14, 20), m.glow, 0, 0.02); for (let i = 0; i < 6; i++) add(ball(0.055, 8, 6), m.black, Math.cos(i * 1.047) * 0.27, 0.22, Math.sin(i * 1.047) * 0.27, g, false);
    add(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 12), m.dark, 0, 0.56); const l = add(new THREE.BoxGeometry(0.1, 0.55, 0.05), m.orange, 0, 0.32, 0.34); l.rotation.x = -0.1; return g;
  },
};
// A lumpy ball of smoke, shaded smoothly.
function cloud() {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, v = new THREE.Vector3(), knobs = Array.from({ length: 13 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 13, r = Math.sqrt(1 - y * y), a = i * 2.4; return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); });
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const near = Math.max(...knobs.map((k) => k.dot(v))); v.multiplyScalar(0.62 + 0.4 * Math.sqrt(Math.max(0, 1 - ((1 - near) / 0.17) ** 1.4))); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); soften(g); g.setAttribute('normal', g.attributes.soft.clone()); return g;
}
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
    this.live = new Map(); this.bits = []; this.pops = []; this.puffs = []; this.flats = []; this.t = 0; this.quake = 0; this.aim = null; this.focal = 600;
  }
  // Made on first use, so people who only play with friends never pay for it.
  #setup() {
    if (this.r) return;
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
    this.models = Object.fromEntries(Object.entries(build).map(([k, f]) => [k, f()])); this.models.shot = shot(); for (const k in gearModel) this.models[k] = gearModel[k]();
    this.boomStar = star('BOOM!', '#ff6a1f'); this.flashStar = star('FLASH!', '#8fe9ff');
    this.round = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2); this.hoop = new THREE.RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2); this.wave = new THREE.RingGeometry(0.78, 1, 64).rotateX(-Math.PI / 2);
    this.lump = cloud(); this.dot = ball(1, 10, 8);
    this.dots = Array.from({ length: 40 }, () => { const o = new THREE.Mesh(this.dot, flat('#fffdf6', 0.95)); o.add(new THREE.Mesh(this.dot, inkMaterial)); soften(this.dot); o.visible = false; this.scene.add(o); return o; });
    this.spot = new THREE.Mesh(this.round, flat('#ff6a1f', 0.22)); this.spotRim = new THREE.Mesh(this.hoop, flat('#fffdf6', 0.95)); this.spot.visible = this.spotRim.visible = false; this.scene.add(this.spot, this.spotRim);
    this.stars = ['POP!', 'ZAP!', 'BONK!'].map((w, i) => star(w, ['#ff6a1f', '#8fe9ff', '#ffc53d'][i])); this.blank = star('', '#ff6a1f');
    this.chunk = new THREE.BoxGeometry(0.16, 0.1, 0.22); soften(this.chunk); this.w = 0;
  }
  resize(w, h) {
    this.size = [w, h]; if (!this.r) return;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false); this.w = w; this.h = h;
  }
  clear() { for (const o of this.live.values()) this.scene.remove(o, ...(o.userData.extra ?? [])); this.live.clear(); for (const b of [...this.bits, ...this.pops, ...this.puffs, ...this.flats]) this.scene.remove(b.o); this.bits = []; this.pops = []; this.puffs = []; this.flats = []; this.quake = 0; this.aim = null; if (this.r) this.r.clear(); this.rg.clearRect(0, 0, 999, 999); }
  #place(o, yaw, pitch, dist) { const [x, y, z] = dirOf(yaw, pitch); o.position.set(x * dist, y * dist, z * dist); }

  /** `quiet` leaves the word out, for things caught in a bigger blast. */
  burst({ yaw, pitch, dist }, size, big, quiet) {
    this.#setup(); const at = new THREE.Vector3(...dirOf(yaw, pitch)).multiplyScalar(dist);
    if (!quiet) { const s = new THREE.Sprite(big ? this.stars[Math.floor(Math.random() * 3)] : this.blank); s.position.copy(at).multiplyScalar(0.92); s.material = s.material.clone(); this.scene.add(s);
    this.pops.push({ o: s, age: 0, life: big ? 0.6 : 0.22, size: size * (big ? 3.4 : 2) }); }
    for (let i = 0; i < (big ? 10 : 0); i++) {
      const o = new THREE.Mesh(this.chunk, [m.white, m.orange, m.dark][i % 3]); o.add(new THREE.Mesh(this.chunk, inkMaterial)); o.position.copy(at); o.scale.setScalar(size * (0.7 + Math.random())); this.scene.add(o);
      this.bits.push({ o, age: 0, life: 0.9, v: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(size * 9), s: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
    }
  }
  /** Builds everything before it is needed, so the first throw doesn't stutter. */
  warm() { this.#setup(); this.resize(...this.size); for (const k of ['grenade', 'flash']) this.scene.add(this.models[k]); this.r.compile(this.scene, this.cam); for (const k of ['grenade', 'flash']) this.scene.remove(this.models[k]); }
  get busy() { return this.bits.length + this.pops.length + this.puffs.length + this.flats.length + this.live.size > 0 || !!this.aim; }
  #puff(p, v, r, life, looks, wait = 0) { const o = new THREE.Mesh(this.lump, looks[0]); o.add(new THREE.Mesh(this.lump, inkMaterial)); o.position.set(...p); o.rotation.set(Math.random() * 6, Math.random() * 6, 0); o.visible = false; this.scene.add(o); this.puffs.push({ o, v: new THREE.Vector3(...v), r, life, looks, age: -wait }); }
  #lay(geo, color, opacity, p, r0, r1, life) { const o = new THREE.Mesh(geo, flat(color, opacity)); o.position.set(p[0], FLOOR + 0.01, p[2]); this.scene.add(o); this.flats.push({ o, r0, r1, life, opacity, age: 0 }); }
  /** A bounce: a little dust. */
  dust(p, hard) { if (!this.r || hard < 1.5) return; const k = Math.min(1, hard / 7); for (let i = 0; i < 5; i++) { const a = i * 1.257 + Math.random(); this.#puff([p[0] + Math.cos(a) * 0.2, p[1] - 0.1, p[2] + Math.sin(a) * 0.2], [Math.cos(a) * 1.9 * k, 0.4 * k, Math.sin(a) * 1.9 * k], 0.06 + 0.09 * k, 0.32, [m.dust]); } }
  /** The blast itself, in metres: fireball that turns to smoke, a wave across the floor, flying bits and a shake. */
  blast(kind, p) {
    this.#setup(); const big = kind === 'grenade', far = Math.hypot(...p), z = Math.max(0.42, Math.min(1, far / 6)), sprite = (mat, size, life) => { const s = new THREE.Sprite(mat.clone()); s.position.set(p[0] * 0.94, p[1] * 0.94 + (big ? 1.9 : 1) * z, p[2] * 0.94); s.renderOrder = 5; this.scene.add(s); this.pops.push({ o: s, age: 0, life, size: size * z }); };
    this.quake = Math.max(this.quake, Math.min(1, (big ? 7 : 3.5) / Math.max(3, far)));
    this.#lay(this.wave, '#fffdf6', 0.9, p, 0.3, REACH[kind] * 1.15, big ? 0.5 : 0.35); this.#lay(this.round, big ? '#ffb02e' : '#dff7ff', 0.55, p, 0.5, REACH[kind], 0.3);
    if (!big) { for (let i = 0; i < 9; i++) { const a = i * 0.698; this.#puff([p[0], p[1] + 0.3, p[2]], [Math.cos(a) * 4 * z, (1.5 + Math.random() * 2) * z, Math.sin(a) * 4 * z], 0.42 * z, 0.5, [m.heart, m.heart, m.white]); } sprite(this.flashStar, 2.3, 0.6); return; }
    this.#lay(this.round, '#0d0b0a', 0.5, p, 0.9, 1.25, 3);
    this.#puff([p[0], p[1] + 0.4 * z, p[2]], [0, 1.2 * z, 0], 1.2 * z, 0.3, [m.heart, m.fire]);
    for (let i = 0; i < 15; i++) { const a = i * 2.4, up = 0.3 + (i % 5) * 0.5, out = 2.2 + Math.random() * 2.6; this.#puff([p[0] + Math.cos(a) * 0.35, p[1] + 0.25 + up * 0.35, p[2] + Math.sin(a) * 0.35], [Math.cos(a) * out * z, up * 2.6 * z, Math.sin(a) * out * z], (0.42 + Math.random() * 0.4) * z, 0.75 + Math.random() * 0.55, i % 3 ? [m.fire, m.hot, m.hot, m.smoke, m.smoke, m.ash] : [m.heart, m.fire, m.hot, m.smoke, m.ash], Math.random() * 0.05); }
    for (let i = 0; i < 16; i++) { const o = new THREE.Mesh(this.chunk, [m.dark, m.orange, m.smoke][i % 3]), a = Math.random() * 6.283, k = (3 + Math.random() * 5) * z; o.add(new THREE.Mesh(this.chunk, inkMaterial)); o.position.set(...p); o.scale.setScalar((0.6 + Math.random() * 0.9) * z); this.scene.add(o); this.bits.push({ o, age: 0, life: 1.5, v: new THREE.Vector3(Math.cos(a) * k, 4 + Math.random() * 5, Math.sin(a) * k), s: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14), floor: true }); }
    sprite(this.boomStar, 2.5, 0.62);
  }
  #thrown(match, seen) {
    for (const b of match.thrown) {
      if (!b.body) continue; seen.add(b); let o = this.live.get(b);
      if (!o) { o = this.models[b.kind].clone(); o.userData.shade = new THREE.Mesh(this.round, flat('#0d0b0a', 0.4)); o.userData.rim = new THREE.Mesh(this.hoop, flat(b.kind === 'grenade' ? '#ff5a1f' : '#ffffff', 0.9)); o.userData.trail = []; o.userData.extra = [o.userData.shade, o.userData.rim]; this.scene.add(o, ...o.userData.extra); this.live.set(b, o); }
      const { p, turn } = b.body, u = o.userData, d = Math.hypot(...p), high = p[1] - FLOOR, left = (b.boomAt - match.elapsed) / 1000;
      // Drawn a little larger than life, and growing out of the hand, so it reads at any distance.
      o.position.set(...p); o.rotation.set(turn[0], turn[1], turn[2]); o.scale.setScalar(0.17 + 0.2 * Math.min(1, Math.max(0, (d - 0.5) / 5)));
      u.shade.position.set(p[0], FLOOR + 0.012, p[2]); u.shade.scale.setScalar(0.17 + high * 0.1); u.shade.material.opacity = 0.5 / (1 + high * 1.1);
      u.rim.visible = b.body.bounces > 0; u.rim.position.set(p[0], FLOOR + 0.014, p[2]); u.rim.scale.setScalar(REACH[b.kind]); u.rim.material.opacity = 0.35 + 0.5 * (0.5 + 0.5 * Math.cos(Math.max(0, left) ** 0.7 * 26));
      if (!b.body.rest && (u.next ?? 0) <= this.t) { u.next = this.t + 0.028; const s = new THREE.Mesh(this.dot, flat(b.kind === 'grenade' ? '#ffb27d' : '#dff7ff', 0.6)); s.position.copy(o.position); this.scene.add(s); this.flats.push({ o: s, r0: 0.07, r1: 0.01, life: 0.3, opacity: 0.6, age: 0 }); }
    }
  }
  /** `aim` is {dots, land, kind} while a throw is being aimed. */
  #aimed() {
    const a = this.aim; this.dots.forEach((o, i) => { const p = a?.dots[i]; o.visible = !!p && i > 0; if (p) { o.position.set(...p); o.scale.setScalar(0.012 + 0.0062 * Math.hypot(...p)); } });
    this.spot.visible = this.spotRim.visible = !!a; if (a) for (const [o, y] of [[this.spot, 0.01], [this.spotRim, 0.015]]) { o.position.set(a.land[0], FLOOR + y, a.land[2]); o.scale.setScalar(REACH[a.kind] * (1 + 0.02 * Math.sin(this.t * 7))); }
  }
  /** A drone's portrait for the shared picture. */
  portrait(kind, px) {
    this.#setup(); const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 20), o = this.models[kind].clone(), c = document.createElement('canvas'), [w, h] = this.size; c.width = c.height = px;
    o.traverse((x) => { if (x.name === 'charge' || x.name === 'off') x.visible = false; if (/^core/.test(x.name)) { const a = 0.5 + (+x.name[4] * 2 * Math.PI) / 3; x.position.set(Math.cos(a) * 0.73, Math.sin(a) * 0.73, 0.24); } });
    s.add(o); o.rotation.set(0.12, -0.35, 0.1); cam.position.set(0, 0.1, 6.7); this.r.setPixelRatio(1); this.r.setSize(px, px, false); this.r.render(s, cam); c.getContext('2d').drawImage(this.canvas, 0, 0); this.size = [w, h]; this.resize(w, h); return c;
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
    const seen = new Set(); this.#thrown(match, seen); this.#aimed(); this.quake = this.quake > 0.01 ? this.quake * Math.exp(-dt * 6.5) : 0;
    for (const d of match.drones ?? []) {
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
    for (const b of match.balls ?? []) {
      seen.add(b.id); let o = this.live.get(b.id); if (!o) { o = this.models.shot.clone(); this.live.set(b.id, o); this.scene.add(o); }
      this.#place(o, b.yaw, b.pitch, b.dist); o.lookAt(0, 0, 0); o.scale.setScalar(0.2 + Math.sin(this.t * 26 + b.id) * 0.018);
    }
    for (const [id, o] of this.live) if (!seen.has(id)) { this.scene.remove(o, ...(o.userData.extra ?? [])); this.live.delete(id); }
    for (const b of this.bits) { b.age += dt; b.v.y -= dt * 9; b.o.position.addScaledVector(b.v, dt); b.o.rotation.x += b.s.x * dt; b.o.rotation.y += b.s.y * dt; if (b.floor && b.o.position.y < FLOOR + 0.06) { b.o.position.y = FLOOR + 0.06; b.v.set(b.v.x * 0.5, Math.abs(b.v.y) * 0.35, b.v.z * 0.5); b.s.multiplyScalar(0.5); } if (b.floor) b.o.scale.setScalar(b.o.scale.x * (b.age > b.life - 0.3 ? 0.86 : 1)); if (b.age > b.life) this.scene.remove(b.o); }
    for (const p of this.pops) { p.age += dt; const f = p.age / p.life; p.o.scale.setScalar(p.size * Math.min(1, 0.35 + f * 4) * (1 - Math.max(0, f - 0.7) * 2)); p.o.material.opacity = f > 0.7 ? Math.max(0, (1 - f) / 0.3) : 1; if (f >= 1) { this.scene.remove(p.o); p.o.material.dispose(); } }
    for (const p of this.puffs) {
      p.age += dt; const f = p.age / p.life; if (f < 0) continue; p.o.visible = true;
      p.v.multiplyScalar(Math.exp(-dt * 4.2)); p.v.y += dt * 1.6; p.o.position.addScaledVector(p.v, dt); p.o.rotation.z += dt * 1.5;
      p.o.scale.setScalar(Math.max(0.001, p.r * (1 - (1 - Math.min(1, f * 5)) ** 3) * (f > 0.5 ? 1 - ((f - 0.5) / 0.5) ** 2 : 1) * (1 + f * 0.35))); p.o.material = p.looks[Math.min(p.looks.length - 1, Math.floor(f * p.looks.length))];
      if (f >= 1) this.scene.remove(p.o);
    }
    for (const p of this.flats) { p.age += dt; const f = Math.min(1, p.age / p.life); p.o.scale.setScalar(p.r0 + (p.r1 - p.r0) * (1 - (1 - f) ** 3)); p.o.material.opacity = p.opacity * (1 - f) ** 0.8; if (f >= 1) { this.scene.remove(p.o); p.o.material.dispose(); } }
    this.puffs = this.puffs.filter((p) => p.age < p.life); this.flats = this.flats.filter((p) => p.age < p.life);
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
