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
    if (t.up && m.gear.flash && k % 40 === 0) m.burst('flash', dirOf(t.yaw, t.pitch), 0.26, m.gear.flash--);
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
  const dir = dirOf(1, 0.1); m.hitTarget(m.aim(dir)); assert.equal(m.shieldOf(1), 97); m.burst('flash', dir, 0.26); m.hitTarget(m.aim(dir)); assert.equal(m.shieldOf(1), 77);
  m.burst('grenade', dir, 0.26); assert.ok(Math.abs(m.shieldOf(1) - 7) < 1e-6); m.burst('grenade', dirOf(-1, 0), 0.26); assert.equal(m.drones.length, 1);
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

// A pretend phone held sideways and tipped back by `tip` degrees, then turned about the player's own body.
const lying = async (tip, turnBy, setup = [90, 0]) => {
  const THREE = await import('../vendor/three.min.js'), l = new Look(), RAD = Math.PI / 180; let t = 1000; const real = performance.now; performance.now = () => t;
  const hold = (o) => { l.raw = o; l.at = t; };
  try {
    l.centre(); hold({ alpha: 0, beta: 0, gamma: -90 - tip }); for (let i = 0; i < 40; i++) { t += 16; l.at = t; l.update(...setup); } const a = l.dir, up = new THREE.Vector3(0, 1, 0).applyQuaternion(l.q).y;
    // turning about the screen's own up is the same as rolling the phone's long side: do it on the raw orientation and read the angles back
    const q = fromSensors({ alpha: 0, beta: 0, gamma: -90 - tip }, 0, 0).multiply(new THREE.Quaternion(Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -turnBy * RAD));
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); hold({ alpha: e.y / RAD, beta: e.x / RAD, gamma: -e.z / RAD }); for (let i = 0; i < 40; i++) { t += 16; l.at = t; l.update(...setup); }
    return { l, a, up, b: l.dir };
  } finally { performance.now = real; }
};
test('lying in bed, drones start in front, the right way up, and turning works', async () => {
  for (const tip of [50, 80, 90, 100, 115]) for (const setup of [[90, 0], [0, 90]]) {
    const { l, a, up, b } = await lying(tip, 25, setup);
    assert.ok(l.reclined); assert.ok(a[2] < -0.999, `${tip}: ${a}`); assert.ok(up > 0.999, `${tip}: up ${up}`);
    assert.ok(Math.abs(Math.abs(Math.atan2(b[0], -b[2])) * 57.3 - 25) < 1, `${tip}: ${b}`); assert.ok(Math.abs(b[1]) < 0.02, `${tip}: stays level ${b}`);
  }
  assert.equal((await lying(10, 0)).l.reclined, false);
});
test('lying down, no drone comes from behind', () => {
  const m = new Invasion({ weapon: 'carbine' }); m.front = true; const seen = []; m.addEventListener('arrive', (e) => seen.push(Math.abs(e.detail.home) * 57.3));
  while (!m.over) { m.tick(33); m.shield = 100; for (const d of m.drones) if (d.dist < 10) m.burst('grenade', dirOf(d.yaw, d.pitch), 0.26); }
  assert.ok(seen.length > 25); assert.ok(Math.max(...seen) < 70, `${Math.max(...seen)}`);
});

// `angle` is what the browser claims; the phone is really held the usual way, tipped back by `tip`. The picture slides as a real one would.
const session = (angle, tip, { picture = true } = {}) => {
  const l = new Look(); let t = 1000, reversed = 0; const real = performance.now, deg = 57.2958; performance.now = () => t; l.onReversed = () => reversed++;
  const truth = new Look(); const pose = (o, a) => { l.raw = truth.raw = o; for (let i = 0; i < 4; i++) { t += 16; l.at = truth.at = t; const b = Math.atan2(truth.dir[0], -truth.dir[2]); truth.update(90, 0); const n = Math.atan2(truth.dir[0], -truth.dir[2]); l.update(a, 0); if (picture) l.check(-(n - b)); } };
  try {
    l.centre(); truth.centre(); const at = (a) => ({ alpha: a, beta: 0.01, gamma: -90 - tip });
    for (let i = 0; i < 10; i++) pose(at(100), angle);
    for (let k = 0; k < 3; k++) { for (let a = 100; a >= 60; a -= 2) pose(at(a), angle); for (let a = 60; a <= 100; a += 2) pose(at(a), angle); }
    for (let i = 0; i < 20; i++) pose(at(100), angle); const a0 = Math.atan2(l.dir[0], -l.dir[2]); for (let i = 0; i < 30; i++) pose(at(75), angle);
    return { yaw: (Math.atan2(l.dir[0], -l.dir[2]) - a0) * deg, reversed };
  } finally { performance.now = real; }
};
test('a browser that reports its angle backwards never turns the view backwards', () => {
  for (const angle of [90, 270]) { const s = session(angle, 5); assert.ok(Math.abs(s.yaw - 25) < 1.5, `upright, says ${angle}: ${s.yaw}`); }
  for (const angle of [90, 270]) assert.ok(session(angle, 50).yaw > 10, `leaning back, says ${angle}`);
  // Nearly flat on your back, only the picture can tell.
  const s = session(270, 72); assert.ok(s.yaw > 4, `corrected by the picture: ${s.yaw}`); assert.equal(s.reversed, 1);
  const ok = session(90, 72); assert.ok(ok.yaw > 4); assert.equal(ok.reversed, 0);
});
