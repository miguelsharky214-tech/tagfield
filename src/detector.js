// Finds people in the camera image with MoveNet MultiPose. Runs on the phone; no frame is uploaded.
import { decode, Tracker } from './tracks.js';

const SIZE = 256;
const MODEL_BYTES = 12_598_500; // for the loading bar: compressed responses don't say how long they are

// The weights ship as base64 JSON, because some static hosts refuse to serve .bin files.
async function fetchModel(onProgress) {
  const get = async (name) => {
    const r = await fetch(new URL(`../model/${name}`, import.meta.url));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r;
  };
  const [topology, weights] = await Promise.all([get('movenet-multipose.json').then((r) => r.json()), get('movenet-multipose.weights.json')]);
  const parts = []; let got = 0;
  for (const reader = weights.body.getReader(); ;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length; onProgress(Math.min(1, got / MODEL_BYTES));
  }
  const text = JSON.parse(await new Blob(parts).text())[0];
  const chars = atob(text), bytes = new Uint8Array(chars.length);
  for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
  return {
    format: topology.format, signature: topology.signature, modelTopology: topology.modelTopology,
    weightSpecs: topology.weightsManifest.flatMap((m) => m.weights), weightData: bytes.buffer,
  };
}

export class Detector {
  constructor() {
    this.people = []; this.wide = false; this.at = -Infinity; this.ms = 0; this.running = false;
    this.tracker = new Tracker();
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }
  async load(onProgress = () => {}) {
    const { tf, loadGraphModel } = await import('../vendor/tf.min.js');
    this.tf = tf;
    if (!(await tf.setBackend('webgl').catch(() => false))) await tf.setBackend('cpu');
    await tf.ready();
    const artifacts = await fetchModel((f) => onProgress(f * 0.9));
    this.model = await loadGraphModel({ load: async () => artifacts });
    await this.#infer(); // compile shaders now, not on the first shot
    onProgress(1);
  }
  async #infer() {
    const { tf } = this;
    const input = tf.tidy(() => tf.expandDims(tf.cast(tf.browser.fromPixels(this.canvas), 'int32'), 0));
    const out = this.model.execute(input);
    try { return await out.data(); } finally { input.dispose(); out.dispose(); }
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
    const g = this.ctx, k = SIZE / size;
    g.setTransform(1, 0, 0, 1, SIZE / 2, SIZE / 2);
    g.rotate((rotate * Math.PI) / 180); g.scale(k, k);
    g.drawImage(video, -video.videoWidth / 2, -video.videoHeight / 2);
    const raw = await this.#infer();
    const found = decode(raw, crop);
    const onCrosshair = found.some(({ box: b }) => b.x0 < vw / 2 && b.x1 > vw / 2 && b.y0 < vh / 2 && b.y1 > vh / 2);
    this.ms = performance.now() - t0;
    if (zoomed && !onCrosshair) {
      this.wide = !usedWide;
      if (!usedWide) return; // keep the last result until the wide look has had its turn
    }
    this.people = this.tracker.update(found, t0, vw); this.at = t0;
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
  stop() { this.running = false; this.people = []; }
  /** Results older than this no longer match what the player sees. */
  fresh(maxAge = 500) { return performance.now() - this.at < Math.max(maxAge, this.ms * 2.5) ? this.people : []; }
}
