// Cloudflare Worker: one Durable Object per room code. It relays nothing it hasn't checked, and never sees video.
import { DurableObject } from 'cloudflare:workers';
import { RoomGame } from './room.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
const CODE = /^[B-DF-HJ-NP-TV-XZ]{4}$/;
const OLDEST_PAGE = 4; // pages from before this can't play along; raise it when messages change
const IDLE_MS = 30 * 60_000;
const allowed = (origin, env) => (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).includes(origin);

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    if (url.pathname === '/') return new Response('Tagfield room server is running.');
    if (!allowed(origin, env)) return new Response('Origin not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };

    if (url.pathname === '/create' && request.method === 'POST') {
      for (let i = 0; i < 8; i++) {
        const code = [...crypto.getRandomValues(new Uint32Array(4))].map((n) => LETTERS[n % LETTERS.length]).join('');
        if (await env.ROOMS.get(env.ROOMS.idFromName(code)).claim()) return Response.json({ code }, { headers: cors });
      }
      return new Response('No free rooms', { status: 503, headers: cors });
    }
    const code = url.pathname.match(/^\/room\/([A-Z]{4})$/)?.[1];
    if (code && CODE.test(code) && request.headers.get('Upgrade') === 'websocket') return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    return new Response('Not found', { status: 404, headers: cors });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sockets = new Map(); this.game = null; this.timer = null;
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get('game');
      if (saved) this.game = new RoomGame(saved);
    });
  }
  async claim() {
    if (this.game) return false;
    this.game = new RoomGame(); await this.save();
    return true;
  }
  // Saved so a room survives everyone switching apps for a moment, such as to send the link.
  async save() { await this.ctx.storage.put('game', this.game.toJSON()); await this.ctx.storage.setAlarm(Date.now() + IDLE_MS); }
  async alarm() {
    if (this.sockets.size) { await this.ctx.storage.setAlarm(Date.now() + IDLE_MS); return; }
    this.game = null; await this.ctx.storage.deleteAll();
  }

  async fetch(request) {
    const url = new URL(request.url), pid = url.searchParams.get('pid') || '';
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const refuse = (why) => { ws.send(JSON.stringify({ t: 'refused', why })); ws.close(4000, why); return new Response(null, { status: 101, webSocket: client }); };
    if (!/^[\w-]{16,64}$/.test(pid)) return refuse('bad');
    if (!(+url.searchParams.get('v') >= OLDEST_PAGE)) return refuse('bad'); // its message asks for a reload
    if (!this.game) return refuse('missing');
    const problem = this.game.join(pid, url.searchParams.get('name'));
    if (problem) return refuse(problem);

    const old = this.sockets.get(pid);
    this.sockets.set(pid, ws); // before closing the old one, so its close doesn't count as leaving
    old?.close(4001, 'replaced');
    let budget = 60, refilledAt = Date.now();
    ws.addEventListener('message', (e) => {
      const now = Date.now();
      budget = Math.min(60, budget + (now - refilledAt) * 0.04); refilledAt = now;
      if (--budget < 0 || typeof e.data !== 'string' || e.data.length > 600) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m && typeof m === 'object') this.handle(pid, ws, m, now);
    });
    const gone = () => { if (this.sockets.get(pid) !== ws) return; this.sockets.delete(pid); this.game?.drop(pid, Date.now()); this.push(); };
    ws.addEventListener('close', gone); ws.addEventListener('error', gone);
    this.send(pid, { t: 'looks', looks: this.game.looks });
    this.push(); await this.save();
    return new Response(null, { status: 101, webSocket: client });
  }

  handle(pid, ws, m, now) {
    if (!this.game || this.sockets.get(pid) !== ws) return;
    if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (m.t === 'reload') { this.game.reload(pid, m.weapon, now); return; }
    if (m.t === 'fire') {
      const hit = this.game.fire(pid, m, now);
      if (hit) this.report([hit]);
      return;
    }
    if (m.t === 'throw') { this.game.throwIt(pid, m.kind, now); return; }
    if (m.t === 'blast') {
      const done = this.game.blast(pid, m, now);
      for (const f of done) if (f.flash) { this.send(f.by, { t: 'flashed', id: f.id, name: f.name }); this.send(f.to, { t: 'blind', from: f.from, ms: f.flash }); }
      this.report(done.filter((h) => !h.flash));
      return;
    }
    if (m.t === 'ready') this.game.ready(pid, m.value, now);
    else if (m.t === 'team') this.game.setTeam(pid, m.team);
    else if (m.t === 'look') { if (!this.game.setLook(m.id, m.look)) return; this.all({ t: 'looks', looks: this.game.looks }); }
    else if (m.t === 'kick') { const out = this.game.kick(pid, m.id, now), s = out && this.sockets.get(out); if (s) { this.sockets.delete(out); s.send('{"t":"refused","why":"kicked"}'); s.close(4000, 'kicked'); } }
    else if (m.t === 'leave') { this.game.leave(pid, now); this.sockets.delete(pid); ws.close(1000, 'left'); } else return;
    this.push(); this.ctx.waitUntil(this.save());
  }
  report(hits) {
    for (const { by, to, ...rest } of hits) {
      this.send(by, { t: 'hit', ...rest }); this.send(to, { t: 'ouch', ...rest });
      if (rest.tagged) this.all({ t: 'feed', from: rest.from, name: rest.name });
    }
    if (hits.some((h) => h.tagged)) { this.push(); this.ctx.waitUntil(this.save()); }
  }
  send(pid, data) { try { this.sockets.get(pid)?.send(JSON.stringify(data)); } catch {} }
  all(data) { for (const pid of this.sockets.keys()) this.send(pid, data); }
  push() {
    if (!this.game) return;
    const now = Date.now();
    this.game.tick(now);
    for (const pid of this.sockets.keys()) this.send(pid, { t: 'state', ...this.game.view(pid, now) });
    clearTimeout(this.timer);
    if (this.game.nextAt) this.timer = setTimeout(() => this.push(), Math.max(0, this.game.nextAt - now) + 5);
  }
}
