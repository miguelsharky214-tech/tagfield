// Pure geometry: did a shot at point (px, py) land on a detected person, and where?
// All coordinates are camera-image pixels. Keypoints follow the COCO order MoveNet uses.
export const KP = {
  nose: 0, eyeL: 1, eyeR: 2, earL: 3, earR: 4, shL: 5, shR: 6, elL: 7, elR: 8,
  wrL: 9, wrR: 10, hipL: 11, hipR: 12, knL: 13, knR: 14, anL: 15, anR: 16,
};
export const LIMBS = [
  [KP.shL, KP.elL], [KP.elL, KP.wrL], [KP.shR, KP.elR], [KP.elR, KP.wrR],
  [KP.hipL, KP.knL], [KP.knL, KP.anL], [KP.hipR, KP.knR], [KP.knR, KP.anR],
];
export const TORSO = [KP.shL, KP.shR, KP.hipR, KP.hipL];
export const MIN_KP = 0.25;

const seen = (k) => k && k.s >= MIN_KP;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function segmentDistance(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len)) : 0;
  return dist(px, py, a.x + t * dx, a.y + t * dy);
}

function insidePolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > py) !== (b.y > py) && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// A body-size ruler that still works when the person is side-on or partly hidden.
export function bodyScale(p) {
  const k = p.kp, lengths = [];
  if (seen(k[KP.shL]) && seen(k[KP.shR])) lengths.push(dist(k[5].x, k[5].y, k[6].x, k[6].y));
  for (const [s, h] of [[KP.shL, KP.hipL], [KP.shR, KP.hipR]]) {
    if (seen(k[s]) && seen(k[h])) lengths.push(dist(k[s].x, k[s].y, k[h].x, k[h].y) * 0.72);
  }
  return lengths.length ? Math.max(...lengths) : (p.box.y1 - p.box.y0) * 0.24;
}

export function headCircle(p) {
  const face = p.kp.slice(0, 5).filter(seen);
  if (!face.length) { // seen from behind: the head sits above the middle of the shoulders
    const l = p.kp[KP.shL], r = p.kp[KP.shR], s = bodyScale(p);
    return seen(l) && seen(r) ? { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 - s * 0.75, r: s * 0.36 } : null;
  }
  const x = face.reduce((n, k) => n + k.x, 0) / face.length;
  const y = face.reduce((n, k) => n + k.y, 0) / face.length;
  const faceSpan = Math.max(...face.map((k) => dist(k.x, k.y, x, y)));
  return { x, y, r: Math.max(bodyScale(p) * 0.36, faceSpan * 1.45) };
}

/** @returns {'head'|'body'|'limb'|null} */
export function zoneAt(p, px, py) {
  const scale = bodyScale(p), pad = scale * 0.16;
  const head = headCircle(p);
  if (head && dist(px, py, head.x, head.y) <= head.r) return 'head';

  const torso = TORSO.map((i) => p.kp[i]);
  if (torso.every(seen)) {
    if (insidePolygon(px, py, torso)) return 'body';
    for (let i = 0; i < 4; i++) if (segmentDistance(px, py, torso[i], torso[(i + 1) % 4]) <= pad) return 'body';
  } else if (seen(torso[0]) && seen(torso[1])) {
    // Hips out of frame (close range): extend the torso straight down from the shoulders.
    const x0 = Math.min(torso[0].x, torso[1].x) - pad, x1 = Math.max(torso[0].x, torso[1].x) + pad;
    const y0 = Math.min(torso[0].y, torso[1].y) - pad;
    if (px >= x0 && px <= x1 && py >= y0 && py <= y0 + scale * 1.6) return 'body';
  }
  // Side-on or turned away, some joints are guesses. Fall back on the outline of the whole person.
  if (!torso.every(seen)) {
    const { x0, x1, y0, y1 } = p.box, u = (px - x0) / (x1 - x0), v = (py - y0) / (y1 - y0);
    if (u > 0.22 && u < 0.78 && v > 0.17 && v < 0.6) return 'body';
  }
  for (const [a, b] of LIMBS) {
    if (seen(p.kp[a]) && seen(p.kp[b]) && segmentDistance(px, py, p.kp[a], p.kp[b]) <= scale * 0.2) return 'limb';
  }
  // Dark or crossed legs are often missed. If a knee is unseen, count the lower middle of the body box.
  if (!seen(p.kp[KP.knL]) || !seen(p.kp[KP.knR])) {
    const { x0, x1, y0, y1 } = p.box, hips = [p.kp[KP.hipL], p.kp[KP.hipR]].filter(seen);
    const top = hips.length ? Math.min(...hips.map((k) => k.y)) : y0 + (y1 - y0) * 0.5, inset = (x1 - x0) * 0.2;
    if (px > x0 + inset && px < x1 - inset && py > top && py < y1) return 'limb';
  }
  return null;
}

/** Is this person close enough to something going off at (x, y)? Their height on screen is the ruler, so it works at any distance. */
export function inBlast(p, x, y) {
  const tall = bodyScale(p) * 4.2, cx = (p.box.x0 + p.box.x1) / 2; // about head to toe, even when the legs are out of view
  return Math.abs(x - cx) < tall * 0.85 && y > p.box.y0 - tall * 0.4 && y < p.box.y0 + tall * 1.5;
}

// Nearest person wins when several overlap: the biggest body is the closest one.
export function pickTarget(people, px, py) {
  let best = null;
  for (const p of people) {
    const zone = zoneAt(p, px, py);
    if (zone && (!best || bodyScale(p) > bodyScale(best.person))) best = { person: p, zone };
  }
  return best;
}
