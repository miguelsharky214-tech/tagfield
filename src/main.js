import { similarity, average, pack, unpack, hasLegs, ALIKE } from './outfit.js?v=my32xoma';
import { VersusMatch, TEAMS } from './versus.js?v=my32xoma';
import { Room, createRoom } from './net.js?v=my32xoma';
import { SERVER } from './config.js?v=my32xoma';
import { Invasion } from './invasion.js?v=my32xoma';
import { Look } from './look.js?v=my32xoma';
import { DroneView, CAMERA_DEG } from './drones.js?v=my32xoma';
import { readBoard, startRun, finishRun } from './board.js?v=my32xoma';
import { Match } from './match.js?v=my32xoma';
import { Detector, isUpright } from './detector.js?v=my32xoma';
import { toss as launch, arc, caught } from './toss.js?v=my32xoma';
import { pickTarget, bodyScale } from './hit.js?v=my32xoma';
import { BlasterView } from './blaster.js?v=my32xoma';
import { Hands } from './hands.js?v=my32xoma';
import { Fx } from './fx.js?v=my32xoma';
import { openCamera, closeCamera } from './camera.js?v=my32xoma';
import { Recorder } from './recorder.js?v=my32xoma';
import { Eye } from './pan.js?v=my32xoma';
import { sfx, unlock, buzz, listen, hum } from './audio.js?v=my32xoma';

const $ = (id) => document.getElementById(id);
const video = $('cam'), hud = $('hud');
const detector = new Detector(), gun = new BlasterView($('gun')), fx = new Fx($('fx'));
gun.hands = new Hands();
const look = new Look(), drones = new DroneView($('world'), $('radar'));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

document.body.dataset.panel = 'home';
let match = null, firing = false, aiming = false, zoom = 1, seconds = 60, wake = null, onPrimary = () => {};
const screen_ = (s) => { document.body.dataset.screen = s; };
const playing = () => document.body.dataset.screen === 'play';

/* ---------- camera <-> screen ---------- */
// Rounds are always landscape. iPhone Safari can't lock rotation, so on an upright phone (or with rotation
// lock on) the whole stage is turned a quarter instead. `turn` is that angle: 0, 90 or -90 degrees.
let turn = 0, side = store.get('tagfield.side') === '-90' ? -90 : 90, sw = innerWidth, sh = innerHeight;
const upright = () => matchMedia('(pointer: coarse)').matches && document.body.clientHeight > document.body.clientWidth;

// The camera picture as the player sees it. On a turned stage the phone still sends upright-phone (tall)
// frames, which have to be rotated back before the detector can recognise anyone in them.
// Some Android tablets also send frames turned a quarter on a landscape screen, so there is a correction
// on top: a sensible first guess, then whatever the detector or the player finds to be right.
function picture() {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const rotate = norm((turn && vh > vw ? -turn : 0) + camFix());
  return rotate % 180 ? { w: vh, h: vw, rotate } : { w: vw, h: vh, rotate };
}
const norm = (deg) => { const d = ((deg % 360) + 360) % 360; return d > 180 ? d - 360 : d; };
const fixes = {}; // remembered per screen angle and frame shape, since the error differs between them
const fixKey = () => `tagfield.cam.${screen.orientation?.angle ?? 0}.${turn}.${video.videoHeight > video.videoWidth ? 'tall' : 'wide'}`;
function camFix() {
  const key = fixKey();
  fixes[key] ??= store.get(key);
  if (fixes[key] !== null) return +fixes[key];
  return !turn && sw > sh && video.videoHeight > video.videoWidth && matchMedia('(pointer: coarse)').matches ? -90 : 0;
}
function rotateCamera(by) { const key = fixKey(); fixes[key] = norm(camFix() + by); store.set(key, fixes[key]); }
detector.onSideways = (by) => { rotateCamera(by); say('Camera picture straightened'); };
detector.canProbe = /Android/i.test(navigator.userAgent);
// The picture fills the stage like object-fit: cover, magnified by `zoom` about the crosshair.
function view() {
  const { w, h } = picture(), scale = Math.max(sw / w, sh / h) * zoom;
  return { scale, x: (x) => (x - w / 2) * scale + sw / 2, y: (y) => (y - h / 2) * scale + sh / 2 };
}
// A little more than the short side of what's visible, so nearby bodies aren't cut off.
const sides = () => { const narrow = (Math.min(sw, sh) / view().scale) * 1.15; return { narrow, wide: narrow * zoom, ...picture() }; };
const aimedAt = () => {
  if (match?.invasion) return match.aim(look.dir);
  if (!match || !video.videoWidth) return null;
  const { w, h } = picture(), hit = pickTarget(detector.fresh(), w / 2, h / 2);
  return hit && { id: hit.person.id, zone: hit.zone };
};

/* ---------- loading ---------- */
let ready = null, busy = false, loaded = false, progress = 0;
function load() {
  ready ??= detector.load((f) => { progress = f; $('bar').style.width = f < 1 ? `${Math.round(f * 100)}%` : 0; showProgress(); })
    .then(() => { loaded = true; })
    .catch((e) => { ready = null; console.error(e); throw new Error(`The person detector didn’t load. Check your connection and tap Start again. (${e.message})`); });
  return ready;
}
load().catch(() => {});
function showProgress() {
  if (document.body.dataset.screen === 'count' && !loaded) $('loading').textContent = progress < 0.85 ? `Loading ${Math.round((progress / 0.85) * 100)}%` : 'Almost ready';
}

/* ---------- menu ---------- */
let chosen = 'carbine';
const radio = (sel, fn) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => {
  b.parentElement.querySelectorAll('button').forEach((o) => o.setAttribute('aria-checked', o === b)); fn(b.dataset);
}));
radio('.weapons button', (d) => { chosen = d.weapon; gun.select(chosen); });
radio('.rounds button', (d) => { seconds = +d.seconds; });

const NOTE = $('note').textContent;
$('start').addEventListener('click', async () => {
  if (busy) return;
  busy = true; unlock(); lockLandscape(); look.start(true);
  $('start').setAttribute('aria-busy', 'true'); $('note').className = ''; $('note').textContent = NOTE;
  try {
    $('startLabel').textContent = 'Starting camera';
    await openCamera(video);
    await startRound();
  } catch (e) { toMenu(); $('note').textContent = e.message; $('note').className = 'bad'; }
  busy = false; $('start').removeAttribute('aria-busy'); $('startLabel').textContent = 'Start solo round';
});

/* ---------- a round ---------- */
// Where the phone points comes from its motion sensors, or, where those need asking for, from how the picture slides.
let holding = null; // {kind, since} while a grenade button is held down
const inAir = () => !!match && (match.thrown.length > 0 || !!holding || drones.busy);
detector.wantPan = () => !match?.invasion && !look.moving && inAir();
detector.onPan = (dx, dy) => { const f = lens(); look.slide(dx / f, dy / f); };
function setStage(m) {
  match = m; wire(match); fx.clear(); setAim(false);
  gun.mode = 'play'; gun.select(chosen, false); $('feed').replaceChildren();
  drawAmmo(); drawGear(); sighted = 0; $('blind').hidden = true; $('scan').disabled = false; $('scan').querySelector('em').textContent = match.scans;
  $('reloading').classList.remove('show'); holding = null; drones.clear(); $('lesson').hidden = true; look.soft = !m.invasion; look.centre();
  if (!m.invasion) m.solids = bodies;
  screen_('count'); layout(); drones.warm();
  $('count').textContent = '';
  hud.classList.toggle('versus', !!m.versus); $('stage').classList.toggle('drones', !!m.invasion); $('boss').hidden = true;
}
async function startRound() {
  setStage(new Match({ seconds, weapon: chosen }));
  const mine = match;
  // The camera is already live behind this, so a slow first load never looks like a freeze.
  if (!loaded) { $('loading').hidden = false; showProgress(); $('turnHint').hidden = !turn; }
  try { await load(); } finally { $('loading').hidden = true; $('turnHint').hidden = true; }
  if (match !== mine) return;
  detector.start(video, sides);
  stayAwake();
  if (turn) { $('turnHint').hidden = false; await new Promise((r) => setTimeout(r, 2000)); $('turnHint').hidden = true; if (match !== mine) return; }
  for (const n of [3, 2, 1]) { $('count').textContent = n; sfx.tick(); await new Promise((r) => setTimeout(r, 700)); if (match !== mine) return; }
  sfx.go(); last = performance.now(); screen_('play'); startClip();
  if (document.hidden) pause();
}

