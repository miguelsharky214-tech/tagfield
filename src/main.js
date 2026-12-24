import { VersusMatch } from './versus.js?v=my1h7le4';
import { Room, createRoom } from './net.js?v=my1h7le4';
import { SERVER } from './config.js?v=my1h7le4';
import { Match } from './match.js?v=my1h7le4';
import { Detector } from './detector.js?v=my1h7le4';
import { pickTarget } from './hit.js?v=my1h7le4';
import { BlasterView } from './blaster.js?v=my1h7le4';
import { Fx } from './fx.js?v=my1h7le4';
import { openCamera, closeCamera } from './camera.js?v=my1h7le4';
import { sfx, unlock, buzz } from './audio.js?v=my1h7le4';

const $ = (id) => document.getElementById(id);
const video = $('cam'), hud = $('hud');
const detector = new Detector(), gun = new BlasterView($('gun')), fx = new Fx($('fx'));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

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
  return !turn && video.videoHeight > video.videoWidth && matchMedia('(pointer: coarse)').matches ? -90 : 0;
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
  busy = true; unlock(); lockLandscape();
  $('start').setAttribute('aria-busy', 'true'); $('note').className = ''; $('note').textContent = NOTE;
  try {
    $('startLabel').textContent = 'Starting camera';
    await openCamera(video);
    await startRound();
  } catch (e) { toMenu(); $('note').textContent = e.message; $('note').className = 'bad'; }
  busy = false; $('start').removeAttribute('aria-busy'); $('startLabel').textContent = 'Start solo round';
});

/* ---------- a round ---------- */
function setStage(m) {
  match = m; wire(match); fx.clear(); setAim(false);
  gun.mode = 'play'; gun.select(chosen, false); $('feed').replaceChildren();
  drawAmmo(); $('scan').disabled = false; $('scan').querySelector('em').textContent = match.scans;
  $('reloading').classList.remove('show');
  screen_('count'); layout();
  $('count').textContent = '';
  hud.classList.toggle('versus', !!m.versus);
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
  sfx.go(); last = performance.now(); screen_('play');
  if (document.hidden) pause();
}

const stayAwake = () => navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {});

function wire(m) {
  const on = (t, f) => m.addEventListener(t, (e) => f(e.detail));
  on('fire', () => { gun.fire(); sfx.fire(m.weapon); buzz(m.weapon === 'marksman' ? 45 : 14); drawAmmo(); });
  on('hit', (d) => { fx.marker(d.zone, d.shield === 0); fx.damage(d.damage, d.zone); fx.sparks(); fx.shield(d.id); sfx.hit(d.zone); });
  on('tagged', (d) => { sfx.tagged(); buzz([30, 40, 60]); say(m.versus ? `You tagged ${m.foe.name}` : d.zone === 'head' ? 'Head tag +100' : 'Tag +100', true); if (d.streak > 1 && d.streak % 3 === 0) say(`${d.streak} tags this round`); });
  on('reload', ({ ms }) => { gun.reload(ms); sfx.reload(); setAim(false); const r = $('reloading'); r.style.setProperty('--ms', `${ms}ms`); r.classList.remove('show'); void r.offsetWidth; r.classList.add('show'); });
  on('reloaded', () => { $('reloading').classList.remove('show'); drawAmmo(); });
  on('swap', ({ weapon }) => { gun.select(weapon); sfx.swap(); setAim(false); $('reloading').classList.remove('show'); drawAmmo(); });
  on('scan', () => { fx.scan(4000); sfx.scan(); $('scan').querySelector('em').textContent = m.scans; $('scan').disabled = !m.scans; });
  on('over', (s) => { sfx.over(); finish(s); });
}

