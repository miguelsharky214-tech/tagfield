import test from 'node:test';
import assert from 'node:assert/strict';
import { toss, step, arc, caught, FLOOR, SIZE } from '../src/toss.js';
import { FUSE_MS } from '../src/match.js';
const fly = (b, ms, solids) => { const knocks = []; let first = null, top = -9; for (let t = 0; t < ms; t += 16) { for (const k of step(b, 0.016, solids)) knocks.push(k); top = Math.max(top, b.p[1]); if (b.bounces && !first) first = { t, p: [...b.p] }; } return { knocks, first, top }; };
const away = (p) => Math.hypot(p[0], p[2]);

test('a quick throw comes down near the target, at any distance, before the fuse runs out', () => {
  for (const far of [3, 5, 8, 11, 15]) for (const pitch of [-0.2, 0, 0.2]) {
    const b = toss([0, Math.sin(pitch), -Math.cos(pitch)], far), { first, top } = fly(b, FUSE_MS);
    assert.ok(first && first.t < FUSE_MS - 60, `${far} m lands at ${first?.t}`); assert.ok(Math.abs(away(first.p) - (far * 0.86 - 0.3)) < 0.7, `${far} m: ${away(first.p)}`);
    assert.ok(Math.abs(b.p[0]) < 0.5, `drifts ${b.p[0]}`); assert.ok(away(b.p) - far < 2.5, `rolled to ${away(b.p)}`); if (pitch === 0) assert.ok(top > -0.3, 'it goes up first');
  }
});
test('it bounces lower each time, rolls, and stops on the floor', () => {
  const b = toss([0, 0, -1], 6), { knocks } = fly(b, 9000); assert.ok(knocks.length >= 2); for (let i = 1; i < knocks.length; i++) assert.ok(knocks[i] < knocks[i - 1]);
  assert.ok(b.rest); assert.ok(Math.abs(b.p[1] - FLOOR - SIZE) < 1e-9);
});
test('an aimed throw goes further when the phone is tipped up, and the dots show where it lands', () => {
  const at = (deg) => { const r = deg * Math.PI / 180; return arc([0, Math.sin(r), -Math.cos(r)]); }, d = [-45, -20, 0, 20].map((a) => away(at(a).land));
  assert.ok(d[0] < d[1] && d[1] < d[2] && d[2] < d[3], d.join()); assert.ok(d[0] < 4 && d[3] > 9, d.join());
  const b = toss([0, 0, -1]), { first } = fly(b, 2000); assert.ok(Math.abs(away(first.p) - away(at(0).land)) < 0.6);
});
test('it knocks against a drone and drops', () => { const b = toss([0, 0.1, -1], 8), { knocks } = fly(b, 1500, [{ p: [0.1, 0, -4], r: 0.8 }]); assert.ok(knocks.length > 1); assert.ok(away(b.p) < 5, `${away(b.p)}`); });
test('slow phones get the same throw', () => { const a = toss([0.3, 0, -1], 7), b = toss([0.3, 0, -1], 7); for (let i = 0; i < 90; i++) step(a, 1 / 60); for (let i = 0; i < 15; i++) step(b, 0.1); assert.ok(Math.hypot(...a.p.map((v, i) => v - b.p[i])) < 0.15); });
test('people are caught by how close they are, with more room in depth', () => {
  assert.ok(caught([0, -1.4, -8], { x: 1, z: -8 }, 'grenade')); assert.ok(!caught([0, -1.4, -8], { x: 4, z: -8 }, 'grenade')); assert.ok(caught([0, -1.4, -8], { x: 0, z: -12 }, 'grenade')); assert.ok(!caught([0, -1.4, -5], { x: 0, z: -18 }, 'grenade')); assert.ok(caught([0, -1.4, -8], { x: 4, z: -8 }, 'flash'));
});
test('it drops at the feet of someone it hits', () => { const at = [0.15, -0.4, -2.5], b = toss([0, 0, -1], 5.5); fly(b, 1500, [{ p: at, r: 0.32, soft: true }, { p: [0.15, -0.95, -2.5], r: 0.28, soft: true }]); assert.ok(Math.hypot(b.p[0] - at[0], b.p[2] - at[2]) < 1.2, b.p.join()); });
