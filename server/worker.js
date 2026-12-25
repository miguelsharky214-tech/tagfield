// Cloudflare Worker: one Durable Object per room code. It relays nothing it hasn't checked, and never sees video.
import { DurableObject } from 'cloudflare:workers';
import { RoomGame } from './room.js';
import { cleanName, believable, boards, stale, dayOf } from './scores.js';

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
    if (url.pathname === '/scores' || url.pathname === '/scores/start' || url.pathname === '/scores/finish') {
      const board = env.SCORES.get(env.SCORES.idFromName('invasion')), who = request.headers.get('CF-Connecting-IP') || '';
      let out;
      if (url.pathname === '/scores' && request.method === 'GET') out = await board.read(url.searchParams.get('pid') || '');
      else if (request.method === 'POST' && +(request.headers.get('Content-Length') || 0) < 1000) {
        let body; try { const text = await request.text(); if (text.length < 1000) body = JSON.parse(text); } catch {}
        out = body && typeof body === 'object' ? await board[url.pathname === '/scores/start' ? 'start' : 'finish'](body, who) : { error: 'bad' };
      } else out = { error: 'bad' };
      return Response.json(out, { headers: { ...cors, 'Cache-Control': 'no-store' } });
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

/** One object holds the Drone Invasion leaderboard. It stores a nickname, a random id and scores, nothing else. */
export class Scores extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.calls = new Map(); // calls per address, in memory only
    this.sql.exec('CREATE TABLE IF NOT EXISTS scores (pid TEXT, day INTEGER, name TEXT, score INTEGER, easy INTEGER, at INTEGER, PRIMARY KEY (pid, day))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, pid TEXT, name TEXT, easy INTEGER, at INTEGER)');
  }
  #rows() { return this.sql.exec('SELECT * FROM scores').toArray(); }
  #busy(who) {
    const now = Date.now(), c = this.calls.get(who);
    if (!c || now > c.until) { if (this.calls.size > 5000) this.calls.clear(); this.calls.set(who, { n: 1, until: now + 60_000 }); return false; }
    return ++c.n > 60; // a whole shop may share one address
  }
  read(pid) { return boards(this.#rows(), Date.now(), pid); }
  start(body, who) {
    if (this.#busy(who)) return { error: 'busy' };
    if (!/^[\w-]{16,64}$/.test(body.pid)) return { error: 'bad' };
    const name = cleanName(body.name); if (!name) return { error: 'name' };
    const run = crypto.randomUUID(), now = Date.now();
    this.sql.exec('DELETE FROM runs WHERE at < ?', now - 3_600_000);
    this.sql.exec('INSERT INTO runs VALUES (?, ?, ?, ?, ?)', run, body.pid, name, body.easy ? 1 : 0, now);
    return { run, name };
  }
  finish(body, who) {
    if (this.#busy(who)) return { error: 'busy' };
    const run = typeof body.run === 'string' && this.sql.exec('SELECT * FROM runs WHERE id = ?', body.run).toArray()[0], now = Date.now();
    if (!run) return { error: 'bad' };
    this.sql.exec('DELETE FROM runs WHERE id = ?', run.id); // each run counts once
    if (!believable({ score: body.score, wave: body.wave, won: body.won, ms: body.ms, easy: !!run.easy }, now - run.at)) return { error: 'bad' };
    this.sql.exec('INSERT INTO scores VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (pid, day) DO UPDATE SET name = excluded.name, score = excluded.score, easy = excluded.easy, at = excluded.at WHERE excluded.score > score', run.pid, dayOf(now), run.name, body.score, run.easy, now);
    const rows = this.#rows(); for (const r of stale(rows, now)) this.sql.exec('DELETE FROM scores WHERE pid = ? AND day = ?', r.pid, r.day);
    return boards(rows, now, run.pid);
  }
}
