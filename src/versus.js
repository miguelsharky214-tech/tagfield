// A match against one friend. Ammo and reloads run here so the blaster feels instant; shields and tags come from the server.
import { Match } from './match.js?v=my1fyt1m';

export class VersusMatch extends Match {
  constructor({ room, weapon }) {
    super({ seconds: 0, weapon });
    this.room = room; this.versus = true; this.live = false; this.outUntil = 0; this.aimedId = null;
    this.me = { shield: 100, tags: 0 }; this.foe = { shield: 100, tags: 0, outMs: 0, name: 'Player' };
  }
  get out() { return performance.now() < this.outUntil; }
  apply(state) {
    const was = this.out;
    this.live = state.phase === 'live';
    if (state.me) this.me = state.me;
    if (state.foe) this.foe = state.foe;
    this.outUntil = state.phase === 'live' && state.me?.outMs ? performance.now() + state.me.outMs : 0;
    if (was && !this.out) this.emit('back');
  }
  fire(target) {
    if (!this.live || this.out || !super.fire(target)) return false;
    this.aimedId = target?.id ?? this.aimedId;
    this.room.send('fire', { weapon: this.weapon, zone: target?.zone ?? null });
    return true;
  }
  reload() { if (this.out || !super.reload()) return false; this.room.send('reload', { weapon: this.weapon }); return true; }
  // With two players, the person on camera can only be the other one.
  shieldOf() { return this.foe.shield; }
  isOut() { return this.foe.outMs > 0; }
  hitTarget() {} // the server decides
  confirmed({ zone, damage, shield, tagged }) {
    this.foe.shield = shield; this.stats.hits++;
    this.emit('hit', { id: this.aimedId, zone, damage, shield });
    if (tagged) { if (zone === 'head') this.stats.headTags++; this.emit('tagged', { id: this.aimedId, zone }); }
  }
}