const stayAwake = () => navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {});

function wire(m) {
  const on = (t, f) => m.addEventListener(t, (e) => f(e.detail));
  on('fire', () => { gun.fire(); sfx.fire(m.weapon); buzz(m.weapon === 'marksman' ? 45 : 14); drawAmmo(); });
  on('hit', (d) => { fx.marker(d.zone, d.shield === 0); fx.damage(d.damage, d.zone); fx.sparks(); fx.shield(d.id); sfx.hit(d.zone); });
  on('tagged', (d) => { rec?.mark(); sfx.tagged(); buzz([30, 40, 60]); say(m.versus ? `You tagged ${d.name}` : d.zone === 'head' ? 'Head tag +100' : d.zone === 'blast' ? 'Grenade tag +100' : 'Tag +100', true); if (d.streak > 1 && d.streak % 3 === 0) say(`${d.streak} tags this round`); });
  on('reload', ({ ms }) => { gun.reload(ms); sfx.reload(); setAim(false); const r = $('reloading'); r.style.setProperty('--ms', `${ms}ms`); r.classList.remove('show'); void r.offsetWidth; r.classList.add('show'); });
  on('reloaded', () => { $('reloading').classList.remove('show'); drawAmmo(); });
  on('swap', ({ weapon }) => { gun.select(weapon); sfx.swap(); setAim(false); $('reloading').classList.remove('show'); drawAmmo(); });
  on('scan', () => { fx.scan(4000); sfx.scan(); $('scan').querySelector('em').textContent = m.scans; $('scan').disabled = !m.scans; });
  on('throw', () => { gun.toss(); sfx.throwIt(); buzz(20); drawGear(); });
  on('knock', ({ b, hard }) => { sfx.thud(hard, from(b.body.p)); if (b.body.p[1] < -1.2) drones.dust(b.body.p, hard); });
  if (m.invasion) wireDrones(on);
  on('boom', (b) => {
    const p = b.body.p, big = b.kind === 'grenade'; drones.blast(b.kind, p); sfx[b.kind](undefined, from(p)); if (big) sfx.boomTail(undefined, from(p)); buzz(big ? [70, 30, 50, 30, 30] : 40);
    if (m.invasion) { caughtUp = true; m.burst(b.kind, p); caughtUp = false; return; }
    m.blast(b.kind, detector.fresh(2000).filter((q) => caught(p, whereIs(q), b.kind)).map((q) => q.id));
  });
  on('flashed', (d) => { if (d.id !== undefined) fx.flashed(d.id); say(m.versus ? `You flashed ${d.name}` : 'Flashed +25', true); });
  on('over', (s) => { sfx.over(); finish(s); });
}

