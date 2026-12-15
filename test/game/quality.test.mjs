import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QualitySystem, ADAPTIVE_QUALITY } from '../../src/modules/systems/QualitySystem.js';
import { RENDER_QUALITY_PROFILES, resolveRenderScale } from '../../src/modules/RendererConstants.js';

/**
 * @param {string} renderQuality
 * @param {{ highAvailable?: boolean }} [opts]
 */
function makeAutoQuality(renderQuality, { highAvailable = true } = {}) {
    const state = {
        renderQuality,
        qualityMode: 'auto',
        adaptiveOverrides: { particleStrideBoost: 0, effectScale: 1, resolutionStep: 0 },
        perfMetrics: { smoothedFrameMs: 16.7, frameMs: 16.7, instantFps: 60 },
    };
    const quality = new QualitySystem({
        state,
        renderer: {
            getQualityProfile: (level) => RENDER_QUALITY_PROFILES[level],
            isHighTierAvailable: () => highAvailable,
        },
        ui: {},
    });
    /** Feed one per-second fps sample with the cooldown already expired. */
    const tick = (fps) => {
        quality._qualityCooldownUntil = 0;
        quality.updateAdaptiveQuality(fps);
    };
    return { state, quality, tick };
}

describe('QualitySystem', () => {
    it('resolveQualityForFps maps fps to render tiers', () => {
        const quality = new QualitySystem({
            state: { renderQuality: 'high', qualityMode: 'auto', adaptiveOverrides: { particleStrideBoost: 0, effectScale: 1 }, perfMetrics: {} },
            renderer: { getQualityProfile: () => ({ maxParticles: 100 }) },
            ui: {},
        });

        assert.equal(quality.resolveQualityForFps(40, 50, 57), 'low');
        assert.equal(quality.resolveQualityForFps(55, 50, 57), 'medium');
        assert.equal(quality.resolveQualityForFps(60, 50, 57), 'high');
    });

    it('getQualityScale reflects render quality', () => {
        const quality = new QualitySystem({
            state: { renderQuality: 'low', qualityMode: 'auto', adaptiveOverrides: { particleStrideBoost: 0, effectScale: 1 }, perfMetrics: {} },
            renderer: { getQualityProfile: () => ({ maxParticles: 100 }) },
            ui: {},
        });
        assert.equal(quality.getQualityScale(), 0.55);

        quality.game.state.renderQuality = 'medium';
        assert.equal(quality.getQualityScale(), 0.8);

        quality.game.state.renderQuality = 'high';
        assert.equal(quality.getQualityScale(), 1.0);
    });

    it('updateAdaptiveQuality downgrades when smoothed fps is low', () => {
        const state = {
            renderQuality: 'high',
            qualityMode: 'auto',
            adaptiveOverrides: { particleStrideBoost: 0, effectScale: 1 },
            perfMetrics: { smoothedFrameMs: 16.7, frameMs: 16.7, instantFps: 60 },
        };
        const quality = new QualitySystem({
            state,
            renderer: { getQualityProfile: () => ({ maxParticles: 100 }) },
            ui: {},
        });

        quality._smoothedFps = ADAPTIVE_QUALITY.downgradeLowFps - 1;
        quality._qualityCooldownUntil = 0;
        quality.updateAdaptiveQuality(30);
        assert.equal(state.renderQuality, 'low');
    });

    it('steps below low to minimal, then lowers internal resolution down to 50%', () => {
        const { state, quality, tick } = makeAutoQuality('low');
        quality._smoothedFps = 35;
        tick(35);
        assert.equal(state.renderQuality, 'minimal');
        assert.equal(quality.getRenderScale(), 0.75);

        tick(30);
        assert.equal(state.adaptiveOverrides.resolutionStep, 1);
        assert.equal(quality.getRenderScale(), 0.625);
        tick(30);
        assert.equal(quality.getRenderScale(), 0.5);
        tick(30);
        assert.equal(quality.getRenderScale(), 0.5, 'never below MIN_RENDER_SCALE');
    });

    it('jumps straight to minimal when fps collapses (software rendering)', () => {
        const { state, quality, tick } = makeAutoQuality('high');
        quality._smoothedFps = 60;
        tick(5);
        assert.equal(state.renderQuality, 'minimal');
    });

    it('recovers one step at a time: resolution first, then tiers', () => {
        const { state, quality, tick } = makeAutoQuality('minimal');
        state.adaptiveOverrides.resolutionStep = 2;
        quality._smoothedFps = 60;
        quality._upgradeAllowedAt = 0;
        tick(60);
        assert.equal(state.renderQuality, 'minimal');
        assert.equal(state.adaptiveOverrides.resolutionStep, 1);
        tick(60);
        tick(60);
        assert.equal(state.renderQuality, 'low');
        tick(60);
        assert.equal(state.renderQuality, 'medium');
    });

    it('backs off after an upgrade that immediately has to be undone', () => {
        const { state, quality, tick } = makeAutoQuality('low');
        quality._smoothedFps = 60;
        tick(60);
        assert.equal(state.renderQuality, 'medium');
        quality._smoothedFps = 40;
        tick(40);
        assert.equal(state.renderQuality, 'low');
        assert.equal(quality._upgradeBackoffMs, ADAPTIVE_QUALITY.upgradeBackoffBaseMs);
        quality._smoothedFps = 60;
        tick(60);
        assert.equal(state.renderQuality, 'low', 'upgrade waits out the back-off');
    });

    it('auto never selects high when its WebGL2 backend is unavailable', () => {
        const { state, quality, tick } = makeAutoQuality('medium', { highAvailable: false });
        quality._smoothedFps = 60;
        quality._upgradeAllowedAt = 0;
        tick(60);
        assert.equal(state.renderQuality, 'medium');
        quality.setQualityMode('auto');
        assert.equal(state.renderQuality, 'medium');
    });

    it('getQualityScale has a minimal tier', () => {
        const { state, quality } = makeAutoQuality('minimal');
        assert.ok(quality.getQualityScale() < 0.55);
        state.renderQuality = 'low';
        assert.equal(quality.getQualityScale(), 0.55);
    });
});

describe('resolveRenderScale', () => {
    it('is 1 for full-resolution tiers and steps the minimal tier down', () => {
        assert.equal(resolveRenderScale(RENDER_QUALITY_PROFILES.high), 1);
        assert.equal(resolveRenderScale(RENDER_QUALITY_PROFILES.minimal), 0.75);
        assert.equal(resolveRenderScale(RENDER_QUALITY_PROFILES.minimal, 1), 0.625);
        assert.equal(resolveRenderScale(RENDER_QUALITY_PROFILES.minimal, 10), 0.5);
    });
});

