// Works out how far the picture moved between two looks, so a grenade stays on its spot while the phone turns.
const N = 128, REACH = 40; // bins across the picture, and the largest move looked for

/** Brightness changes along x and along y of a square RGBA image. */
export function outline(px, size) {
  const step = size / N, cols = new Float32Array(N), rows = new Float32Array(N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (Math.floor(j * step) * size + Math.floor(i * step)) * 4, l = px[k] * 0.3 + px[k + 1] * 0.6 + px[k + 2] * 0.1;
    cols[i] += l / N; rows[j] += l / N;
  }
  const slope = (a) => a.map((v, i) => (i && i < N - 1 ? a[i + 1] - a[i - 1] : 0));
  return { x: slope(cols), y: slope(rows) };
}
function slide(a, b) {
  const cost = []; let still = 0;
  for (const v of a) still += v * v;
  if (still / N < 0.02) return 0; // a blank wall: nothing to go by
  for (let s = -REACH; s <= REACH; s++) {
    let sum = 0, n = 0;
    for (let i = Math.max(1, 1 - s); i < Math.min(N - 1, N - 1 - s); i++) { const d = a[i] - b[i + s]; sum += d * d; n++; }
    cost.push(sum / n);
  }
  let k = 0; for (let i = 1; i < cost.length; i++) if (cost[i] < cost[k]) k = i;
  const typical = [...cost].sort((p, q) => p - q)[cost.length >> 1];
  if (cost[k] > typical * 0.7 || k === 0 || k === cost.length - 1) return 0; // no clear answer: better to stay put
  const [l, m, r] = [cost[k - 1], cost[k], cost[k + 1]];
  return k - REACH + (l - r) / (2 * (l - 2 * m + r) || 1);
}
/** Movement from `a` to `b` as a share of the picture's width. */
export const shift = (a, b) => ({ x: slide(a.x, b.x) / N, y: slide(a.y, b.y) / N });

/** Watches the camera picture on its own, without the person detector. */
export class Eye {
  constructor(size = 192) { this.size = size; this.last = null; this.at = 0; }
  reset() { this.last = null; }
  /** How far the picture moved since the last look, in camera pixels, or null when there is nothing to compare yet. */
  look(video, { w, h, rotate }, now) {
    if (now - this.at < 30 || !video.videoWidth || video.readyState < 2) return null;
    this.at = now; const S = this.size, side = Math.min(w, h), k = S / side;
    if (!this.c) { this.c = document.createElement('canvas'); this.c.width = this.c.height = S; this.g = this.c.getContext('2d', { willReadFrequently: true }); }
    const g = this.g; g.setTransform(1, 0, 0, 1, S / 2, S / 2); g.rotate((rotate * Math.PI) / 180); g.scale(k, k); g.drawImage(video, -video.videoWidth / 2, -video.videoHeight / 2);
    const seen = outline(g.getImageData(0, 0, S, S).data, S), was = this.last; this.last = { seen, rotate, side };
    if (!was || was.rotate !== rotate || was.side !== side) return null;
    const m = shift(was.seen, seen); return { x: m.x * side, y: m.y * side };
  }
}
