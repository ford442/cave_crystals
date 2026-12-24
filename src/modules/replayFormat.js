/** @typedef {import('./types.js').GameMode} GameMode */
/** @typedef {import('./types.js').QualityMode} QualityMode */

/**
 * Version written by the recorder. v2 added `config.dailyKey` / `config.challengeId`;
 * v3 added `config.level`.
 */
export const REPLAY_VERSION = 3;

/** Versions `parseReplayFile` accepts. v1 files have no daily fields and load unchanged. */
export const SUPPORTED_REPLAY_VERSIONS = Object.freeze([1, 2, 3]);

const DAILY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** @typedef {'start' | 'aim' | 'fire' | 'powerUp' | 'pause' | 'resume' | 'milestone'} ReplayEventType */

/**
 * @typedef {Object} ReplayConfig
 * @property {GameMode} gameMode
 * @property {QualityMode} graphics
 * @property {number} levelIndex
 * @property {string} [dailyKey] `YYYY-MM-DD` (UTC) of the daily challenge; daily mode only.
 * @property {string} [challengeId] Challenge id pinned at record time; daily mode only.
 * @property {import('./types.js').LevelDefinition} [level] A level that isn't in the campaign
 *   (editor playtests). `levelIndex` is ignored when present.
 */

/**
 * @typedef {Object} ReplayExpect
 * @property {number} finalScore
 * @property {number} [tolerance]
 */

/**
 * @typedef {Object} ReplayFile
 * @property {number} version
 * @property {number} seed
 * @property {string} [recordedAt]
 * @property {ReplayConfig} config
 * @property {ReplayEvent[]} events
 * @property {ReplayExpect} [expect]
 */

/**
 * @typedef {Object} ReplayEvent
 * @property {number} t
 * @property {ReplayEventType} type
 * @property {number} [lane]
 * @property {string} [kind]
 * @property {number} [score]
 * @property {number} [colorIdx]
 */

const INPUT_TYPES = new Set(['start', 'aim', 'fire', 'powerUp', 'pause', 'resume']);
const EVENT_ORDER = { start: 0, aim: 1, fire: 2, powerUp: 3, pause: 4, resume: 5, milestone: 6 };

/**
 * @param {unknown} raw
 * @returns {ReplayFile}
 */
export function parseReplayFile(raw) {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || typeof data !== 'object') {
        throw new Error('Replay must be a JSON object');
    }
    if (!SUPPORTED_REPLAY_VERSIONS.includes(data.version)) {
        throw new Error(`Unsupported replay version: ${data.version}`);
    }
    if (typeof data.seed !== 'number' || !Number.isFinite(data.seed)) {
        throw new Error('Replay missing valid seed');
    }
    if (!data.config || typeof data.config !== 'object') {
        throw new Error('Replay missing config');
    }
    if (data.config.gameMode === 'daily') {
        if (typeof data.config.dailyKey !== 'string' || !DAILY_KEY.test(data.config.dailyKey)) {
            throw new Error('Daily replay missing valid config.dailyKey');
        }
        if (typeof data.config.challengeId !== 'string' || !data.config.challengeId) {
            throw new Error('Daily replay missing config.challengeId');
        }
    }
    if (!Array.isArray(data.events) || data.events.length === 0) {
        throw new Error('Replay missing events');
    }

    /** @type {ReplayEvent[]} */
    const events = data.events.map((/** @type {ReplayEvent} */ ev, /** @type {number} */ i) => {
        if (typeof ev.t !== 'number' || typeof ev.type !== 'string') {
            throw new Error(`Invalid event at index ${i}`);
        }
        if (ev.type === 'aim' && typeof ev.lane !== 'number') {
            throw new Error(`aim event at index ${i} missing lane`);
        }
        return { ...ev };
    });

    events.sort((a, b) => {
        if (a.t !== b.t) return a.t - b.t;
        return (EVENT_ORDER[a.type] ?? 99) - (EVENT_ORDER[b.type] ?? 99);
    });

    return {
        version: data.version,
        seed: data.seed >>> 0,
        recordedAt: typeof data.recordedAt === 'string' ? data.recordedAt : undefined,
        config: snapshotReplayConfig({
            gameMode: data.config.gameMode ?? 'campaign',
            graphics: data.config.graphics ?? 'high',
            levelIndex: data.config.levelIndex ?? 0,
            dailyKey: data.config.dailyKey,
            challengeId: data.config.challengeId,
            level: data.config.level,
        }),
        events,
        expect: data.expect,
    };
}

/**
 * @param {ReplayEvent} event
 * @returns {boolean}
 */
export function isInputEvent(event) {
    return INPUT_TYPES.has(event.type);
}

/**
 * @param {ReplayConfig} config
 * @returns {ReplayConfig}
 */
export function snapshotReplayConfig(config) {
    /** @type {ReplayConfig} */
    const snapshot = {
        gameMode: config.gameMode,
        graphics: config.graphics,
        levelIndex: config.levelIndex,
    };
    if (config.gameMode === 'daily') {
        snapshot.dailyKey = config.dailyKey;
        snapshot.challengeId = config.challengeId;
    }
    if (config.level) {
        snapshot.level = structuredClone(config.level);
    }
    return snapshot;
}
