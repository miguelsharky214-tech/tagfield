import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, believable, boards, stale, dayOf } from '../server/scores.js';
import { Invasion, dirOf } from '../src/invasion.js';

test('nicknames are tidied, and rude ones or phone numbers refused', () => {
  assert.equal(cleanName('  Jeremy   P  '), 'Jeremy P'); assert.equal(cleanName('<b>Ana</b>'), 'bAnab'); assert.equal(cleanName('José'), 'José'); assert.equal(cleanName('Bobby'), 'Bobby'); assert.equal(cleanName('Cassie'), 'Cassie');
  for (const n of ['', 'a', 'fuck', 'F.u.c.k', 'fuuuck', 'sh1t', 'G4go', 'p u t a', 'putangina', '09171234567', null]) assert.equal(cleanName(n), null, `${n}`);
});
test('every real result is believed, however good the player', () => {
  for (const easy of [false, true]) for (const weapon of ['carbine', 'marksman']) for (const seed of [1, 2, 3, 4]) {
    const m = new Invasion({ weapon, easy, seed }); let best = 0;
    while (!m.over) {
      m.tick(33); const t = [...m.balls, ...m.drones].sort((a, b) => a.dist - b.dist)[0]; if (!t) continue;
      const at = t.kind === 'boss' ? m.cores(t).find((c) => c.alive) ?? t : t; if (t.up) m.burst('flash', dirOf(t.yaw, t.pitch), 0.26);
      m.fire(m.aim(dirOf(at.yaw, at.pitch)));
      if (m.wave) assert.ok(believable({ score: m.stats.score, wave: m.wave, won: false, ms: Math.round(m.elapsed), easy }, m.elapsed + 4000), `wave ${m.wave} score ${m.stats.score} at ${m.elapsed}`);
    }
    assert.ok(m.won); assert.ok(believable({ score: m.stats.score, wave: 5, won: true, ms: Math.round(m.elapsed), easy }, m.elapsed + 4000), `${m.stats.score}`);
  }
});
test('made-up results are refused', () => {
  const ok = { score: 5000, wave: 5, won: true, ms: 130_000, easy: false }; assert.ok(believable(ok, 135_000));
  for (const [change, waited] of [[{ score: 99_999 }, 135_000], [{}, 5000], [{ ms: 9000 }, 135_000], [{ wave: 3 }, 135_000], [{ score: '5000' }, 135_000], [{ score: 1.5 }, 135_000], [{ score: NaN }, 135_000], [{ wave: 1, won: false }, 135_000]]) assert.equal(believable({ ...ok, ...change }, waited), false, JSON.stringify(change));
});
test('boards show each player once, start fresh at midnight in Manila, and hide ids', () => {
  const now = Date.UTC(2026, 11, 25, 15, 59), next = now + 120_000; assert.equal(dayOf(next), dayOf(now) + 1);
  const row = (pid, day, score, at = 0) => ({ pid, day, name: pid, score, easy: 0, at }), d = dayOf(now), rows = [row('a', d, 100), row('a', d - 1, 300), row('b', d, 200)];
  const v = boards(rows, now, 'a'); assert.deepEqual(v.today.top.map((r) => r.name), ['b', 'a']); assert.equal(v.today.rank, 2); assert.equal(v.all.rank, 1); assert.equal(v.all.top.length, 2); assert.ok(!JSON.stringify(v).includes('pid'));
  assert.equal(boards(rows, next, 'a').today.top.length, 0); assert.equal(boards(rows, now, 'zz').all.rank, null);
  assert.deepEqual(stale(rows, next).map((r) => r.score), [100]);
});
