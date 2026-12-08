// A tiny seeded random source (mulberry32) so a ?seed=N game and every screenshot
// scene play out identically on every machine. One function, one job: createRandom.

export function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float in [min, max) from a createRandom source. */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}
