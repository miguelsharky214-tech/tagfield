// First-person blasters, modelled in code. Barrel axis is -Z, units are roughly metres.
import * as THREE from '../vendor/three.min.js';

const { RoundedBoxGeometry, RoomEnvironment } = THREE;
const GLOW = 0x8fe9ff;
const AIM_DISTANCE = 6;

function camo(colors, seed) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = colors[0]; g.fillRect(0, 0, 256, 256);
  for (const col of colors.slice(1)) {
    g.fillStyle = col;
    for (let i = 0; i < 13; i++) { // angular splinter shapes, wrapped so the texture tiles
      const x = r() * 256, y = r() * 256, w = 40 + r() * 80, h = 12 + r() * 30, k = (r() - 0.5) * 60;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + w * 0.6 + ox, y - h + oy);
        g.lineTo(x + w + ox, y + k * 0.4 + oy); g.lineTo(x + w * 0.5 + ox, y + h + oy); g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const mats = () => ({
  dark: new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.55, metalness: 0.35 }),
  black: new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.75, metalness: 0.2 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.3, metalness: 0.9 }),
  tip: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45 }),
  glow: new THREE.MeshBasicMaterial({ color: GLOW }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, depthWrite: false }),
  lens: new THREE.MeshStandardMaterial({ color: 0x1c4a66, roughness: 0.05, metalness: 0.9 }),
});

function kit(group) {
  const add = (mesh, x, y, z, rx = 0, parent = group) => { mesh.position.set(x, y, z); mesh.rotation.x += rx; parent.add(mesh); return mesh; };
  return {
    box(m, w, h, l, x, y, z, rx = 0, parent) {
      const geo = new RoundedBoxGeometry(w, h, l, 2, Math.min(w, h, l) * 0.16);
      if (m.map) { // world-scaled UVs, so the pattern is the same size on every part
        const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          const side = Math.abs(n.getX(i)) > 0.6;
          uv.setXY(i, (p.getZ(i) + z) * 4.2, ((side ? p.getY(i) + y : p.getX(i))) * 4.2);
        }
      }
      return add(new THREE.Mesh(geo, m), x, y, z, rx, parent);
    },
    tube(m, r, l, x, y, z, r2 = r, parent, open = false) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, l, 28, 1, open), m);
      mesh.rotation.x = -Math.PI / 2;
      return add(mesh, x, y, z, 0, parent);
    },
    pin(m, r, w, y, z) { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), m); p.rotation.z = Math.PI / 2; p.position.set(0, y, z); group.add(p); },
    rail(m, y, z0, z1, w = 0.024) { for (let z = z0; z < z1; z += 0.0135) this.box(m, w, 0.008, 0.0075, 0, y, z); this.box(m, w * 0.8, 0.005, z1 - z0, 0, y - 0.005, (z0 + z1) / 2); },
  };
}

