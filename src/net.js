// Talks to the room server and quietly reconnects, since phones drop the line whenever the player switches app.
import { SERVER } from './config.js?v=my32xoma';

export const WHY = {
  missing: 'No room with that code. Check it, or create a new one.',
  full: 'That room is full. Ten players is the most.',
  playing: 'That match has already started. Try again when it ends.',
  kicked: 'The host removed you from the room.',
  bad: 'Couldn’t join. Reload the page and try again.',
};
const PAGE = 4; // see OLDEST_PAGE in server/worker.js
const token = () => {
  let t = null; try { t = sessionStorage.getItem('tagfield.pid'); } catch {}
  if (!t) { t = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { sessionStorage.setItem('tagfield.pid', t); } catch {} }
  return t;
};
export async function createRoom() {
  const r = await fetch(`${SERVER}/create`, { method: 'POST' }).catch(() => null);
  if (!r?.ok) throw new Error('Couldn’t reach the room server. Check your connection and try again.');
  return (await r.json()).code;
}

export class Room extends EventTarget {
  constructor(code, name) { super(); this.code = code; this.name = name; this.pid = token(); this.closed = false; this.tries = 0; this.state = null; this.looks = {}; this.#open(); }
  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #open() {
    const q = new URLSearchParams({ pid: this.pid, name: this.name, v: PAGE });
    const ws = this.ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/room/${this.code}?${q}`);
    let heard = this.heard = Date.now();
    const beat = setInterval(() => {
      if (Date.now() - heard > 12000) ws.close(); else if (ws.readyState === 1) ws.send('{"t":"ping"}');
    }, 4000);
    ws.onmessage = (e) => {
      heard = this.heard = Date.now();
      const m = JSON.parse(e.data);
      if (m.t === 'refused') { this.closed = true; this.#emit('refused', WHY[m.why] || WHY.bad); return; }
      if (m.t === 'state') { this.tries = 0; this.state = m; }
      if (m.t === 'looks') this.looks = m.looks;
      if (m.t !== 'pong') this.#emit(m.t, m);
    };
    ws.addEventListener('close', () => clearInterval(beat));
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.#emit('lost');
      setTimeout(() => { if (!this.closed && this.ws === ws) this.#open(); }, Math.min(5000, 400 * 2 ** this.tries++));
    };
  }
  /** The phone woke up. The old line is often dead without saying so, so start a new one. */
  wake() {
    if (this.closed || (this.ws.readyState === 1 && Date.now() - this.heard < 6000)) return;
    const old = this.ws; this.tries = 0; this.#open(); old.onclose = null; old.close();
  }
  send(t, data) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ t, ...data })); }
  leave() { this.send('leave'); this.closed = true; setTimeout(() => this.ws.close(), 200); }
}