function say(text, big) {
  const d = document.createElement('div'); d.textContent = text; if (big) d.className = 'big';
  $('feed').append(d); setTimeout(() => d.remove(), 1700);
  while ($('feed').children.length > 2) $('feed').firstChild.remove();
}
function drawAmmo() {
  $('swap').dataset.to = match.weapon === 'carbine' ? 'marksman' : 'carbine'; // the button shows the blaster you'd get
  const n = match.ammo[match.weapon], w = match.spec, box = $('rounds');
  $('ammo').firstChild.textContent = n; $('ammo').lastChild.textContent = `/${w.mag}`;
  $('ammo').classList.toggle('low', n <= w.mag * 0.2); $('gunName').textContent = w.name; box.classList.toggle('big', w.mag < 12);
  if (box.children.length !== w.mag) box.replaceChildren(...Array.from({ length: w.mag }, () => document.createElement('i')));
  [...box.children].forEach((c, i) => c.classList.toggle('off', i < w.mag - n));
}
function drawGear() { for (const k of ['grenade', 'flash']) { $(k).querySelector('em').textContent = match.gear[k]; $(k).disabled = !match.gear[k]; } }
// The match clock moves once per frame. On a slow phone it can be well behind when a button is pressed, so catch up first.
function catchUp() { if (match?.versus) { const now = performance.now(); match.tick(Math.max(0, now - last)); last = Math.max(last, now); } }
/* Throwing. A quick tap lands the grenade by whoever is nearest the crosshair; holding shows the arc first. */
const lens = () => { const { w, h } = picture(); return Math.max(w, h) / 2 / Math.tan((CAMERA_DEG / 2) * Math.PI / 180); }; // camera pixels per unit of slope
const focal = () => lens() * view().scale;
/** Where a person stands, in metres. Shoulders are about 40 cm across, which gives the distance. */
function whereIs(p) {
  const { w } = picture(), f = lens(), d = (f * 0.4) / Math.max(1, bodyScale(p)), a = Math.atan2(look.dir[0], -look.dir[2]) + Math.atan(((p.box.x0 + p.box.x1) / 2 - w / 2) / f);
  return { x: Math.sin(a) * d, z: -Math.cos(a) * d, d };
}
/** People as round things a grenade can bounce off: chest and hips. */
const bodies = () => detector.fresh(600).flatMap((p) => { const { x, z } = whereIs(p); return [{ p: [x, -0.4, z], r: 0.32, soft: true }, { p: [x, -0.95, z], r: 0.28, soft: true }]; });
/** Which side a sound at this spot comes from. */
function from(p) {
  const [x, , z] = look.dir, d = Math.hypot(p[0], p[2]) || 1, side = (p[0] * -z + p[2] * x) / d / (Math.hypot(x, z) || 1), ahead = p[0] * x + p[2] * z;
  return { pan: Math.max(-1, Math.min(1, side * 1.1)), behind: ahead < 0, gain: Math.max(0.35, Math.min(1.1, 1.25 - d / 16)) };
}
let caughtUp = false; // while a blast is hitting drones, so they don't each shout as well
// Never closer than the nearest floor the camera can see.
const howFar = () => Math.max(5.5, nearest());
function nearest() {
  if (match.invasion) {
    const [x, y, z] = look.dir, off = (d) => Math.acos(Math.min(1, Math.sin(d.yaw) * Math.cos(d.pitch) * x + Math.sin(d.pitch) * y - Math.cos(d.yaw) * Math.cos(d.pitch) * z));
    return match.drones.filter((d) => off(d) < 0.4).sort((a, b) => off(a) - off(b))[0]?.dist ?? 7.5;
  }
  const { w } = picture(), off = (p) => Math.abs((p.box.x0 + p.box.x1) / 2 - w / 2), near = detector.fresh(600).filter((p) => off(p) < w * 0.25).sort((a, b) => off(a) - off(b))[0];
  return near ? whereIs(near).d : 7;
}
const HOLD_MS = 220;
function toss(kind, aimed) { catchUp(); match.throwIt(kind, launch(look.dir, aimed ? undefined : howFar())); }
// Timed by the touches themselves, so a phone that is running slowly doesn't mistake a tap for a hold.
const wind = (kind, e) => { if (match.gear[kind] && !match.out) holding = { kind, since: e?.timeStamp ?? performance.now() }; };
function letGo(kind, e) {
  const cancelled = e?.type === 'pointercancel';
  const h = holding; if (h?.kind !== kind) return;
  holding = null; const aimed = (e?.timeStamp ?? performance.now()) - h.since > HOLD_MS;
  if (playing() && !(cancelled && aimed)) toss(kind, aimed);
}
/** Draws thrown gear and blasts, in every kind of game. */
let shakeX = 0, shakeY = 0, shaken = false;
function drawWorld(dt) {
  look.update(screenAngle(), turn);
  if (holding && (!playing() || match.out || !match.gear[holding.kind])) holding = null;
  drones.aim = holding && performance.now() - holding.since > HOLD_MS ? { ...arc(look.dir), kind: holding.kind } : null;
  gun.ready = !!drones.aim;
  const on = !!match.invasion || match.thrown.length > 0 || drones.busy, box = $('world');
  if (box.hidden === on) box.hidden = !on;
  if (on) drones.render(match, look.q, focal(), dt);
  const k = calm ? 0 : drones.quake * 22, t = performance.now() / 1000;
  shakeX = k * Math.sin(t * 71); shakeY = k * Math.cos(t * 83);
  if (!k && !shaken) return;
  shaken = k > 0; const move = (x, y) => (k ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` : '');
  for (const id of ['world', 'fx']) $(id).style.transform = move(shakeX, shakeY);
  $('gun').style.transform = move(shakeX * -0.5, shakeY * 0.6);
}
// Flashed: one smooth fade to white and back. A second flashbang only makes it last longer, so the screen never flickers.
let blindAt = 0, sighted = 0;
function blind({ ms, from }) {
  if (!match?.versus) return;
  const now = performance.now(); if (now > sighted) blindAt = now;
  sighted = now + ms; sfx.flash(); sfx.ringing(ms / 1000); buzz([40, 30, 40]); say(`${from} flashed you`);
}
function drawBlind(now) {
  const box = $('blind'), on = !!match?.versus && now < sighted; if (box.hidden === on) box.hidden = !on;
  if (on) box.style.opacity = Math.max(0, Math.min(1, (now - blindAt) / 180, (sighted - now) / 1100)) * (calm ? 0.93 : 1);
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function setAim(on) { aiming = on; gun.aiming = on; $('aim').classList.toggle('on', on); }
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function showSheet(title, rows, primary, action) {
  $('sheetTitle').textContent = title;
  $('boardMsg').hidden = true;
  $('stats').replaceChildren(...rows.map(([k, v]) => { const d = document.createElement('div'), t = document.createElement('dt'), n = document.createElement('dd'); t.textContent = k; n.textContent = v; d.append(t, n); return d; }));
  $('primary').textContent = primary; onPrimary = action; firing = false; holding = null; hum([]); $('lesson').hidden = true; $('shareScore').hidden = true; $('fire').classList.remove('on'); screen_('sheet');
}
const accuracy = (s) => (s.shots ? `${Math.round((s.hits / s.shots) * 100)}%` : '0%');
const droneRows = (m) => [['Score', m.stats.score], ['Wave', `${Math.max(1, m.wave)} of 5`], ['Drones down', m.killed], ['Accuracy', accuracy(m.stats)]];
const rows = (s) => [['Score', s.score], ['Tags', s.tags], ['Head tags', s.headTags], ['Accuracy', s.shots ? `${Math.round((s.hits / s.shots) * 100)}%` : '0%']];
function pause() {
  if (!playing()) return;
  if (match.versus) { showSheet('Match still on', versusRows(), 'Resume', () => screen_(match.live ? 'play' : 'count')); return; }
  showSheet('Paused', match.invasion ? droneRows(match) : rows(match.stats), 'Resume', () => { last = performance.now(); if (match.invasion) { look.centre(); $('lesson').hidden = !match.practice; } screen_('play'); });
  if (match.invasion) { $('boardMsg').textContent = 'Drones in the wrong place? Point your phone where you want them, then tap Resume.'; $('boardMsg').hidden = false; }
}
function finish(s) {
  const best = +store.get('tagfield.best') || 0, record = s.score > best;
  if (record) store.set('tagfield.best', s.score);
  setAim(false);
  showSheet(record ? 'New best' : 'Time', [...rows(s), ['Best score', Math.max(best, s.score)]], 'Play again', startRound);
  finishClip();
}
$('primary').addEventListener('click', () => { unlock(); onPrimary(); });
function toMenu() {
  dropClip(); leaveRoom(); $('out').hidden = true; $('blind').hidden = true;
  if (match?.invasion) showBoard(); drones.clear(); look.stop(); hum([]); holding = null; $('stage').classList.remove('drones'); $('world').hidden = true;
  match = null; detector.stop(); closeCamera(video); fx.clear(); setAim(false); zoom = 1; wake?.release?.(); wake = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  gun.mode = 'menu'; gun.select(chosen, false); screen_('menu'); layout();
}
$('quit').addEventListener('click', toMenu);
$('pause').addEventListener('click', pause);
$('spin').addEventListener('click', () => { rotateCamera(90); detector.settle(); });
$('flip').addEventListener('click', () => { side = -side; store.set('tagfield.side', side); layout(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (room) { room.wake(); stayAwake(); } });

/* ---------- Drone Invasion ---------- */
look.onUpsideDown = () => { side = -side; store.set('tagfield.side', side); layout(); };
let easy = store.get('tagfield.easy') === '1', shownBoard = 'today', boardData = null, run = null;
// The older value comes first: every phone agrees on what it means.
const screenAngle = () => window.orientation ?? screen.orientation?.angle ?? 0;
const eye = new Eye();
look.onReversed = () => { store.set('tagfield.half', look.half); say('Direction corrected'); };
look.half = store.get('tagfield.half') === '180' ? 180 : 0;
radio('[data-easy]', (d) => { easy = d.easy === '1'; store.set('tagfield.easy', d.easy); });
radio('[data-board]', (d) => { shownBoard = d.board; drawBoard(); });
document.querySelectorAll('[data-easy]').forEach((b) => b.setAttribute('aria-checked', (b.dataset.easy === '1') === easy));
$('drones').addEventListener('click', () => { panel('invasion'); $('nick').value = store.get('tagfield.nick') || ''; $('droneMsg').textContent = DRONE_NOTE; $('menu').scrollTop = 0; showBoard(); });
$('droneBack').addEventListener('click', () => panel('home'));
const DRONE_NOTE = $('droneMsg').textContent;
async function showBoard() { drawBoard(); const b = await readBoard(); if (!b.error) boardData = b; else boardData ??= b; drawBoard(); }
function drawBoard() {
  const list = boardData?.[shownBoard]?.top, line = (t) => { const li = document.createElement('li'); li.className = 'none'; li.textContent = t; return li; };
  if (!list) { $('ranks').replaceChildren(line(boardData ? 'The leaderboard can’t be reached right now. You can still play.' : 'Loading…')); return; }
  $('ranks').replaceChildren(...(list.length ? list.map((r, i) => {
    const li = document.createElement('li'), el = (t, x) => { const e = document.createElement(t); e.textContent = x; return e; };
    if (r.you) li.className = 'you'; li.append(el('i', i + 1), el('b', r.name)); if (r.easy) li.append(el('small', 'Easy')); li.append(el('span', r.score.toLocaleString('en'))); return li;
  }) : [line(shownBoard === 'today' ? 'No scores yet today. Be the first!' : 'No scores yet. Be the first!')]));
}
$('launch').addEventListener('click', async () => {
  if (busy) return;
  // Phones only allow these straight after a tap, so they come before anything that waits.
  busy = true; unlock(); lockLandscape(); const moving = look.start();
  const msg = $('droneMsg'), nick = $('nick').value.trim(); store.set('tagfield.nick', nick); document.activeElement?.blur();
  $('launch').textContent = 'Starting…';
  try {
    if (nick) { run = await startRun(nick, easy); if (run.error === 'name') throw new Error('Please pick another nickname: 2 to 12 letters, nothing rude, no phone numbers.'); } else run = null;
    await moving; await openCamera(video); await startInvasion();
  } catch (e) { toMenu(); panel('invasion'); msg.textContent = e.message; $('menu').scrollTop = 0; }
  busy = false; $('launch').textContent = 'Start';
});
async function playDronesAgain() {
  if (busy) return; busy = true;
  const nick = store.get('tagfield.nick'); $('primary').textContent = 'Starting…';
  run = nick ? await startRun(nick, easy) : null;
  try { await startInvasion(); } finally { busy = false; }
}
async function startInvasion() {
  dropClip(); drones.clear(); setStage(new Invasion({ weapon: chosen, easy, practice: wantPractice, seed: Math.floor(Math.random() * 1e9) }));
  const mine = match; look.centre(); stayAwake();
  $('loading').textContent = 'Clear some space around you. Turn on the spot, don’t walk.'; $('loading').hidden = false;
  if (turn) { $('turnHint').hidden = false; await new Promise((r) => setTimeout(r, 2000)); $('turnHint').hidden = true; }
  for (const n of [3, 2, 1]) { if (match !== mine) return; $('count').textContent = n; sfx.tick(); await new Promise((r) => setTimeout(r, 900)); }
  $('loading').hidden = true; if (match !== mine) return;
  look.centre(); sfx.go(); last = performance.now(); screen_('play'); if (!match.practice) startClip();
  if (!look.moving && !match.practice) say('No motion sensor: turn slowly, or drag the screen');
  if (document.hidden) pause();
}
const spot = (o) => from([Math.sin(o.yaw) * Math.cos(o.pitch ?? 0) * o.dist, 0, -Math.cos(o.yaw) * Math.cos(o.pitch ?? 0) * o.dist]);
const HUM = { scout: 236, zig: 330, tank: 176, boss: 118 };
const hums = () => [...match.drones].sort((a, b) => a.dist - b.dist).slice(0, 3).map((d) => { const w = spot(d); return { ...w, gain: w.gain * Math.min(1, 9 / d.dist), pitch: HUM[d.kind] * (1 + 0.05 * Math.sin(d.t * 5)) }; });
const LESSONS = ['', 'Turn to find the drone', 'Hold Fire to shoot it', 'Tap Grenade, or hold it to aim', 'You’re ready!'];
let wantPractice = store.get('tagfield.trained') !== '1';
const drawPractice = () => { $('teach').textContent = `Practice first: ${wantPractice ? 'on' : 'off'}`; $('teach').setAttribute('aria-pressed', wantPractice); };
$('teach').addEventListener('click', () => { wantPractice = !wantPractice; drawPractice(); }); drawPractice();
$('skip').addEventListener('click', () => match?.begin?.());
function wireDrones(on) {
  const m = match; let toldAt = -1e9; const tell = (t, zone) => { if (Math.abs(m.elapsed - toldAt) < 600) return; toldAt = m.elapsed; fx.damage(t, zone); };
  on('wave', ({ wave, boss }) => { drawGear(); if (boss) { sfx.boss(); say('Boss! Hit the 3 glowing spots', true); } else { sfx.wave(); say(`Wave ${wave}`, true); if (wave === 4) say('Shields: use a grenade or flash'); } });
  on('lesson', ({ step }) => {
    const box = $('lesson'), tip = box.querySelector('span'); box.hidden = false; box.querySelector('b').textContent = step < 4 ? `Practice ${step} of 3` : 'Practice'; tip.textContent = LESSONS[step]; $('skip').hidden = step > 3;
    for (const [id, n] of [['fire', 2], ['grenade', 3]]) $(id).classList.toggle('here', step === n); if (step > 1) sfx.tagged();
    if (step === 1) { const [x, , z] = look.dir; setTimeout(() => { if (match === m && m.practice && m.lesson === 1 && look.dir[0] * x + look.dir[2] * z > 0.995) tip.textContent = look.moving ? 'Turn your whole body with the phone' : 'Turn slowly, or drag the screen. For better motion, reload and tap Allow'; }, 5000); }
  });
  on('begin', () => { $('lesson').hidden = true; for (const id of ['fire', 'grenade']) $(id).classList.remove('here'); store.set('tagfield.trained', '1'); wantPractice = false; drawPractice(); drawAmmo(); drawGear(); $('reloading').classList.remove('show'); startClip(); });
  on('cleared', () => { sfx.tagged(); say('Wave clear, shield +30'); });
  on('zap', (d) => sfx.zap(undefined, spot(d)));
  on('arrive', (d) => sfx.arrive(undefined, spot(d)));
  on('struck', (b) => { sfx.struck(undefined, spot({ ...b, dist: 3 })); buzz([50, 30, 50]); const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); });
  on('pop', (b) => { sfx.pop(undefined, spot(b)); drones.burst(b, 0.45); });
  on('dhit', ({ d, damage, note, core }) => {
    const zone = core !== undefined ? 'head' : 'body'; fx.marker(zone, d.hp <= 0.5); fx.sparks();
    if (note === 'armour') { tell('Aim for a glowing spot', zone); sfx.clank(); } else if (note === 'shield') { tell('Shield', zone); sfx.clank(); } else { fx.damage(damage, zone); sfx.hit(zone); }
  });
  on('core', ({ d, core }) => { const c = m.cores(d)[core]; drones.burst({ ...c, dist: d.dist - 1 }, 0.8, true); sfx.smash(); rec?.mark(); buzz(60); });
  on('stunned', () => sfx.pop());
  on('kill', ({ d, streak }) => {
    if (m.practice) { drones.burst(d, 0.8, true, caughtUp); sfx.smash(undefined, spot(d)); buzz(30); return; }
    drones.burst(d, d.kind === 'boss' ? 2.4 : 0.8, true, caughtUp && d.kind !== 'boss'); sfx.smash(undefined, spot(d)); buzz(d.kind === 'boss' ? [80, 40, 80, 40, 160] : [30, 30, 40]);
    if (d.kind === 'boss') { say('Boss down!', true); rec?.mark(); } else if (streak % 5 === 0) { say(`${streak} in a row!`, true); rec?.mark(); } else if (d.kind === 'tank' || m.killed === 1) rec?.mark();
  });
  on('ended', ({ won }) => { if (won) { rec?.mark(); sfx.win(); } else sfx.out(); firing = false; setAim(false); setTimeout(() => { if (match === m) endInvasion(m); }, won ? 1500 : 700); });
}
async function endInvasion(m) {
  const s = m.stats, best = +store.get('tagfield.drones') || 0, record = s.score > best; if (record) store.set('tagfield.drones', s.score);
  showSheet(m.won ? 'You beat the boss!' : 'Shield down', [...droneRows(m), ['Your best', Math.max(best, s.score)]], 'Play again', playDronesAgain);
  finishClip(); makeCard(m);
  const box = $('boardMsg'), tell = (t) => { if (match === m && document.body.dataset.screen === 'sheet') { box.textContent = t; box.hidden = false; } }, id = run?.run;
  if (!run) { tell('Add a nickname before you play to join the leaderboard.'); return; }
  run = null; const r = id ? await finishRun(id, { score: s.score, wave: Math.max(1, m.wave), won: m.won, ms: Math.round(m.elapsed) }) : { error: 'offline' };
  if (r.error) { tell('Your score couldn’t be added to the leaderboard this time.'); return; }
  boardData = r; makeCard(m, r); tell(`You’re number ${r.today.rank} today and number ${r.all.rank} of all time.`);
}
function drawDrones(dt) {
  if (held.size) look.drag((held.has('ArrowLeft') - held.has('ArrowRight')) * dt * 1.8, (held.has('ArrowUp') - held.has('ArrowDown')) * dt * 1.2, 1);
  if (look.reclined && !match.front) { say('Leaning back: drones stay in front of you'); match.gather(); } match.front = look.reclined;
  const slid = eye.look(video, picture(), performance.now());
  if (slid) { const f = lens(); if (look.raw) look.check(slid.x / f); else look.slide(slid.x / f, slid.y / f); }
  if (playing()) match.teach(look.dir);
}
function drawDroneHud() {
  const [fxx, , fz] = look.dir, yaw = Math.atan2(fxx, -fz), boss = match.drones.find((d) => d.kind === 'boss');
  $('clock').textContent = match.practice ? 'Practice' : match.wave ? `Wave ${match.wave}/5` : 'Get ready'; $('score').textContent = `${match.stats.score} pts`;
  $('mine').firstChild.style.width = `${match.shield}%`; $('mine').classList.toggle('low', match.shield <= 35);
  if ($('boss').hidden === !!boss) $('boss').hidden = !boss; if (boss) $('boss').querySelector('u').style.width = `${(boss.hp / boss.max) * 100}%`;
  drones.drawRadar(match, yaw);
  // Arrows at the edge of the screen: light balls first, then the nearest drones.
  const box = $('threats'), off = [...match.balls, ...match.drones].map((o) => ({ o, p: drones.project([Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), -Math.cos(o.yaw) * Math.cos(o.pitch)]) }))
    .filter(({ p }) => !p.ahead || p.x < 0 || p.x > sw || p.y < 0 || p.y > sh).sort((a, b) => a.o.dist - b.o.dist).slice(0, 3);
  while (box.children.length < 3) box.append(document.createElement('i'));
  [...box.children].forEach((e, i) => {
    const t = off[i]; if (e.hidden === !!t) e.hidden = !t; if (!t) return;
    let dx = t.p.x - sw / 2, dy = t.p.ahead ? t.p.y - sh / 2 : 0; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    const r = Math.min((sw / 2 - 240) / Math.max(1e-3, Math.abs(dx)), (sh / 2 - 60) / Math.max(1e-3, Math.abs(dy)));
    e.className = t.o.kind ? '' : 'ball'; e.style.transform = `translate(${sw / 2 + dx * r}px,${sh / 2 + dy * r}px) rotate(${Math.atan2(dy, dx)}rad)`;
  });
}
// Dragging turns the view where there are no motion sensors, and nudges it where there are.
let dragId = null, dragX = 0, dragY = 0;
hud.addEventListener('pointerdown', (e) => { if (match?.invasion && playing() && !e.target.closest('button')) { dragId = e.pointerId; dragX = e.clientX; dragY = e.clientY; } });
addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragId) return;
  const x = e.clientX - dragX, y = e.clientY - dragY; dragX = e.clientX; dragY = e.clientY;
  if (match?.invasion) look.drag(...(turn === 90 ? [y, -x] : turn === -90 ? [-y, x] : [x, y]), 1.4 / focal());
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (e.pointerId === dragId) dragId = null; });
const held = new Set();
addEventListener('keydown', (e) => { if (match?.invasion && e.key.startsWith('Arrow')) { e.preventDefault(); held.add(e.key); } }); addEventListener('keyup', (e) => held.delete(e.key));

/* ---------- a picture of the score to share ---------- */
// Drawn as soon as the game ends, because phones only open the share screen straight after a tap.
let card = null;
const LINK = `${location.origin}${location.pathname}`;
async function makeCard(m, ranks) {
  const W = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d'), F = '"Barlow Condensed", "Arial Narrow", sans-serif', ink = '#14110f', bone = '#f6f1e7'; c.width = W; c.height = H;
  try { await document.fonts.load(`700 80px ${F}`); } catch {}
  g.fillStyle = '#ff6a1f'; g.fillRect(0, 0, W, H);
  // Comic rays behind the drone.
  g.save(); g.translate(W / 2, 470); g.fillStyle = '#ff8644'; for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(1300, -115); g.lineTo(1300, 115); g.fill(); } g.restore();
  const text = (t, y, size, color = ink, w = 700) => { g.font = `${w} ${size}px ${F}`; g.textAlign = 'center'; while (g.measureText(t).width > W - 110) { size -= 4; g.font = `${w} ${size}px ${F}`; } g.fillStyle = color; g.fillText(t, W / 2, y); };
  text('Tagfield: Drone Invasion', 108, 74);
  if (match !== m) return;
  try { g.drawImage(drones.portrait(m.wave === 5 ? 'boss' : 'scout', 640), W / 2 - 320, 135, 640, 640); } catch (e) { console.warn(e); }
  g.fillStyle = ink; g.fillRect(0, 780, W, 370);
  text(m.stats.score.toLocaleString('en'), 960, 214, bone);
  const rank = ranks?.today.rank ? `Number ${ranks.today.rank} today` : '';
  text([store.get('tagfield.nick'), m.won ? 'Beat the boss' : `Reached wave ${Math.max(1, m.wave)} of 5`, rank].filter(Boolean).join('  •  '), 1042, 52, '#ffc53d');
  text(`${m.killed} drones down, ${accuracy(m.stats)} accuracy${m.easy ? ', Easy' : ''}`, 1108, 44, bone, 600);
  text('Can you beat me?', 1236, 88); text(LINK.replace(/^https?:\/\//, '').replace(/\/$/, ''), 1284, 34, ink, 600); text('Powered by iWarehouse', 1326, 30, ink, 600);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); if (match !== m || !blob) return;
  card = { file: new File([blob], `tagfield-score-${m.stats.score}.jpg`, { type: 'image/jpeg' }), text: `I scored ${m.stats.score.toLocaleString('en')} in Tagfield Drone Invasion. Can you beat me? ${LINK}?v=${BUILD}` };
  if (document.body.dataset.screen === 'sheet') $('shareScore').hidden = false;
}
$('shareScore').addEventListener('click', async () => {
  if (!card) return; const both = { files: [card.file], text: card.text };
  if (navigator.canShare?.(both)) { try { await navigator.share(both); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'), url = URL.createObjectURL(card.file); a.href = url; a.download = card.file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  try { await navigator.clipboard.writeText(card.text); $('boardMsg').textContent = 'Picture saved, and the message with the link is copied.'; $('boardMsg').hidden = false; } catch {}
});

/* ---------- highlight clips ---------- */
let rec = null, clip = null, canRecord = false, wantClips = store.get('tagfield.clips') !== 'off';
function drawRecSwitch() {
  for (const b of document.querySelectorAll('.rec')) { b.hidden = !canRecord; b.setAttribute('aria-pressed', wantClips); b.querySelector('span').textContent = wantClips ? 'Record my highlights: on' : 'Record my highlights: off'; }
}
Recorder.support().then((c) => { canRecord = !!c; drawRecSwitch(); });
document.querySelectorAll('.rec').forEach((b) => b.addEventListener('click', () => { wantClips = !wantClips; store.set('tagfield.clips', wantClips ? 'on' : 'off'); drawRecSwitch(); }));
listen((name, arg) => rec?.sound(name, arg));
function startClip() {
  dropClip();
  if (!canRecord || !wantClips) return;
  try { rec = new Recorder(sw / sh); } catch (e) { console.warn('Recording unavailable:', e.message); rec = null; }
  $('recDot').hidden = !rec;
}
function dropClip() {
  rec?.cancel(); rec = null; $('recDot').hidden = true;
  if (clip) URL.revokeObjectURL(clip.url); clip = null;
  $('clip').hidden = $('clipMsg').hidden = $('clipView').hidden = true; $('clipVideo').pause(); $('clipVideo').removeAttribute('src');
}
async function finishClip() {
  if (!rec) return;
  const r = rec; rec = null; $('recDot').hidden = true;
  const msg = $('clipMsg'); msg.textContent = 'Making your highlights…'; msg.hidden = false;
  let made = null; try { made = await r.finish(); } catch (e) { console.warn('Clip failed:', e); r.failed = true; }
  if (rec || document.body.dataset.screen !== 'sheet') return; // already playing again, or gone
  if (!made) { msg.textContent = r.failed ? 'The highlights couldn’t be saved this time.' : 'No tags this time, so no highlights.'; return; }
  clip = { ...made, url: URL.createObjectURL(made.file) }; msg.hidden = true;
  $('clip').textContent = `Watch my highlights (${Math.round(made.seconds)} seconds)`; $('clip').hidden = false;
}
$('clip').addEventListener('click', () => { const v = $('clipVideo'); v.src = clip.url; $('clipView').hidden = false; v.play().catch(() => {}); });
$('clipClose').addEventListener('click', () => { $('clipVideo').pause(); $('clipView').hidden = true; });
$('clipShare').addEventListener('click', async () => {
  const share = { files: [clip.file], title: 'Tagfield' };
  if (navigator.canShare?.(share)) { try { await navigator.share(share); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = clip.url; a.download = clip.file.name; a.click();
});
// Copies what the player sees: camera, effects, scope, blaster, then a few numbers and the mark.
function paintClip(g, W, H) {
  const k = Math.max(W / sw, H / sh), ox = (W - sw * k) / 2, oy = (H - sh * k) / 2, F = '"Barlow Condensed", sans-serif';
  const { rotate } = picture(), s = view().scale * k, vw = video.videoWidth, vh = video.videoHeight;
  g.save(); g.translate(W / 2, H / 2); g.rotate((rotate * Math.PI) / 180); g.drawImage(video, (-vw * s) / 2, (-vh * s) / 2, vw * s, vh * s); g.restore();
  if (!$('world').hidden) g.drawImage($('world'), ox, oy, sw * k, sh * k);
  g.drawImage($('fx'), ox, oy, sw * k, sh * k);
  const scoped = hud.classList.contains('scoped');
  if (scoped) {
    const r = Math.min(sw, sh) * 0.47 * k; g.fillStyle = '#070707'; g.beginPath(); g.rect(0, 0, W, H); g.arc(W / 2, H / 2, r, 0, 7, true); g.fill();
    g.strokeStyle = '#ff6a1f'; g.lineWidth = 4; g.beginPath(); g.arc(W / 2, H / 2, r * 0.94, 0, 7); g.stroke();
    g.strokeStyle = '#0b0c0d'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - r, H / 2); g.lineTo(W / 2 + r, H / 2); g.moveTo(W / 2, H / 2 - r); g.lineTo(W / 2, H / 2 + r); g.stroke();
  }
  g.drawImage($('gun'), ox, oy, sw * k, sh * k);
  if (!scoped) {
    g.fillStyle = $('cross').classList.contains('live') ? '#ff5a1f' : '#fff';
    if (hud.classList.contains('dot')) { g.beginPath(); g.arc(W / 2, H / 2, 5, 0, 7); g.fill(); } else for (const [x, y, w, h] of [[13, -1.5, 15, 3], [-28, -1.5, 15, 3], [-1.5, 13, 3, 15], [-1.5, -28, 3, 15]]) g.fillRect(W / 2 + x, H / 2 + y, w, h);
  }
  const text = (t, x, y, size, align = 'left', color = '#fff', w = 700) => { g.font = `${w} ${size}px ${F}`; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = size / 7; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); };
  text($('clock').textContent, 32, 54, 42); text($('score').textContent, 32, 84, 26);
  text(`${match.ammo[match.weapon]}/${match.spec.mag}`, W - 32, 54, 42, 'right');
  [...$('feed').children].slice(-2).forEach((d, i) => text(d.textContent, W / 2, 54 + i * 40, 40, 'center'));
  if (match.versus && match.live && match.out) { g.fillStyle = 'rgba(255,90,31,.85)'; g.fillRect(0, 0, W, H); g.fillStyle = '#14110f'; g.textAlign = 'center'; g.font = `700 ${H * 0.24}px ${F}`; g.fillText('Tagged out', W / 2, H * 0.57); }
  text('Tagfield', 32, H - 50, 34); text('Powered by iWarehouse', 32, H - 24, 20, 'left', '#fff', 600);
}

/* ---------- playing a friend ---------- */
let room = null, seen = null;
const BUILD = new URL(import.meta.url).searchParams.get('v') || '';
const panel = (id) => { document.body.dataset.panel = id; for (const p of ['home', 'invasion', 'join', 'room']) $(p).hidden = p !== id; };
const hashCode = () => (location.hash.slice(1).toUpperCase().match(/^[A-Z]{4}$/) || [''])[0];
function openJoin() {
  panel('join'); $('name').value = store.get('tagfield.name') || ''; $('code').value = hashCode();
  $('joinMsg').textContent = SERVER ? '' : 'Two-player isn’t switched on yet.';
}
$('friend').addEventListener('click', openJoin);
$('joinBack').addEventListener('click', () => panel('home'));
$('code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('create').addEventListener('click', async () => {
  if (!SERVER || busy) return;
  busy = true; $('joinMsg').textContent = 'Creating a room…';
  try { enter(await createRoom()); } catch (e) { $('joinMsg').textContent = e.message; }
  busy = false;
});
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault(); if (!SERVER) return;
  const code = $('code').value; document.activeElement?.blur();
  if (code.length === 4) enter(code); else $('joinMsg').textContent = 'The code is four letters.';
});
function enter(code) {
  const name = $('name').value.trim(); store.set('tagfield.name', name);
  room?.leave(); room = new Room(code, name); seen = null;
  const mine = room, on = (t, f) => mine.addEventListener(t, (e) => { if (room === mine) f(e.detail); });
  $('bigCode').textContent = code; $('players').replaceChildren(); $('roomMsg').textContent = 'Connecting…'; setReady(false); panel('room');
  history.replaceState(null, '', `#${code}`); stayAwake(); // a sleeping phone drops out of the room
  on('state', onState);
  on('hit', (d) => match?.confirmed?.(d));
  on('ouch', ouch);
  on('blind', blind);
  on('flashed', (d) => { if (match?.versus) match.emit('flashed', { id: match.seenAs.get(d.id), name: d.name }); });
  on('looks', () => { if (room.state) drawRoom(room.state); });
  on('feed', (d) => { if (match?.teams && d.from !== match.me.name && d.name !== match.me.name) say(`${d.from} tagged ${d.name}`); });
  on('lost', () => { $('roomMsg').textContent = 'Reconnecting…'; if (match?.versus) say('Reconnecting…'); });
  on('refused', (why) => { room = null; history.replaceState(null, '', location.pathname); if (match) toMenu(); openJoin(); $('joinMsg').textContent = why; });
}
function leaveRoom() { if (!room) return; room.leave(); room = null; seen = null; history.replaceState(null, '', location.pathname); panel('home'); }
$('leave').addEventListener('click', () => { leaveRoom(); closeCamera(video); });
$('share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?v=${BUILD}#${room.code}`; // the version keeps friends off an old saved copy
  try {
    if (navigator.share) await navigator.share({ title: 'Tagfield', text: `Join my Tagfield room: ${room.code}`, url });
    else { await navigator.clipboard.writeText(url); $('roomMsg').textContent = 'Link copied.'; }
  } catch (e) { if (e.name !== 'AbortError') $('roomMsg').textContent = `Tell them the code: ${room.code}`; }
});
let isReady = false;
function setReady(on) { isReady = on; $('ready').textContent = on ? 'Waiting for the others' : 'I’m ready'; $('ready').classList.toggle('waiting', on); }
$('ready').addEventListener('click', async () => {
  if (busy || !room) return;
  if (isReady) { setReady(false); room.send('ready', { value: false }); return; }
  const mine = room;
  busy = true; unlock(); lockLandscape(); look.start(true);
  try {
    $('ready').textContent = 'Starting camera'; await openCamera(video);
    $('ready').textContent = 'Getting ready…'; await load();
    if (room === mine) { setReady(true); room.send('ready', { value: true }); }
  } catch (e) { setReady(false); $('roomMsg').textContent = e.message; }
  busy = false;
});

