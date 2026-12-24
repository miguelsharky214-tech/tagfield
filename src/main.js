import { Match, WEAPONS } from './match.js?v=my1f93tm';
import { Detector } from './detector.js?v=my1f93tm';
import { pickTarget } from './hit.js?v=my1f93tm';
import { BlasterView } from './blaster.js?v=my1f93tm';
import { Fx } from './fx.js?v=my1f93tm';
import { openCamera, closeCamera } from './camera.js?v=my1f93tm';
import { sfx, unlock, buzz } from './audio.js?v=my1f93tm';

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
function picture() {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  return turn && vh > vw ? { w: vh, h: vw, rotate: -turn } : { w: vw, h: vh, rotate: 0 };
}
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
  busy = false; $('start').removeAttribute('aria-busy'); $('startLabel').textContent = 'Start round';
});

/* ---------- a round ---------- */
async function startRound() {
  match = new Match({ seconds, weapon: chosen });
  wire(match); fx.clear(); setAim(false);
  gun.mode = 'play'; gun.select(chosen, false); $('feed').replaceChildren();
  drawAmmo(); $('scan').disabled = false; $('scan').querySelector('em').textContent = match.scans;
  $('reloading').classList.remove('show');
  screen_('count'); layout();
  const mine = match; $('count').textContent = '';
  // The camera is already live behind this, so a slow first load never looks like a freeze.
  if (!loaded) { $('loading').hidden = false; showProgress(); $('turnHint').hidden = !turn; }
  try { await load(); } finally { $('loading').hidden = true; $('turnHint').hidden = true; }
  if (match !== mine) return;
  detector.start(video, sides);
  navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {});
  if (turn) { $('turnHint').hidden = false; await new Promise((r) => setTimeout(r, 2000)); $('turnHint').hidden = true; if (match !== mine) return; }
  for (const n of [3, 2, 1]) { $('count').textContent = n; sfx.tick(); await new Promise((r) => setTimeout(r, 700)); if (match !== mine) return; }
  sfx.go(); last = performance.now(); screen_('play');
  if (document.hidden) pause();
}

function wire(m) {
  const on = (t, f) => m.addEventListener(t, (e) => f(e.detail));
  on('fire', () => { gun.fire(); sfx.fire(m.weapon); buzz(m.weapon === 'marksman' ? 45 : 14); drawAmmo(); });
  on('hit', (d) => { fx.marker(d.zone, d.shield === 0); fx.damage(d.damage, d.zone); fx.sparks(); fx.shield(d.id); sfx.hit(d.zone); });
  on('tagged', (d) => { sfx.tagged(); buzz([30, 40, 60]); say(d.zone === 'head' ? 'Head tag +100' : 'Tag +100', true); if (d.streak > 1 && d.streak % 3 === 0) say(`${d.streak} tags this round`); });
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
function pause() { if (playing()) showSheet('Paused', rows(match.stats), 'Resume', () => { last = performance.now(); screen_('play'); }); }
function finish(s) {
  const best = +store.get('tagfield.best') || 0, record = s.score > best;
  if (record) store.set('tagfield.best', s.score);
  setAim(false);
  showSheet(record ? 'New best' : 'Time', [...rows(s), ['Best score', Math.max(best, s.score)]], 'Play again', startRound);
}
$('primary').addEventListener('click', () => { unlock(); onPrimary(); });
function toMenu() {
  match = null; detector.stop(); closeCamera(video); fx.clear(); setAim(false); zoom = 1; wake?.release?.(); wake = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  gun.mode = 'menu'; gun.select(chosen, false); screen_('menu'); layout();
}
$('quit').addEventListener('click', toMenu);
$('pause').addEventListener('click', pause);
$('flip').addEventListener('click', () => { side = -side; store.set('tagfield.side', side); layout(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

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
    match.tick(dt * 1000);
    if (firing && match.spec.auto) shoot();
  }
  if (mode !== 'sheet') gun.render(dt);
  if (!match) return;
  const want = aiming ? match.spec.zoom : 1;
  zoom += (want - zoom) * Math.min(1, dt * 14); if (Math.abs(want - zoom) < 0.005) zoom = want;
  const rot = picture().rotate;
  video.style.width = rot ? `${sh}px` : '100%'; video.style.height = rot ? `${sw}px` : '100%';
  video.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(${zoom.toFixed(3)})`;
  const scoped = aiming && match.weapon === 'marksman' && gun.aim > 0.8;
  $('scope').classList.toggle('show', scoped); hud.classList.toggle('scoped', scoped);
  hud.classList.toggle('dot', aiming && match.weapon === 'carbine');
  $('clock').textContent = match.length === Infinity ? mmss(match.elapsed) : mmss(match.timeLeft);
  $('score').textContent = match.stats.score;
  const t = aimedAt(), live = !!t && !match.isOut(t.id);
  $('cross').classList.toggle('live', live); $('lock').classList.toggle('show', live && match.shieldOf(t.id) < 100);
  if (live) $('lock').firstChild.style.width = `${match.shieldOf(t.id)}%`;
  fx.draw(detector.fresh(), view(), match);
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
