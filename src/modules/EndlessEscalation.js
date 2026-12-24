// @ts-check
/**
 * Endless mode's seeded escalation curve. The whole schedule — tempo of each wave, which
 * crystal kinds unlock and when, which hazards join — is a pure function of the run seed and
 * the wave number, so two runs on the same seed face the same curve whatever the player does.
 * It has its own RNG stream and never consumes gameplay draws.
 */

/** @import { EscalationConfig, LevelHazard, SpecialCrystalKind } from './types.js' */

/**
 * @typedef {Object} EndlessWave
 * @property {number} wave 1-based.
 * @property {number} tempo Multiplies the score-based growth rate.
 * @property {SpecialCrystalKind[]} mutations Kinds to place on normal crystals as the wave starts.
 * @property {LevelHazard[]} hazards Hazards active during this wave.
 */

/**
 * FNV-1a over the parts, as an independent stream per purpose.
 * @param {number} seed
 * @param {string} purpose
 * @returns {() => number} Floats in [0, 1).
 */
function stream(seed, purpose) {
    let state = 0x811c9dc5;
    for (const ch of `${seed >>> 0}:${purpose}`) {
        state = Math.imul(state ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    }
    return () => {
        // mulberry32
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * @template T
 * @param {readonly T[]} items
 * @param {() => number} rng
 * @returns {T[]}
 */
function shuffled(items, rng) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/**
 * How many entries of an unlock track are open by `wave`.
 * @param {number} wave
 * @param {{ firstWave: number, everyWaves: number }} track
 */
function unlockedBy(wave, track) {
    return wave < track.firstWave ? 0 : 1 + Math.floor((wave - track.firstWave) / track.everyWaves);
}

/**
 * @param {number} seed Run seed.
 * @param {number} wave 1-based wave number. Wave 1 is always calm.
 * @param {EscalationConfig | undefined} config
 * @returns {EndlessWave}
 */
export function buildEndlessWave(seed, wave, config) {
    if (!config || wave <= 1) return { wave: Math.max(1, wave), tempo: 1, mutations: [], hazards: [] };

    const rng = stream(seed, `wave${wave}`);
    const { tempo, kinds, mutations, hazards } = config;
    const ramp = Math.min(tempo.maxRamp, tempo.rampPerWave * (wave - 1));
    const waveTempo = 1 + ramp + tempo.jitter * (2 * rng() - 1);

    // Unlock order is drawn once per run, so which kind shows up first varies by seed.
    /** @type {SpecialCrystalKind[]} */
    const openKinds = shuffled(kinds.pool, stream(seed, 'kinds')).slice(0, unlockedBy(wave, kinds));
    const count = openKinds.length === 0
        ? 0
        : Math.min(mutations.maxPerWave, mutations.base + Math.floor((wave - kinds.firstWave) / mutations.everyWaves));
    /** @type {SpecialCrystalKind[]} */
    const placed = [];
    for (let i = 0; i < count; i++) {
        // The kind that unlocks on this wave always appears on it.
        const newest = i === 0 && unlockedBy(wave - 1, kinds) < openKinds.length;
        placed.push(openKinds[newest ? openKinds.length - 1 : Math.floor(rng() * openKinds.length)]);
    }

    // Hazards join in a seeded order; past `maxActive` the oldest rotates out.
    const order = shuffled(hazards.pool, stream(seed, 'hazards'));
    const joined = unlockedBy(wave, hazards);
    const active = [];
    for (let i = Math.max(0, joined - hazards.maxActive); i < joined; i++) {
        active.push(order[i % order.length]);
    }

    return { wave, tempo: waveTempo, mutations: placed, hazards: [...new Set(active)] };
}