function drawRoom(s) {
  const many = s.players.length > 2, el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
  const row = (p) => {
    const li = el('li'), status = !p.connected ? 'Offline' : p.ready ? 'Ready' : 'Not ready';
    li.append(el('b', p.name + (p.id === s.me?.id ? ' (you)' : '')), el('span', status));
    if (many && p.id !== s.me?.id && p.connected) { const c = el('button', p.scanned ? 'Rescan' : 'Scan', p.scanned ? 'done' : ''); c.setAttribute('aria-label', `${c.textContent} ${p.name}’s outfit`); c.onclick = () => scanOutfit(p); li.append(c); }
    else if (many && p.id === s.me?.id && !p.scanned) li.append(el('span', 'Needs a scan'));
    if (!p.connected && s.host) { const c = el('button', 'Remove'); c.onclick = () => room.send('kick', { id: p.id }); li.append(c); }
    return li;
  };
  const list = [];
  if (many) TEAMS.forEach((t, i) => {
    const mine = s.me?.team === i, head = el('li', undefined, i ? 'team blue' : 'team'), team = s.players.filter((p) => p.team === i);
    head.append(el('b', `${t.name} team${mine ? ' (yours)' : ''}`));
    if (!mine && team.length < 5) { const c = el('button', `Join ${t.name}`); c.onclick = () => room.send('team', { team: i }); head.append(c); }
    list.push(head, ...team.map(row));
  }); else { list.push(...s.players.map(row)); if (s.players.length < 2) list.push(el('li', 'Waiting for friends')); }
  $('players').replaceChildren(...list);
  const here = s.players.filter((p) => p.connected), left = here.filter((p) => !p.ready).length;
  $('roomMsg').textContent = {
    offline: `Waiting for ${s.players.filter((p) => !p.connected).map((p) => p.name).join(', ')} to come back. Ask them to open the page again.`,
    players: `Send the link or the code. Up to ${s.max} can join.`,
    teams: 'Both teams need at least one player.',
    scan: 'Scan everyone’s outfit so the game can tell you apart. One phone can do them all; someone else scans the person holding it.',
    ready: here.length > 2 ? `Most tags in 5 minutes wins. Waiting for ${left} to be ready.` : `First to ${s.goal} tags wins. Add a third player for teams.`,
  }[s.need] || '';
  const twins = many && alike(s.players);
  if (twins) $('roomMsg').textContent = `${twins[0].name} and ${twins[1].name} look alike to the camera. Have one of them change a jacket or shirt, then rescan.`;
}
function alike(players) {
  const l = players.filter((p) => room?.looks[p.id]).map((p) => [p, unpack(room.looks[p.id])]);
  for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) if (similarity(l[i][1], l[j][1]) > ALIKE) return [l[j][0], l[i][0]];
  return null;
}

