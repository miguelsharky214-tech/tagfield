// 2D layer above the camera: beams, hit markers, and the light shield that wraps a tagged player.
import { KP, LIMBS, TORSO, MIN_KP, bodyScale, headCircle } from './hit.js?v=my32m242';

const ICE = '#8fe9ff', ORANGE = '#ff5a1f', WHITE = '#ffffff';
const ok = (k) => k.s >= MIN_KP;

export class Fx {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.layer = document.createElement('canvas'); this.lg = this.layer.getContext('2d');
    this.items = []; this.shields = new Map(); this.scanUntil = 0; this.resize();
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, 2); this.w = this.c.clientWidth; this.h = this.c.clientHeight;
    for (const c of [this.c, this.layer]) { c.width = this.w * d; c.height = this.h * d; }
    this.g.setTransform(d, 0, 0, d, 0, 0); this.lg.setTransform(d, 0, 0, d, 0, 0);
  }
  clear() { this.items = []; this.shields.clear(); this.dazed?.clear(); this.scanUntil = 0; }
  /** `muzzle` is a function, so the beam stays on the barrel while the blaster recoils. */
  beam(muzzle, hit) { const now = performance.now(); this.items.push({ t: now, life: 110, kind: 'beam', muzzle, hit }); }
  marker(zone, tagged) { this.items.push({ t: performance.now(), life: tagged ? 420 : 200, kind: 'marker', zone, tagged }); }
  damage(n, zone) { this.items.push({ t: performance.now(), life: 650, kind: 'num', n, zone, dx: 26 + Math.random() * 16, dy: -14 - Math.random() * 18 }); }
  sparks() { const p = Array.from({ length: 9 }, () => ({ a: Math.random() * 6.283, v: 40 + Math.random() * 110 })); this.items.push({ t: performance.now(), life: 260, kind: 'sparks', p }); }
  shield(id) { this.shields.set(id, performance.now()); }
  scan(ms) { this.scanUntil = performance.now() + ms; this.items.push({ t: performance.now(), life: 750, kind: 'sweep' }); }

  #body(p, view, color) {
    const g = this.lg, S = (k) => [view.x(k.x), view.y(k.y)], s = bodyScale(p) * view.scale;
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = color;
    g.lineWidth = s * 0.36;
    for (const [a, b] of LIMBS) if (ok(p.kp[a]) && ok(p.kp[b])) { g.beginPath(); g.moveTo(...S(p.kp[a])); g.lineTo(...S(p.kp[b])); g.stroke(); }
    const torso = TORSO.map((i) => p.kp[i]).filter(ok);
    if (torso.length > 1) { g.beginPath(); torso.forEach((k, i) => (i ? g.lineTo(...S(k)) : g.moveTo(...S(k)))); g.closePath(); g.lineWidth = s * 0.4; g.stroke(); g.fill(); }
    const h = headCircle(p);
    if (h) {
      const [x, y] = S(h); g.beginPath(); g.ellipse(x, y, h.r * view.scale * 0.92, h.r * view.scale * 1.15, 0, 0, 7); g.fill();
      if (ok(p.kp[KP.shL]) && ok(p.kp[KP.shR])) { g.beginPath(); g.moveTo(x, y); g.lineTo((view.x(p.kp[5].x) + view.x(p.kp[6].x)) / 2, (view.y(p.kp[5].y) + view.y(p.kp[6].y)) / 2); g.stroke(); }
    }
  }
  /** Fill the silhouette, then cut most of the middle away so a bright rim is left. */
  #silhouette(p, view, color, alpha) {
    const g = this.lg;
    g.save(); g.clearRect(0, 0, this.w, this.h);
    this.#body(p, view, color);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,.22)';
    const step = Math.max(5, bodyScale(p) * view.scale * 0.1), off = (performance.now() / 28) % step;
    for (let y = off; y < this.h; y += step) g.fillRect(0, y, this.w, step * 0.28);
    g.restore();
    this.g.save(); this.g.globalAlpha = alpha; this.g.globalCompositeOperation = 'screen';
    this.g.drawImage(this.layer, 0, 0, this.w, this.h); this.g.restore();
  }
  flashed(id) { this.dazed ??= new Map(); this.dazed.set(id, performance.now()); }
  draw(people, view, match) {
    const g = this.g, now = performance.now(), cx = this.w / 2, cy = this.h / 2;
    g.clearRect(0, 0, this.w, this.h);
    for (const p of people) {
      const out = match?.isOut(p.id), age = now - (this.shields.get(p.id) ?? -1e9);
      if (out) this.#silhouette(p, view, ORANGE, 0.62);
      else if (age < 320) this.#silhouette(p, view, ICE, 0.75 * (1 - age / 320));
      else if (now - (this.dazed?.get(p.id) ?? -1e9) < 3000) this.#silhouette(p, view, WHITE, 0.55 * (1 - (now - this.dazed.get(p.id)) / 3000));
      else if (now < this.scanUntil) this.#silhouette(p, view, ICE, 0.34 * Math.min(1, (this.scanUntil - now) / 500));
      if (out) {
        const x = view.x((p.box.x0 + p.box.x1) / 2), y = Math.max(74, view.y(p.box.y0) - 12);
        g.font = '700 22px "Barlow Condensed", sans-serif'; const w = g.measureText('Tagged out').width + 20;
        g.fillStyle = ORANGE; g.fillRect(x - w / 2, y - 24, w, 30); g.fillStyle = '#14110f'; g.textAlign = 'center'; g.fillText('Tagged out', x, y - 2);
      } else {
        const tag = match?.label?.(p.id);
        if (tag) {
          const x = view.x((p.box.x0 + p.box.x1) / 2), y = Math.max(74, view.y(p.box.y0) - 10);
          g.font = '700 19px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; const w = g.measureText(tag.text).width + 16;
          g.fillStyle = tag.color; g.fillRect(x - w / 2, y - 20, w, 25); g.fillStyle = '#14110f'; g.fillText(tag.text, x, y - 2);
        }
      }
    }
    this.items = this.items.filter((i) => now - i.t < i.life);
    for (const i of this.items) {
      const q = (now - i.t) / i.life, f = 1 - q;
      g.save(); g.globalAlpha = f;
      if (i.kind === 'beam') {
        i.from = i.muzzle();
        const tail = q * 0.7, x0 = i.from.x + (cx - i.from.x) * tail, y0 = i.from.y + (cy - i.from.y) * tail;
        g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
        for (const [w, c] of [[11, 'rgba(60,170,255,.3)'], [5, ICE], [1.8, WHITE]]) {
          // A tapered wedge gives the beam depth: wide at the muzzle, thin at the target.
          const a = Math.atan2(cy - y0, cx - x0) + Math.PI / 2, ox = Math.cos(a) * w * 0.5, oy = Math.sin(a) * w * 0.5;
          g.fillStyle = c; g.beginPath(); g.moveTo(x0 + ox, y0 + oy); g.lineTo(cx + ox * 0.18, cy + oy * 0.18); g.lineTo(cx - ox * 0.18, cy - oy * 0.18); g.lineTo(x0 - ox, y0 - oy); g.fill();
        }
        const r = 26 * f, glow = g.createRadialGradient(i.from.x, i.from.y, 0, i.from.x, i.from.y, r + 0.1);
        glow.addColorStop(0, WHITE); glow.addColorStop(0.35, ICE); glow.addColorStop(1, 'rgba(60,170,255,0)');
        g.fillStyle = glow; g.fillRect(i.from.x - r, i.from.y - r, r * 2, r * 2);
      } else if (i.kind === 'marker') {
        const inner = 8 + q * 5, len = i.tagged ? 15 : 10;
        g.strokeStyle = i.tagged || i.zone === 'head' || i.zone === 'blast' ? ORANGE : WHITE; g.lineWidth = i.tagged ? 3.5 : 2.5; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 3;
        for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.beginPath(); g.moveTo(cx + sx * inner, cy + sy * inner); g.lineTo(cx + sx * (inner + len), cy + sy * (inner + len)); g.stroke(); }
      } else if (i.kind === 'num') {
        g.font = `700 ${i.zone === 'head' ? 30 : 24}px "Barlow Condensed", sans-serif`; g.textAlign = 'left';
        g.fillStyle = i.zone === 'head' ? ORANGE : WHITE; g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 4; g.lineJoin = 'round';
        const y = cy + i.dy - q * 34; g.strokeText(i.n, cx + i.dx, y); g.fillText(i.n, cx + i.dx, y);
      } else if (i.kind === 'sparks') {
        g.strokeStyle = ICE; g.lineWidth = 2;
        for (const s of i.p) { const d = s.v * q; g.beginPath(); g.moveTo(cx + Math.cos(s.a) * d, cy + Math.sin(s.a) * d); g.lineTo(cx + Math.cos(s.a) * (d + 9 * f), cy + Math.sin(s.a) * (d + 9 * f)); g.stroke(); }
      } else if (i.kind === 'sweep') {
        g.strokeStyle = ICE; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, q * Math.hypot(cx, cy), 0, 7); g.stroke();
      }
      g.restore();
    }
  }
}
