// Every sound is synthesised, so there are no audio files to load or license.
let ac, out, noise, at = null; // `at` is set while sounds are drawn again for a clip
export function unlock() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createDynamicsCompressor(); out.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ac.resume();
}
const clock = () => at ?? ac.currentTime;
function tone(type, f0, f1, dur, vol, when = 0) {
  if (!ac) return;
  const t = clock() + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur);
}
function burst(freq, q, dur, vol, when = 0, type = 'bandpass') {
  if (!ac) return;
  const t = clock() + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur);
}
const sounds = {
  fire(weapon) {
    if (weapon === 'marksman') {
      burst(900, 0.5, 0.45, 0.7, 0, 'lowpass'); tone('sawtooth', 1500, 60, 0.32, 0.35); tone('sine', 130, 38, 0.4, 0.7);
      burst(3200, 3, 0.05, 0.3, 0.38); burst(2200, 3, 0.06, 0.35, 0.52);
    } else { burst(1700, 0.7, 0.09, 0.4); tone('sawtooth', 1100, 160, 0.09, 0.2); tone('sine', 170, 55, 0.1, 0.45); }
  },
  empty() { burst(3500, 4, 0.03, 0.3); },
  hit(zone) { tone('square', zone === 'head' ? 2300 : 1500, zone === 'head' ? 2100 : 1350, 0.05, 0.16); if (zone === 'head') tone('square', 2900, 2700, 0.08, 0.14, 0.05); },
  tagged() { [660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.16, 0.35, i * 0.07)); },
  reload() { burst(1800, 4, 0.05, 0.4); burst(1200, 3, 0.08, 0.5, 0.65); burst(2600, 4, 0.05, 0.45, 1.25); },
  swap() { burst(1500, 2, 0.08, 0.3); burst(2400, 4, 0.04, 0.3, 0.14); },
  scan() { tone('sine', 520, 1560, 0.5, 0.3); tone('sine', 1560, 1560, 0.35, 0.12, 0.45); },
  tick() { tone('square', 980, 980, 0.05, 0.12); },
  go() { tone('square', 1480, 1480, 0.25, 0.16); },
  throwIt() { burst(700, 0.8, 0.22, 0.35); tone('sine', 300, 700, 0.2, 0.1); },
  clink() { tone('triangle', 2100, 1700, 0.06, 0.18); tone('triangle', 2600, 2200, 0.05, 0.12, 0.09); },
  grenade() { burst(260, 0.4, 0.7, 0.9, 0, 'lowpass'); tone('sine', 120, 34, 0.6, 0.8); tone('sawtooth', 900, 60, 0.4, 0.22); burst(3000, 1, 0.25, 0.2, 0.03); },
  flash() { burst(2600, 0.5, 0.16, 0.7); tone('sine', 190, 60, 0.18, 0.5); },
  // Quiet on purpose: it plays into headphones too.
  ringing(s) { tone('sine', 3100, 3000, s, 0.05); burst(300, 0.6, s * 0.6, 0.12, 0, 'lowpass'); },
  ouch() { tone('sawtooth', 320, 90, 0.16, 0.4); burst(600, 1, 0.1, 0.4); },
  out() { tone('sawtooth', 420, 50, 0.7, 0.5); tone('square', 210, 40, 0.7, 0.25); },
  zap() { tone('square', 700, 240, 0.18, 0.12); tone('sine', 420, 900, 0.12, 0.12); },
  pop() { tone('sine', 900, 1900, 0.07, 0.25); burst(3200, 1, 0.05, 0.2); },
  clank() { tone('triangle', 1250, 1100, 0.06, 0.2); burst(4200, 5, 0.04, 0.2); },
  smash() { burst(900, 0.6, 0.28, 0.6, 0, 'lowpass'); tone('sawtooth', 700, 70, 0.26, 0.25); [0.1, 0.17, 0.27].forEach((w) => tone('triangle', 1500 + w * 3000, 1200, 0.05, 0.12, w)); },
  struck() { tone('sawtooth', 260, 70, 0.22, 0.45); burst(500, 0.8, 0.16, 0.45, 0, 'lowpass'); },
  wave() { [523, 659, 784].forEach((f, i) => tone('square', f, f, 0.12, 0.1, i * 0.1)); },
  boss() { [0, 0.34, 0.68].forEach((w) => { tone('sawtooth', 150, 98, 0.28, 0.35, w); tone('square', 300, 196, 0.28, 0.1, w); }); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, i === 5 ? 0.5 : 0.14, 0.35, i * 0.13)); },
  over() { [880, 660, 440].forEach((f, i) => tone('triangle', f, f, 0.25, 0.35, i * 0.16)); },
};
let heard = null;
export const listen = (f) => { heard = f; }; // told about every sound, for highlight clips
export const sfx = Object.fromEntries(Object.entries(sounds).map(([name, play]) => [name, (arg) => { heard?.(name, arg); play(arg); }]));

/** Plays [{t, name, arg}] into an AudioBuffer. The sounds are made in code, so a clip needs no microphone. */
export async function redraw(events, seconds) {
  if (!noise) return null;
  const off = new OfflineAudioContext(2, Math.ceil(seconds * 48000), 48000), live = [ac, out];
  try {
    ac = off; out = off.createDynamicsCompressor(); out.connect(off.destination);
    for (const e of events) { at = Math.max(0, e.t); sounds[e.name]?.(e.arg); }
  } finally { [ac, out] = live; at = null; }
  return off.startRendering();
}
export const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
