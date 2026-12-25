import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomGame, COUNTDOWN_MS, GOAL, MATCH_MS, MAX_PLAYERS, HOLD_MS } from '../server/room.js';

function live() {
  const g = new RoomGame(); g.join('a', 'Ana'); g.join('b', 'Ben');
  g.ready('a', true, 0); assert.equal(g.phase, 'lobby'); g.ready('b', true, 0);
  assert.equal(g.phase, 'countdown'); g.tick(COUNTDOWN_MS); assert.equal(g.phase, 'live');
  return g;
}
const body = { weapon: 'carbine', zone: 'body' };
const tag = (g, who, t) => { let h; for (let i = 0; i < 5; i++) h = g.fire(who, body, t + i * 100); return h; };

test('nobody new joins a running match, but a returning player can', () => {
  const g = live(); assert.equal(g.join('c', 'Cy'), 'playing'); g.drop('a'); assert.equal(g.join('a', 'Ana'), null);
});
test('five body hits tag out for three seconds, and the tagged player cannot fire', () => {
  const g = live(); assert.ok(tag(g, 'a', 6000).tagged);
  assert.equal(g.fire('b', body, 6500), null);
  assert.equal(g.view('b', 6400).me.outMs, 3000);
  g.tick(9400); assert.equal(g.view('b', 9400).me.shield, 100);
  assert.equal(g.fire('a', body, 9500), null, 'protected just after coming back');
  assert.ok(g.fire('b', body, 9500), 'but can fire back');
});
test('first to five wins, then a rematch starts clean', () => {
  const g = live(); let t = 6000;
  for (let i = 0; i < GOAL; i++, t += 5000) { g.reload('a', 'carbine', t - 2500); tag(g, 'a', t); }
  assert.equal(g.phase, 'over'); assert.equal(g.view('a', t).won, true); assert.equal(g.view('b', t).won, false);
  g.ready('a', true, t); g.ready('b', true, t); assert.equal(g.phase, 'countdown'); assert.equal(g.view('a', t).me.tags, 0);
});
test('phones cannot cheat on fire rate, ammo or made-up values', () => {
  const g = live(); let hits = 0;
  for (let i = 0; i < 50; i++) if (g.fire('a', { weapon: 'marksman', zone: 'limb' }, 6000)) hits++;
  assert.equal(hits, 1);
  const h = live(); for (let i = 0; i < 35; i++) h.fire('a', { weapon: 'carbine', zone: null }, 6000 + i * 100);
  assert.equal(h.fire('a', body, 12000), null, 'empty'); h.reload('a', 'carbine', 12000);
  assert.equal(h.fire('a', body, 12500), null, 'still reloading'); assert.ok(h.fire('a', body, 13800));
  for (const m of [{ weapon: 'constructor', zone: 'body' }, { weapon: 'carbine', zone: 'toString' }, {}]) assert.equal(h.fire('a', m, 20000), null);
});
test('nobody can shoot before the start', () => {
  const g = new RoomGame(); g.join('a'); g.join('b'); g.ready('a', 1, 0); g.ready('b', 1, 0); assert.equal(g.fire('a', body, 1000), null);
});
test('a room survives being saved and loaded, and never shows tokens', () => {
  const g = live(); tag(g, 'a', 6000);
  const r = new RoomGame(JSON.parse(JSON.stringify(g))); assert.equal(r.join('a', 'Ana'), null); assert.equal(r.view('a', 9999).me.tags, 1);
  assert.ok(!JSON.stringify(g.view('a', 0)).includes('pid'));
});
test('when one player leaves, the other waits in the lobby', () => {
  const g = live(); g.leave('b'); assert.equal(g.phase, 'lobby'); assert.equal(g.view('a', 0).foe, null);
});

/* ---- teams ---- */
const look = (n) => Array.from({ length: 48 }, (_, i) => (i === n ? 255 : 0));
function crowd(n) {
  const g = new RoomGame();
  for (let i = 0; i < n; i++) assert.equal(g.join('p' + i, 'P' + i), null);
  g.players.forEach((p, i) => g.setLook(p.id, look(i)));
  return g;
}
function teams(n = 10) {
  const g = crowd(n); for (let i = 0; i < n; i++) g.ready('p' + i, true, 0);
  g.tick(COUNTDOWN_MS); assert.equal(g.phase, 'live'); assert.equal(g.mode, 'teams'); return g;
}
const at = (g, to, t) => ({ weapon: 'carbine', zone: 'body', to: g.players.find((p) => p.pid === to).id });
const tagP = (g, a, b, t) => { let h; for (let i = 0; i < 5; i++) h = g.fire(a, at(g, b), t + i * 100); return h; };