function say(text, big) {
  const d = document.createElement('div'); d.textContent = text; if (big) d.className = 'big';
  $('feed').append(d); setTimeout(() => d.remove(), 1700);
  while ($('feed').children.length > 2) $('feed').firstChild.remove();
}
function drawAmmo() {
  const n = match.ammo[match.weapon], w = match.spec, box = $('rounds');
  $('ammo').firstChild.textContent = n; $('ammo').lastChild.textContent = `/${w.mag}`;
  $('ammo').classList.toggle('low', n <= w.mag * 0.2); $('gunName').textContent = w.name; box.classList.toggle('big', w.mag < 12);
  if (box.children.length !== w.mag) box.replaceChildren(...Array.from({ length: w.mag }, () => document.createElement('i')));
  [...box.children].forEach((c, i) => c.classList.toggle('off', i < w.mag - n));
}
function setAim(on) { aiming = on; gun.aiming = on; $('aim').classList.toggle('on', on); }
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function showSheet(title, rows, primary, action) {
  $('sheetTitle').textContent = title;
  $('stats').replaceChildren(...rows.map(([k, v]) => { const d = document.createElement('div'), t = document.createElement('dt'), n = document.createElement('dd'); t.textContent = k; n.textContent = v; d.append(t, n); return d; }));
  $('primary').textContent = primary; onPrimary = action; firing = false; $('fire').classList.remove('on'); screen_('sheet');
}
const rows = (s) => [['Score', s.score], ['Tags', s.tags], ['Head tags', s.headTags], ['Accuracy', s.shots ? `${Math.round((s.hits / s.shots) * 100)}%` : '0%']];
function pause() {
  if (!playing()) return;
  if (match.versus) { showSheet('Match still on', versusRows(), 'Resume', () => screen_(match.live ? 'play' : 'count')); return; }
  showSheet('Paused', rows(match.stats), 'Resume', () => { last = performance.now(); screen_('play'); });
}
function finish(s) {
  const best = +store.get('tagfield.best') || 0, record = s.score > best;
  if (record) store.set('tagfield.best', s.score);
  setAim(false);
  showSheet(record ? 'New best' : 'Time', [...rows(s), ['Best score', Math.max(best, s.score)]], 'Play again', startRound);
}
$('primary').addEventListener('click', () => { unlock(); onPrimary(); });
function toMenu() {
  leaveRoom(); $('out').hidden = true;
  match = null; detector.stop(); closeCamera(video); fx.clear(); setAim(false); zoom = 1; wake?.release?.(); wake = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  gun.mode = 'menu'; gun.select(chosen, false); screen_('menu'); layout();
}
$('quit').addEventListener('click', toMenu);
$('pause').addEventListener('click', pause);
$('spin').addEventListener('click', () => { rotateCamera(90); detector.settle(); });
$('flip').addEventListener('click', () => { side = -side; store.set('tagfield.side', side); layout(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

/* ---------- playing a friend ---------- */
let room = null, seen = null;
const panel = (id) => { for (const p of ['home', 'join', 'room']) $(p).hidden = p !== id; };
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
  history.replaceState(null, '', `#${code}`);
  on('state', onState);
  on('hit', (d) => match?.confirmed?.(d));
  on('ouch', ouch);
  on('lost', () => { $('roomMsg').textContent = 'Reconnecting…'; if (match?.versus) say('Reconnecting…'); });
  on('refused', (why) => { room = null; history.replaceState(null, '', location.pathname); if (match) toMenu(); openJoin(); $('joinMsg').textContent = why; });
}
function leaveRoom() { if (!room) return; room.leave(); room = null; seen = null; history.replaceState(null, '', location.pathname); panel('home'); }
$('leave').addEventListener('click', () => { leaveRoom(); closeCamera(video); });
$('share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#${room.code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Tagfield', text: `Join my Tagfield room: ${room.code}`, url });
    else { await navigator.clipboard.writeText(url); $('roomMsg').textContent = 'Link copied.'; }
  } catch (e) { if (e.name !== 'AbortError') $('roomMsg').textContent = `Tell them the code: ${room.code}`; }
});
let isReady = false;
function setReady(on) { isReady = on; $('ready').textContent = on ? 'Waiting for your friend' : 'I’m ready'; $('ready').classList.toggle('waiting', on); }
$('ready').addEventListener('click', async () => {
  if (busy || !room) return;
  if (isReady) { setReady(false); room.send('ready', { value: false }); return; }
  const mine = room;
  busy = true; unlock(); lockLandscape();
  try {
    $('ready').textContent = 'Starting camera'; await openCamera(video);
    $('ready').textContent = 'Getting ready…'; await load();
    if (room === mine) { setReady(true); room.send('ready', { value: true }); }
  } catch (e) { setReady(false); $('roomMsg').textContent = e.message; }
  busy = false;
});

