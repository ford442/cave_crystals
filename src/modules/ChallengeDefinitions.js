// @ts-check
/** @import { ChallengeDefinition, DailyChallenge, LevelDefinition } from './types.js' */

/**
 * Daily challenges: one authored challenge per UTC day, seeded from the date.
 *
 * Everything here is pure (no DOM, no clock reads except where a `Date`/timestamp is passed
 * in) so the same date always yields the same challenge, seed and runtime config. The
 * modifiers themselves are data in `src/data/challenges.json`; nothing in Game.js knows about
 * any particular challenge.
 *
 * Determinism: the seed feeds `GameplayRng` exactly like a normal run seed, so the
 * Tier-1 contract in docs/DETERMINISM.md applies unchanged: same day + same inputs ⇒ same score.
 */

import { CONTENT } from './content/ContentRegistry.js';

const DAILY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The UTC calendar date of `date` as `YYYY-MM-DD`. Every player sees the same key at the
 * same instant, whatever their time zone.
 * @param {Date} date
 * @returns {string}
 */
export function getDailyKey(date) {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * True for a well-formed `YYYY-MM-DD` key naming a real calendar date.
 * @param {unknown} key
 * @returns {key is string}
 */
export function isDailyKey(key) {
    if (typeof key !== 'string') return false;
    const match = DAILY_KEY_PATTERN.exec(key);
    if (!match) return false;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return getDailyKey(date) === key;
}

/**
 * 32-bit FNV-1a over the UTF-16 code units of `text`. Integer-only, so it gives the same
 * value on every engine.
 * @param {string} text
 * @returns {number} u32
 */
export function hashString(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/**
 * Gameplay seed for a day.
 * @param {string} dailyKey
 * @param {string} [salt]
 * @returns {number} u32
 */
export function deriveDailySeed(dailyKey, salt = CONTENT.challengeSalt) {
    return hashString(`${salt}:seed:${dailyKey}`);
}

/**
 * Pool index of the challenge for a day. Hashed separately from the seed so the challenge
 * and the crystal layout don't move in lockstep.
 * @param {string} dailyKey
 * @param {number} poolSize
 * @param {string} [salt]
 * @returns {number}
 */
export function pickChallengeIndex(dailyKey, poolSize, salt = CONTENT.challengeSalt) {
    if (poolSize <= 0) return -1;
    return hashString(`${salt}:pick:${dailyKey}`) % poolSize;
}

/**
 * Milliseconds from `nowMs` until the next UTC midnight (when the daily rolls over).
 * @param {number} nowMs
 * @returns {number}
 */
export function msUntilNextUtcDay(nowMs) {
    const elapsed = ((nowMs % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY;
    return MS_PER_DAY - elapsed;
}

/**
 * `HH:MM:SS` for a countdown.
 * @param {number} ms
 * @returns {string}
 */
export function formatCountdown(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map(n => String(n).padStart(2, '0')).join(':');
}

/**
 * Drop pool for a challenge: the whole power-up catalog minus its bans, in catalog order.
 * May be empty, which means nothing drops.
 * @param {ChallengeDefinition} def
 * @param {readonly { id: string }[]} [catalog]
 * @returns {string[]}
 */
export function getChallengePowerUpPool(def, catalog = CONTENT.powerUps) {
    const banned = new Set(def.bannedPowerUps ?? []);
    return catalog.map(p => p.id).filter(id => !banned.has(id));
}

/**
 * The challenge as a single campaign-shaped level, so ProgressionManager, HazardController
 * and PowerUpManager consume it through their existing level paths.
 * @param {ChallengeDefinition} def
 * @param {readonly { id: string }[]} [catalog]
 * @returns {LevelDefinition}
 */
export function challengeToLevel(def, catalog = CONTENT.powerUps) {
    /** @type {LevelDefinition} */
    const level = {
        id: 1,
        name: def.name,
        lanes: def.lanes,
        colorCount: def.colorCount,
        crystalHeight: { ...def.crystalHeight },
        growth: { ...def.growth },
        objective: { ...def.objective },
        description: def.description,
        powerUpPool: getChallengePowerUpPool(def, catalog),
    };
    if (def.hazards) level.hazards = def.hazards.map(h => ({ ...h }));
    return level;
}

/**
 * Resolve the challenge for a day.
 *
 * Pass `challengeId` when replaying a recorded run: the replay pins the challenge it was
 * recorded against, so adding to or reordering the pool later doesn't change what an old
 * replay plays (editing that challenge's numbers still would).
 *
 * @param {string} dailyKey
 * @param {{ challengeId?: string, pool?: readonly ChallengeDefinition[], salt?: string, catalog?: readonly { id: string }[] }} [options]
 * @returns {DailyChallenge}
 */
export function getDailyChallenge(dailyKey, options = {}) {
    if (!isDailyKey(dailyKey)) {
        throw new Error(`Invalid daily key: ${String(dailyKey)}`);
    }
    const pool = options.pool ?? CONTENT.challenges;
    const salt = options.salt ?? CONTENT.challengeSalt;

    /** @type {ChallengeDefinition | undefined} */
    let definition;
    if (options.challengeId !== undefined) {
        definition = pool.find(c => c.id === options.challengeId);
        if (!definition) throw new Error(`Unknown daily challenge: ${options.challengeId}`);
    } else {
        definition = pool[pickChallengeIndex(dailyKey, pool.length, salt)];
        if (!definition) throw new Error('Daily challenge pool is empty');
    }

    return {
        dailyKey,
        seed: deriveDailySeed(dailyKey, salt),
        definition,
        level: challengeToLevel(definition, options.catalog),
    };
}

/**
 * Short human-readable modifier lines for the menu.
 * @param {ChallengeDefinition} def
 * @param {readonly { id: string, name: string }[]} [catalog]
 * @returns {string[]}
 */
export function describeChallengeModifiers(def, catalog = CONTENT.powerUps) {
    const lines = [
        `${def.lanes} lanes · ${def.colorCount} colors`,
        `Growth ×${def.growth.baseMultiplier}`,
        def.objective.type === 'survival'
            ? `Clear: survive ${def.objective.target}s`
            : `Clear: score ${def.objective.target}`,
    ];
    const banned = def.bannedPowerUps ?? [];
    if (banned.length >= catalog.length) {
        lines.push('No power-ups');
    } else if (banned.length) {
        const names = banned.map(id => catalog.find(p => p.id === id)?.name ?? id);
        lines.push(`Banned: ${names.join(', ')}`);
    }
    for (const hazard of def.hazards ?? []) {
        lines.push(`Hazard: ${hazard.kind.replace('_', ' ')}`);
    }
    return lines;
}
