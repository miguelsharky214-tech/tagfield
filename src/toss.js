// Thrown gear as a real object: metres and seconds, with the player's eyes at (0, 0, 0) and the floor below. No drawing here.
export const FLOOR = -1.5, GRAVITY = 9.8, SIZE = 0.13; // SIZE keeps the drawn grenade resting on the floor
export const REACH = { grenade: 3.6, flash: 5.5 };
const STEP = 1 / 120, LIFT = 0.38, HARD = 10.5;

const len = (v) => Math.hypot(...v), add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Speed that first touches the floor `d` metres away when thrown up at angle `a` from height `h`. */
const speedFor = (d, a, h) => { const drop = d * Math.tan(a) + h; return drop > 0.05 ? Math.sqrt((GRAVITY * d * d) / (2 * Math.cos(a) ** 2 * drop)) : HARD; };

/**
 * A throw from the player's left hand, the free one, towards `dir`. With `far`, just hard enough to come down about that many metres away
 * (a quick tap). Without it, always the same strength, so tipping the phone up or down decides how far it goes.
 */
export function toss(dir, far) {
  const flat = Math.hypot(dir[0], dir[2]) || 1e-6, f = [dir[0] / flat, 0, dir[2] / flat], right = [-f[2], 0, f[0]];
  const p = add(add([0, -0.32, 0], f, 0.45), right, -0.24), pitch = Math.atan2(dir[1], flat);
  const a = Math.max(-0.5, Math.min(1.05, far ? Math.max(0.12, Math.min(0.62, pitch + LIFT)) : pitch + LIFT));
  // Aim for a spot in front of the eyes, not in front of the hand.
  const reach = far ? Math.max(1.5, Math.min(18, far * 0.86 - 0.3)) : 14, to = add(add([0, 0, 0], f, reach), p, -1), run = Math.hypot(to[0], to[2]) || 1;
  const v = far ? Math.min(16, speedFor(run, a, p[1] - FLOOR)) : HARD;
  return { p, v: [(to[0] / run) * Math.cos(a) * v, Math.sin(a) * v, (to[2] / run) * Math.cos(a) * v], spin: [7 + v * 0.6, 2, 3], turn: [0.4, 0, 0.5], left: 0, rest: false, bounces: 0 };
}

/** Moves it on by `dt` seconds. `solids` are round things in the air to bump into. Returns the knocks: how hard each one was. */
export function step(b, dt, solids = []) {
  const knocks = []; b.left += Math.min(dt, 0.25);
  while (b.left >= STEP) {
    b.left -= STEP; if (b.rest) continue;
    b.v[1] -= GRAVITY * STEP; b.p = add(b.p, b.v, STEP); b.turn = add(b.turn, b.spin, STEP);
    for (const s of solids) {
      const n = add(b.p, s.p, -1), d = len(n) || 1e-6; if (d > s.r + SIZE) continue;
      const u = n.map((x) => x / d), into = dot(b.v, u); b.p = add(s.p, u, s.r + SIZE);
      if (into < 0) { b.v = add(b.v, u, -(s.soft ? 1.1 : 1.35) * into).map((x) => x * (s.soft ? 0.25 : 0.6)); knocks.push(-into); b.spin = b.spin.map((x) => -x * 0.8); }
    }
    if (b.p[1] > FLOOR + SIZE) continue;
    b.p[1] = FLOOR + SIZE;
    if (b.v[1] < -0.9) { knocks.push(-b.v[1]); b.bounces++; b.v = [b.v[0] * 0.5, -b.v[1] * 0.42, b.v[2] * 0.5]; b.spin = [b.spin[0] * 0.7, -b.spin[1] * 1.5, b.spin[2] * -0.6]; } else {
      // Rolling: slows down gently, and turns as fast as it travels.
      b.v = [b.v[0] * (1 - 2.2 * STEP), 0, b.v[2] * (1 - 2.2 * STEP)]; const speed = Math.hypot(b.v[0], b.v[2]); b.spin = [speed / SIZE * 0.6, 0, 0]; if (speed < 0.12) b.rest = true;
    }
  }
  return knocks;
}

/** The dots of an aimed throw, up to where it first lands. */
export function arc(dir) {
  const b = toss(dir), dots = []; for (let i = 0; i < 40 && !b.bounces; i++) { step(b, 0.075); dots.push([...b.p]); }
  return { dots, land: [b.p[0], FLOOR, b.p[2]] };
}

/** Is a person caught by it? How far away they look is only a guess from their size, so that direction gets more room. */
export function caught(at, person, kind) {
  const { x, z } = person, d = Math.hypot(x, z) || 1e-6, ux = x / d, uz = z / d, dx = at[0] - x, dz = at[2] - z;
  const deep = Math.abs(dx * ux + dz * uz), side = Math.abs(dx * uz - dz * ux), r = REACH[kind];
  return (side / r) ** 2 + (deep / (r + d * 0.3)) ** 2 < 1;
}
