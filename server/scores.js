// The Drone Invasion leaderboard, without any storage, so it can be tested. A row is {pid, day, name, score, easy, at}.
export const TOP = 20, KEEP_ALL = 200;
const DAY = 86_400_000, MANILA = 8 * 3_600_000;
export const dayOf = (ms) => Math.floor((ms + MANILA) / DAY); // "today" starts at midnight in Manila

// Whole-word matches for short words that sit inside innocent ones, anywhere-matches for the rest.
const ANYWHERE = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fagg', 'porn', 'penis', 'vagina', 'whore', 'slut', 'pussy', 'dildo', 'hitler', 'rapist', 'putang', 'putan', 'gago', 'gaga', 'ulol', 'tarantado', 'kantot', 'kantut', 'pokpok', 'tangina', 'leche', 'pakyu', 'pakshet', 'bobo', 'hindot', 'jakol', 'burat', 'bayag', 'puking', 'kupal', 'inutil', 'tanga'];
const WHOLE = ['ass', 'cock', 'dick', 'sex', 'fag', 'cum', 'tit', 'tits', 'rape', 'nazi', 'puta', 'puke', 'pekpek', 'titi', 'tite', 'pota', 'bubu', 'lintik', 'kiki', 'hell', 'damn'];
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[0134578@$!|]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' })[c]);
/** A tidy nickname, or null when it can't be shown to everyone. */
export function cleanName(raw) {
  const name = String(raw ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12).trim();
  if (name.length < 2 || (name.match(/\d/g) || []).length > 4) return null; // no phone numbers
  const p = plain(name), letters = p.replace(/[^a-z]/g, ''), single = letters.replace(/(.)\1+/g, '$1');
  if (ANYWHERE.some((w) => letters.includes(w) || single.includes(w.replace(/(.)\1+/g, '$1')))) return null;
  if (WHOLE.some((w) => letters === w || p.split(/[^a-z]+/).includes(w))) return null;
  return name;
}

// The most anyone could score by the end of each wave on normal, with room to spare, and the soonest it can be reached.
const MOST = [0, 3000, 8000, 14500, 22500, 36000], SOONEST = [0, 800, 14000, 35000, 58000, 82000];
/** Is this a result the game could really give? `waited` is how long the server has known about the run. */
export function believable({ score, wave, won, ms, easy }, waited) {
  if (![score, wave, ms].every(Number.isInteger) || typeof won !== 'boolean' || typeof easy !== 'boolean') return false;
  if (wave < 1 || wave > 5 || score < 0 || (won && wave !== 5)) return false;
  if (ms < SOONEST[wave] || ms > 270_000 || waited < ms - 3000) return false;
  return score <= MOST[wave] * (easy ? 0.7 : 1);
}

const best = (rows) => { const by = new Map(); for (const r of rows) { const b = by.get(r.pid); if (!b || r.score > b.score) by.set(r.pid, r); } return [...by.values()].sort((a, b) => b.score - a.score || a.at - b.at); };
/** Both boards, best score per player. Player ids stay on the server; `you` marks the one asking. */
export function boards(rows, now, pid) {
  const today = dayOf(now), show = (list) => ({ top: list.slice(0, TOP).map((r) => ({ name: r.name, score: r.score, easy: !!r.easy, ...(r.pid === pid && { you: true }) })), rank: list.findIndex((r) => r.pid === pid) + 1 || null });
  return { today: show(best(rows.filter((r) => r.day === today))), all: show(best(rows)) };
}
/** Rows that no board can show any more. */
export function stale(rows, now) {
  const keep = new Set(best(rows).slice(0, KEEP_ALL)); return rows.filter((r) => r.day < dayOf(now) && !keep.has(r));
}
