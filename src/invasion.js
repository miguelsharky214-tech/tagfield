// Drone Invasion: the rules of the single-player game. Drones live on a sphere around the player, as a direction
// (yaw to the right, pitch up, in radians) and a distance, because a web page can tell which way a phone points but
// not where it is. No drawing and no sensors here, so whole games can be played in the tests.
import { REACH } from './toss.js?v=my32xoma';
import { Match, WEAPONS, GEAR } from './match.js?v=my32xoma';

const SNIPER = { ...WEAPONS.marksman, damage: 160, rpm: 100, reloadMs: 1700 };
const RAD = Math.PI / 180;
export const WAVES = 5, NORMAL_BONUS = 1.5, TIME_LIMIT = 260_000;
export const KINDS = {
  scout: { hp: 60, size: 0.55, hold: 8, speed: 7, points: 100, every: 5.2, sway: 0.1, pace: 0.9 },
  zig: { hp: 40, size: 0.42, hold: 7, speed: 10, points: 150, every: 6, sway: 0.34, pace: 2.1 },
  tank: { hp: 100, size: 0.68, hold: 8.5, speed: 5.5, points: 250, every: 5.4, sway: 0.08, pace: 0.7, shield: true },
  boss: { hp: 1500, size: 1.75, hold: 11, speed: 5, points: 1500, every: 2.8, sway: 0.24, pace: 0.45 },
};
// kind, direction in degrees (0 is straight ahead at the start), seconds after the wave begins
const PLAN = [
  [['scout', -10, 0.4], ['scout', 12, 2.4], ['scout', -28, 7], ['scout', 30, 9], ['scout', 0, 14]],
  [['scout', 40, 0.4], ['scout', -42, 2.5], ['scout', 78, 7], ['scout', -80, 9], ['scout', 10, 14], ['scout', 120, 16], ['scout', 160, 20]],
  [['zig', -20, 0.4], ['zig', 24, 2.5], ['scout', 90, 7], ['zig', -95, 9], ['zig', 100, 13], ['scout', 0, 16], ['zig', -150, 20], ['zig', 45, 22]],
  [['tank', 0, 0.4], ['scout', 50, 4], ['tank', -70, 8], ['zig', 130, 12], ['tank', 65, 16], ['scout', -20, 20], ['tank', -160, 23]],
  [['boss', 0, 0.4], ['zig', 60, 13], ['zig', -60, 15], ['zig', 120, 28], ['zig', -120, 30]],
];
const WAVE_LIMIT = 40_000, BREAK_MS = 2600;