function onState(s) {
  const before = seen; seen = s.phase;
  $('players').replaceChildren(...[[s.me, ' (you)'], [s.foe, '']].map(([p, tail]) => {
    const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('span');
    b.textContent = p ? p.name + tail : 'Waiting for a friend'; i.textContent = !p ? '' : !p.connected ? 'Offline' : p.ready ? 'Ready' : 'Not ready';
    li.append(b, i); return li;
  }));
  $('roomMsg').textContent = s.foe ? `First to ${s.goal} tags wins.` : 'Send them the link or the code.';
  if (s.phase === 'countdown' && before !== 'countdown') startVersus(s);
  else if (s.phase === 'live' && !match?.versus) { room.leave(); room = null; toMenu(); openJoin(); $('joinMsg').textContent = 'The page reloaded in the middle of a match. Join a new room to play again.'; return; }
  if (!match?.versus) return;
  match.apply(s);
  if (s.phase === 'live' && before === 'countdown') { $('count').textContent = ''; $('turnHint').hidden = true; sfx.go(); if (document.body.dataset.screen === 'count') screen_('play'); }
  if (s.phase === 'over' && before !== 'over') endVersus(s);
  if (s.phase === 'over' && s.foe?.ready) say('');
  if (s.phase === 'lobby') { const gone = !s.foe; backToRoom(); if (gone) $('roomMsg').textContent = 'Your friend left the match.'; }
  if (s.foe && !s.foe.connected && s.phase === 'live') say(`${s.foe.name} lost connection`);
}
async function startVersus(s) {
  setReady(false); setStage(new VersusMatch({ room, weapon: chosen })); match.apply(s); $('out').hidden = true;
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
function drawVersus() {
  $('clock').textContent = `${match.me.tags} – ${match.foe.tags}`;
  $('score').textContent = `You vs ${match.foe.name}`;
  $('mine').firstChild.style.width = `${match.me.shield}%`; $('mine').classList.toggle('low', match.me.shield <= 35);
  const out = match.live && match.out, box = $('out');
  if (box.hidden === out) { box.hidden = !out; if (!out) sfx.go(); }
  if (out) box.lastChild.textContent = `Back in ${Math.ceil((match.outUntil - performance.now()) / 1000)}`;
}
const versusRows = () => [['You', match.me.tags], [match.foe.name, match.foe.tags], ['Head tags', match.stats.headTags], ['Accuracy', match.stats.shots ? `${Math.round((match.stats.hits / match.stats.shots) * 100)}%` : '0%']];
function endVersus(s) {
  match.over = true; $('out').hidden = true; setAim(false);
  if (s.won) sfx.tagged(); else sfx.over();
  showSheet(s.won ? 'You win' : `${s.foe?.name ?? 'They'} won`, versusRows(), 'Rematch', () => { backToRoom(); $('ready').click(); });
}
// Back to the lobby with the room and the camera still open.
function backToRoom() {
  match = null; detector.stop(); fx.clear(); setAim(false); zoom = 1; $('out').hidden = true; $('count').textContent = '';
  gun.mode = 'menu'; gun.select(chosen, false); screen_('menu'); layout(); panel('room'); setReady(false);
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
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!playing()) return; try { b.setPointerCapture(e.pointerId); } catch {} down(); });
  for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => up?.());
  b.addEventListener('click', (e) => { if (e.detail === 0 && playing()) { down(); up?.(); } }); // keyboard and switch control
};
press('fire', () => { firing = true; $('fire').classList.add('on'); shoot(); }, () => { firing = false; $('fire').classList.remove('on'); });
press('aim', () => { if (!match.isReloading()) setAim(!aiming); });
press('reload', () => match.reload());
press('swap', () => match.swap());
press('scan', () => match.scan());
addEventListener('keydown', (e) => {
  if (!playing() || e.repeat) return;
  const k = { ' ': () => { e.preventDefault(); firing = true; shoot(); }, f: () => setAim(!aiming), r: () => match.reload(), q: () => match.swap(), e: () => match.scan(), Escape: pause }[e.key];
  if (k && !(e.key === ' ' && e.target.tagName === 'BUTTON')) k();
});
addEventListener('keyup', (e) => { if (e.key === ' ') firing = false; });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------- frame ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const mode = document.body.dataset.screen;
  if (mode === 'play') {
    if (!match.versus) match.tick(dt * 1000);
    if (firing && match.spec.auto) shoot();
  }
  if (mode === 'sheet' && match) placeVideo(); // so rotating the camera shows at once
  if (match?.versus) match.tick(dt * 1000); // a match against a friend doesn't wait for anyone
  if (mode !== 'sheet') gun.render(dt);
  if (!match) return;
  const want = aiming ? match.spec.zoom : 1;
  zoom += (want - zoom) * Math.min(1, dt * 14); if (Math.abs(want - zoom) < 0.005) zoom = want;
  placeVideo();
  const scoped = aiming && match.weapon === 'marksman' && gun.aim > 0.8;
  $('scope').classList.toggle('show', scoped); hud.classList.toggle('scoped', scoped);
  hud.classList.toggle('dot', aiming && match.weapon === 'carbine');
  if (match.versus) drawVersus();
  else {
    $('clock').textContent = match.length === Infinity ? mmss(match.elapsed) : mmss(match.timeLeft);
    $('score').textContent = `${match.stats.score} pts`;
  }
  const t = aimedAt(), live = !!t && !match.isOut(t.id);
  $('cross').classList.toggle('live', live); $('lock').classList.toggle('show', live && match.shieldOf(t.id) < 100);
  if (live) $('lock').firstChild.style.width = `${match.shieldOf(t.id)}%`;
  fx.draw(detector.fresh(), view(), match);
}
function placeVideo() {
  const rot = picture().rotate, sideways = rot % 180 !== 0;
  video.style.width = sideways ? `${sh}px` : '100%'; video.style.height = sideways ? `${sw}px` : '100%';
  video.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(${zoom.toFixed(3)})`;
}
function layout() {
  const W = document.body.clientWidth, H = document.body.clientHeight, stage = $('stage');
  turn = document.body.dataset.screen !== 'menu' && upright() ? side : 0;
  [sw, sh] = turn ? [H, W] : [W, H];
  stage.style.width = `${sw}px`; stage.style.height = `${sh}px`;
  stage.style.setProperty('--turn', `${turn}deg`); stage.dataset.turn = turn; $('flip').hidden = !turn;
  gun.resize(); fx.resize();
}
// Android can really lock to landscape, in full screen. Elsewhere this does nothing and the stage turns instead.
async function lockLandscape() {
  if (!/Android/i.test(navigator.userAgent)) return;
  try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch {}
}
layout(); addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));
requestAnimationFrame(frame);
