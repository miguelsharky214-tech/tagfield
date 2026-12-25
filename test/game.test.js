import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneAt, pickTarget, inBlast } from '../src/hit.js';
import { decode, Tracker, iou } from '../src/tracks.js';
import { Match, WEAPONS, RESPAWN_MS, FUSE_MS } from '../src/match.js';

// A standing person: shoulders 40 px apart, nose at (100, 50).
function person(dx = 0, size = 1) {
  const P = [[100, 50], [96, 47], [104, 47], [91, 49], [109, 49], [80, 80], [120, 80], [70, 115], [130, 115], [65, 148], [135, 148], [87, 150], [113, 150], [86, 205], [114, 205], [85, 260], [115, 260]];
  const kp = P.map(([x, y]) => ({ x: x * size + dx, y: y * size, s: 0.9 }));
  return { score: 0.9, kp, box: { x0: 60 * size + dx, x1: 140 * size + dx, y0: 35 * size, y1: 268 * size } };
}

test('shots land on the right zone', () => {
  const p = person();
  assert.equal(zoneAt(p, 100, 48), 'head');
  assert.equal(zoneAt(p, 100, 115), 'body');
  assert.equal(zoneAt(p, 86, 230), 'limb');
  assert.equal(zoneAt(p, 100, 235), null, 'between the legs is a miss');
  assert.equal(zoneAt(p, 200, 115), null);
});
test('torso still counts when the hips are out of frame', () => {
  const p = person(); p.kp[11].s = p.kp[12].s = 0;
  assert.equal(zoneAt(p, 100, 110), 'body');
});
test('legs the detector missed still count inside the body box', () => {
  const p = person(); p.kp[13].s = p.kp[14].s = 0;
  assert.equal(zoneAt(p, 100, 235), 'limb');
  assert.equal(zoneAt(p, 62, 235), null, 'but not at the edge of the box');
});
test('the closer person takes the hit when two overlap', () => {
  const near = person(-100, 2), far = person();
  assert.equal(pickTarget([far, near], 100, 115).person, near);
});
test('decode maps the crop back to camera pixels and drops weak finds', () => {
  const raw = new Float32Array(6 * 56);
  for (let i = 0; i < 17; i++) raw.set([0.5, 0.25, 0.8], i * 3);
  raw.set([0.1, 0.2, 0.9, 0.4, 0.7], 51); raw[56 + 55] = 0.1;
  const out = decode(raw, { x: 300, y: 10, size: 400 });
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].kp[0].x - 400) < 0.01 && Math.abs(out[0].kp[0].y - 210) < 0.01);
});
test('someone who turns away can still be hit', () => {
  const p = person(); for (let i = 0; i < 5; i++) p.kp[i].s = 0.05;   // no face
  assert.equal(zoneAt(p, 100, 50), 'head'); assert.equal(zoneAt(p, 100, 115), 'body');
  p.kp[5].s = p.kp[12].s = 0.1;                                       // and a shoulder and hip unsure
  assert.equal(zoneAt(p, 100, 115), 'body');
});
test('a faint sighting keeps a known person but does not create one at once', () => {
  const faint = (dx) => ({ ...person(dx), faint: true }), t = new Tracker(), id = t.update([person()], 0, 1000)[0].id;
  assert.equal(t.update([faint(10)], 60, 1000)[0].id, id);
  assert.equal(t.update([], 200, 1000)[0].id, id, 'stays put through one missed look');
  assert.equal(t.update([], 600, 1000).length, 0);
  const n = new Tracker(); for (let i = 0; i < 4; i++) assert.equal(n.update([faint(i)], i * 60, 1000).length, 0);
  assert.equal(n.update([faint(5)], 240, 1000).length, 1);
});
test('ids stay with a person while they move, and survive a short dropout', () => {
  const t = new Tracker(), id = t.update([person()], 0, 1000)[0].id;
  assert.equal(t.update([person(40)], 60, 1000)[0].id, id);
  t.update([], 120, 1000);
  assert.equal(t.update([person(90)], 700, 1000)[0].id, id);
  const two = t.update([person(500), person(95)], 760, 1000);
  assert.equal(two.find((p) => p.box.x0 < 300).id, id); assert.notEqual(two.find((p) => p.box.x0 > 300).id, id);
  assert.notEqual(t.update([person(95)], 9000, 1000)[0].id, id);
});
test('a person lying sideways is not upright', async () => {
  const { isUpright } = await import('../src/detector.js');
  const p = person(); assert.ok(isUpright(p));
  p.kp = p.kp.map((k) => ({ x: k.y, y: k.x, s: k.s })); assert.ok(!isUpright(p));
});
test('iou', () => assert.equal(iou({ x0: 0, y0: 0, x1: 2, y1: 1 }, { x0: 1, y0: 0, x1: 3, y1: 1 }), 1 / 3));

