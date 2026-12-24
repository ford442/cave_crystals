import { normalizeSettings as normalizeAudio, DEFAULT_AUDIO_SETTINGS } from './audio/AudioSettings.js';

export const STORAGE_KEY = 'cave-crystals-save';
export const LEGACY_AUDIO_KEY = 'cave-crystals-audio';

/** @import { AudioSettingsData, DailyRecord, DebrisPhysics, EndlessEntry, GameSettings, GameStats, QualityMode, GameMode, RawGameSettings, RawSaveData, SaveData, VisualStyle } from './types.js' */

/** @type {GameSettings} */
export const DEFAULT_SETTINGS = {
    graphics: 'auto',
    allowRenderFallback: false,
    visualStyle: 'modern',
    debrisPhysics: 'modern',
    gameMode: 'campaign',
    reducedMotion: false,
    colorBlindMode: false,
    showTutorial: true,
    tutorialCompleted: false,
    input: { keyboard: true, gamepad: true },
    audio: { ...DEFAULT_AUDIO_SETTINGS },
};

/** @type {GameStats} */
export const DEFAULT_STATS = {
    highScore: 0,
    bestCombo: 0,
    totalGames: 0,
    totalShots: 0,
    totalMatches: 0,
    totalMismatches: 0,
    bossesDefeated: 0,
    timePlayedMs: 0,
    achievements: {},
};

/** Bump when SaveData's shape changes in a way `normalizeSave` can't transparently absorb. */
export const SAVE_VERSION = 3;

/** Endless runs kept on the local leaderboard. */
export const ENDLESS_LEADERBOARD_SIZE = 10;

/** Runtime mirror of `QualityMode` (types.js). Keep the two in sync. */
const QUALITY_MODES = new Set(['auto', 'minimal', 'low', 'medium', 'high', 'dev']);
/** Runtime mirror of `GameMode` (types.js). Keep the two in sync. */
const GAME_MODES = new Set(['campaign', 'endless', 'daily']);

/** Daily records older than the newest this-many days are pruned so the save can't grow forever. */
export const MAX_DAILY_RECORDS = 60;

const DAILY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {unknown} value
 * @returns {value is QualityMode}
 */
function isQualityMode(value) {
    return typeof value === 'string' && QUALITY_MODES.has(value);
}

/**
 * @param {unknown} value
 * @returns {value is GameMode}
 */
function isGameMode(value) {
    return typeof value === 'string' && GAME_MODES.has(value);
}

/**
 * Validates settings from any source (see {@link RawGameSettings}), filling defaults.
 * @param {RawGameSettings} [raw]
 * @returns {GameSettings}
 */
export function normalizeSettings(raw = {}) {
    const graphics = isQualityMode(raw.graphics) ? raw.graphics : DEFAULT_SETTINGS.graphics;
    const gameMode = isGameMode(raw.gameMode) ? raw.gameMode : DEFAULT_SETTINGS.gameMode;
    const input = raw.input ?? {};
    return {
        graphics,
        allowRenderFallback: raw.allowRenderFallback === true,
        visualStyle: /** @type {VisualStyle} */ (raw.visualStyle === 'classic' ? 'classic' : 'modern'),
        debrisPhysics: /** @type {DebrisPhysics} */ (raw.debrisPhysics === 'classic' ? 'classic' : 'modern'),
        gameMode,
        reducedMotion: Boolean(raw.reducedMotion),
        colorBlindMode: Boolean(raw.colorBlindMode),
        showTutorial: raw.showTutorial !== false,
        tutorialCompleted: Boolean(raw.tutorialCompleted),
        input: {
            keyboard: input.keyboard !== false,
            gamepad: input.gamepad !== false,
        },
        audio: normalizeAudio(raw.audio || {}),
    };
}

/**
 * @param {Partial<GameStats>} [raw]
 * @returns {GameStats}
 */
export function normalizeStats(raw = {}) {
    return {
        highScore: Math.max(0, Number(raw.highScore) || 0),
        bestCombo: Math.max(0, Number(raw.bestCombo) || 0),
        totalGames: Math.max(0, Number(raw.totalGames) || 0),
        totalShots: Math.max(0, Number(raw.totalShots) || 0),
        totalMatches: Math.max(0, Number(raw.totalMatches) || 0),
        totalMismatches: Math.max(0, Number(raw.totalMismatches) || 0),
        bossesDefeated: Math.max(0, Number(raw.bossesDefeated) || 0),
        timePlayedMs: Math.max(0, Number(raw.timePlayedMs) || 0),
        achievements: raw.achievements && typeof raw.achievements === 'object' ? { ...raw.achievements } : {},
    };
}

/**
 * @param {Partial<DailyRecord>} [raw]
 * @returns {DailyRecord}
 */
