import test from 'node:test';
import assert from 'node:assert/strict';
import { Invasion, WAVES, dirOf } from '../src/invasion.js';
import { fromSensors, yawOf, Look } from '../src/look.js';

// A player who aims at the nearest threat, with a set share of shots landing.
export function play({ easy, skill, weapon = 'carbine', seed = 3 }) {
  const m = new Invasion({ weapon, easy, seed }); let k = 0; const log = [];
  m.addEventListener('wave', (e) => log.push([Math.round(m.elapsed / 1000), e.detail.wave]));
  while (!m.over && m.elapsed < 400_000) {
    m.tick(1000 / 30);
    const t = [...m.balls.filter((b) => b.dist < 5), ...m.drones].sort((a, b) => a.dist - b.dist)[0];
    if (!t) continue;
    k++; const boss = t.kind === 'boss' && m.cores(t).find((c) => c.alive), at = boss || t;
    if (t.up && m.gear.flash && k % 40 === 0) m.burst('flash', dirOf(t.yaw, t.pitch), m.gear.flash--);
    m.fire(((k * 7919) % 100) / 100 < skill ? m.aim(dirOf(at.yaw, at.pitch)) : null);
  }
  return { m, log };
}
test('a good player beats all five waves in two to four minutes', () => {
  const { m, log } = play({ skill: 0.4 }); assert.equal(m.won, true, `shield ${m.shield}, wave ${m.wave}`); assert.equal(log.length, WAVES);
  assert.ok(m.elapsed > 70_000 && m.elapsed < 270_000, `${m.elapsed}`); assert.ok(m.stats.score > 4000 && m.stats.score < 30000, `${m.stats.score}`);
});
test('someone who never shoots loses, and easy lasts longer', () => {
  const idle = (easy) => { const m = new Invasion({ weapon: 'carbine', easy }); while (!m.over) m.tick(33); return m; };
  const a = idle(false), b = idle(true); assert.equal(a.won, false); assert.equal(a.shield, 0); assert.ok(b.elapsed > a.elapsed * 1.2);
});
test('shields shrug off shots until a flash or grenade', () => {
  const m = new Invasion({ weapon: 'carbine' }); m.tick(1000); m.drones = [{ id: 1, kind: 'tank', yaw: 1, pitch: 0.1, dist: 8, hp: 100, max: 100, up: true, stun: 0, t: 0 }];
  const dir = dirOf(1, 0.1); m.hitTarget(m.aim(dir)); assert.equal(m.shieldOf(1), 97); m.burst('flash', dir); m.hitTarget(m.aim(dir)); assert.equal(m.shieldOf(1), 77);
  m.burst('grenade', dir); assert.ok(Math.abs(m.shieldOf(1) - 7) < 1e-6); m.burst('grenade', dirOf(-1, 0)); assert.equal(m.drones.length, 1);
});
test('the boss only gives way at its cores', () => {
  const m = new Invasion({ weapon: 'marksman' }); m.tick(1000); const d = { id: 1, kind: 'boss', yaw: 0, pitch: 0.1, dist: 11, hp: 480, max: 480, cores: [160, 160, 160], stun: 0, t: 0 }; m.drones = [d];
  m.hitTarget({ id: 1, zone: 'body' }); assert.equal(d.hp, 480);
  for (const c of m.cores(d)) { const t = m.aim(dirOf(c.yaw, c.pitch)); assert.equal(t.core, c.i); m.hitTarget(t); }
  assert.equal(m.drones.length, 0); assert.equal(m.killed, 1);
});
test('turning the phone turns the view by the same amount, however it is held', () => {
  const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < 0.5, deg = 180 / Math.PI;
  // upright phone; landscape by the browser (screen turned 90); sideways with rotation lock (stage turned 90)
  for (const [beta, gamma, screen, turn] of [[90, 0, 0, 0], [0, -90, 90, 0], [0, -90, 0, 90], [0, 90, 0, -90]]) {
    const at = (alpha) => fromSensors({ alpha, beta: beta + 0.01, gamma }, screen, turn), a = at(100), b = at(70);
    assert.ok(near((yawOf(b) - yawOf(a)) * deg, 30), `held ${[beta, gamma, screen, turn]}: ${(yawOf(b) - yawOf(a)) * deg}`);
    const up = a.clone(); const y = 1 - 2 * (up.x * up.x + up.z * up.z); assert.ok(y > 0.99, `up is up: ${y}`);
  }
});
test('without sensors, dragging turns the view', () => { const l = new Look(); l.drag(-100, 0, 0.005); l.update(0, 0); assert.ok(Math.abs(yawOf(l.q) - 0.5) < 1e-6); });
