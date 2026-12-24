// The rules of a two-player match. No network and no clock of its own: every call is told the time,
// so it can be tested without a server. The server's word is final; phones only report what they aimed at.
import { WEAPONS, ZONE, RESPAWN_MS } from '../src/match.js';

export const GOAL = 5, MAX_PLAYERS = 2, COUNTDOWN_MS = 5000;
const PROTECT_MS = 1000;  // after coming back, so nobody is tagged before they can move
const EARLY_MS = 300;     // how much network jitter to forgive on reloads and fire rate

const freshAmmo = () => Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.mag]));
export const cleanName = (n) => String(n ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12) || 'Player';

export class RoomGame {
  constructor(saved) {
    this.phase = 'lobby'; this.players = []; this.winner = null; this.liveAt = 0;
    if (saved) {
      Object.assign(this, saved);
      this.players = saved.players.map((p) => ({ ...this.#body(), ...p, connected: false }));
    }
  }
  toJSON() {
    return { phase: this.phase, winner: this.winner, liveAt: this.liveAt, players: this.players.map(({ pid, name, tags, ready }) => ({ pid, name, tags, ready })) };
  }
  #body() { return { shield: 100, outUntil: 0, safeUntil: 0, ammo: freshAmmo(), nextShotAt: 0, reload: null }; }
  #get(pid) { return this.players.find((p) => p.pid === pid); }
  #other(pid) { return this.players.find((p) => p.pid !== pid); }

  join(pid, name) {
    const known = this.#get(pid);
    if (known) { known.connected = true; known.name = cleanName(name); return null; }
    if (this.players.length >= MAX_PLAYERS) return 'full';
    this.players.push({ pid, name: cleanName(name), tags: 0, ready: false, connected: true, ...this.#body() });
    return null;
  }
  drop(pid) { const p = this.#get(pid); if (p) { p.connected = false; if (this.phase === 'lobby' || this.phase === 'over') p.ready = false; } }
  leave(pid) {
    if (!this.#get(pid)) return;
    this.players = this.players.filter((p) => p.pid !== pid);
    this.phase = 'lobby'; this.winner = null;
    for (const p of this.players) p.ready = false;
  }
  ready(pid, value, now) {
    const p = this.#get(pid);
    if (!p || (this.phase !== 'lobby' && this.phase !== 'over')) return;
    p.ready = !!value;
    if (this.players.length === MAX_PLAYERS && this.players.every((q) => q.ready && q.connected)) {
      for (const q of this.players) Object.assign(q, this.#body(), { tags: 0, ready: false });
      this.phase = 'countdown'; this.winner = null; this.liveAt = now + COUNTDOWN_MS;
    }
  }
  /** Moves time forward. Returns true when something the phones should know about changed. */
  tick(now) {
    let changed = false;
    if (this.phase === 'countdown' && now >= this.liveAt) { this.phase = 'live'; changed = true; }
    for (const p of this.players) if (p.outUntil && now >= p.outUntil) {
      p.safeUntil = p.outUntil + PROTECT_MS; p.outUntil = 0; p.shield = 100; changed = true;
    }
    return changed;
  }
  /** When tick() next has something to do, or null. */
  get nextAt() {
    const t = this.players.map((p) => p.outUntil).filter(Boolean);
    if (this.phase === 'countdown') t.push(this.liveAt);
    return t.length ? Math.min(...t) : null;
  }
  reload(pid, weapon, now) {
    const p = this.#get(pid), w = Object.hasOwn(WEAPONS, weapon) && WEAPONS[weapon];
    if (p && w) p.reload = { weapon, doneAt: now + w.reloadMs - EARLY_MS };
  }
  /** A shot. `zone` is what the shooter's crosshair was on, or null. Returns a hit, or null. */
  fire(pid, { weapon, zone }, now) {
    this.tick(now);
    const me = this.#get(pid), foe = this.#other(pid), w = Object.hasOwn(WEAPONS, weapon) && WEAPONS[weapon];
    if (this.phase !== 'live' || !me || !foe || !w || me.outUntil) return null;
    if (me.reload) {
      if (me.reload.weapon === weapon) { if (now < me.reload.doneAt) return null; me.ammo[weapon] = w.mag; }
      me.reload = null; // firing the other blaster cancels a reload
    }
    if (me.ammo[weapon] < 1 || now < me.nextShotAt - EARLY_MS) return null;
    me.nextShotAt = Math.max(now, me.nextShotAt) + 60000 / w.rpm;
    me.ammo[weapon]--;
    if (!Object.hasOwn(ZONE, zone ?? '') || foe.outUntil || now < foe.safeUntil) return null;

    const damage = Math.round(w.damage * ZONE[zone]);
    foe.shield = Math.max(0, foe.shield - damage);
    const hit = { by: pid, to: foe.pid, zone, damage, shield: foe.shield, tagged: foe.shield === 0 };
    if (hit.tagged) {
      foe.outUntil = now + RESPAWN_MS; me.tags++;
      if (me.tags >= GOAL) { this.phase = 'over'; this.winner = pid; for (const p of this.players) { p.outUntil = 0; p.ready = false; } }
    }
    return hit;
  }
  /** What one phone is allowed to see. Player tokens never leave the server. */
  view(pid, now) {
    const show = (p) => p && { name: p.name, shield: p.shield, outMs: p.outUntil ? Math.max(0, p.outUntil - now) : 0, tags: p.tags, ready: p.ready, connected: p.connected };
    return {
      phase: this.phase, goal: GOAL, startsIn: this.phase === 'countdown' ? Math.max(0, this.liveAt - now) : 0,
      me: show(this.#get(pid)) ?? null, foe: show(this.#other(pid)) ?? null,
      won: this.winner ? this.winner === pid : null,
    };
  }
}