export function normalizeDailyRecord(raw = {}) {
    return {
        challengeId: typeof raw.challengeId === 'string' ? raw.challengeId : '',
        bestScore: Math.max(0, Math.floor(Number(raw.bestScore) || 0)),
        attempts: Math.max(0, Math.floor(Number(raw.attempts) || 0)),
        cleared: Boolean(raw.cleared),
    };
}

/**
 * Keeps well-formed `YYYY-MM-DD` keys only, newest {@link MAX_DAILY_RECORDS} of them.
 * @param {unknown} raw
 * @returns {Record<string, DailyRecord>}
 */
export function normalizeDaily(raw) {
    /** @type {Record<string, DailyRecord>} */
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const entries = /** @type {Record<string, Partial<DailyRecord>>} */ (raw);
    const keys = Object.keys(entries).filter(k => DAILY_KEY.test(k)).sort().slice(-MAX_DAILY_RECORDS);
    for (const key of keys) {
        const value = entries[key];
        out[key] = normalizeDailyRecord(value && typeof value === 'object' ? value : {});
    }
    return out;
}

/**
 * Keeps well-formed entries only, best first (earlier entry wins a tie).
 * @param {unknown} raw
 * @returns {EndlessEntry[]}
 */
export function normalizeEndlessLeaderboard(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter(e => e && typeof e === 'object' && Number(e.score) > 0)
        .map(e => ({
            score: Math.floor(Number(e.score)),
            wave: Math.max(1, Math.floor(Number(e.wave) || 1)),
            seed: Number(e.seed) >>> 0,
            date: typeof e.date === 'string' && DAILY_KEY.test(e.date) ? e.date : '',
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, ENDLESS_LEADERBOARD_SIZE);
}

/**
 * @param {RawSaveData} [raw]
 * @returns {SaveData}
 */
export function normalizeSave(raw = {}) {
    return {
        version: SAVE_VERSION,
        settings: normalizeSettings(raw.settings),
        stats: normalizeStats(raw.stats),
        daily: normalizeDaily(raw.daily),
        endlessLeaderboard: normalizeEndlessLeaderboard(raw.endlessLeaderboard),
    };
}

/**
 * @returns {SaveData}
 */
function createDefaultSave() {
    return normalizeSave({});
}

/**
 * @returns {AudioSettingsData | null}
 */
function loadLegacyAudio() {
    if (typeof localStorage === 'undefined') return null;
    try {
        const raw = localStorage.getItem(LEGACY_AUDIO_KEY);
        if (!raw) return null;
        return normalizeAudio(JSON.parse(raw));
    } catch {
        return null;
    }
}

/**
 * Applies cross-version fixups to an already-normalized save. `normalizeSave` (via
 * `normalizeStats`/`normalizeSettings`) already fills in defaults for fields a save
 * predates — e.g. a v1 blob with no `bossesDefeated`/`achievements` loads safely as v2 —
 * so this only needs to handle migrations normalization can't express, like pulling
 * settings out of a separate legacy storage key.
 * @param {SaveData} save
 * @returns {SaveData}
 */
export function migrate(save) {
    const legacyAudio = loadLegacyAudio();
    if (legacyAudio) {
        save.settings.audio = normalizeAudio({ ...save.settings.audio, ...legacyAudio });
    }
    return save;
}

export class SaveManager {
    constructor() {
        /** @type {SaveData} */
        this.data = createDefaultSave();
        /** @type {Pick<SaveData, 'stats' | 'daily' | 'endlessLeaderboard'> | null} */
        this._sandbox = null;
    }

    /**
     * Set records aside so an editor playtest can't change them. Until `endSandbox`, stats and
     * leaderboards still update in memory but the stored ones are written back unchanged.
     * Settings are not sandboxed.
     */
    beginSandbox() {
        if (this._sandbox) return;
        const { stats, daily, endlessLeaderboard } = this.data;
        this._sandbox = structuredClone({ stats, daily, endlessLeaderboard });
    }

    /** Throw away whatever the playtest recorded. */
    endSandbox() {
        if (!this._sandbox) return;
        Object.assign(this.data, this._sandbox);
        this._sandbox = null;
        this.save();
    }

    /** @returns {boolean} */
    isSandboxed() {
        return this._sandbox !== null;
    }

    load() {
        if (typeof localStorage === 'undefined') {
            this.data = createDefaultSave();
            return this.data;
        }
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                this.data = migrate(createDefaultSave());
                return this.data;
            }
            this.data = migrate(normalizeSave(JSON.parse(raw)));
            return this.data;
        } catch {
            this.data = migrate(createDefaultSave());
            return this.data;
        }
    }

    save() {
        if (typeof localStorage === 'undefined') return;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this.data, ...this._sandbox }));
        } catch {
            // Ignore quota errors.
        }
    }

    /** @returns {GameSettings} */
    getSettings() {
        return this.data.settings;
    }

    /** @param {Partial<GameSettings>} patch */
    updateSettings(patch) {
        this.data.settings = normalizeSettings({ ...this.data.settings, ...patch });
    }

    /** @returns {GameStats} */
    getStats() {
        return this.data.stats;
    }

    /** @param {Partial<GameStats>} patch */
    updateStats(patch) {
        this.data.stats = normalizeStats({ ...this.data.stats, ...patch });
    }

    /**
     * @param {number} score
     * @param {number} [combo]
     */
    recordRunEnd(score, combo = 0) {
        const stats = this.data.stats;
        stats.highScore = Math.max(stats.highScore, score);
        stats.bestCombo = Math.max(stats.bestCombo, combo);
        this.save();
    }

    getAccuracy() {
        const { totalMatches, totalShots } = this.data.stats;
        if (totalShots <= 0) return 0;
        return totalMatches / totalShots;
    }

    recordGameStart() {
        this.data.stats.totalGames += 1;
        this.save();
    }

    recordShot() {
        this.data.stats.totalShots += 1;
        this.save();
    }

    /**
     * @param {number} combo
     */
    recordMatch(combo = 0) {
        this.data.stats.totalMatches += 1;
        this.data.stats.bestCombo = Math.max(this.data.stats.bestCombo, combo);
        this.save();
    }

    recordMismatch() {
        this.data.stats.totalMismatches += 1;
        this.save();
    }

    recordBossDefeat() {
        this.data.stats.bossesDefeated += 1;
        this.save();
    }

    /**
     * @param {{ score: number, combo?: number, playTimeMs?: number }} result
     */
    recordGameEnd(result) {
        this.recordRunEnd(result.score, result.combo || 0);
        if (result.playTimeMs) {
            this.data.stats.timePlayedMs += Math.max(0, result.playTimeMs);
            this.save();
        }
    }

    /**
     * @param {string} dailyKey
     * @returns {DailyRecord | null}
     */
    getDailyRecord(dailyKey) {
        return this.data.daily[dailyKey] ?? null;
    }

    /**
     * Count an attempt at a day's challenge. Daily records live apart from `stats`, so
     * nothing here touches campaign progress or the all-modes high score.
     * @param {string} dailyKey
     * @param {string} challengeId
     */
    recordDailyStart(dailyKey, challengeId) {
        const prev = this.data.daily[dailyKey];
        // A different challenge under the same key means the pool changed; start fresh.
        const base = prev && prev.challengeId === challengeId ? prev : normalizeDailyRecord({ challengeId });
        this.data.daily = normalizeDaily({
            ...this.data.daily,
            [dailyKey]: { ...base, attempts: base.attempts + 1 },
        });
        this.save();
    }

    /**
     * @param {string} dailyKey
     * @param {string} challengeId
     * @param {{ score: number, cleared: boolean }} result
     * @returns {{ record: DailyRecord, newBest: boolean }}
     */
    recordDailyResult(dailyKey, challengeId, result) {
        const prev = this.data.daily[dailyKey];
        const base = prev && prev.challengeId === challengeId
            ? prev
            : normalizeDailyRecord({ challengeId, attempts: 1 });
        const score = Math.max(0, Math.floor(result.score));
        const newBest = score > base.bestScore;
        const record = normalizeDailyRecord({
            ...base,
            bestScore: Math.max(base.bestScore, score),
            cleared: base.cleared || result.cleared,
        });
        this.data.daily = normalizeDaily({ ...this.data.daily, [dailyKey]: record });
        this.save();
        return { record, newBest };
    }

    /** @returns {EndlessEntry[]} Best first. */
    getEndlessLeaderboard() {
        return this.data.endlessLeaderboard;
    }

    /**
     * @param {EndlessEntry} entry
     * @returns {{ entry: EndlessEntry, rank: number | null }} 1-based rank, or null if it didn't place.
     */
    recordEndlessResult(entry) {
        const [clean] = normalizeEndlessLeaderboard([entry]);
        if (!clean) return { entry, rank: null };
        const board = normalizeEndlessLeaderboard([...this.data.endlessLeaderboard, clean]);
        this.data.endlessLeaderboard = board;
        this.save();
        const index = board.findIndex(e => e.score === clean.score && e.seed === clean.seed && e.date === clean.date);
        return { entry: clean, rank: index < 0 ? null : index + 1 };
    }

    /**
     * Unlocks an achievement if it isn't already unlocked, persisting the unlock timestamp.
     * @param {string} id
     * @param {number} [timestamp]
     * @returns {boolean} true if this call newly unlocked it
     */
    unlockAchievement(id, timestamp = Date.now()) {
        if (this.data.stats.achievements[id]) return false;
        this.data.stats.achievements = { ...this.data.stats.achievements, [id]: timestamp };
        this.save();
        return true;
    }
}
