import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
    ENDLESS_LEADERBOARD_SIZE,
    STORAGE_KEY,
    SaveManager,
    normalizeSave,
} from '../../src/modules/SaveManager.js';

const entry = (score, extra = {}) => ({ score, wave: 3, seed: score, date: '2026-12-24', ...extra });

function memoryStorage() {
    const data = new Map();
    return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}

describe('endless leaderboard', () => {
    it('old saves load with an empty board', () => {
        assert.deepEqual(normalizeSave({ version: 2, stats: { highScore: 5 } }).endlessLeaderboard, []);
    });

    it('keeps the best runs in order and reports the rank', () => {
        const save = new SaveManager();
        for (let i = 1; i <= ENDLESS_LEADERBOARD_SIZE; i++) save.recordEndlessResult(entry(i * 100));
        assert.equal(save.recordEndlessResult(entry(950)).rank, 2);
        assert.equal(save.recordEndlessResult(entry(10)).rank, null);
        assert.equal(save.recordEndlessResult(entry(0)).rank, null);
        const board = save.getEndlessLeaderboard();
        assert.equal(board.length, ENDLESS_LEADERBOARD_SIZE);
        assert.deepEqual(board.slice(0, 3).map(e => e.score), [1000, 950, 900]);
    });

    it('drops junk from stored data', () => {
        const board = normalizeSave({ endlessLeaderboard: [null, { score: -1 }, { score: '40', date: '<b>' }] }).endlessLeaderboard;
        assert.deepEqual(board, [{ score: 40, wave: 1, seed: 0, date: '' }]);
    });
});

describe('playtest sandbox', () => {
    afterEach(() => { delete globalThis.localStorage; });

    it('never persists or keeps what a playtest records, but keeps settings', () => {
        globalThis.localStorage = memoryStorage();
        const stored = () => JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
        const save = new SaveManager();
        save.recordShot();
        save.beginSandbox();
        save.recordShot();
        save.recordRunEnd(99999, 50);
        save.recordEndlessResult(entry(500));
        save.unlockAchievement('combo_10');
        save.updateSettings({ colorBlindMode: true });
        save.save();
        assert.equal(stored().stats.totalShots, 1);
        assert.equal(stored().stats.highScore, 0);
        assert.deepEqual(stored().endlessLeaderboard, []);
        assert.equal(stored().settings.colorBlindMode, true);

        save.endSandbox();
        assert.equal(save.getStats().totalShots, 1);
        assert.equal(save.getStats().highScore, 0);
        assert.deepEqual(save.getStats().achievements, {});
        assert.deepEqual(save.getEndlessLeaderboard(), []);
        assert.equal(save.getSettings().colorBlindMode, true);
        assert.equal(save.isSandboxed(), false);
    });
});
