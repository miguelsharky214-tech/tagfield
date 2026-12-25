// The rules of a match with friends: a duel for two, or two teams for three to ten. No network and no clock of
// its own: every call is told the time, so it can be tested without a server. The server's word is final;
// phones only report what they aimed at.
import { WEAPONS, ZONE, RESPAWN_MS, GEAR, FUSE_MS, THROW_GAP_MS } from '../src/match.js';

export const GOAL = 5, MAX_PLAYERS = 10, TEAM_MAX = 5, MATCH_MS = 5 * 60_000, COUNTDOWN_MS = 5000, LOOK_SIZE = 48;
export const HOLD_MS = 45_000; // how long the lobby waits for a phone that went to sleep or lost signal
const PROTECT_MS = 1000;  // after coming back, so nobody is tagged before they can move
const EARLY_MS = 300;     // how much network jitter to forgive on reloads and fire rate

const freshAmmo = () => Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.mag]));
export const cleanName = (n) => String(n ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12) || 'Player';
const isLook = (l) => Array.isArray(l) && l.length === LOOK_SIZE && l.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);

export class RoomGame {
  constructor(saved) {
    this.phase = 'lobby'; this.mode = 'duel'; this.players = []; this.winner = null; this.liveAt = 0; this.endsAt = 0; this.nextId = 1; this.left = [0, 0];
    if (saved) {
      Object.assign(this, saved);
      this.players = saved.players.map((p) => ({ ...this.#body(), outs: 0, look: null, ...p, connected: false }));
      for (const p of this.players) { p.id ??= this.nextId++; p.team ??= this.#smallerTeam(); }
    }
  }
  toJSON() {
    const { phase, mode, winner, liveAt, endsAt, nextId, left } = this;
    return { phase, mode, winner, liveAt, endsAt, nextId, left, players: this.players.map(({ pid, id, name, team, tags, outs, ready, look }) => ({ pid, id, name, team, tags, outs, ready, look })) };
  }
  #body() { return { shield: 100, outUntil: 0, safeUntil: 0, ammo: freshAmmo(), nextShotAt: 0, reload: null, gear: { grenade: GEAR.grenade.count, flash: GEAR.flash.count }, thrown: [], nextThrowAt: 0 }; }
  #get(pid) { return this.players.find((p) => p.pid === pid); }
  #size(team) { return this.players.filter((p) => p.team === team).length; }
  #smallerTeam() { return this.#size(1) < this.#size(0) ? 1 : 0; }
  get here() { return this.players.filter((p) => p.connected); }
  get waiting() { return this.phase === 'lobby' || this.phase === 'over'; }
  get host() { return (this.here[0] ?? this.players[0])?.pid ?? null; }

  join(pid, name) {
    const known = this.#get(pid);
    if (known) { known.connected = true; known.goneAt = 0; known.name = cleanName(name); return null; }
    if (!this.waiting) return 'playing';
    if (this.players.length >= MAX_PLAYERS) {
      const gone = this.players.find((p) => !p.connected); // someone who left without saying so gives up the place
      if (!gone) return 'full';
      this.players = this.players.filter((p) => p !== gone);
    }
    this.players.push({ pid, id: this.nextId++, name: cleanName(name), team: this.#smallerTeam(), tags: 0, outs: 0, look: null, ready: false, connected: true, ...this.#body() });
    return null;
  }
  drop(pid, now = 0) { const p = this.#get(pid); if (p) { p.connected = false; p.goneAt = now; } }
  leave(pid, now = 0) {
    const gone = this.#get(pid); if (!gone) return;
    if (!this.waiting) this.left[gone.team] += gone.tags; // tags still count for the team
    this.players = this.players.filter((p) => p !== gone);
    // A duel ends when one leaves, and so does a team match once a team is empty.
    if (this.players.length < 2 || (!this.waiting && (this.mode === 'duel' || !this.#size(0) || !this.#size(1)))) {
      this.phase = 'lobby'; this.winner = null;
      for (const p of this.players) p.ready = false;
    }
    this.#maybeStart(now);
  }
  kick(pid, id, now) { const p = this.players.find((q) => q.id === id); if (this.waiting && p && pid === this.host && p.pid !== pid) { this.leave(p.pid, now); return p.pid; } return null; }
  setTeam(pid, team) { const p = this.#get(pid); if (p && this.waiting && (team === 0 || team === 1) && p.team !== team && this.#size(team) < TEAM_MAX) p.team = team; }
  /** Anyone can scan anyone: `look` sums up the clothes, so phones can tell who is who. */
  setLook(id, look) { const p = this.players.find((q) => q.id === id); if (!p || !this.waiting || !isLook(look)) return false; p.look = look; return true; }
  get looks() { return Object.fromEntries(this.players.filter((p) => p.look).map((p) => [p.id, p.look])); }

  /** What the lobby is still waiting for, or null when everything is set. */
  get need() {
    const h = this.here;
    if (this.players.some((p) => !p.connected && p.goneAt)) return 'offline';
    if (h.length < 2) return 'players';
    if (h.length > 2) {
      if (!h.some((p) => p.team === 0) || !h.some((p) => p.team === 1)) return 'teams';
      if (h.some((p) => !p.look)) return 'scan';
    }
    return h.every((p) => p.ready) ? null : 'ready';
  }
  ready(pid, value, now) { const p = this.#get(pid); if (p && this.waiting) { p.ready = !!value; this.#maybeStart(now); } }
  #maybeStart(now) {
    if (!this.waiting || this.need) return;
    this.players = this.here; this.mode = this.players.length > 2 ? 'teams' : 'duel';
    for (const q of this.players) Object.assign(q, this.#body(), { tags: 0, outs: 0, ready: false });
    this.left = [0, 0]; this.phase = 'countdown'; this.winner = null; this.liveAt = now + COUNTDOWN_MS; this.endsAt = this.mode === 'teams' ? this.liveAt + MATCH_MS : 0;
  }
  score(team) { return this.players.reduce((n, p) => n + (p.team === team ? p.tags : 0), 0) + this.left[team]; }
  #finish(winner) { this.phase = 'over'; this.winner = winner; for (const p of this.players) { p.outUntil = 0; p.ready = false; } }
  /** Moves time forward. Returns true when something the phones should know about changed. */
  tick(now) {
    let changed = false;
    if (this.waiting) {
      for (const p of this.players) if (!p.connected && p.goneAt && now >= p.goneAt + HOLD_MS) { p.goneAt = 0; p.ready = false; changed = true; }
      if (changed) this.#maybeStart(now);
    }
    if (this.phase === 'countdown' && now >= this.liveAt) { this.phase = 'live'; changed = true; }
    if (this.phase === 'live' && this.endsAt && now >= this.endsAt) {
      const a = this.score(0), b = this.score(1);
      this.#finish(a === b ? 'draw' : a > b ? 0 : 1); changed = true;
    }
    for (const p of this.players) if (p.outUntil && now >= p.outUntil) {
      p.safeUntil = p.outUntil + PROTECT_MS; p.outUntil = 0; p.shield = 100; changed = true;
    }
    return changed;
  }
  /** When tick() next has something to do, or null. */
  get nextAt() {
    const t = this.players.map((p) => p.outUntil).filter(Boolean);
    if (this.waiting) for (const p of this.players) if (!p.connected && p.goneAt) t.push(p.goneAt + HOLD_MS);
    if (this.phase === 'countdown') t.push(this.liveAt);
    if (this.phase === 'live' && this.endsAt) t.push(this.endsAt);
    return t.length ? Math.min(...t) : null;
  }
  reload(pid, weapon, now) {
    const p = this.#get(pid), w = Object.hasOwn(WEAPONS, weapon) && WEAPONS[weapon];
    if (p && w) p.reload = { weapon, doneAt: now + w.reloadMs - EARLY_MS };
  }
  /** A shot. `zone` is what the shooter's crosshair was on, or null, and `to` who it was on. Returns a hit, or null. */
  fire(pid, { weapon, zone, to }, now) {
    this.tick(now);
    const me = this.#get(pid), w = Object.hasOwn(WEAPONS, weapon) && WEAPONS[weapon];
    if (this.phase !== 'live' || !me || !w || me.outUntil) return null;
    if (me.reload) {
      if (me.reload.weapon === weapon) { if (now < me.reload.doneAt) return null; me.ammo[weapon] = w.mag; }
      me.reload = null; // firing the other blaster cancels a reload
    }
    if (me.ammo[weapon] < 1 || now < me.nextShotAt - EARLY_MS) return null;
    me.nextShotAt = Math.max(now, me.nextShotAt) + 60000 / w.rpm;
    me.ammo[weapon]--;
    const foe = this.mode === 'duel' ? this.players.find((p) => p !== me) : this.players.find((p) => p.id === to && p.team !== me.team);
    if (!foe || !Object.hasOwn(ZONE, zone ?? '') || foe.outUntil || now < foe.safeUntil) return null;

    return this.#hurt(me, foe, zone, Math.round(w.damage * ZONE[zone]), now);
  }
  throwIt(pid, kind, now) {
    const me = this.#get(pid);
    this.tick(now);
    if (this.phase !== 'live' || !me || me.outUntil || !Object.hasOwn(GEAR, kind) || !me.gear[kind] || now < me.nextThrowAt - EARLY_MS) return false;
    me.gear[kind]--; me.nextThrowAt = now + THROW_GAP_MS; me.thrown.push({ kind, at: now + FUSE_MS });
    return true;
  }
  /** Something thrown earlier went off near the players `to`. Being tagged out meanwhile doesn't stop it. Returns what it did to whom. */
  blast(pid, { kind, to }, now) {
    this.tick(now);
    const me = this.#get(pid);
    if (this.phase !== 'live' || !me || !Array.isArray(to)) return [];
    me.thrown = me.thrown.filter((b) => now < b.at + 2500);
    const i = me.thrown.findIndex((b) => b.kind === kind && now >= b.at - EARLY_MS);
    if (i < 0) return [];
    me.thrown.splice(i, 1);
    const near = this.players.filter((p) => p !== me && to.includes(p.id) && (this.mode === 'duel' || p.team !== me.team) && !p.outUntil && now >= p.safeUntil).slice(0, TEAM_MAX);
    if (kind === 'flash') return near.map((p) => ({ by: pid, to: p.pid, id: p.id, from: me.name, name: p.name, flash: GEAR.flash.ms }));
    return near.map((p) => this.#hurt(me, p, 'blast', GEAR.grenade.damage, now));
  }
  #hurt(me, foe, zone, damage, now) {
    foe.shield = Math.max(0, foe.shield - damage);
    const hit = { by: me.pid, to: foe.pid, id: foe.id, from: me.name, name: foe.name, zone, damage, shield: foe.shield, tagged: foe.shield === 0 };
    if (hit.tagged) {
      foe.outUntil = now + RESPAWN_MS; foe.outs++; me.tags++;
      if (this.mode === 'duel' && me.tags >= GOAL) this.#finish(me.pid);
    }
    return hit;
  }
  /** What one phone is allowed to see. Player tokens never leave the server. */
  view(pid, now) {
    const show = (p) => p && { id: p.id, name: p.name, team: p.team, shield: p.shield, outMs: p.outUntil ? Math.max(0, p.outUntil - now) : 0, tags: p.tags, outs: p.outs, ready: p.ready, connected: p.connected, scanned: !!p.look };
    const me = this.#get(pid), duel = this.phase === 'lobby' || this.phase === 'over' ? this.players.length <= 2 : this.mode === 'duel';
    return {
      phase: this.phase, mode: this.mode, goal: GOAL, max: MAX_PLAYERS, need: this.need, host: pid === this.host,
      startsIn: this.phase === 'countdown' ? Math.max(0, this.liveAt - now) : 0, endsIn: this.phase === 'live' && this.endsAt ? Math.max(0, this.endsAt - now) : 0,
      me: show(me) ?? null, foe: (duel && show(this.players.find((p) => p.pid !== pid))) || null, players: this.players.map(show), scores: [this.score(0), this.score(1)],
      won: this.winner === null || this.winner === 'draw' ? null : this.mode === 'duel' ? this.winner === pid : this.winner === me?.team,
    };
  }
}