function carbine() {
  const g = new THREE.Group(), k = kit(g), m = mats();
  const skin = new THREE.MeshStandardMaterial({ map: camo(['#d9d4c7', '#8f9298', '#3b3f45', '#f1ede3'], 77), roughness: 0.6, metalness: 0.1 });
  k.box(m.dark, 0.05, 0.058, 0.26, 0, 0, 0.0);
  k.box(skin, 0.046, 0.05, 0.19, 0, -0.048, 0.02);
  k.box(m.black, 0.0525, 0.02, 0.075, 0, 0.006, -0.015);           // ejection port
  k.box(m.steel, 0.0535, 0.009, 0.05, 0, 0.007, -0.02);
  k.box(m.black, 0.014, 0.01, 0.045, 0, 0.028, 0.135);              // charging handle
  k.box(m.black, 0.056, 0.009, 0.016, 0, 0.026, 0.145);
  k.box(skin, 0.052, 0.054, 0.27, 0, 0.002, -0.27);                 // handguard
  for (let i = 0; i < 5; i++) { k.box(m.black, 0.0535, 0.012, 0.034, 0, 0.01, -0.37 + i * 0.049); }
  k.box(m.glow, 0.0545, 0.0035, 0.2, 0, -0.011, -0.27);             // energy strip
  k.rail(m.black, 0.034, -0.395, 0.12);
  k.tube(m.steel, 0.011, 0.1, 0, 0.002, -0.45);
  k.tube(m.tip, 0.02, 0.07, 0, 0.002, -0.51);
  k.tube(m.black, 0.0215, 0.012, 0, 0.002, -0.49); k.tube(m.black, 0.0215, 0.006, 0, 0.002, -0.52);
  k.tube(m.glow, 0.012, 0.004, 0, 0.002, -0.5455);
  const mag = new THREE.Group(); g.add(mag);
  k.box(skin, 0.03, 0.1, 0.064, 0, -0.11, -0.045, 0.1, mag);
  k.box(m.dark, 0.032, 0.07, 0.066, 0, -0.185, -0.06, 0.28, mag);
  k.box(m.black, 0.036, 0.012, 0.072, 0, -0.221, -0.071, 0.28, mag);
  k.box(m.glow, 0.0335, 0.05, 0.006, 0, -0.112, -0.035, 0.1, mag);
  k.box(m.black, 0.038, 0.03, 0.076, 0, -0.077, -0.043);            // mag well
  k.box(m.black, 0.034, 0.105, 0.046, 0, -0.118, 0.105, -0.36);     // grip
  for (let i = 0; i < 4; i++) k.box(m.dark, 0.0355, 0.006, 0.036, 0, -0.095 - i * 0.017, 0.098 + i * 0.0064, -0.36);
  k.box(m.black, 0.01, 0.005, 0.07, 0, -0.1, 0.042); k.box(m.black, 0.01, 0.03, 0.005, 0, -0.087, 0.008);
  k.box(m.tip, 0.007, 0.024, 0.007, 0, -0.084, 0.047, 0.25);        // trigger
  k.box(m.black, 0.026, 0.075, 0.03, 0, -0.06, -0.31, 0.3);         // foregrip
  k.tube(m.black, 0.016, 0.13, 0, -0.004, 0.19);
  k.box(skin, 0.036, 0.05, 0.11, 0, -0.012, 0.265); k.box(m.dark, 0.032, 0.05, 0.09, 0, -0.045, 0.28, -0.35);
  k.box(m.black, 0.04, 0.125, 0.018, 0, -0.035, 0.328);
  for (const [y, z] of [[-0.04, -0.06], [-0.04, 0.1], [0.012, -0.15], [0.012, 0.1]]) k.pin(m.steel, 0.0045, 0.0555, y, z);
  // Open reflex sight: you look through the frame when aiming.
  const oy = 0.082, oz = 0.02;
  k.box(m.black, 0.04, 0.016, 0.066, 0, 0.043, oz);
  k.box(m.dark, 0.0055, 0.056, 0.034, -0.0335, oy, oz); k.box(m.dark, 0.0055, 0.056, 0.034, 0.0335, oy, oz);
  k.box(m.dark, 0.0725, 0.0055, 0.04, 0, oy + 0.028, oz); k.box(m.dark, 0.0725, 0.007, 0.05, 0, oy - 0.028, oz);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.063, 0.052), m.glass); glass.position.set(0, oy, oz - 0.012); g.add(glass);
  g.userData = { mag, sight: new THREE.Vector3(0, oy, oz), muzzle: new THREE.Vector3(0, 0.002, -0.55), aimZ: -0.235, hip: [0.155, -0.15, -0.4], length: 0.88 };
  return g;
}

