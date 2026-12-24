import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomGame, COUNTDOWN_MS, GOAL } from '../server/room.js';

function live() {
  const g = new RoomGame(); g.join('a', 'Ana'); g.join('b', 'Ben');
  g.ready('a', true, 0); assert.equal(g.phase, 'lobby'); g.ready('b', true, 0);
  assert.equal(g.phase, 'countdown'); g.tick(COUNTDOWN_MS); assert.equal(g.phase, 'live');
  return g;
}
const body = { weapon: 'carbine', zone: 'body' };
const tag = (g, who, t) => { let h; for (let i = 0; i < 5; i++) h = g.fire(who, body, t + i * 100); return h; };

test('a third player is turned away, but a returning one is not', () => {
  const g = live(); assert.equal(g.join('c', 'Cy'), 'full'); g.drop('a'); assert.equal(g.join('a', 'Ana'), null);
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
