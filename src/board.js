// Talks to the Drone Invasion leaderboard. Every call gives up quietly, so a bad connection never stops a game.
import { SERVER } from './config.js?v=my32xoma';

const pid = () => {
  let t = null; try { t = localStorage.getItem('tagfield.board'); } catch {}
  if (!t) { t = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('tagfield.board', t); } catch {} }
  return t;
};
async function call(path, body) {
  try {
    const r = await fetch(`${SERVER}/scores${path}`, { signal: AbortSignal.timeout(8000), ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    return r.ok ? await r.json() : { error: 'offline' };
  } catch { return { error: 'offline' }; }
}
export const readBoard = () => call(`?pid=${pid()}`);
/** Resolves to {run} or {error: 'name' | 'offline' | …}. */
export const startRun = (name, easy) => call('/start', { pid: pid(), name, easy });
export const finishRun = (run, result) => call('/finish', { run, ...result });
