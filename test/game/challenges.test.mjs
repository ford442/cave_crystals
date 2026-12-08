import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    challengeToLevel,
    deriveDailySeed,
    describeChallengeModifiers,
    formatCountdown,
    getChallengePowerUpPool,
    getDailyChallenge,
    getDailyKey,
    hashString,
    isDailyKey,
    msUntilNextUtcDay,
    pickChallengeIndex,
} from '../../src/modules/ChallengeDefinitions.js';
import { CONTENT } from '../../src/modules/content/ContentRegistry.js';
import { ProgressionManager } from '../../src/modules/ProgressionManager.js';
import { GAME_MODES } from '../../src/modules/LevelDefinitions.js';
import { PowerUpManager } from '../../src/modules/PowerUpManager.js';

describe('daily key', () => {
    it('uses the UTC calendar date, not local time', () => {
        // 23:30 on Dec 8 in UTC-5 is already Dec 9 in UTC.
        assert.equal(getDailyKey(new Date('2026-12-08T23:30:00-05:00')), '2026-12-09');
        assert.equal(getDailyKey(new Date('2026-12-08T00:00:00Z')), '2026-12-08');
        assert.equal(getDailyKey(new Date('2026-12-08T23:59:59.999Z')), '2026-12-08');
    });

    it('accepts only real YYYY-MM-DD dates', () => {
        assert.ok(isDailyKey('2026-12-08'));
        assert.ok(isDailyKey('2028-02-29'));
        assert.ok(!isDailyKey('2026-02-29'));
        assert.ok(!isDailyKey('2026-13-01'));
        assert.ok(!isDailyKey('2026-1-01'));
        assert.ok(!isDailyKey(20261208));
    });
});

describe('seed derivation', () => {
    it('hashString is 32-bit FNV-1a', () => {
        assert.equal(hashString(''), 0x811c9dc5);
        assert.equal(hashString('a'), 0xe40c292c);
        assert.equal(hashString('foobar'), 0xbf9cf968);
    });

    it('same day ⇒ same seed and challenge; different day ⇒ different seed', () => {
        const a = getDailyChallenge('2026-12-08');
        const b = getDailyChallenge('2026-12-08');
        assert.equal(a.seed, b.seed);
        assert.equal(a.definition.id, b.definition.id);
        assert.deepEqual(a.level, b.level);
        assert.notEqual(getDailyChallenge('2026-12-09').seed, a.seed);
    });

    it('pins known days so a change to the hash or salt is deliberate', () => {
        // Changing these reshuffles every published daily and breaks committed daily replays.
        assert.equal(CONTENT.challengeSalt, 'cave-crystals-daily-v1');
        assert.equal(deriveDailySeed('2026-12-08'), 2024612804);
        assert.equal(getDailyChallenge('2026-12-08').definition.id, 'wide_open');
        assert.equal(getDailyChallenge('2026-12-09').definition.id, 'prism_storm');
    });

    it('salt changes both the seed and the pick', () => {
        assert.notEqual(deriveDailySeed('2026-12-08', 'a'), deriveDailySeed('2026-12-08', 'b'));
        const picks = new Set();
        for (let i = 0; i < 20; i++) picks.add(pickChallengeIndex('2026-12-08', 1000, `s${i}`));
        assert.ok(picks.size > 1);
    });

    it('spreads days across the whole pool', () => {
        const seen = new Set();
        const start = Date.UTC(2026, 0, 1);
        for (let d = 0; d < 120; d++) {
            seen.add(getDailyChallenge(getDailyKey(new Date(start + d * 86400000))).definition.id);
        }
        assert.equal(seen.size, CONTENT.challenges.length);
    });

    it('challengeId pins the definition regardless of what the pool would pick', () => {
        const pinned = getDailyChallenge('2026-12-08', { challengeId: 'pure_skill' });
        assert.equal(pinned.definition.id, 'pure_skill');
        assert.equal(pinned.seed, deriveDailySeed('2026-12-08'));
        assert.throws(() => getDailyChallenge('2026-12-08', { challengeId: 'nope' }), /Unknown daily challenge/);
        assert.throws(() => getDailyChallenge('12/08/2026'), /Invalid daily key/);
    });
});

