// First-person blasters, modelled in code and drawn like a comic: flat tones, hatched shadows, ink outlines.
// Barrel axis is -Z, up is +Y, units are roughly metres. Side shapes are drawn as [z, y] outlines.
import * as THREE from '../vendor/three.min.js';

const { RoundedBoxGeometry } = THREE;
const AIM_DISTANCE = 6;
const WHITE = '#f6f1e7', ORANGE = '#ff6a1f', DARK = '#3a4048', BLACK = '#23272d', STEEL = '#a9b4bd', ICE = '#9beeff', INK = '#0d0b0a';

/* ---------- ink and tone ---------- */
const shared = { px: { value: new THREE.Vector2(1, 1) }, line: { value: 2 }, flash: { value: 0 }, dpr: { value: 1 } };
export const toneMaterial = (color, { shine = 0, map = null, glow = false } = {}) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color).convertLinearToSRGB() }, map: { value: map }, hasMap: { value: map ? 1 : 0 }, shine: { value: shine }, glow: { value: glow ? 1 : 0 }, flash: shared.flash, dpr: shared.dpr },
  vertexShader: 'varying vec3 vN, vP; varying vec2 vUv; void main(){ vUv = uv; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: `
    uniform vec3 color; uniform sampler2D map; uniform float hasMap, shine, glow, flash, dpr; varying vec3 vN, vP; varying vec2 vUv;
    void main(){
      vec3 n = normalize(vN), v = normalize(-vP), l = normalize(vec3(-.45, .8, .5));
      if (!gl_FrontFacing) n = -n;
      vec3 base = color; float ink = 0.;
      if (hasMap > .5) { vec4 t = texture2D(map, vUv); base = mix(base, t.rgb, t.a); }
      if (glow > .5) { gl_FragColor = vec4(base, 1.); return; }
      float d = dot(n, l);
      // Three flat tones. Shadows lean blue, and the darkest get pen strokes.
      vec3 mid = base * vec3(.76, .77, .84), low = base * vec3(.46, .47, .6);
      vec3 c = d > .42 ? base : d > -.05 ? mid : low;
      vec2 f = gl_FragCoord.xy / dpr; float pen = abs(fract((f.x + f.y) / 5.) - .5);
      if (d < -.05 && pen < .13) c *= .55;
      else if (d < .18 && d > -.05 && pen < .06) c *= .72;
      float s = dot(reflect(-l, n), v);
      if (shine > 0. && s > 1. - shine * .12) c = mix(c, vec3(1.), .8);
      if (d > .86) c = mix(c, vec3(1.), .28);
      c += vec3(.25, .7, 1.) * flash * step(0., dot(n, vec3(0., 0., -1.))) * .5;
      gl_FragColor = vec4(c, 1.);
    }`,
});
// The outline is each part drawn again, pushed outwards on screen by a fixed pen width, back faces only.
export const inkMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide, uniforms: { px: shared.px, line: shared.line, ink: { value: new THREE.Color(INK).convertLinearToSRGB() } },
  vertexShader: 'attribute vec3 soft; uniform vec2 px; uniform float line; void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); vec2 n = (projectionMatrix * vec4(normalMatrix * soft, 0.)).xy; n = normalize(n * vec2(px.x, px.y) + 1e-6); p.xy += n * line / px * 2. * max(p.w, 0.); gl_Position = p; }',
  fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.); }',
});
// Outlines need normals that agree at every corner, or they split open there.
export function soften(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sums = new Map(), key = (i) => `${Math.round(p.getX(i) * 5e4)},${Math.round(p.getY(i) * 5e4)},${Math.round(p.getZ(i) * 5e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), v = sums.get(k) ?? [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); sums.set(k, v); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = sums.get(key(i)), l = Math.hypot(...v) || 1; out.set([v[0] / l, v[1] / l, v[2] / l], i * 3); }
  geo.setAttribute('soft', new THREE.BufferAttribute(out, 3));
  return geo;
}