/* ---------- scanning an outfit ---------- */
const SCAN_LOOKS = 12;
async function scanOutfit(p) {
  if (busy) return;
  busy = true; const mine = room, looks = [];
  try {
    $('roomMsg').textContent = 'Starting camera…'; await openCamera(video);
    $('roomMsg').textContent = 'Getting ready…'; await load();
  } catch (e) { $('roomMsg').textContent = e.message; busy = false; return; }
  busy = false; if (room !== mine || match) return;
  $('scanWho').textContent = `Point at ${p.name}`; $('scanTip').textContent = 'Ask them to stand 2 to 4 metres away.'; $('scanBar').firstChild.style.width = 0;
  screen_('scan'); zoom = 1; layout(); fx.clear(); detector.wantLooks = true;
  detector.onPeople = (people, now, size) => {
    const { w } = picture(), near = people.filter((q) => q.look && isUpright(q)).sort((a, b) => Math.abs(a.box.x0 + a.box.x1 - w) - Math.abs(b.box.x0 + b.box.x1 - w))[0];
    if (!near) { $('scanTip').textContent = people.length ? 'Step back until you see their whole body.' : 'Ask them to stand 2 to 4 metres away.'; return; }
    if (!hasLegs(near.look)) { $('scanTip').textContent = 'Step back until you see their knees.'; return; }
    if ((near.box.y1 - near.box.y0) / size < 0.35) { $('scanTip').textContent = 'Move closer.'; return; }
    $('scanTip').textContent = 'Hold still…'; fx.shield(near.id); looks.push(near.look); $('scanBar').firstChild.style.width = `${(looks.length / SCAN_LOOKS) * 100}%`;
    if (looks.length < SCAN_LOOKS) return;
    mine.send('look', { id: p.id, look: pack(average(looks)) }); sfx.tagged(); endScan();
  };
  detector.start(video, sides);
}
function endScan() { detector.stop(); fx.clear(); screen_('menu'); layout(); if (room?.state) drawRoom(room.state); }
$('scanStop').addEventListener('click', endScan);

