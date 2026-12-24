import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildEndlessWave } from '../../src/modules/EndlessEscalation.js';
import { ENDLESS_CONFIG } from '../../src/modules/LevelDefinitions.js';
import { ProgressionManager } from '../../src/modules/ProgressionManager.js';
import * as gameplayRng from '../../src/modules/GameplayRng.js';
import { Crystal } from '../../src/modules/entities/Crystal.js';
import { HazardController } from '../../src/modules/HazardController.js';
import { EndlessSystem } from '../../src/modules/systems/EndlessSystem.js';

const config = ENDLESS_CONFIG.escalation;
const schedule = seed => Array.from({ length: 30 }, (_, i) => buildEndlessWave(seed, i + 1, config));

describe('endless escalation', () => {
    it('is a pure function of seed and wave', () => {
        assert.deepEqual(schedule(1234), schedule(1234));
        assert.notDeepEqual(schedule(1234), schedule(4321));
    });

    it('keeps wave 1 identical to the old endless opening', () => {
        assert.deepEqual(buildEndlessWave(99, 1, config), { wave: 1, tempo: 1, mutations: [], hazards: [] });
    });

    it('escalates within the authored limits', () => {
        for (const seed of [1, 77, 0xdeadbeef]) {
            for (const wave of schedule(seed)) {
                assert.ok(wave.mutations.length <= config.mutations.maxPerWave);
                assert.ok(wave.hazards.length <= config.hazards.maxActive);
                const { jitter, maxRamp } = config.tempo;
                assert.ok(wave.tempo >= 1 - jitter && wave.tempo <= 1 + maxRamp + jitter);
                if (wave.wave < config.kinds.firstWave) assert.equal(wave.mutations.length, 0);
                if (wave.wave < config.hazards.firstWave) assert.equal(wave.hazards.length, 0);
            }
        }
    });

    it('introduces every kind, each on the wave that unlocks it', () => {
        const waves = schedule(2024);
        const seen = new Set();
        const { firstWave, everyWaves, pool } = config.kinds;
        for (let i = 0; i < pool.length; i++) {
            const unlock = waves[firstWave + i * everyWaves - 1];
            assert.ok(!seen.has(unlock.mutations[0]), 'the newest kind leads its unlock wave');
            unlock.mutations.forEach(kind => seen.add(kind));
        }
        assert.deepEqual([...seen].sort(), [...pool].sort());
    });

    it('applies the wave tempo to growth in endless only', () => {
        const p = new ProgressionManager();
        p.setMode('endless');
        const base = p.getGrowthMultiplier(500);
        p.endlessTempo = 1.5;
        assert.equal(p.getGrowthMultiplier(500), base * 1.5);
        p.setMode('campaign');
        const campaign = p.getGrowthMultiplier(500);
        p.endlessTempo = 1;
        assert.equal(p.getGrowthMultiplier(500), campaign);
    });
});

describe('endless system', () => {
    it('keeps specials at the cap by retiring old ones, so late kinds still appear', () => {
        const crystals = Array.from({ length: 14 }, (_, i) => new Crystal(i >> 1, i % 2 ? 'bottom' : 'top', 60, 0));
        const progression = new ProgressionManager();
        progression.setMode('endless');
        const game = {
            progression,
            state: { level: 1, crystals, hazards: null },
            hazards: new HazardController(),
            renderer: { width: 1280, height: 800 },
            createFloatingText: () => {},
        };
        gameplayRng.setGameplaySeed(5);
        const system = new EndlessSystem(game);
        system.reset(3104214147);
        const seen = new Set();
        for (let wave = 2; wave <= 20; wave++) {
            game.state.level = wave;
            system.sync();
            const specials = crystals.filter(c => c.kind !== 'normal');
            assert.ok(specials.length <= config.mutations.maxAlive);
            specials.forEach(c => seen.add(c.kind));
        }
        assert.deepEqual([...seen].sort(), [...config.kinds.pool].sort());
        assert.ok(game.hazards.hasHazards(), 'hazards joined');
    });
});