/* ---------- drawn-on wear and markings ---------- */
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function picture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const wear = (paint, scratch) => picture(512, 512, (g) => {
  g.fillStyle = paint; g.fillRect(0, 0, 512, 512); g.lineCap = 'round'; g.strokeStyle = scratch;
  for (let i = 0; i < 26; i++) { // short pen flicks, in little groups
    const x = rnd() * 512, y = rnd() * 512, a = -0.5 + rnd() * 0.5, n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) { const l = 10 + rnd() * 26; g.lineWidth = 1.5 + rnd() * 2.2; g.beginPath(); g.moveTo(x + k * 7, y + k * 5); g.lineTo(x + k * 7 + Math.cos(a) * l, y + k * 5 + Math.sin(a) * l); g.stroke(); }
  }
  g.fillStyle = scratch; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 0.8 + rnd() * 1.8, 0, 7); g.fill(); }
});
const decal = (w, h, draw) => new THREE.MeshBasicMaterial({ map: Object.assign(picture(w, h, draw), { colorSpace: THREE.SRGBColorSpace }), transparent: true, depthWrite: false, toneMapped: false });
const lettering = (text, color, size = 84) => decal(512, 128, (g) => { g.fillStyle = color; g.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68); });
const stripes = () => decal(256, 128, (g) => { g.fillStyle = ORANGE; for (let x = -128; x < 256; x += 64) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 34, 128); g.lineTo(x + 98, 0); g.lineTo(x + 64, 0); g.fill(); } });

export const mats = () => ({
  white: toneMaterial(WHITE, { map: wear(WHITE, 'rgba(60,56,60,.55)') }), orange: toneMaterial(ORANGE, { map: wear(ORANGE, 'rgba(90,24,0,.5)') }),
  dark: toneMaterial(DARK, { shine: 0.35 }), black: toneMaterial(BLACK, { shine: 0.3 }), steel: toneMaterial(STEEL, { shine: 1 }),
  tip: toneMaterial(ORANGE, { shine: 0.5 }), glow: toneMaterial(ICE, { glow: true }), lens: toneMaterial('#2f7fd0', { shine: 2.2 }),
  glass: new THREE.MeshBasicMaterial({ color: 0x9beeff, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
});

/* ---------- parts ---------- */
function kit(group) {
  const add = (geo, m, x, y, z, parent = group, inked = true) => {
    const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh);
    if (inked) { soften(geo); mesh.add(new THREE.Mesh(geo, inkMaterial)); }
    return mesh;
  };
  return {
    /** A plate cut to a side outline of [z, y] points, `w` thick, with chamfered edges and optional holes. */
    slab(m, w, pts, { x = 0, bevel = 0.005, holes = [], parent } = {}) {
      const trace = (s, p) => { p.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); s.closePath(); return s; };
      const shape = trace(new THREE.Shape(), pts); for (const h of holes) shape.holes.push(trace(new THREE.Path(), h));
      const b = Math.min(bevel, w * 0.3), geo = new THREE.ExtrudeGeometry(shape, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1, curveSegments: 6 });
      geo.translate(0, 0, -(w - b * 2) / 2); geo.rotateY(-Math.PI / 2);
      const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) * 3.4, (p.getY(i) + p.getX(i)) * 3.4);
      return add(geo, m, x, 0, 0, parent);
    },
    box(m, w, h, l, x, y, z, rx = 0, parent) { const q = add(new RoundedBoxGeometry(w, h, l, 1, Math.min(w, h, l) * 0.14), m, x, y, z, parent); q.rotation.x = rx; return q; },
    /** Turned on a lathe along the barrel: points are [distance forward, radius]. */
    turned(m, pts, y, z, { x = 0, sides = 28, parent, inked = true } = {}) {
      const geo = new THREE.LatheGeometry(pts.map(([f, r]) => new THREE.Vector2(Math.max(r, 1e-4), f)), sides); geo.rotateX(-Math.PI / 2); geo.computeVertexNormals();
      return add(geo, m, x, y, z, parent, inked);
    },
    /** A hollow ring or tube you can see through. */
    ring(m, r, thick, l, y, z, sides = 36) { return this.turned(m, [[0, r - thick], [0, r], [l, r], [l, r - thick], [0, r - thick]], y, z, { sides }); },
    peg(m, r, l, x, y, z, axis = 'x', sides = 16) { const geo = new THREE.CylinderGeometry(r, r, l, sides); if (axis === 'x') geo.rotateZ(Math.PI / 2); return add(geo, m, x, y, z); },
    rail(m, y, z0, z1, w = 0.024) { this.box(m, w * 0.85, 0.008, z1 - z0, 0, y - 0.004, (z0 + z1) / 2); for (let z = z0 + 0.008; z < z1; z += 0.021) this.box(m, w, 0.009, 0.011, 0, y + 0.003, z); },
    /** The same marking on both sides, readable from either. */
    mark(m, w, h, x, y, z) { for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.rotation.y = (s * Math.PI) / 2; q.position.set(s * x, y, z); group.add(q); } },
    pins(m, w, list) { for (const [y, z, r = 0.005] of list) this.peg(m, r, w, 0, y, z, 'x', 12); },
  };
}