function marksman() {
  const g = new THREE.Group(), k = kit(g), m = mats();
  const skin = new THREE.MeshStandardMaterial({ map: camo(['#6d7355', '#3f4634', '#a9a585', '#2c3027'], 4242), roughness: 0.65, metalness: 0.05 });
  k.box(m.dark, 0.05, 0.056, 0.3, 0, 0, 0);
  k.box(skin, 0.05, 0.05, 0.26, 0, -0.044, 0.02);
  k.box(m.black, 0.0515, 0.022, 0.09, 0, 0.006, -0.02); k.box(m.steel, 0.0525, 0.01, 0.07, 0, 0.007, -0.02);
  const bolt = k.box(m.steel, 0.045, 0.009, 0.009, 0.042, -0.002, 0.075); bolt.rotation.z = -0.35;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 18, 14), m.black); knob.position.set(0.066, -0.011, 0.075); g.add(knob);
  k.box(skin, 0.056, 0.06, 0.36, 0, -0.014, -0.32);
  k.box(m.glow, 0.0575, 0.0035, 0.24, 0, -0.008, -0.32);
  for (let i = 0; i < 6; i++) k.box(m.black, 0.0575, 0.01, 0.026, 0, -0.026, -0.45 + i * 0.05);
  k.rail(m.black, 0.031, -0.18, 0.14);
  k.tube(m.dark, 0.014, 0.34, 0, 0.004, -0.6, 0.0115);
  k.tube(m.tip, 0.021, 0.095, 0, 0.004, -0.8); for (const z of [-0.775, -0.8, -0.825]) k.tube(m.black, 0.0222, 0.007, 0, 0.004, z);
  k.tube(m.glow, 0.013, 0.004, 0, 0.004, -0.848);
  const mag = new THREE.Group(); g.add(mag);
  k.box(m.black, 0.032, 0.085, 0.085, 0, -0.1, -0.055, 0.06, mag); k.box(m.glow, 0.0335, 0.034, 0.008, 0, -0.1, -0.055, 0.06, mag);
  k.box(m.black, 0.034, 0.105, 0.046, 0, -0.112, 0.115, -0.36);
  k.box(m.black, 0.01, 0.005, 0.07, 0, -0.095, 0.055); k.box(m.tip, 0.007, 0.024, 0.007, 0, -0.08, 0.058, 0.25);
  k.box(skin, 0.042, 0.055, 0.19, 0, -0.026, 0.24); k.box(skin, 0.038, 0.05, 0.13, 0, -0.058, 0.265, -0.18);
  k.box(m.dark, 0.034, 0.018, 0.12, 0, 0.014, 0.235); k.box(m.black, 0.044, 0.135, 0.02, 0, -0.045, 0.345);
  for (const s of [-1, 1]) { k.box(m.dark, 0.009, 0.009, 0.2, s * 0.024, -0.055, -0.4); k.box(m.black, 0.014, 0.014, 0.024, s * 0.024, -0.055, -0.3); }
  const sy = 0.085;
  k.tube(m.black, 0.0165, 0.3, 0, sy, -0.02); k.tube(m.black, 0.0165, 0.05, 0, sy, -0.19, 0.0285); k.tube(m.black, 0.0285, 0.07, 0, sy, -0.25);
  k.tube(m.black, 0.022, 0.06, 0, sy, 0.13); k.tube(m.lens, 0.0255, 0.004, 0, sy, -0.2845); k.tube(m.lens, 0.018, 0.004, 0, sy, 0.16);
  k.tube(m.dark, 0.0305, 0.012, 0, sy, -0.262); k.tube(m.dark, 0.0235, 0.018, 0, sy, 0.118);
  for (const z of [-0.09, 0.055]) { k.box(m.dark, 0.034, 0.05, 0.022, 0, 0.058, z); k.tube(m.dark, 0.0205, 0.022, 0, sy, z); }
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.03, 20), m.dark); turret.position.set(0, sy + 0.022, -0.02); g.add(turret);
  const t2 = turret.clone(); t2.rotation.z = Math.PI / 2; t2.position.set(0.022, sy, -0.02); g.add(t2);
  g.userData = { mag, sight: new THREE.Vector3(0, sy, 0.13), muzzle: new THREE.Vector3(0, 0.004, -0.85), aimZ: -0.1, hip: [0.16, -0.155, -0.42], length: 1.2 };
  return g;
}

const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

