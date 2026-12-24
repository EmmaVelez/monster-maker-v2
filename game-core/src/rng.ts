/**
 * Small deterministic PRNG (mulberry32) whose entire state is a single uint32
 * stored inside GameState. That keeps the engine pure & serialisable: the same
 * state + action always produces the same next state (dice included).
 */

export interface RngState {
  rngState: number;
}

/** Fresh seed from the clock and Math.random, as an unsigned 32-bit int. */
export function randomSeed(): number {
  return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 0x9e3779b9;
}

/** Uniform float in [0, 1) and advance the generator. */
export function rand(holder: RngState): number {
  holder.rngState = (holder.rngState + 0x6d2b79f5) | 0;
  let t = holder.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Fisher–Yates shuffle in place, returning the same array. */
export function shuffleInPlace<T>(items: T[], holder: RngState): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand(holder) * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}