test('five carbine body hits tag a player out, and they come back', () => {
  const m = new Match(); let tagged = 0; m.addEventListener('tagged', () => tagged++);
  for (let i = 0; i < 5; i++) { assert.ok(m.fire({ id: 1, zone: 'body' })); m.tick(100); }
  assert.equal(tagged, 1); assert.ok(m.isOut(1)); assert.equal(m.stats.score, 150);
  m.fire({ id: 1, zone: 'body' }); assert.equal(m.stats.hits, 5, 'no points for someone already out');
  m.tick(RESPAWN_MS); assert.equal(m.shieldOf(1), 100);
});
test('one marksman head tag is enough', () => {
  const m = new Match({ weapon: 'marksman' }); m.fire({ id: 1, zone: 'head' }); assert.equal(m.stats.headTags, 1);
});
test('fire rate, magazine and reload', () => {
  const m = new Match(); m.fire(null); assert.equal(m.fire(null), false, 'too soon');
  for (let i = 1; i < WEAPONS.carbine.mag; i++) { m.tick(100); assert.ok(m.fire(null)); }
  m.tick(100); assert.equal(m.fire(null), false); assert.ok(m.isReloading());
  m.tick(WEAPONS.carbine.reloadMs); assert.equal(m.ammo.carbine, 35);
});
test('the round ends once', () => {
  const m = new Match({ seconds: 1 }); let n = 0; m.addEventListener('over', () => n++);
  m.tick(1000); m.tick(1000); assert.equal(n, 1); assert.equal(m.fire(null), false);
});

test('outfits: same clothes match, different ones do not, and strangers are nobody', async () => {
  const { lookOf, similarity, pack, unpack, Identifier, CORRECTIONS } = await import('../src/outfit.js');
  const S = 256, dressed = (top, leg, light = 1) => {
    const p = person(30, 0.9), px = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = y < p.kp[11].y ? top : leg, k = (y * S + x) * 4; for (let i = 0; i < 3; i++) px[k + i] = c[i] * light; }
    return lookOf(px, S, p.kp);
  };
  const red = dressed([200, 40, 30], [40, 45, 55]), blue = dressed([40, 90, 200], [180, 160, 120]);
  assert.ok(similarity(red, dressed([200, 40, 30], [40, 45, 55], 0.8)) > 0.75); assert.ok(similarity(red, blue) < 0.4);
  assert.ok(similarity(red, unpack(pack(red))) > 0.99);
  const who = new Identifier(), players = [{ id: 1, look: red }, { id: 2, look: blue }], all = (l) => CORRECTIONS.map(() => l);
  for (let i = 0; i < 5; i++) who.observe([{ id: 7, looks: all(dressed([190, 45, 35], [42, 44, 50], 0.85)) }, { id: 8, looks: all(dressed([60, 170, 70], [235, 235, 230])) }], players, i * 50);
  assert.equal(who.who(7).id, 1); assert.equal(who.who(8), null);
  for (let i = 5; i < 9; i++) who.observe([{ id: 7, looks: all(red) }, { id: 9, looks: all(red) }], players, i * 50);
  assert.notEqual(who.who(7)?.id, who.who(9)?.id, 'one name is never used twice at once');
});

test('a grenade takes 70 from everyone near it, and two are enough for a tag', () => {
  const m = new Match(); let booms = 0; m.addEventListener('boom', (e) => { booms++; m.blast(e.detail.kind, [1, 2]); });
  assert.ok(m.throwIt('grenade', { x: 5, y: 5 })); assert.equal(m.throwIt('grenade', { x: 5, y: 5 }), false, 'not two at once');
  m.tick(FUSE_MS - 1); assert.equal(booms, 0); m.tick(1); assert.equal(booms, 1); assert.equal(m.shieldOf(1), 30); assert.equal(m.shieldOf(2), 30);
  m.throwIt('grenade', { x: 5, y: 5 }); m.tick(FUSE_MS); assert.ok(m.isOut(1) && m.isOut(2)); assert.equal(m.stats.tags, 2); assert.equal(m.stats.hits, 0, 'accuracy is about shots');
  m.tick(5000); assert.equal(m.throwIt('grenade', { x: 0, y: 0 }), false, 'only two');
});
test('blast reach grows with how close the person is', () => {
  const p = person(); assert.ok(inBlast(p, 100, 260)); assert.ok(inBlast(p, 200, 250)); assert.ok(!inBlast(p, 330, 250)); assert.ok(inBlast(person(-100, 2), 330, 500));
});
test('camera movement is measured, and a blank wall counts as none', async () => {
  const { outline, shift } = await import('../src/pan.js');
  const S = 256, scene = (ox, oy, flat) => { const px = new Uint8ClampedArray(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x - ox, v = y - oy, l = flat ? 120 : 120 + 50 * Math.sin(u / 9) * Math.cos(v / 23) + (u > 90 && u < 130 ? 60 : 0) + (v > 150 ? -50 : 0); px.fill(l, (y * S + x) * 4, (y * S + x) * 4 + 3); } return outline(px, S); };
  const m = shift(scene(0, 0), scene(24, -10)); assert.ok(Math.abs(m.x * S - 24) < 2, `x ${m.x * S}`); assert.ok(Math.abs(m.y * S + 10) < 2, `y ${m.y * S}`);
  const w = shift(scene(0, 0, 1), scene(24, 0, 1)); assert.equal(w.x, 0); assert.equal(w.y, 0);
});