function carbine() {
  const g = new THREE.Group(), k = kit(g), m = mats();
  // Receiver
  k.slab(m.white, 0.05, [[-0.15, -0.03], [-0.15, 0.026], [-0.135, 0.034], [0.115, 0.034], [0.155, 0.02], [0.155, -0.014], [0.12, -0.03]]);
  k.slab(m.dark, 0.043, [[-0.108, -0.028], [0.125, -0.028], [0.14, -0.046], [0.1, -0.078], [0.012, -0.078], [0, -0.1], [-0.095, -0.092], [-0.108, -0.06]]);
  k.slab(m.black, 0.0535, [[-0.075, -0.012], [-0.068, 0.016], [0.022, 0.016], [0.03, 0.002], [0.022, -0.012]], { bevel: 0.002 }); // ejection port
  k.slab(m.steel, 0.0555, [[-0.06, -0.004], [-0.056, 0.01], [0.008, 0.01], [0.014, 0.002], [0.008, -0.004]], { bevel: 0.002 });
  k.slab(m.orange, 0.053, [[0.052, -0.018], [0.07, 0.022], [0.09, 0.022], [0.072, -0.018]], { bevel: 0.002 }); k.slab(m.orange, 0.053, [[0.083, -0.018], [0.101, 0.022], [0.112, 0.022], [0.094, -0.018]], { bevel: 0.002 });
  k.box(m.black, 0.058, 0.011, 0.018, 0, 0.028, 0.152); // charging handle
  k.pins(m.steel, 0.049, [[-0.045, -0.092], [-0.045, 0.1], [-0.066, 0.055, 0.006]]);
  // Handguard, with slanted vents over a glowing core
  const vents = [0, 1, 2, 3].map((i) => { const z = -0.372 + i * 0.054; return [[z, -0.012], [z + 0.012, 0.014], [z + 0.04, 0.014], [z + 0.028, -0.012]]; });
  k.slab(m.white, 0.052, [[-0.415, -0.018], [-0.415, 0.022], [-0.4, 0.034], [-0.15, 0.034], [-0.15, -0.034], [-0.385, -0.034]], { holes: vents });
  k.box(m.glow, 0.03, 0.022, 0.2, 0, 0, -0.275);
  k.slab(m.orange, 0.054, [[-0.4, -0.036], [-0.385, -0.02], [-0.16, -0.02], [-0.15, -0.036], [-0.17, -0.046], [-0.37, -0.046]]);
  k.slab(m.black, 0.03, [[-0.35, -0.044], [-0.265, -0.044], [-0.285, -0.072], [-0.296, -0.118], [-0.31, -0.126], [-0.33, -0.12], [-0.335, -0.075]]); // angled grip
  k.rail(m.black, 0.037, -0.4, 0.105);
  // Barrel and muzzle
  k.turned(m.steel, [[0, 0], [0, 0.0125], [0.06, 0.0125], [0.06, 0]], 0.002, -0.41);
  k.turned(m.tip, [[0, 0], [0, 0.018], [0.008, 0.0215], [0.028, 0.0215], [0.03, 0.017], [0.038, 0.017], [0.04, 0.0215], [0.058, 0.0215], [0.06, 0.017], [0.068, 0.017], [0.07, 0.0225], [0.088, 0.0225], [0.094, 0.018], [0.094, 0]], 0.002, -0.458);
  k.turned(m.glow, [[0, 0], [0, 0.0125], [0.002, 0.0125], [0.002, 0]], 0.002, -0.552, { inked: false });
  // Magazine
  const mag = new THREE.Group(); g.add(mag);
  k.slab(m.white, 0.032, [[-0.086, -0.085], [-0.02, -0.085], [-0.024, -0.14], [-0.042, -0.2], [-0.112, -0.182], [-0.092, -0.135]], { parent: mag });
  k.slab(m.orange, 0.037, [[-0.034, -0.196], [-0.04, -0.218], [-0.12, -0.198], [-0.114, -0.176]], { parent: mag });
  for (const y of [0, 1]) k.slab(m.dark, 0.034, [[-0.08 - y * 0.008, -0.112 - y * 0.028], [-0.034 - y * 0.006, -0.112 - y * 0.028], [-0.036 - y * 0.008, -0.122 - y * 0.028], [-0.083 - y * 0.009, -0.12 - y * 0.028]], { bevel: 0.002, parent: mag });
  // Grip and trigger
  k.slab(m.black, 0.034, [[0.062, -0.074], [0.118, -0.07], [0.132, -0.1], [0.162, -0.176], [0.15, -0.192], [0.112, -0.188], [0.088, -0.12]]);
  for (let i = 0; i < 3; i++) k.slab(m.dark, 0.0365, [[0.1 + i * 0.012, -0.118 - i * 0.02], [0.13 + i * 0.011, -0.112 - i * 0.02], [0.134 + i * 0.011, -0.121 - i * 0.02], [0.104 + i * 0.012, -0.127 - i * 0.02]], { bevel: 0.002 });
  k.slab(m.black, 0.012, [[0, -0.074], [0.075, -0.074], [0.09, -0.112], [0.078, -0.12], [0.014, -0.118], [0, -0.104]], { bevel: 0.002, holes: [[[0.008, -0.08], [0.012, -0.108], [0.074, -0.111], [0.072, -0.08]]] });
  k.slab(m.orange, 0.009, [[0.036, -0.076], [0.05, -0.076], [0.046, -0.092], [0.036, -0.104], [0.034, -0.092]], { bevel: 0.002 });
  // Stock
  k.turned(m.black, [[0, 0], [0, 0.0165], [0.05, 0.0165], [0.05, 0]], -0.002, 0.2);
  k.slab(m.white, 0.038, [[0.185, 0.016], [0.325, 0.02], [0.335, 0.005], [0.335, -0.118], [0.3, -0.122], [0.268, -0.078], [0.2, -0.044], [0.185, -0.03]], { holes: [[[0.215, -0.02], [0.23, -0.038], [0.278, -0.058], [0.306, -0.09], [0.31, -0.02]]] });
  k.slab(m.orange, 0.042, [[0.333, 0.022], [0.352, 0.014], [0.354, -0.112], [0.333, -0.126]]);
  k.mark(lettering('CR-9', WHITE, 110), 0.1, 0.025, 0.0222, -0.056, -0.025); k.mark(stripes(), 0.05, 0.02, 0.0198, -0.108, 0.316);
  // Round red dot on a riser. You look through the tube when aiming.
  const oy = 0.114, oz = 0.02;
  k.slab(m.black, 0.032, [[-0.016, 0.04], [0.056, 0.04], [0.044, 0.079], [-0.004, 0.079]], { holes: [[[0.008, 0.05], [0.032, 0.05], [0.028, 0.066], [0.011, 0.066]]] }); k.peg(m.steel, 0.006, 0.044, 0, 0.046, 0.044, 'x', 6);
  k.ring(m.dark, 0.0415, 0.0035, 0.044, oy, oz + 0.022); k.ring(m.black, 0.044, 0.0055, 0.009, oy, oz + 0.027); k.ring(m.orange, 0.0445, 0.0065, 0.01, oy, oz - 0.018);
  k.peg(m.black, 0.011, 0.014, 0, oy + 0.047, oz, 'y'); k.peg(m.orange, 0.0085, 0.006, 0, oy + 0.056, oz, 'y'); k.peg(m.black, 0.012, 0.014, 0.047, oy, oz, 'x'); k.peg(m.steel, 0.007, 0.004, 0.0555, oy, oz, 'x', 6);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.038, 36), m.glass); glass.position.set(0, oy, oz - 0.02); g.add(glass);
  g.userData = { mag, sight: new THREE.Vector3(0, oy, oz), muzzle: new THREE.Vector3(0, 0.002, -0.555), aimZ: -0.2, hip: [0.2, -0.108, -0.58], length: 0.92 };
  return g;
}

