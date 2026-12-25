// Keeps the seconds around each tag and joins them into one short video, all on the phone.
// Frames are compressed as they happen and only the last few seconds are kept, so memory stays small
// and nothing has to be compressed twice.
import { redraw } from './audio.js?v=my32m242';

const BEFORE = 3, AFTER = 1.4, MAX_SECONDS = 45, WIDTH = 1280, FPS = 30, BITRATE = 5_000_000;
const CODECS = ['avc1.640020', 'avc1.4d0020', 'avc1.42001f'];

export class Recorder {
  static #codec = null;
  /** The codec this phone can record with, or null. */
  static async support(height = 592) {
    if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null;
    for (const codec of CODECS) {
      const config = { codec, width: WIDTH, height, bitrate: BITRATE, framerate: FPS, latencyMode: 'realtime' };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return (Recorder.#codec = codec); } catch {}
    }
    return null;
  }

  constructor(aspect) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = WIDTH; this.canvas.height = Math.max(320, Math.min(960, Math.round(WIDTH / aspect / 16) * 16));
    this.g = this.canvas.getContext('2d', { alpha: false });
    this.recent = []; this.kept = []; this.moments = []; this.sounds = [];
    this.t0 = performance.now(); this.lastFrame = -1; this.lastKey = -9; this.gap = 1 / FPS; this.slow = 0; this.config = null; this.failed = false;
    this.encoder = new VideoEncoder({ output: (c, meta) => this.#packet(c, meta), error: (e) => { console.warn('Recording stopped:', e.message); this.failed = true; } });
    this.encoder.configure({ codec: Recorder.#codec, width: WIDTH, height: this.canvas.height, bitrate: BITRATE, framerate: FPS, latencyMode: 'realtime', avc: { format: 'avc' } });
  }
  get now() { return (performance.now() - this.t0) / 1000; }
  get seconds() { return this.moments.reduce((n, m) => n + m.to - m.from, 0); }

  #packet(chunk, meta) {
    if (meta?.decoderConfig) this.config ??= meta.decoderConfig;
    const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    const p = { t: chunk.timestamp / 1e6, key: chunk.type === 'key', data };
    this.recent.push(p);
    if (this.moments.some((m) => p.t >= m.from && p.t <= m.to)) this.kept.push(p);
    // Drop what is too old to be the start of a highlight, always from a full picture on.
    const old = p.t - BEFORE - 1.2; let cut = 0;
    for (let i = 0; i < this.recent.length && this.recent[i].t <= old; i++) if (this.recent[i].key) cut = i;
    if (cut) this.recent.splice(0, cut);
  }

  /** Call at the end of a drawn frame. `paint(g, w, h)` copies the screen into the clip. */
  frame(paint, dt) {
    if (this.failed || this.closed) return;
    const t = this.now;
    // If the game itself is struggling, record fewer frames. Playing comes first.
    this.slow = Math.max(0, Math.min(3, this.slow + (dt > 0.045 ? dt : -dt * 0.5)));
    this.gap = this.slow > 1.5 ? 1 / 15 : 1 / FPS;
    if (t - this.lastFrame < this.gap * 0.85 || this.encoder.encodeQueueSize > 2) return;
    this.lastFrame = t;
    paint(this.g, this.canvas.width, this.canvas.height);
    const key = t - this.lastKey >= 1; if (key) this.lastKey = t;
    const f = new VideoFrame(this.canvas, { timestamp: Math.round(t * 1e6) });
    try { this.encoder.encode(f, { keyFrame: key }); } catch (e) { this.failed = true; } finally { f.close(); }
  }
  sound(name, arg, where) { this.sounds.push({ t: this.now, name, arg, where }); }

  /** Something worth keeping just happened. */
  mark() {
    if (this.failed) return;
    const t = this.now, last = this.moments.at(-1), start = this.recent.find((p, i) => p.key && !this.recent.slice(i + 1).some((q) => q.key && q.t <= t - BEFORE));
    if (!start) return;
    if (last && start.t <= last.to + 0.3) { last.to = t + AFTER; this.#keep(last); }
    else { const m = { from: start.t, to: t + AFTER }; this.moments.push(m); this.#keep(m); }
    while (this.seconds > MAX_SECONDS && this.moments.length > 1) { const m = this.moments.shift(); this.kept = this.kept.filter((p) => p.t > m.to); }
  }
  #keep(m) { const have = new Set(this.kept); for (const p of this.recent) if (p.t >= m.from && p.t <= m.to && !have.has(p)) this.kept.push(p); this.kept.sort((a, b) => a.t - b.t); }

  cancel() { this.closed = true; try { this.encoder.close(); } catch {} this.recent = this.kept = []; }

  /** Finishes and returns {file, seconds, tags}, or null when nothing was tagged. */
  async finish() {
    this.closed = true;
    try { await this.encoder.flush(); this.encoder.close(); } catch {}
    this.recent = [];
    const parts = this.moments.map((m) => this.kept.filter((p) => p.t >= m.from && p.t <= m.to)).filter((p) => p.length > 1 && p[0].key);
    if (!parts.length || !this.config) return null;
    const M = await import('../vendor/clip/clip.js');
    const packets = [], events = []; let at = 0;
    for (const part of parts) {
      const start = part[0].t;
      part.forEach((p, i) => { const next = part[i + 1]?.t ?? p.t + 1 / FPS; packets.push(new M.EncodedPacket(p.data, p.key ? 'key' : 'delta', at + p.t - start, next - p.t)); });
      const length = part.at(-1).t - start + 1 / FPS;
      for (const e of this.sounds) if (e.t >= start && e.t < start + length) events.push({ ...e, t: at + e.t - start });
      at += length;
    }
    const audio = await redraw(events, at).catch(() => null), sound = audio && (await canAac());
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const video = new M.EncodedVideoPacketSource('avc'), track = sound && new M.AudioBufferSource({ codec: 'aac', bitrate: 128_000 });
    output.addVideoTrack(video, { frameRate: undefined }); if (track) output.addAudioTrack(track);
    await output.start();
    await Promise.all([
      (async () => { for (let i = 0; i < packets.length; i++) await video.add(packets[i], i ? undefined : { decoderConfig: this.config }); video.close(); })(),
      track && (async () => { await track.add(audio); track.close(); })(),
    ]);
    await output.finalize();
    this.kept = [];
    return { file: new File([output.target.buffer], 'tagfield-highlights.mp4', { type: 'video/mp4' }), seconds: at, tags: parts.length, sound: !!track };
  }
}

// iPhones before iOS 26 and some browsers can't make AAC sound themselves; then a small encoder is fetched.
let aac = null;
function canAac() {
  return (aac ??= (async () => {
    const config = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 };
    try { if ('AudioEncoder' in window && (await AudioEncoder.isConfigSupported(config)).supported) return true; } catch {}
    try { (await import('../vendor/clip/aac.js')).registerAacEncoder(); return true; } catch (e) { console.warn('No sound in clips:', e.message); aac = null; return false; }
  })());
}