export const dirOf = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class Invasion extends Match {
  constructor({ weapon, easy = false, seed = 1, practice = false }) {
    super({ seconds: 0, weapon });
    Object.assign(this, { invasion: true, easy, rnd: rng(seed), drones: [], balls: [], wave: 0, nextId: 1, shield: 100, breakUntil: 900, waveAt: 0, pending: [], won: false, killed: 0, lastKillAt: -9e9, combo: 0, landed: 0 });
    this.aimDir = [0, 0, -1];
    this.practice = practice; this.lesson = 0; this.lessonAt = 0; if (practice) this.breakUntil = 0;
  }
  solids() { return this.drones.map((d) => ({ p: dirOf(d.yaw, d.pitch).map((v) => v * d.dist), r: KINDS[d.kind].size * 0.9 })); }

  /* A short lesson before the first wave: turn, shoot, throw. Nothing shoots back and nothing scores. */
  teach(dir) {
    if (!this.practice || this.over) return;
    const now = this.elapsed, since = now - this.lessonAt, next = (n) => { this.lesson = n; this.lessonAt = now; this.emit('lesson', { step: n }); };
    if (this.lesson === 0) { if (now > 500) { this.#dummy(55, 9); next(1); } } else if (this.lesson === 1) {
      const d = this.drones[0]; if (!d || angle(dir, dirOf(d.yaw, d.pitch)) < 0.3) next(2);
    } else if (this.lesson === 2) { if (!this.drones.length && since > 300) { const yaw = Math.atan2(dir[0], -dir[2]) / RAD; for (const k of [-9, 9]) this.#dummy(yaw + k, 7, true); next(3); } } else if (this.lesson === 3) {
      if (this.gear.grenade < GEAR.grenade.count && !this.thrown.length && since > 1500) next(4); else if (since > 20_000) next(4);
    } else if (this.lesson === 4 && since > 1300) this.begin();
  }
  #dummy(deg, dist, exact) { const yaw = deg * (this.front && !exact ? 0.38 : 1) * RAD; this.drones.push({ id: this.nextId++, kind: 'scout', dummy: true, home: yaw, yaw, pitch: 0.06, base: 0.06, dist: dist + 6, hold: dist, hp: 60, max: 60, up: false, stun: 0, t: 0, shootAt: Infinity, charge: 0, bump: 0 }); }
  /** The real game, from a clean start. */
  begin() {
    if (!this.practice) return;
    this.practice = false; this.drones = []; this.balls = []; this.thrown = []; this.elapsed = 0; this.reloadUntil = this.nextShotAt = this.nextThrowAt = 0; this.killed = 0; this.breakUntil = 900;
    for (const k in this.ammo) this.ammo[k] = WEAPONS[k].mag; for (const k in GEAR) this.gear[k] = GEAR[k].count;
    for (const k in this.stats) this.stats[k] = 0;
    this.emit('begin');
  }
  // Against small, quick drones the marksman needs more punch than it does against people.
  get spec() { return this.weapon === 'marksman' ? SNIPER : WEAPONS.carbine; }
  /** Set while the player is lying or leaning back and can't turn right round: drones then come only from the front. */
  front = false;
  gather() { for (const d of this.drones) d.home *= 0.38; }
  get pace() { return this.easy ? 0.68 : 1; }
  /** Boss cores: three glowing spots that turn slowly around it. */
  cores(d) { return [0, 1, 2].map((i) => { const a = d.t * 0.55 + (i * 2 * Math.PI) / 3, r = 1.28 / d.dist; return { i, yaw: d.yaw + (Math.cos(a) * r) / Math.cos(d.pitch), pitch: d.pitch + Math.sin(a) * r, alive: d.cores[i] > 0 }; }); }

  tick(dt) {
    if (this.over) return;
    super.tick(dt);
    const s = dt / 1000, now = this.elapsed;
    if (now > TIME_LIMIT) { this.#end(false); return; }
    if (this.breakUntil && now >= this.breakUntil) this.#startWave();
    if (this.practice) for (const d of this.drones) this.#fly(d, s, now);
    if (this.wave) {
      while (this.pending.length && now - this.waveAt >= this.pending[0][2] * 1000) this.#spawn(...this.pending.shift());
      for (const d of this.drones) this.#fly(d, s, now);
      for (const b of this.balls) {
        b.dist -= (this.easy ? 3 : 4.4) * s;
        if (b.dist < 0.5) { b.gone = true; this.#ouch(b); if (this.over) return; }
      }
      this.balls = this.balls.filter((b) => !b.gone);
      const clear = !this.drones.length && !this.pending.length, late = this.wave < WAVES && now - this.waveAt > WAVE_LIMIT && !this.pending.length;
      if (!this.breakUntil && (clear || late)) {
        if (this.wave === WAVES) { this.#end(true); return; }
        this.breakUntil = now + BREAK_MS;
        if (clear) { this.shield = Math.min(100, this.shield + 30); this.#score(200 * this.wave); this.emit('cleared', { wave: this.wave }); }
      }
    }
  }
  #startWave() {
    this.wave++; this.breakUntil = 0; this.waveAt = this.elapsed;
    this.pending = PLAN[this.wave - 1].map((p) => [...p]);
    for (const k in GEAR) this.gear[k] = GEAR[k].count;
    this.emit('wave', { wave: this.wave, boss: this.wave === WAVES });
  }
  #spawn(kind, deg) {
    const k = KINDS[kind], yaw = deg * (this.front ? 0.38 : 1) * RAD + (this.rnd() - 0.5) * 0.12, hp = Math.round(k.hp * (this.easy ? 0.75 : 1));
    const d = { id: this.nextId++, kind, home: yaw, yaw, pitch: (4 + this.rnd() * 12) * RAD, base: (kind === 'boss' ? 3 : -2 + this.rnd() * 12) * RAD, dist: 26, hp, max: hp, up: !!k.shield, stun: 0, t: this.rnd() * 6, shootAt: 0, charge: 0, bump: 0 };
    if (kind === 'boss') d.cores = [hp / 3, hp / 3, hp / 3];
    d.shootAt = this.elapsed + (2.4 + this.rnd() * 2) * 1000 / this.pace;
    this.drones.push(d); this.emit('arrive', d);
  }
  #fly(d, s, now) {
    const k = KINDS[d.kind];
    d.bump = Math.max(0, d.bump - s * 5);
    if (now < d.stun) { d.pitch += (d.base - 0.12 - d.pitch) * Math.min(1, s * 2); d.charge = 0; d.shootAt = Math.max(d.shootAt, d.stun + 900); return; }
    d.t += s * this.pace;
    d.dist += Math.max(-k.speed * s * this.pace, (d.hold ?? k.hold) - d.dist);
    d.yaw = d.home + Math.sin(d.t * k.pace) * k.sway + Math.sin(d.t * k.pace * 2.3) * k.sway * 0.3;
    d.pitch += (d.base + Math.sin(d.t * 1.7) * 0.045 + (d.kind === 'zig' ? Math.sin(d.t * 3.4) * 0.09 : 0) - d.pitch) * Math.min(1, s * 4);
    d.charge = Math.max(0, 1 - (d.shootAt - now) / 700);
    if (now >= d.shootAt && d.dist < k.hold + 3) {
      const shots = d.kind === 'boss' ? 2 : 1;
      for (let i = 0; i < shots; i++) this.balls.push({ id: -this.nextId++, yaw: d.yaw + (shots > 1 ? (i - 0.5) * 0.24 : 0), pitch: d.pitch, dist: d.dist - k.size });
      this.emit('zap', d); d.charge = 0;
      d.shootAt = now + (k.every + this.rnd() * 1.8) * 1000 / this.pace;
    }
  }
  #ouch(b) {
    this.shield = Math.max(0, this.shield - (this.easy ? 6 : 10)); this.stats.streak = 0;
    this.emit('struck', { yaw: b.yaw });
    if (this.shield === 0) this.#end(false);
  }
  #score(n) { this.stats.score += Math.round(n * (this.easy ? 1 : NORMAL_BONUS)); }
  #end(won) {
    if (this.over) return;
    this.over = true; this.won = won;
    const s = this.stats, accuracy = s.shots ? s.hits / s.shots : 0;
    if (won) { this.#score(accuracy * 1000); this.#score(this.shield * 10); }
    this.emit('ended', { won });
  }

  /** What a direction points at: the nearest drone, core or ball within reach. A little help is built in. */
  aim(dir) {
    const help = (this.easy ? 1.65 : 1.2) * (this.weapon === 'marksman' ? 1.25 : 1); let best = null;
    const test = (yaw, pitch, dist, size, hit) => { const a = angle(dir, dirOf(yaw, pitch)); if (a < (size * help) / dist + 0.004 && (!best || dist - (hit.zone === 'head' ? 3 : 0) < best.d)) best = { d: dist - (hit.zone === 'head' ? 3 : 0), hit }; };
    for (const b of this.balls) test(b.yaw, b.pitch, b.dist, 0.34, { id: b.id, zone: 'body', ball: true });
    for (const d of this.drones) {
      if (d.kind === 'boss') for (const c of this.cores(d)) if (c.alive) test(c.yaw, c.pitch, d.dist, 0.42, { id: d.id, zone: 'head', core: c.i });
      test(d.yaw, d.pitch, d.dist, KINDS[d.kind].size, { id: d.id, zone: 'body' });
    }
    return best?.hit ?? null;
  }
  shieldOf(id) { const d = this.drones.find((q) => q.id === id); return d ? (d.hp / d.max) * 100 : 100; }
  isOut() { return false; }

  hitTarget({ id, zone, core }) {
    const ball = this.balls.find((b) => b.id === id);
    this.stats.hits++;
    if (ball) { ball.gone = true; this.#score(25); this.emit('pop', ball); return; }
    const d = this.drones.find((q) => q.id === id);
    if (d) this.#harm(d, this.spec.damage, core);
  }
  #harm(d, amount, core, blast) {
    let n = amount, note = '';
    if (d.kind === 'boss') {
      if (blast) { core = d.cores.findIndex((c) => c > 0); } else if (core === undefined) { n = 0; note = 'armour'; }
      if (n) { n = Math.min(n, d.cores[core]); d.cores[core] -= n; if (d.cores[core] <= 0) { d.cores[core] = 0; this.#score(300); this.emit('core', { d, core }); } }
    } else if (d.up && !blast) { n = Math.round(n * 0.15); note = 'shield'; } else if (d.up) d.up = false;
    d.hp = Math.max(0, d.hp - n); d.bump = 1;
    this.emit('dhit', { d, damage: Math.round(n), note, core });
    if (d.hp > 0.5) return;
    this.drones = this.drones.filter((q) => q !== d); this.killed++;
    const s = this.stats; s.tags++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak);
    this.#score(KINDS[d.kind].points + Math.min(10, s.streak - 1) * 10);
    this.emit('kill', { d, streak: s.streak });
    if (d.kind === 'boss') { for (const o of [...this.drones]) this.#harm(o, 999, undefined, true); this.pending = []; this.balls = []; }
  }
  /** A grenade or flashbang went off: `at` is a spot in metres, or a direction when `spread` (radians) is given. */
  burst(kind, at, spread) {
    const near = (o, size) => {
      const d = dirOf(o.yaw, o.pitch); if (spread) return angle(at, d) < spread + size / o.dist;
      return Math.hypot(d[0] * o.dist - at[0], d[1] * o.dist - at[1], d[2] * o.dist - at[2]) < REACH[kind] + size;
    };
    for (const b of this.balls) if (near(b, 0.3)) { b.gone = true; this.emit('pop', b); }
    for (const d of [...this.drones]) {
      if (!near(d, KINDS[d.kind].size)) continue;
      if (kind === 'grenade') this.#harm(d, GEAR.grenade.damage, undefined, true);
      else { d.stun = this.elapsed + (d.kind === 'boss' ? 1800 : 3500); if (d.up) { d.up = false; } this.#score(25); this.emit('stunned', { d }); }
    }
  }
}
