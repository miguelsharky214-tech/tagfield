// Finds people in the camera image. Everything runs on the phone; no frame is uploaded.
import { decode, decodeFaint, Tracker } from './tracks.js?v=my32xoma';
import { createModel, SIZE } from './model.js?v=my32xoma';

import { outline, shift } from './pan.js?v=my32xoma';
import { looksOf, PLAIN } from './outfit.js?v=my32xoma';

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, s: Math.min(a.s, b.s) });
/** Is this person standing the right way up, with shoulders clearly above hips? */
export function isUpright({ kp }) {
  const sh = mid(kp[5], kp[6]), hip = mid(kp[11], kp[12]);
  return sh.s >= 0.3 && hip.s >= 0.3 && hip.y - sh.y > Math.abs(hip.x - sh.x) * 1.5;
}

const LOAD_TIMEOUT = 60_000, LOOK_TIMEOUT = 4000;

export class Detector {
  constructor() {
    this.people = []; this.wide = false; this.at = -Infinity; this.ms = 0; this.running = false;
    this.tracker = new Tracker();
    this.wantLooks = false; this.onPeople = () => {}; this.wantPan = () => false; this.onPan = () => {}; this.last = null; // clothes are only read when a match or a scan needs them
    this.canProbe = false; this.onSideways = () => {}; this.settle(false);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }
  /** Stop (or restart) checking whether the camera picture is turned. */
  settle(done = true) { this.settled = done; this.upright = 0; this.missed = 0; this.probe = { by: 90, wins: 0 }; }
  /**
   * People stand up. If nobody upright shows for a while, peek at the picture turned another way, and if
   * someone is standing there several looks running, the camera is sideways. Ends once anyone is seen upright.
   */
  async #checkTurn(video, size, rotate, found) {
    if (!this.canProbe || this.settled) return;
    if (found.some(isUpright)) { this.missed = 0; if (++this.upright >= 4) this.settle(); return; }
    this.upright = 0;
    if (++this.missed < 6 || (this.missed % 3 && !this.probe.wins)) return;
    const p = this.probe, seen = decode(await this.run(this.#grab(video, size, rotate + p.by)), { x: 0, y: 0, size: 1 });
    if (seen.some((q) => q.score >= 0.35 && isUpright(q))) {
      if (++p.wins >= 3) { this.settle(); this.people = []; this.onSideways(p.by); }
    } else this.probe = { by: p.by === 90 ? -90 : p.by === -90 ? 180 : 90, wins: 0 };
  }
  #grab(video, size, rotate) {
    // The crop is centred, so it is the same square of the raw frame whichever way up the picture is.
    const g = this.ctx, half = SIZE / 2;
    g.setTransform(1, 0, 0, 1, half, half); g.rotate((rotate * Math.PI) / 180);
    g.drawImage(video, (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size, -half, -half, SIZE, SIZE);
    return g.getImageData(0, 0, SIZE, SIZE).data;
  }
  async load(onProgress = () => {}) {
    try { this.run = await this.#startWorker(onProgress); } catch (e) {
      console.warn('Detector worker unavailable, using the main thread:', e.message);
      this.run = await createModel(onProgress);
    }
  }
  #startWorker(onProgress) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./detector.worker.js?v=my32xoma', import.meta.url), { type: 'module' });
      let waiting = null, id = 0;
      const fail = (message) => { clearTimeout(timer); worker.terminate(); reject(new Error(message)); };
      const timer = setTimeout(() => fail('took too long to load'), LOAD_TIMEOUT);
      const run = (pixels) => new Promise((ok, no) => {
        const t = setTimeout(() => { waiting = null; no(new Error('look timed out')); }, LOOK_TIMEOUT);
        waiting = { id: ++id, ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } };
        worker.postMessage({ id, pixels: pixels.buffer }, [pixels.buffer]);
      });
      worker.onmessage = ({ data }) => {
        if (data.progress !== undefined) onProgress(data.progress);
        else if (data.ready) { clearTimeout(timer); resolve(run); }
        else if (data.id && data.id !== waiting?.id) return; // an answer to a look we gave up on
        else if (data.raw) { waiting.ok(data.raw); waiting = null; }
        else if (data.error) { if (waiting) { waiting.no(new Error(data.error)); waiting = null; } else fail(data.error); }
      };
      worker.onerror = (e) => { e.preventDefault(); fail(e.message || 'worker did not start'); };
      worker.postMessage({ load: true });
    });
  }
  /**
   * Looks only at the square around the crosshair, so people far away stay big enough to detect.
   * `narrow` is that square as magnified by the sight, `wide` is the unzoomed one. Zoomed in on someone
   * close, the narrow square is all jacket and no body, so with nobody under the crosshair it tries the other.
   */
  async detect(video, { narrow, wide, w: vw, h: vh, rotate }) {
    if (!video.videoWidth) return;
    const zoomed = narrow < wide * 0.8, usedWide = zoomed && this.wide;
    const size = Math.min(usedWide ? wide : narrow, vw, vh);
    const crop = { x: (vw - size) / 2, y: (vh - size) / 2, size };
    const t0 = performance.now();
    const px = this.#grab(video, size, rotate), keep = this.wantLooks && px.slice(); // the original is handed to the worker
    if (this.wantPan()) {
      const now = outline(px, SIZE), was = this.last;
      if (was && was.size === size && was.rotate === rotate) { const s = shift(was.now, now); this.onPan(s.x * size, s.y * size); }
      this.last = { now, size, rotate };
    } else this.last = null;
    const found = decodeFaint(await this.run(px), crop);
    if (keep) for (const p of found) { p.looks = looksOf(keep, SIZE, p.kp.map((k) => ({ x: ((k.x - crop.x) / size) * SIZE, y: ((k.y - crop.y) / size) * SIZE, s: k.s }))); p.look = p.looks?.[PLAIN]; }
    if (!zoomed) await this.#checkTurn(video, size, rotate, found);
    const onCrosshair = found.some(({ box: b }) => b.x0 < vw / 2 && b.x1 > vw / 2 && b.y0 < vh / 2 && b.y1 > vh / 2);
    this.ms = performance.now() - t0;
    if (zoomed && !onCrosshair) {
      this.wide = !usedWide;
      if (!usedWide) return; // keep the last result until the wide look has had its turn
    }
    this.people = this.tracker.update(found, t0, vw); this.at = t0;
    this.onPeople(this.people, t0, size);
  }
  start(video, sides) {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      if (!this.running) return;
      try { if (!document.hidden) await this.detect(video, sides()); } catch (e) { console.error('detect', e); }
      setTimeout(loop, Math.max(8, 45 - this.ms)); // about 20 looks a second at most, to save battery
    };
    loop();
  }
  stop() { this.running = false; this.people = []; this.wantLooks = false; this.onPeople = () => {}; }
  /** Results older than this no longer match what the player sees. */
  fresh(maxAge = 500) { return performance.now() - this.at < Math.max(maxAge, this.ms * 2.5) ? this.people : []; }
}