describe('countdown', () => {
    it('counts down to the next UTC midnight', () => {
        assert.equal(msUntilNextUtcDay(Date.parse('2026-12-08T23:59:59Z')), 1000);
        assert.equal(msUntilNextUtcDay(Date.parse('2026-12-08T00:00:00Z')), 86400000);
        assert.equal(formatCountdown(msUntilNextUtcDay(Date.parse('2026-12-08T10:15:30Z'))), '13:44:30');
        assert.equal(formatCountdown(-5), '00:00:00');
    });
});

describe('challenge → level', () => {
    const byId = (id) => CONTENT.challenges.find(c => c.id === id);

    it('turns bans into a drop pool (empty = no drops)', () => {
        assert.deepEqual(getChallengePowerUpPool(byId('pure_skill')), []);
        const slow = getChallengePowerUpPool(byId('slow_bloom'));
        assert.ok(!slow.includes('freeze') && !slow.includes('temporal_drift'));
        assert.ok(slow.includes('rainbow'));
        assert.equal(getChallengePowerUpPool(byId('wide_open')).length, CONTENT.powerUps.length);
    });

    it('copies modifiers into a level the runtime can play', () => {
        const def = byId('aftershock');
        const level = challengeToLevel(def);
        assert.equal(level.lanes, def.lanes);
        assert.equal(level.colorCount, def.colorCount);
        assert.deepEqual(level.growth, def.growth);
        assert.deepEqual(level.objective, def.objective);
        assert.equal(level.hazards[0].kind, 'tremor');
        assert.equal(level.bossId, undefined);
        level.growth.baseMultiplier = 99;
        assert.notEqual(def.growth.baseMultiplier, 99, 'level must not alias frozen content');
    });

    it('describes modifiers for the menu', () => {
        const lines = describeChallengeModifiers(byId('pure_skill'));
        assert.ok(lines.includes('No power-ups'));
        assert.ok(describeChallengeModifiers(byId('tight_squeeze')).some(l => /survive 60s/.test(l)));
    });

    it('PowerUpManager honours an empty pool', () => {
        const pm = new PowerUpManager();
        pm.setRng(() => 0);
        pm.setPool([]);
        assert.equal(pm.rollPickup(10), null);
        pm.setPool(null);
        assert.ok(pm.getPool().length > 0);
    });
});

describe('ProgressionManager in daily mode', () => {
    function daily(id) {
        const pm = new ProgressionManager();
        pm.reset();
        pm.setMode(GAME_MODES.DAILY);
        pm.setChallenge(getDailyChallenge('2026-12-08', { challengeId: id }));
        pm.beginLevel(0);
        return pm;
    }

    it('plays the challenge as a single level', () => {
        const pm = daily('wide_open');
        assert.ok(pm.isDaily());
        assert.ok(!pm.isEndless());
        assert.equal(pm.getSpawnConfig().lanes, 9);
        assert.equal(pm.hasNextLevel(), false);
        assert.equal(pm.getDisplayLevelText(), '★');
    });

    it('clears once on the target, then keeps scoring', () => {
        const pm = daily('wide_open');
        assert.equal(pm.checkObjectiveComplete(1499, 0, []), false);
        assert.equal(pm.checkObjectiveComplete(1500, 0, []), true);
        pm.challengeCleared = true;
        assert.equal(pm.checkObjectiveComplete(5000, 0, []), false);
        assert.equal(pm.getObjectiveProgress(5000, 0, []).percent, 1);
    });

    it('survival challenges clear on elapsed time', () => {
        const pm = daily('tight_squeeze');
        pm.tick(59_000, 1);
        assert.equal(pm.checkObjectiveComplete(0, 0, []), false);
        pm.tick(1_000, 1);
        assert.equal(pm.checkObjectiveComplete(0, 0, []), true);
    });

    it('campaign ignores a leftover challenge', () => {
        const pm = daily('wide_open');
        pm.setMode(GAME_MODES.CAMPAIGN);
        assert.ok(!pm.isDaily());
        assert.equal(pm.getActiveConfig().id, CONTENT.levels[0].id);
    });
});
