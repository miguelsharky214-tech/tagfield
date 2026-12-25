// Tells players apart by their clothes: a colour summary of the top and one of the trousers.
// It is 48 small numbers, not a picture, and that is all that is ever sent to other phones.

export const LOOK_SIZE = 48; // two parts of 24: 16 hue-and-shade bins + 8 neutral bins
const H = 8, SHADES = 2, N = 8, P = H * SHADES + N;

const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function lab(r, g, b) {
  const R = lin[r], G = lin[g], B = lin[b];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// Adds one pixel to a histogram, shared between neighbouring bins so a small change in light moves it only a little.
function add(hist, o, [L, a, b]) {
  // Lamplight tints white clothes, and the brighter they are the stronger the tint, so pale needs more colour to count as coloured.
  const chroma = Math.hypot(a, b), colour = Math.max(0, Math.min(1, (chroma - 5 - L * 0.13) / 12));
  const l = Math.max(0, Math.min(0.9999, L / 100));
  if (colour) {
    const h = ((Math.atan2(b, a) / (2 * Math.PI) + 1) % 1) * H, h0 = Math.floor(h) % H, hf = h - Math.floor(h);
    const dark = Math.max(0, Math.min(1, (0.62 - l) / 0.3)); // mostly dark below 32, mostly light above 62
    for (const [hb, hw] of [[h0, 1 - hf], [(h0 + 1) % H, hf]]) { hist[o + hb * SHADES] += colour * hw * dark; hist[o + hb * SHADES + 1] += colour * hw * (1 - dark); }
  }
  if (colour < 1) {
    const g = l * (N - 1), g0 = Math.floor(g), gf = g - g0;
    hist[o + H * SHADES + g0] += (1 - colour) * (1 - gf); hist[o + H * SHADES + g0 + 1] += (1 - colour) * gf;
  }
}

function sampleQuad(px, size, q, hist, o) {
  // q: top-left, top-right, bottom-right, bottom-left. An even grid, whatever the size on screen.
  let n = 0;
  for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) {
    const v = (i + 0.5) / 14, u = (j + 0.5) / 10;
    const x = Math.round((q[0].x * (1 - u) + q[1].x * u) * (1 - v) + (q[3].x * (1 - u) + q[2].x * u) * v);
    const y = Math.round((q[0].y * (1 - u) + q[1].y * u) * (1 - v) + (q[3].y * (1 - u) + q[2].y * u) * v);
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const k = (y * size + x) * 4; add(hist, o, lab(px[k], px[k + 1], px[k + 2])); n++;
  }
  return n;
}
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** `kp` are body points in pixels of the square RGBA image `px`. Null when the clothes can't be seen well. */
export function lookOf(px, size, kp) {
  const ok = (i) => kp[i].s >= 0.3;
  if (![5, 6, 11, 12].every(ok)) return null;
  const [sl, sr, hl, hr] = [kp[5], kp[6], kp[11], kp[12]], tall = Math.hypot((sl.x + sr.x - hl.x - hr.x) / 2, (sl.y + sr.y - hl.y - hr.y) / 2);
  if (tall < 9) return null; // too far away to read
  // Someone side-on has almost no width between the shoulders; look at a strip as wide as a torso is deep.
  const widen = (a, b, w) => { const m = mix(a, b, 0.5), d = Math.max(Math.hypot(a.x - b.x, a.y - b.y) * w, tall * 0.26) / 2; return [{ x: m.x - d, y: m.y }, { x: m.x + d, y: m.y }]; };
  const hist = new Float32Array(LOOK_SIZE);
  // The upper chest is skipped: hands and the phone are usually in front of it.
  const c = widen(mix(sl, hl, 0.34), mix(sr, hr, 0.34), 0.66), w = widen(mix(sl, hl, 0.92), mix(sr, hr, 0.92), 0.85);
  const nTop = sampleQuad(px, size, [c[0], c[1], w[1], w[0]], hist, 0);
  if (nTop < 60) return null;
  let nLeg = 0;
  for (const [h, k] of [[11, 13], [12, 14]]) if (ok(k)) {
    const a = mix(kp[h], kp[k], 0.25), b = mix(kp[h], kp[k], 0.95), d = tall * 0.09;
    nLeg += sampleQuad(px, size, [{ x: a.x - d, y: a.y }, { x: a.x + d, y: a.y }, { x: b.x + d, y: b.y }, { x: b.x - d, y: b.y }], hist, P);
  }
  for (let i = 0; i < P; i++) { hist[i] /= nTop; if (nLeg > 60) hist[P + i] /= nLeg; else hist[P + i] = 0; }
  return hist;
}

export const hasLegs = (l) => { let s = 0; for (let i = P; i < LOOK_SIZE; i++) s += l[i]; return s > 0.01; };
const overlap = (a, b, o) => { let s = 0, na = 0, nb = 0; for (let i = o; i < o + P; i++) { s += Math.sqrt(a[i] * b[i]); na += a[i]; nb += b[i]; } return na && nb ? s / Math.sqrt(na * nb) : 0; };
/** 1 for the same clothes, 0 for nothing in common. */
export function similarity(a, b) {
  const top = overlap(a, b, 0);
  return hasLegs(a) && hasLegs(b) ? top * 0.62 + overlap(a, b, P) * 0.38 : top;
}
export const average = (looks) => { const o = new Float32Array(LOOK_SIZE); for (const l of looks) for (let i = 0; i < LOOK_SIZE; i++) o[i] += l[i] / looks.length; return o; };
export const pack = (l) => Array.from(l, (v) => Math.round(Math.min(1, v) * 255));
export const unpack = (a) => Float32Array.from(a, (v) => v / 255);

export const ALIKE = 0.75;     // two players this similar will get mixed up
const STRANGER = 0.4;          // less like every player than this: probably not a player

/** Collects evidence over several looks, because one frame can be blurred or half hidden. */
export class Identifier {
  constructor() { this.votes = new Map(); }
  /** people: [{id, look}] from the detector. players: [{id, look}] that could be in view. */
  observe(people, players, now) {
    for (const p of people) {
      if (!p.look) continue;
      let v = this.votes.get(p.id); if (!v) this.votes.set(p.id, v = { s: new Map(), at: 0, n: 0 });
      v.at = now; v.n++;
      for (const q of players) if (q.look) { const s = similarity(p.look, q.look), old = v.s.get(q.id); v.s.set(q.id, old === undefined ? s : old + (s - old) * Math.max(0.18, 1 / v.n)); }
    }
    for (const [id, v] of this.votes) if (now - v.at > 3000) this.votes.delete(id);
  }
  /** The best match for a tracked person: {id, sure} or null for "not one of the players". */
  who(trackId, players) {
    const v = this.votes.get(trackId); if (!v) return null;
    let a = null, b = null;
    for (const q of players) { const s = v.s.get(q.id); if (s === undefined) continue; if (!a || s > a.s) { b = a; a = { id: q.id, s }; } else if (!b || s > b.s) b = { id: q.id, s }; }
    if (!a || a.s < STRANGER) return null;
    return { id: a.id, score: a.s, sure: !b || a.s - b.s > 0.03 };
  }
}
