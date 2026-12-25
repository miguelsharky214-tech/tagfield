// Gives each detected person a stable id from frame to frame, so damage adds up on the same player.
import { MIN_KP } from './hit.js?v=my2r1aai';

const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
export function iou(a, b) {
  const i = area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
  return i / (area(a) + area(b) - i || 1);
}

const SURE = 0.25, FAINT = 0.1; // the detector is far less confident about people seen from behind or side-on

/** Raw MoveNet output (6 x 56) -> people in camera pixels. `crop` is the square the model saw. */
export function decode(raw, crop, minScore = SURE) {
  const people = [];
  for (let n = 0; n < 6; n++) {
    const o = n * 56, score = raw[o + 55];
    if (score < minScore) continue;
    const X = (v) => crop.x + v * crop.size, Y = (v) => crop.y + v * crop.size;
    const kp = [];
    for (let i = 0; i < 17; i++) kp.push({ y: Y(raw[o + i * 3]), x: X(raw[o + i * 3 + 1]), s: raw[o + i * 3 + 2] });
    const seen = kp.filter((k) => k.s >= MIN_KP).length;
    if (seen < 4) continue;
    // Faint ones may be coats on chairs. The tracker keeps them only if they turn out to be someone.
    people.push({ score, kp, faint: score < SURE || seen < 5, box: { y0: Y(raw[o + 51]), x0: X(raw[o + 52]), y1: Y(raw[o + 53]), x1: X(raw[o + 54]) } });
  }
  people.sort((a, b) => b.score - a.score);
  return people.filter((p, i) => (!p.faint || minScore < SURE) && !people.slice(0, i).some((q) => iou(p.box, q.box) > 0.5));
}
export const decodeFaint = (raw, crop) => decode(raw, crop, FAINT);

/**
 * Follows people between looks. Someone seen clearly once stays "real" while they turn away, and stays put for
 * a moment if a look misses them. Someone only ever seen faintly counts after several looks in a row.
 */
export class Tracker {
  constructor({ keepMs = 1500, coastMs = 350, faintLooks = 5 } = {}) { Object.assign(this, { keepMs, coastMs, faintLooks }); this.tracks = []; this.nextId = 1; }

  update(people, now, frameWidth) {
    this.tracks = this.tracks.filter((t) => now - t.seenAt < (t.real ? this.keepMs : 250));
    const pairs = [];
    for (const p of people) for (const t of this.tracks) {
      const dx = (p.box.x0 + p.box.x1 - t.box.x0 - t.box.x1) / 2, dy = (p.box.y0 + p.box.y1 - t.box.y0 - t.box.y1) / 2;
      const d = Math.hypot(dx, dy) / frameWidth;
      if (d < (p.faint ? 0.15 : 0.35)) pairs.push({ p, t, cost: d - iou(p.box, t.box) });
    }
    pairs.sort((a, b) => a.cost - b.cost);
    const usedP = new Set(), usedT = new Set();
    for (const { p, t } of pairs) {
      if (usedP.has(p) || usedT.has(t)) continue;
      usedP.add(p); usedT.add(t);
      p.id = t.id; t.box = p.box; t.seenAt = now; t.person = p; t.looks++;
      t.real ||= !p.faint || t.looks >= this.faintLooks;
    }
    for (const p of people) if (!usedP.has(p)) {
      p.id = this.nextId++;
      this.tracks.push({ id: p.id, box: p.box, seenAt: now, person: p, looks: 1, real: !p.faint });
    }
    return this.tracks.filter((t) => t.real && now - t.seenAt <= this.coastMs).map((t) => (t.seenAt === now ? t.person : { ...t.person, look: null, looks: null, coasting: true }));
  }
}