test('ten players fit, in two teams of five, and the eleventh is told it is full', () => {
  const g = crowd(MAX_PLAYERS); assert.equal(g.join('late', 'Late'), 'full');
  assert.deepEqual([0, 1].map((t) => g.players.filter((p) => p.team === t).length), [5, 5]);
  g.setTeam('p0', 1); assert.equal(g.players[0].team, 0, 'a full team takes nobody else');
});
test('three or more need outfits and two sides before starting', () => {
  const g = new RoomGame(); for (const p of 'abc') g.join(p, p); for (const p of 'abc') g.ready(p, true, 0);
  assert.equal(g.phase, 'lobby'); assert.equal(g.need, 'scan');
  assert.equal(g.setLook(1, [1, 2, 3]), false); assert.equal(g.setLook(1, Array(48).fill('x')), false);
  g.players.forEach((p, i) => g.setLook(p.id, look(i))); g.setTeam('b', 0); assert.equal(g.need, 'teams');
  g.setTeam('b', 1); g.ready('a', true, 0); assert.equal(g.phase, 'countdown');
});
test('hits go to the named player, never to a teammate', () => {
  const g = teams(); // even numbers are one team, odd the other
  assert.equal(g.fire('p0', at(g, 'p2'), 6000), null, 'teammate');
  assert.equal(g.fire('p0', { weapon: 'carbine', zone: 'body' }, 6200), null, 'nobody named');
  const h = g.fire('p0', at(g, 'p3'), 6400); assert.equal(h.to, 'p3'); assert.equal(h.shield, 80);
  assert.equal(g.view('p1', 6400).me.shield, 100);
});
test('most tags when time runs out wins, and a draw is a draw', () => {
  const g = teams(4); tagP(g, 'p0', 'p1', 6000); tagP(g, 'p1', 'p0', 12000);
  assert.deepEqual(g.view('p0', 12500).scores, [1, 1]);
  const d = new RoomGame(JSON.parse(JSON.stringify(g))); d.tick(COUNTDOWN_MS + MATCH_MS); assert.equal(d.phase, 'over'); assert.equal(d.view('p0', 0).won, null);
  tagP(g, 'p2', 'p3', 14000); assert.equal(g.nextAt < COUNTDOWN_MS + MATCH_MS, true); g.tick(COUNTDOWN_MS + MATCH_MS);
  assert.equal(g.view('p0', 0).won, true); assert.equal(g.view('p3', 0).won, false);
});
test('a team match survives someone leaving, keeps their tags, and stops when a team is empty', () => {
  const g = teams(4); tagP(g, 'p0', 'p1', 6000); g.leave('p0', 7000);
  assert.equal(g.phase, 'live'); assert.equal(g.score(0), 1); g.leave('p2', 7100); assert.equal(g.phase, 'lobby');
});
test('only the host can remove a player, and an unready one leaving can start the match', () => {
  const g = crowd(4); assert.equal(g.kick('p1', g.players[3].id, 0), null);
  for (const p of ['p0', 'p1', 'p2']) g.ready(p, true, 0); assert.equal(g.phase, 'lobby');
  assert.equal(g.kick('p0', g.players[3].id, 0), 'p3'); assert.equal(g.phase, 'countdown');
});
test('the lobby waits a while for a phone that dropped, then carries on without it', () => {
  const g = crowd(4); for (const p of ['p0', 'p1', 'p3']) g.ready(p, true, 1000); g.drop('p3', 2000); g.ready('p2', true, 3000);
  assert.equal(g.phase, 'lobby'); assert.equal(g.need, 'offline'); assert.equal(g.nextAt, 2000 + HOLD_MS);
  const back = new RoomGame(JSON.parse(JSON.stringify(g))); back.players.forEach((p) => { p.connected = p.pid !== 'p3'; }); assert.notEqual(back.need, 'offline');
  assert.equal(g.join('p3', 'P3'), null); g.ready('p3', true, 9000); assert.equal(g.phase, 'countdown'); assert.equal(g.players.length, 4);
  const h = crowd(4); for (const p of ['p0', 'p1', 'p2']) h.ready(p, true, 0); h.drop('p3', 1000); h.tick(1000 + HOLD_MS); assert.equal(h.phase, 'countdown'); assert.equal(h.players.length, 3);
});
test('everyone is told the same about who is out', () => {
  const g = teams(6); tagP(g, 'p0', 'p1', 6000); const seen = g.players.map((p) => JSON.stringify(g.view(p.pid, 7000).players.map((q) => [q.name, q.outMs])));
  assert.equal(new Set(seen).size, 1); assert.ok(seen[0].includes('["P1",24')); 
});

test('grenades hurt only enemies near them, once per throw, after the fuse', () => {
  const g = teams(6), id = (p) => g.players.find((q) => q.pid === p).id, all = g.players.map((p) => p.id);
  assert.deepEqual(g.blast('p0', { kind: 'grenade', to: all }, 6000), [], 'nothing was thrown');
  assert.ok(g.throwIt('p0', 'grenade', 6000)); assert.deepEqual(g.blast('p0', { kind: 'grenade', to: all }, 6500), [], 'too soon');
  const hits = g.blast('p0', { kind: 'grenade', to: [id('p1'), id('p2'), id('p3'), id('p1')] }, 7500);
  assert.deepEqual(hits.map((h) => [h.to, h.shield]), [['p1', 30], ['p3', 30]]); assert.deepEqual(g.blast('p0', { kind: 'grenade', to: all }, 7600), []);
  assert.ok(g.throwIt('p0', 'grenade', 8000)); assert.equal(g.blast('p0', { kind: 'grenade', to: [id('p1')] }, 9500)[0].tagged, true); assert.equal(g.score(0), 1);
  assert.equal(g.throwIt('p0', 'grenade', 12000), false, 'only two'); assert.equal(g.throwIt('p0', 'constructor', 12000), false);
});
test('a flashbang blinds without damage, and still goes off if the thrower is tagged', () => {
  const g = live(); g.throwIt('a', 'flash', 6000); tag(g, 'b', 6100);
  const f = g.blast('a', { kind: 'flash', to: [2] }, 7500); assert.equal(f[0].flash, 3000); assert.equal(f[0].to, 'b'); assert.equal(g.view('b', 7500).me.shield, 100);
  assert.equal(g.throwIt('a', 'flash', 7600), false, 'not while tagged out');
});
