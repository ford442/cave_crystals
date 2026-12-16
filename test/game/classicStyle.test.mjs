import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { JuiceSystem } from '../../src/modules/systems/JuiceSystem.js';
import { Particle } from '../../src/modules/Entities.js';
import { classicShardsForSeed, hash01 } from '../../src/modules/renderers/ClassicRenderer.js';

/** @param {'modern' | 'classic'} debrisPhysics */
function makeJuice(debrisPhysics) {
    const game = {
        state: { particles: [], renderQuality: 'high', debrisPhysics },
        renderer: { getQualityProfile: () => ({ maxParticles: 10_000 }) },
        particlePool: {
            acquire: (x, y, color, vx, vy, type) => ({ x, y, color, vx, vy, type }),
        },
    };
    // @ts-ignore - only the members above are touched by the spawners under test
    return { game, juice: new JuiceSystem(game, { getQualityScale: () => 1 }) };
}

describe('Debris physics setting', () => {
    it('modern debris from a top-crystal hit sprays downward, away from the crystal', () => {
        const { game, juice } = makeJuice('modern');
        for (let i = 0; i < 50; i++) juice.createDebris(100, 100, '#fff', 4, Math.PI / 2);
        assert.ok(game.state.particles.every((p) => p.vy > 0));
    });

    it('classic debris bursts in every direction regardless of the impact angle', () => {
        const { game, juice } = makeJuice('classic');
        for (let i = 0; i < 50; i++) juice.createDebris(100, 100, '#fff', 4, Math.PI / 2);
        const up = game.state.particles.filter((p) => p.vy < 0).length;
        const down = game.state.particles.filter((p) => p.vy > 0).length;
        assert.ok(up > 40 && down > 40, `expected a two-sided burst, got ${up} up / ${down} down`);
    });

    it('classic chunks always pop upward first; modern chunks fly away from the crystal', () => {
        const modern = makeJuice('modern');
        const classic = makeJuice('classic');
        for (let i = 0; i < 20; i++) {
            modern.juice.createCrystalChunk(100, 100, '#fff', 1);
            classic.juice.createCrystalChunk(100, 100, '#fff', 1);
        }
        assert.ok(modern.game.state.particles.every((p) => p.vy > 0));
        assert.ok(classic.game.state.particles.every((p) => p.vy < 0));
    });

    it('lets slow motion stretch particle life fully only when the decay floor is 0', () => {
        const clamped = new Particle(10, 10, '#fff', 0, 0, 'debris');
        const classic = new Particle(10, 10, '#fff', 0, 0, 'debris');
        clamped.update(800, 600, undefined, 0.05);
        classic.update(800, 600, undefined, 0.05, 0);
        assert.equal(Number((1 - clamped.life).toFixed(6)), Number((0.015 * 0.25).toFixed(6)));
        assert.equal(Number((1 - classic.life).toFixed(6)), Number((0.015 * 0.05).toFixed(6)));
    });
});

describe('Classic renderer helpers', () => {
    it('maps shape seeds onto the five original shard layouts', () => {
        assert.equal(classicShardsForSeed(0.1).length, 3);
        assert.equal(classicShardsForSeed(0.3).length, 4);
        assert.equal(classicShardsForSeed(0.5).length, 4);
        assert.equal(classicShardsForSeed(0.7).length, 3);
        assert.equal(classicShardsForSeed(0.95).length, 5);
        assert.notDeepEqual(classicShardsForSeed(0.3), classicShardsForSeed(0.5));
        // Every layout has one full-height main spire.
        for (const seed of [0.1, 0.3, 0.5, 0.7, 0.95]) {
            assert.equal(classicShardsForSeed(seed).filter((s) => s.hScale === 1.0).length, 1);
        }
    });

    it('lightning hash is deterministic, in [0,1), and changes frame to frame', () => {
        const a = hash01(12345, 100, 3);
        assert.equal(a, hash01(12345, 100, 3));
        let changed = 0;
        for (let f = 0; f < 100; f++) {
            const v = hash01(12345, f, 3);
            assert.ok(v >= 0 && v < 1);
            if (v !== hash01(12345, f + 1, 3)) changed++;
        }
        assert.ok(changed > 95);
    });
});
