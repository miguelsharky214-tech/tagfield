// Rules and score. No camera, no drawing, no sound, so it can move to a server for multiplayer.
import { step } from './toss.js?v=my32xoma';
export const WEAPONS = {
  carbine: { name: 'CR-9 Carbine', kind: 'Automatic', damage: 20, mag: 35, rpm: 600, auto: true, reloadMs: 1700, zoom: 1.7, sight: 'dot' },
  marksman: { name: 'LR-4 Marksman', kind: 'Single shot', damage: 70, mag: 6, rpm: 55, auto: false, reloadMs: 2400, zoom: 3.5, sight: 'scope' },
};
export const ZONE = { head: 1.7, body: 1, limb: 0.65 };
export const RESPAWN_MS = 3000;
// Thrown gear: how many per match, and what happens when it goes off, FUSE_MS after the throw.
export const GEAR = { grenade: { count: 2, damage: 70 }, flash: { count: 2, ms: 3000 } }, FUSE_MS = 1500, THROW_GAP_MS = 700;
const SCANS = 3;

export class Match extends EventTarget {
  constructor({ seconds = 60, weapon = 'carbine' } = {}) {
    super();
    this.length = seconds ? seconds * 1000 : Infinity;
    this.weapon = weapon;
    this.ammo = Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.mag]));
    this.gear = Object.fromEntries(Object.entries(GEAR).map(([k, g]) => [k, g.count]));
    this.thrown = []; this.nextThrowAt = 0;
    this.scans = SCANS; this.targets = new Map();
    this.elapsed = 0; this.over = false; this.reloadUntil = 0; this.nextShotAt = 0;
    this.stats = { shots: 0, hits: 0, tags: 0, headTags: 0, streak: 0, bestStreak: 0, score: 0 };
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get spec() { return WEAPONS[this.weapon]; }
  get timeLeft() { return Math.max(0, this.length - this.elapsed); }
  isReloading() { return this.elapsed < this.reloadUntil; }

  tick(dt) {
    if (this.over) return;
    this.elapsed += dt;
    if (this.reloadUntil && this.elapsed >= this.reloadUntil) {
      this.reloadUntil = 0; this.ammo[this.weapon] = this.spec.mag; this.emit('reloaded');
    }
    for (const b of this.thrown) if (b.body) for (const hard of step(b.body, dt / 1000, this.solids())) this.emit('knock', { b, hard });
    const due = this.thrown.filter((b) => this.elapsed >= b.boomAt);
    if (due.length) { this.thrown = this.thrown.filter((b) => !due.includes(b)); for (const b of due) this.emit('boom', b); }
    for (const [id, t] of this.targets) if (t.outUntil && this.elapsed >= t.outUntil) this.targets.delete(id);
    if (this.elapsed >= this.length) { this.over = true; this.emit('over', this.stats); }
  }
  reload() {
    if (this.over || this.isReloading() || this.ammo[this.weapon] === this.spec.mag) return false;
    this.reloadUntil = this.elapsed + this.spec.reloadMs;
    this.emit('reload', { ms: this.spec.reloadMs });
    return true;
  }
  swap() {
    if (this.over) return;
    this.weapon = this.weapon === 'carbine' ? 'marksman' : 'carbine';
    this.reloadUntil = 0; this.nextShotAt = this.elapsed + 350;
    this.emit('swap', { weapon: this.weapon });
  }
  scan() {
    if (this.over || this.scans < 1) return false;
    this.scans--; this.emit('scan'); return true;
  }
  /** `target` is {id, zone} or null. Returns false when the blaster could not fire. */
  fire(target) {
    if (this.over || this.isReloading() || this.elapsed < this.nextShotAt) return false;
    if (this.ammo[this.weapon] < 1) { this.reload(); return false; }
    this.ammo[this.weapon]--; this.stats.shots++;
    this.nextShotAt = this.elapsed + 60000 / this.spec.rpm;
    this.emit('fire');
    if (target) this.hitTarget(target);
    return true;
  }
  /** Things in the air that a thrown grenade can bump into. */
  solids() { return []; }
  /** `body` comes from toss(): where it is and how fast it goes. */
  throwIt(kind, body) {
    if (this.over || !this.gear[kind] || this.elapsed < this.nextThrowAt) return false;
    this.gear[kind]--; this.nextThrowAt = this.elapsed + THROW_GAP_MS;
    this.thrown.push({ kind, body, thrownAt: this.elapsed, boomAt: this.elapsed + FUSE_MS });
    this.emit('throw', { kind });
    return true;
  }
  /** Something went off next to these people (tracked ids). */
  blast(kind, ids) {
    for (const id of ids) {
      if (this.isOut(id)) continue;
      if (kind === 'grenade') this.hurt(id, 'blast', GEAR.grenade.damage);
      else { this.stats.score += 25; this.emit('flashed', { id }); }
    }
  }
  shieldOf(id) { return this.targets.get(id)?.shield ?? 100; }
  isOut(id) { return !!this.targets.get(id)?.outUntil; }

  hitTarget({ id, zone }) { this.hurt(id, zone, Math.round(this.spec.damage * ZONE[zone])); }
  hurt(id, zone, damage) {
    const t = this.targets.get(id) ?? { shield: 100, outUntil: 0 };
    if (t.outUntil) return;
    t.shield = Math.max(0, t.shield - damage);
    this.targets.set(id, t);
    if (zone !== 'blast') this.stats.hits++;
    this.stats.score += zone === 'head' ? 15 : 10;
    this.emit('hit', { id, zone, damage, shield: t.shield });
    if (t.shield === 0) {
      t.outUntil = this.elapsed + RESPAWN_MS;
      const s = this.stats;
      s.tags++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); s.score += 100;
      if (zone === 'head') s.headTags++;
      this.emit('tagged', { id, zone, streak: s.streak });
    }
  }
}