export class BlasterView {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(-1.2, 2, 1.4); this.scene.add(key);
    this.flash = new THREE.PointLight(GLOW, 0, 1.6); this.scene.add(this.flash);
    this.cam = new THREE.PerspectiveCamera(45, 1, 0.01, 10);
    this.models = { carbine: carbine(), marksman: marksman() };
    for (const g of Object.values(this.models)) { g.visible = false; g.rotation.order = 'YXZ'; this.scene.add(g); }
    this.weapon = 'carbine'; this.mode = 'menu'; this.aim = 0; this.aiming = false;
    this.kick = 0; this.kickV = 0; this.swapT = 1; this.reloadT = 1; this.reloadMs = 1; this.t = 0;
    this.resize();
  }
  resize() {
    const el = this.r.domElement, w = el.clientWidth || 1, h = el.clientHeight || 1;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.w = w; this.h = h;
  }
  select(weapon, animate = true) { if (weapon !== this.weapon) { this.pending = weapon; this.swapT = animate ? 0 : 1; if (!animate) this.weapon = weapon; } this.reloadT = 1; }
  fire() { this.kickV += this.weapon === 'marksman' ? 15 : 6; this.flashT = 1; }
  reload(ms) { this.reloadT = 0; this.reloadMs = ms; }

  /** Where the muzzle is on screen, for drawing the beam. */
  muzzle() {
    const g = this.models[this.weapon], v = g.userData.muzzle.clone();
    g.updateWorldMatrix(true, false); g.localToWorld(v).project(this.cam);
    return { x: (v.x + 1) * 0.5 * this.w, y: (1 - v.y) * 0.5 * this.h };
  }
  render(dt) {
    this.t += dt;
    if (this.swapT < 1) { this.swapT = Math.min(1, this.swapT + dt / 0.36); if (this.swapT > 0.5) this.weapon = this.pending; }
    if (this.reloadT < 1) this.reloadT = Math.min(1, this.reloadT + (dt * 1000) / this.reloadMs);
    // Small fixed steps keep the recoil spring stable when the frame rate drops.
    for (let left = dt; left > 1e-5; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.kickV += (-this.kick * 420 - this.kickV * 26) * h; this.kick += this.kickV * h;
    }
    this.aim += ((this.aiming ? 1 : 0) - this.aim) * Math.min(1, dt * 14);
    for (const [k, g] of Object.entries(this.models)) g.visible = k === this.weapon;
    const g = this.models[this.weapon], u = g.userData;
    if (this.mode === 'menu') this.#menu(g, u); else this.#play(g, u);
    this.flashT = Math.max(0, (this.flashT || 0) - dt * 14); this.flash.intensity = this.flashT * 1.6;
    this.flash.position.copy(u.muzzle).applyMatrix4(g.matrixWorld);
    this.r.render(this.scene, this.cam);
  }
  #menu(g, u) {
    const wide = this.cam.aspect > 1.15, halfH = Math.tan((22.5 * Math.PI) / 180);
    const room = wide ? (u.length > 1 ? 0.88 : 0.98) : 1.8; // fraction of half-width the blaster may fill
    const d = u.length / (room * halfH * this.cam.aspect);
    const drop = 1 - ease(Math.min(1, Math.abs(this.swapT - 0.5) * 2));
    g.position.set(wide ? halfH * d * this.cam.aspect * 0.5 : 0, (wide ? 0.02 : halfH * d * 0.5) - drop * d * 0.9, -d);
    g.rotation.set(0.12, Math.PI / 2 - 0.42 + Math.sin(this.t * 0.6) * 0.16, 0.0);
    u.mag.position.set(0, 0, 0);
  }
  #play(g, u) {
    const a = ease(Math.min(1, this.aim)), narrow = Math.min(1, this.cam.aspect / 1.6);
    const sway = 1 - a * 0.85, bx = Math.sin(this.t * 1.3) * 0.0028 * sway, by = Math.sin(this.t * 2.1) * 0.0022 * sway;
    const down = 1 - ease(Math.min(1, Math.abs(this.swapT - 0.5) * 2));
    const r = this.reloadT < 1 ? ease(Math.min(1, Math.min(this.reloadT, 1 - this.reloadT) * 5)) : 0;
    const k = this.kick;
    const [hx, hy, hz] = u.hip;
    g.position.set(
      mix(hx * mix(0.42, 1, narrow), 0, a) + bx - r * 0.03,
      mix(hy, -u.sight.y, a) + by - down * 0.32 - r * 0.02 + k * 0.012,
      mix(hz, u.aimZ - (1 - narrow) * 0.22 - u.sight.z, a) + k * 0.09 * mix(1, 0.6, a));
    // Point the barrel at a spot straight ahead of the camera. Its line then runs into the crosshair on
    // screen from any hip position, and so does the beam.
    const reach = AIM_DISTANCE + g.position.z, px = g.position.x, py = g.position.y + u.muzzle.y;
    g.rotation.set(
      mix(Math.atan2(-py, Math.hypot(reach, px)), 0, a) + k * 0.035 * mix(1, 0.3, a) + r * 0.25 - down * 0.7,
      mix(Math.atan2(px, reach), 0, a) + r * 0.32, -r * 0.42);
    const out = this.reloadT < 1 ? ease(Math.max(0, 1 - Math.abs(this.reloadT - 0.42) / 0.26)) : 0;
    u.mag.position.set(0, -out * 0.32, out * 0.05);
    // The full-screen scope takes over once the marksman is raised.
    if (this.weapon === 'marksman' && a > 0.8) g.visible = false;
  }
}