const offline = new Set();
function onState(s) {
  const before = seen; seen = s.phase;
  if (s.me && s.me.ready !== isReady && !busy) { if (s.me.ready && !video.srcObject) room.send('ready', { value: false }); else setReady(s.me.ready); }
  drawRoom(s);
  if (s.phase === 'countdown' && document.body.dataset.screen === 'scan') endScan();
  if (s.phase === 'countdown' && before !== 'countdown') startVersus(s);
  else if (s.phase === 'live' && !match?.versus) { if (video.srcObject && loaded) startVersus(s); else { offerWayIn(s); return; } }
  if (!match?.versus) return;
  match.apply(s);
  if (s.phase === 'live' && document.body.dataset.screen === 'count') { $('count').textContent = ''; $('turnHint').hidden = true; sfx.go(); screen_('play'); startClip(); }
  if (s.phase === 'over' && before !== 'over') endVersus(s);
  if (s.phase === 'lobby') { const teams = match.teams; backToRoom(); $('roomMsg').textContent = teams ? 'The other team left, so the match ended.' : 'Your friend left the match.'; }
  for (const p of s.players) if (p.connected) offline.delete(p.id); else if (!offline.has(p.id) && s.phase === 'live') { offline.add(p.id); say(`${p.name} lost connection`); }
}
// The page was reloaded, or the phone slept, while the match went on. The camera needs a tap to start again.
function offerWayIn(s) {
  if (document.body.dataset.screen === 'sheet') return;
  showSheet('Match is on', [], 'Join in', async () => {
    if (busy) return; busy = true; unlock(); $('primary').textContent = 'Starting camera';
    try { await openCamera(video); await load(); if (room?.state?.phase === 'live') { screen_('menu'); onState(room.state); } else toMenu(); }
    catch (e) { $('sheetTitle').textContent = e.message; $('primary').textContent = 'Try again'; }
    busy = false;
  });
}
async function startVersus(s) {
  setReady(false); setStage(new VersusMatch({ room, weapon: chosen })); match.apply(s); $('out').hidden = true;
  detector.wantLooks = match.teams; detector.onPeople = (people, now) => match?.observe?.(people, now);
  detector.start(video, sides); stayAwake();
  const mine = match, begins = performance.now() + s.startsIn;
  $('turnHint').hidden = !turn;
  for (const n of [3, 2, 1]) {
    await new Promise((r) => setTimeout(r, Math.max(0, begins - n * 1000 - performance.now())));
    if (match !== mine || document.body.dataset.screen !== 'count' || mine.live) return;
    $('turnHint').hidden = true; $('count').textContent = n; sfx.tick();
  }
}
function ouch(d) {
  if (!match?.versus) return;
  match.me.shield = d.shield;
  const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
  if (d.tagged) { sfx.out(); buzz([80, 60, 160]); setAim(false); firing = false; $('fire').classList.remove('on'); } else { sfx.ouch(); buzz(40); }
}
function drawEnemies() {
  const now = performance.now(), list = match.enemies, box = $('enemies');
  while (box.children.length > list.length) box.lastChild.remove(); while (box.children.length < list.length) box.append(document.createElement('li'));
  list.forEach((p, i) => {
    const li = box.children[i], out = now < p.backAt, text = !p.connected ? `${p.name}: offline` : out ? `${p.name}: out ${Math.ceil((p.backAt - now) / 1000)}` : p.name;
    if (li.textContent === text) return;
    li.textContent = text; li.className = out ? 'out' : p.connected ? '' : 'off'; li.style.setProperty('--c', match.teams ? TEAMS[p.team].color : '#ff7a3d');
  });
}
function drawVersus() {
  drawEnemies();
  if (match.teams) {
    $('clock').textContent = mmss(match.endsAt ? Math.max(0, match.endsAt - performance.now()) : 300000);
    $('score').textContent = `Us ${match.scores[match.me.team]} – ${match.scores[1 - match.me.team]} Them`;
  } else { $('clock').textContent = `${match.me.tags} – ${match.foe.tags}`; $('score').textContent = `You vs ${match.foe.name}`; }
  $('mine').firstChild.style.width = `${match.me.shield}%`; $('mine').classList.toggle('low', match.me.shield <= 35);
  const out = match.live && match.out, box = $('out');
  if (box.hidden === out) { box.hidden = !out; if (!out) sfx.go(); }
  if (out) box.lastChild.textContent = `Back in ${Math.ceil((match.outUntil - performance.now()) / 1000)}`;
}
const versusRows = () => match.teams ? [['Us', match.scores[match.me.team]], ['Them', match.scores[1 - match.me.team]], ['Your tags', match.me.tags], ['Times out', match.me.outs]] : [['You', match.me.tags], [match.foe.name, match.foe.tags], ['Head tags', match.stats.headTags], ['Accuracy', match.stats.shots ? `${Math.round((match.stats.hits / match.stats.shots) * 100)}%` : '0%']];
function endVersus(s) {
  match.over = true; $('out').hidden = true; $('blind').hidden = true; setAim(false);
  if (s.won) sfx.tagged(); else sfx.over();
  const teams = s.mode === 'teams', best = [...s.players].sort((a, b) => b.tags - a.tags)[0];
  const title = !teams ? (s.won ? 'You win' : `${s.foe?.name ?? 'They'} won`) : s.won === null ? 'Draw' : `${TEAMS[s.won ? s.me.team : 1 - s.me.team].name} wins`;
  showSheet(title, teams && best?.tags ? [...versusRows(), [`Top: ${best.name}`, best.tags]] : versusRows(), 'Rematch', () => { backToRoom(); $('ready').click(); });
  finishClip();
}
// Back to the lobby with the room and the camera still open.
function backToRoom() {
  dropClip(); match = null; detector.stop(); fx.clear(); drones.clear(); holding = null; $('world').hidden = true; setAim(false); zoom = 1; $('out').hidden = true; $('blind').hidden = true; $('count').textContent = '';
  gun.mode = 'menu'; gun.select(chosen, false); screen_('menu'); layout(); panel('room'); setReady(false); if (room?.state) drawRoom(room.state);
}
if (hashCode()) openJoin();

