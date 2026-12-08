import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    MAX_DAILY_RECORDS,
    SaveManager,
    normalizeDaily,
    normalizeSave,
} from '../../src/modules/SaveManager.js';

describe('daily records', () => {
    it('old saves without daily data load with an empty map', () => {
        assert.deepEqual(normalizeSave({ stats: { highScore: 5 } }).daily, {});
    });

    it('drops malformed keys and keeps only the newest records', () => {
        const raw = { 'not-a-day': { bestScore: 1 }, '2026-12-08': { bestScore: '40', attempts: 2, cleared: 1 } };
        for (let i = 0; i < MAX_DAILY_RECORDS + 5; i++) {
            raw[`2025-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`] = { bestScore: i };
        }
        const daily = normalizeDaily(raw);
        assert.equal(Object.keys(daily).length, MAX_DAILY_RECORDS);
        assert.ok(!('not-a-day' in daily));
        assert.deepEqual(daily['2026-12-08'], { challengeId: '', bestScore: 40, attempts: 2, cleared: true });
    });

    it('tracks attempts, best score and clear per day', () => {
        const save = new SaveManager();
        save.recordDailyStart('2026-12-08', 'wide_open');
        let result = save.recordDailyResult('2026-12-08', 'wide_open', { score: 900, cleared: false });
        assert.equal(result.newBest, true);
        save.recordDailyStart('2026-12-08', 'wide_open');
        result = save.recordDailyResult('2026-12-08', 'wide_open', { score: 400, cleared: true });
        assert.equal(result.newBest, false);
        assert.deepEqual(save.getDailyRecord('2026-12-08'), {
            challengeId: 'wide_open', bestScore: 900, attempts: 2, cleared: true,
        });
        assert.equal(save.getDailyRecord('2026-12-09'), null);
    });

    it('a different challenge under the same day starts a fresh record', () => {
        const save = new SaveManager();
        save.recordDailyStart('2026-12-08', 'wide_open');
        save.recordDailyResult('2026-12-08', 'wide_open', { score: 900, cleared: true });
        save.recordDailyStart('2026-12-08', 'pure_skill');
        assert.deepEqual(save.getDailyRecord('2026-12-08'), {
            challengeId: 'pure_skill', bestScore: 0, attempts: 1, cleared: false,
        });
    });

    it('does not touch settings or lifetime stats', () => {
        const save = new SaveManager();
        save.updateSettings({ gameMode: 'campaign' });
        const before = structuredClone({ settings: save.data.settings, stats: save.data.stats });
        save.recordDailyStart('2026-12-08', 'wide_open');
        save.recordDailyResult('2026-12-08', 'wide_open', { score: 12345, cleared: true });
        assert.deepEqual({ settings: save.data.settings, stats: save.data.stats }, before);
    });

    it('accepts daily as a game mode setting', () => {
        assert.equal(normalizeSave({ settings: { gameMode: 'daily' } }).settings.gameMode, 'daily');
    });
});