function marksman() {
  const g = new THREE.Group(), k = kit(g), m = mats();
  // Chassis: long fore-end with cut-outs
  const cuts = [0, 1, 2, 3].map((i) => { const z = -0.425 + i * 0.062; return [[z, -0.026], [z + 0.008, -0.01], [z + 0.044, -0.01], [z + 0.036, -0.026]]; });
  k.slab(m.white, 0.05, [[-0.475, -0.03], [-0.475, -0.006], [-0.46, 0.002], [0.13, 0.002], [0.145, -0.03], [0.1, -0.062], [-0.09, -0.062], [-0.13, -0.044], [-0.45, -0.04]], { holes: cuts });
  k.box(m.glow, 0.026, 0.012, 0.23, 0, -0.018, -0.31);
  k.slab(m.orange, 0.052, [[-0.12, -0.058], [-0.1, -0.03], [-0.082, -0.03], [-0.102, -0.058]], { bevel: 0.002 }); k.slab(m.orange, 0.052, [[-0.092, -0.058], [-0.072, -0.03], [-0.054, -0.03], [-0.074, -0.058]], { bevel: 0.002 });
  // Action, bolt and handle
  k.slab(m.dark, 0.042, [[-0.18, -0.002], [-0.18, 0.02], [-0.165, 0.032], [0.12, 0.032], [0.14, 0.018], [0.14, -0.002]]);
  k.slab(m.black, 0.0445, [[-0.06, 0.008], [-0.056, 0.026], [0.03, 0.026], [0.036, 0.008]], { bevel: 0.002 });
  k.turned(m.steel, [[0, 0], [0, 0.0105], [0.13, 0.0105], [0.13, 0]], 0.0165, 0.17); k.turned(m.orange, [[0, 0], [0, 0.012], [0.008, 0.0145], [0.018, 0.0145], [0.018, 0]], 0.0165, 0.186);
  const handle = k.peg(m.steel, 0.0052, 0.05, 0.04, 0.0, 0.085, 'x', 12); handle.rotation.z = -0.55;
  const knob = k.turned(m.black, [[0, 0], [0.004, 0.009], [0.012, 0.0128], [0.02, 0.009], [0.024, 0]], -0.0165, 0.097, { x: 0.066, sides: 18 }); knob.scale.setScalar(1.05);
  // Barrel: heavy, stepped, then the brake
  k.turned(m.steel, [[0, 0], [0, 0.0205], [0.06, 0.0205], [0.075, 0.0165], [0.3, 0.0145], [0.306, 0.0165], [0.318, 0.0165], [0.324, 0.013], [0.55, 0.0118], [0.55, 0]], 0.012, -0.17, { sides: 20 });
  k.turned(m.tip, [[0, 0], [0, 0.0155], [0.008, 0.021], [0.03, 0.021], [0.034, 0.0135], [0.044, 0.0135], [0.048, 0.024], [0.07, 0.024], [0.074, 0.0135], [0.084, 0.0135], [0.088, 0.024], [0.112, 0.022], [0.118, 0.017], [0.118, 0]], 0.012, -0.71, { sides: 8 });
  k.turned(m.glow, [[0, 0], [0, 0.012], [0.002, 0.012], [0.002, 0]], 0.012, -0.828, { inked: false });
  // Bipod folded along the fore-end
  k.slab(m.black, 0.04, [[-0.47, -0.038], [-0.425, -0.038], [-0.43, -0.058], [-0.465, -0.058]]);
  for (const s of [-1, 1]) { k.slab(m.dark, 0.009, [[-0.455, -0.05], [-0.455, -0.062], [-0.25, -0.074], [-0.25, -0.064]], { x: s * 0.02, bevel: 0.002 }); k.slab(m.black, 0.013, [[-0.262, -0.061], [-0.262, -0.077], [-0.225, -0.08], [-0.218, -0.066]], { x: s * 0.02, bevel: 0.003 }); }
  // Magazine
  const mag = new THREE.Group(); g.add(mag);
  k.slab(m.black, 0.033, [[-0.075, -0.055], [0.008, -0.055], [0.002, -0.12], [-0.086, -0.112]], { parent: mag }); k.slab(m.orange, 0.037, [[-0.084, -0.106], [0.004, -0.114], [0.002, -0.13], [-0.09, -0.122]], { parent: mag });
  // Grip and trigger
  k.slab(m.black, 0.034, [[0.075, -0.056], [0.132, -0.045], [0.15, -0.09], [0.168, -0.158], [0.155, -0.174], [0.116, -0.168], [0.098, -0.1]]);
  k.slab(m.black, 0.012, [[0.012, -0.058], [0.086, -0.058], [0.1, -0.094], [0.09, -0.102], [0.026, -0.1], [0.012, -0.086]], { bevel: 0.002, holes: [[[0.02, -0.064], [0.024, -0.09], [0.086, -0.093], [0.084, -0.064]]] });
  k.slab(m.orange, 0.009, [[0.048, -0.06], [0.062, -0.06], [0.058, -0.074], [0.048, -0.086], [0.046, -0.074]], { bevel: 0.002 });
  // Skeleton stock with a raised cheek rest
  k.slab(m.white, 0.04, [[0.128, -0.006], [0.345, -0.012], [0.352, -0.028], [0.352, -0.142], [0.318, -0.146], [0.286, -0.106], [0.205, -0.07], [0.15, -0.066], [0.128, -0.04]], { holes: [[[0.175, -0.034], [0.195, -0.052], [0.285, -0.082], [0.326, -0.116], [0.328, -0.034]]] });
  k.slab(m.orange, 0.036, [[0.17, 0.004], [0.185, 0.02], [0.292, 0.018], [0.302, 0.002], [0.296, -0.004], [0.176, -0.002]]); for (const z of [0.205, 0.268]) k.peg(m.steel, 0.005, 0.02, 0, -0.004, z, 'y', 10);
  k.slab(m.dark, 0.034, [[0.35, -0.012], [0.362, -0.014], [0.362, -0.142], [0.35, -0.144]]); k.slab(m.orange, 0.044, [[0.36, -0.006], [0.378, -0.014], [0.38, -0.14], [0.36, -0.152]]);
  k.mark(lettering('LR-4', INK, 110), 0.11, 0.0275, 0.0256, -0.03, 0.035); k.mark(stripes(), 0.05, 0.02, 0.0208, -0.128, 0.333);
  // The scope: bell, turrets, zoom ring and a lens that catches the light
  const sy = 0.096;
  k.rail(m.black, 0.035, -0.15, 0.11);
  k.turned(m.dark, [[0, 0.0165], [0.0, 0.0215], [0.012, 0.0255], [0.05, 0.0255], [0.066, 0.018], [0.27, 0.018], [0.32, 0.033], [0.392, 0.034], [0.392, 0.0285], [0.33, 0.0275], [0.27, 0.0145], [0, 0.0145], [0, 0.0165]], sy, 0.165, { sides: 32 });
  k.ring(m.black, 0.0285, 0.006, 0.02, sy, 0.142, 14); k.ring(m.orange, 0.0368, 0.008, 0.014, sy, -0.205); k.ring(m.black, 0.0295, 0.008, 0.012, sy, 0.17);
  k.turned(m.lens, [[0, 0], [0, 0.029], [0.004, 0.022], [0.007, 0]], sy, -0.214, { inked: false }); k.turned(m.lens, [[0, 0], [0.003, 0.012], [0.006, 0.021], [0.006, 0]], sy, 0.166, { inked: false });
  k.peg(m.black, 0.015, 0.02, 0, sy + 0.025, -0.02, 'y', 12); k.peg(m.orange, 0.012, 0.007, 0, sy + 0.038, -0.02, 'y', 12); k.peg(m.black, 0.014, 0.018, 0.025, sy, -0.02, 'x', 12); k.peg(m.steel, 0.01, 0.005, 0.036, sy, -0.02, 'x', 12);
  for (const z of [-0.088, 0.068]) { k.slab(m.black, 0.03, [[z - 0.014, 0.036], [z + 0.014, 0.036], [z + 0.011, 0.084], [z - 0.011, 0.084]]); k.ring(m.black, 0.0235, 0.006, 0.024, sy, z + 0.012, 24); k.pins(m.steel, 0.036, [[0.05, z, 0.0045]]); }
  g.userData = { mag, sight: new THREE.Vector3(0, sy, 0.13), muzzle: new THREE.Vector3(0, 0.012, -0.83), aimZ: -0.1, hip: [0.205, -0.115, -0.6], length: 1.24 };
  return g;
}

