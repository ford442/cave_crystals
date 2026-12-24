/**
 * Tier-2 randomness: visual and audio fluff that must never affect score, spawns or win/loss.
 *
 * Every juice call site uses `juiceRandom()` and every gameplay draw goes through
 * `GameplayRng.js`, so the two are greppable apart and a raw `Math.random` anywhere else in
 * `src/` is a mistake. See `docs/DETERMINISM.md`.
 */

/**
 * `Math.random` is looked up on every call, not captured once: the fixed-step harness, the
 * replay tests and the dev tools replace it at runtime.
 * @returns {number} Float in [0, 1)
 */
export function juiceRandom() {
    return Math.random();
}