/* ---------- controls ---------- */
function shoot() {
  if (!playing()) return;
  if (match.ammo[match.weapon] < 1 && !match.isReloading()) sfx.empty();
  const target = aimedAt();
  if (match.fire(target)) fx.beam(() => gun.muzzle(), !!target);
}
const press = (id, down, up) => {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!playing()) return; try { b.setPointerCapture(e.pointerId); } catch {} down(e); });
  for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, (e) => up?.(e));
  b.addEventListener('click', (e) => { if (e.detail === 0 && playing()) { down(); up?.(); } }); // keyboard and switch control
};
press('fire', () => { firing = true; $('fire').classList.add('on'); shoot(); }, () => { firing = false; $('fire').classList.remove('on'); });
press('aim', () => { if (!match.isReloading()) setAim(!aiming); });
press('reload', () => match.reload());
press('swap', () => match.swap());
press('scan', () => match.scan());
for (const k of ['grenade', 'flash']) press(k, (e) => wind(k, e), (e) => letGo(k, e));
addEventListener('keydown', (e) => {
  if (!playing() || e.repeat) return;
  const k = { ' ': () => { e.preventDefault(); firing = true; shoot(); }, f: () => setAim(!aiming), r: () => match.reload(), q: () => match.swap(), e: () => match.scan(), g: () => toss('grenade'), b: () => toss('flash'), Escape: pause }[e.key];
  if (k && !(e.key === ' ' && e.target.tagName === 'BUTTON')) k();
});
addEventListener('keyup', (e) => { if (e.key === ' ') firing = false; });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------- frame ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const gone = Math.max(0, now - last) / 1000, dt = Math.min(0.1, gone); last = Math.max(last, now);
  const mode = document.body.dataset.screen;
  if (mode === 'play') {
    if (!match.versus) match.tick(dt * 1000);
    if (firing && match.spec.auto) shoot();
  }
  if (mode === 'scan') { placeVideo(); fx.draw(detector.fresh(), view(), null); }
  if (mode === 'sheet' && match) placeVideo(); // so rotating the camera shows at once
  if (match && mode !== 'sheet' && mode !== 'scan') { drawWorld(dt); if (match.invasion) drawDrones(dt); }
  hum(mode === 'play' && match?.invasion ? hums() : []);
  if (match?.versus) match.tick(gone * 1000); // a match against a friend doesn't wait for anyone
  if (mode !== 'sheet' && mode !== 'scan') gun.render(dt);
  if (!match) return;
  const want = aiming ? match.spec.zoom : 1;
  zoom += (want - zoom) * Math.min(1, dt * 14); if (Math.abs(want - zoom) < 0.005) zoom = want;
  placeVideo();
  const scoped = aiming && match.weapon === 'marksman' && gun.aim > 0.8;
  $('scope').classList.toggle('show', scoped); hud.classList.toggle('scoped', scoped);
  hud.classList.toggle('dot', aiming && match.weapon === 'carbine');
  drawBlind(now);
  if (match.versus) drawVersus();
  else if (match.invasion) drawDroneHud();
  else {
    $('clock').textContent = match.length === Infinity ? mmss(match.elapsed) : mmss(match.timeLeft);
    $('score').textContent = `${match.stats.score} pts`;
  }
  const t = aimedAt(), friendly = !!(t && match.teams && !match.isFoe(t.id)), live = !!t && !friendly && !match.isOut(t.id);
  $('cross').classList.toggle('mate', friendly && !!match.whoIs(t.id));
  $('cross').classList.toggle('live', live); $('lock').classList.toggle('show', live && match.shieldOf(t.id) < 100);
  if (live) $('lock').firstChild.style.width = `${match.shieldOf(t.id)}%`;
  fx.draw(detector.fresh(), view(), match);
  if (rec && mode === 'play') rec.frame(paintClip, gone);
}
function placeVideo() {
  const rot = picture().rotate, sideways = rot % 180 !== 0;
  video.style.width = sideways ? `${sh}px` : '100%'; video.style.height = sideways ? `${sw}px` : '100%';
  video.style.transform = `translate(calc(-50% + ${shakeX.toFixed(1)}px), calc(-50% + ${shakeY.toFixed(1)}px)) rotate(${rot}deg) scale(${zoom.toFixed(3)})`;
}
function layout() {
  const W = document.body.clientWidth, H = document.body.clientHeight, stage = $('stage');
  turn = !['menu', 'scan'].includes(document.body.dataset.screen) && upright() ? side : 0;
  [sw, sh] = turn ? [H, W] : [W, H];
  stage.style.width = `${sw}px`; stage.style.height = `${sh}px`;
  stage.style.setProperty('--turn', `${turn}deg`); stage.dataset.turn = turn; $('flip').hidden = !turn;
  gun.resize(); fx.resize(); drones.resize(sw, sh);
}
// Android can really lock to landscape, in full screen. Elsewhere this does nothing and the stage turns instead.
async function lockLandscape() {
  if (!/Android/i.test(navigator.userAgent)) return;
  try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch {}
}
layout(); addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));
requestAnimationFrame(frame);