const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

export class BlasterView {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(45, 1, 0.01, 10);
    this.models = { carbine: carbine(), marksman: marksman() };
    for (const g of Object.values(this.models)) { g.visible = false; g.rotation.order = 'YXZ'; this.scene.add(g); }
    this.hands = null; this.ready = false;
    this.weapon = 'carbine'; this.mode = 'menu'; this.aim = 0; this.aiming = false;
    this.kick = 0; this.kickV = 0; this.swapT = 1; this.reloadT = 1; this.reloadMs = 1; this.t = 0;
    this.resize();
  }
  resize() {
    const el = this.r.domElement, w = el.clientWidth || 1, h = el.clientHeight || 1;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false);
    // Pen width follows the screen, so lines look the same on a phone and a tablet.
    shared.px.value.set(w, h); shared.line.value = Math.max(1.5, Math.min(w, h) * 0.0062); shared.dpr.value = this.r.getPixelRatio();
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.w = w; this.h = h;
  }
  select(weapon, animate = true) { if (weapon !== this.weapon) { this.pending = weapon; this.swapT = animate ? 0 : 1; if (!animate) this.weapon = weapon; } this.reloadT = 1; }
  /** The left hand leaves the blaster to throw something. */
  toss() { this.hands?.toss(); }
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
    if (this.hands) this.hands.all.visible = this.mode !== 'menu';
    if (this.mode === 'menu') this.#menu(g, u); else this.#play(g, u, dt);
    this.flashT = Math.max(0, (this.flashT || 0) - dt * 14); shared.flash.value = this.flashT;
    this.r.render(this.scene, this.cam);
  }
  #menu(g, u) {
    const wide = this.cam.aspect > 1.15, halfH = Math.tan((22.5 * Math.PI) / 180);
    const room = wide ? (u.length > 1 ? 0.92 : 0.98) : 1.8; // fraction of half-width the blaster may fill
    const d = u.length / (room * halfH * this.cam.aspect);
    const drop = 1 - ease(Math.min(1, Math.abs(this.swapT - 0.5) * 2));
    g.position.set(wide ? halfH * d * this.cam.aspect * 0.5 : 0, (wide ? 0.02 : halfH * d * 0.5) - drop * d * 0.9, -d);
    g.rotation.set(0.12, Math.PI / 2 - 0.42 + Math.sin(this.t * 0.6) * 0.16, 0.0);
    u.mag.position.set(0, 0, 0);
  }
  #play(g, u, dt) {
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
    if (this.hands) { this.hands.hold(g, this.weapon); this.hands.update(dt, { reloadT: this.reloadT, magOut: out, kick: k, ready: this.ready }); }
    // The full-screen scope takes over once the marksman is raised.
    if (this.weapon === 'marksman' && a > 0.8) g.visible = false;
  }
}
