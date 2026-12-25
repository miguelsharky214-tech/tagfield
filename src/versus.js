// A match with friends. Ammo and reloads run here so the blaster feels instant; shields and tags come from the server.
import { Match } from './match.js?v=my32m242';
import { Identifier, unpack } from './outfit.js?v=my32m242';

export const TEAMS = [{ name: 'Orange', color: '#ff7a3d' }, { name: 'Blue', color: '#5cb3ff' }];

export class VersusMatch extends Match {
  constructor({ room, weapon }) {
    super({ seconds: 0, weapon });
    this.room = room; this.versus = true; this.live = false; this.outUntil = 0; this.endsAt = 0;
    this.me = { shield: 100, tags: 0, team: 0 }; this.foe = { shield: 100, tags: 0, outMs: 0, name: 'Player' }; this.players = []; this.scores = [0, 0];
    this.eyes = new Identifier(); this.seenAs = new Map(); // player id -> the tracked person last shot at as that player
    this.looks = Object.entries(room.looks).map(([id, l]) => [+id, unpack(l)]);
  }
  get out() { return performance.now() < this.outUntil; }
  apply(state) {
    this.live = state.phase === 'live'; this.teams = state.mode === 'teams';
    if (state.me) this.me = state.me;
    if (state.foe) this.foe = state.foe;
    const now = performance.now();
    for (const p of [...state.players, state.foe]) if (p) p.backAt = p.outMs ? now + p.outMs : 0;
    this.players = state.players; this.scores = state.scores;
    this.outUntil = this.live && state.me?.outMs ? performance.now() + state.me.outMs : 0;
    this.endsAt = state.endsIn ? performance.now() + state.endsIn : 0;
    const looks = new Map(this.looks);
    this.others = this.players.filter((p) => p.id !== this.me.id && looks.has(p.id)).map((p) => ({ id: p.id, look: looks.get(p.id) }));
  }
  /** Called with everyone the detector sees, about 20 times a second. */
  observe(people, now) { if (this.teams) this.eyes.observe(people, this.others, now); }
  /** Which player is this tracked person? In a duel, it can only be the other one. */
  whoIs(trackId) {
    if (!this.teams) return this.foe;
    const m = this.eyes.who(trackId);
    return m && (this.players.find((p) => p.id === m.id) ?? null);
  }
  isFoe(trackId) { const p = this.whoIs(trackId); return !!p && (!this.teams || p.team !== this.me.team); }
  label(trackId) { const p = this.teams && this.whoIs(trackId); return p ? { text: p.name, color: TEAMS[p.team].color } : null; }
  shieldOf(trackId) { return this.whoIs(trackId)?.shield ?? 100; }
  isOut(trackId) { return performance.now() < (this.whoIs(trackId)?.backAt ?? 0); }
  /** Everyone on the other side, whether or not the camera can see or recognise them. */
  get enemies() { return this.players.filter((p) => p.id !== this.me.id && (!this.teams || p.team !== this.me.team)); }

  fire(target) {
    if (!this.live || this.out || !super.fire(target)) return false;
    const p = target && this.whoIs(target.id), foe = p && this.isFoe(target.id);
    if (foe) this.seenAs.set(p.id, target.id);
    this.room.send('fire', { weapon: this.weapon, zone: foe ? target.zone : null, to: foe ? p.id : undefined });
    return true;
  }
  reload() { if (this.out || !super.reload()) return false; this.room.send('reload', { weapon: this.weapon }); return true; }
  throwIt(kind, body) {
    if (!this.live || this.out || !super.throwIt(kind, body)) return false;
    this.room.send('throw', { kind }); return true;
  }
  blast(kind, tracks) {
    const to = new Set();
    for (const id of tracks) if (this.isFoe(id)) { const p = this.whoIs(id); if (!to.has(p.id)) { to.add(p.id); this.seenAs.set(p.id, id); } }
    this.room.send('blast', { kind, to: [...to] });
  }
  hitTarget() {} // the server decides
  confirmed({ id, name, zone, damage, shield, tagged }) {
    const p = this.teams ? this.players.find((q) => q.id === id) : this.foe, track = this.seenAs.get(id);
    if (p) p.shield = shield;
    if (zone !== 'blast') this.stats.hits++;
    this.emit('hit', { id: track, zone, damage, shield });
    if (tagged) { if (zone === 'head') this.stats.headTags++; this.emit('tagged', { id: track, zone, name }); }
  }
}
