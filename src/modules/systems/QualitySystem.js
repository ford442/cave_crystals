// @ts-check
/** @import { QualityMode, RenderQualityLevel } from '../types.js' */

import {
    ADAPTIVE_FRAME_BUDGET,
    MIN_RENDER_SCALE,
    RENDER_QUALITY_LADDER,
    RENDER_SCALE_STEP,
    resolveParticleStride,
    resolveRenderScale,
} from '../RendererConstants.js';

const ADAPTIVE_QUALITY = {
    autoLowFps: 50,
    autoMediumFps: 57,
    downgradeLowFps: 48,
    downgradeMediumFps: 57,
    /** Already on `low` and still under this: step down to `minimal`. */
    downgradeMinimalFps: 40,
    /** On `minimal` and still under this: lower the internal resolution one step. */
    downgradeResolutionFps: 40,
    /** Anywhere above `minimal` and under this: jump straight to `minimal` (software rendering). */
    collapseFps: 24,
    upgradeFps: 59,
    fpsSmoothingFactor: 0.25,
    /** Smoothing used when fps falls below half the smoothed value, so a collapse registers fast. */
    fpsCollapseSmoothingFactor: 0.7,
    cooldownSlowMs: 2500,
    cooldownFastMs: 2000,
    /** An upgrade followed by a downgrade within this window counts as a failed upgrade... */
    upgradeRegretWindowMs: 6000,
    /** ...and doubles the wait before the next upgrade attempt, from this base up to the cap. */
    upgradeBackoffBaseMs: 5000,
    upgradeBackoffMaxMs: 60000,
};

/**
 * @param {number} baseScale The `minimal` profile's renderScale.
 * @returns {number} Steps from it down to MIN_RENDER_SCALE.
 */
function maxResolutionSteps(baseScale) {
    return Math.max(0, Math.round((baseScale - MIN_RENDER_SCALE) / RENDER_SCALE_STEP));
}

export { ADAPTIVE_QUALITY };

export class QualitySystem {
    /**
     * @param {import('../Game.js').Game} game
     */
    constructor(game) {
        this.game = game;
        /** @type {number | undefined} */
        this._smoothedFps = undefined;
        /** @type {number | undefined} */
        this._qualityCooldownUntil = undefined;
        /** @type {number | undefined} */
        this._fpsLastTime = undefined;
        /** @type {number | undefined} */
        this._fpsFrames = undefined;
        /** When the last auto upgrade happened, to detect upgrades that immediately fail. */
        this._lastUpgradeAt = -Infinity;
        /** Current failed-upgrade back-off (0 = none). */
        this._upgradeBackoffMs = 0;
        /** Auto upgrades are not attempted before this time. */
        this._upgradeAllowedAt = 0;
    }

    /** @returns {number} */
    getQualityScale() {
        const { renderQuality } = this.game.state;
        if (renderQuality === 'minimal') return 0.35;
        if (renderQuality === 'low') return 0.55;
        if (renderQuality === 'medium') return 0.8;
        return 1.0;
    }

    /**
     * @param {number} fps
     * @param {number} lowThreshold
     * @param {number} mediumThreshold
     * @returns {RenderQualityLevel}
     */
    resolveQualityForFps(fps, lowThreshold, mediumThreshold) {
        if (fps < lowThreshold) return 'low';
        if (fps < mediumThreshold) return 'medium';
        return 'high';
    }

    /** @param {QualityMode} [mode] */
    setQualityMode(mode = 'auto') {
        const state = this.game.state;
        const prevQuality = state.renderQuality;
        state.qualityMode = mode;
        if (mode === 'dev') {
            state.renderQuality = 'high';
            state.devPerfOverlay = true;
        } else if (mode === 'auto') {
            if (!this._smoothedFps) this._smoothedFps = 60;
            state.renderQuality = this._capForCapability(this.resolveQualityForFps(
                this._smoothedFps,
                ADAPTIVE_QUALITY.autoLowFps,
                ADAPTIVE_QUALITY.autoMediumFps
            ));
        } else {
            state.renderQuality = mode;
        }
        if (prevQuality !== state.renderQuality) {
            this.resetAdaptiveOverrides();
        }
        this.updateFpsHud();
    }

    resetAdaptiveOverrides() {
        const overrides = this.game.state.adaptiveOverrides;
        overrides.particleStrideBoost = 0;
        overrides.effectScale = 1.0;
        overrides.resolutionStep = 0;
    }

    /**
     * `high` renders through the WebGL2 post-FX chain. Auto never *selects* a tier whose
     * backend the browser can't provide (that would only end in a fallback or a blocked
     * frame; see resolveDisplayBackend), so without WebGL2 auto tops out at `medium`.
     * @param {RenderQualityLevel} quality
     * @returns {RenderQualityLevel}
     */
    _capForCapability(quality) {
        const renderer = this.game.renderer;
        const highAvailable = typeof renderer.isHighTierAvailable === 'function'
            ? renderer.isHighTierAvailable()
            : true;
        return quality === 'high' && !highAvailable ? 'medium' : quality;
    }

    /**
     * @param {RenderQualityLevel} next
     * @param {number} now
     * @param {number} cooldownMs
     */
    _downgradeTo(next, now, cooldownMs) {
        const state = this.game.state;
        if (state.renderQuality !== next) {
            state.renderQuality = next;
            this.resetAdaptiveOverrides();
        }
        this._qualityCooldownUntil = now + cooldownMs;
        this._noteDowngrade(now);
    }

    /** @param {number} now */
    _noteDowngrade(now) {
        if (now - this._lastUpgradeAt < ADAPTIVE_QUALITY.upgradeRegretWindowMs) {
            this._upgradeBackoffMs = Math.min(
                ADAPTIVE_QUALITY.upgradeBackoffMaxMs,
                this._upgradeBackoffMs ? this._upgradeBackoffMs * 2 : ADAPTIVE_QUALITY.upgradeBackoffBaseMs
            );
        }
        this._upgradeAllowedAt = now + Math.max(ADAPTIVE_QUALITY.cooldownFastMs, this._upgradeBackoffMs);
    }

    /**
     * Auto quality ladder: high → medium → low → minimal, then lower internal resolution
     * inside `minimal` down to MIN_RENDER_SCALE. A collapse (software rendering) jumps
     * straight to `minimal`. Upgrades go back one step at a time, and an upgrade that
     * immediately has to be undone doubles the wait before the next attempt.
     * @param {number} fps
     */
    updateAdaptiveQuality(fps) {
        const state = this.game.state;
        if (!this._smoothedFps) this._smoothedFps = fps;
        const factor = fps < this._smoothedFps * 0.5
            ? ADAPTIVE_QUALITY.fpsCollapseSmoothingFactor
            : ADAPTIVE_QUALITY.fpsSmoothingFactor;
        this._smoothedFps += (fps - this._smoothedFps) * factor;
        if (state.qualityMode !== 'auto') return;

        if (!this._qualityCooldownUntil) this._qualityCooldownUntil = 0;
        const now = performance.now();
        if (now < this._qualityCooldownUntil) return;

        const smoothed = this._smoothedFps;
        const quality = state.renderQuality;
        const overrides = state.adaptiveOverrides;
        const minimalSteps = maxResolutionSteps(this.game.renderer.getQualityProfile('minimal').renderScale ?? 1);

        if (smoothed < ADAPTIVE_QUALITY.collapseFps && quality !== 'minimal') {
            this._downgradeTo('minimal', now, ADAPTIVE_QUALITY.cooldownFastMs);
        } else if (smoothed < ADAPTIVE_QUALITY.downgradeLowFps && (quality === 'high' || quality === 'medium')) {
            this._downgradeTo('low', now, ADAPTIVE_QUALITY.cooldownSlowMs);
        } else if (smoothed < ADAPTIVE_QUALITY.downgradeMediumFps && quality === 'high') {
            this._downgradeTo('medium', now, ADAPTIVE_QUALITY.cooldownFastMs);
        } else if (smoothed < ADAPTIVE_QUALITY.downgradeMinimalFps && quality === 'low') {
            this._downgradeTo('minimal', now, ADAPTIVE_QUALITY.cooldownFastMs);
        } else if (smoothed < ADAPTIVE_QUALITY.downgradeResolutionFps && quality === 'minimal'
            && overrides.resolutionStep < minimalSteps) {
            overrides.resolutionStep++;
            this._qualityCooldownUntil = now + ADAPTIVE_QUALITY.cooldownFastMs;
            this._noteDowngrade(now);
        } else if (smoothed > ADAPTIVE_QUALITY.upgradeFps && now >= this._upgradeAllowedAt) {
            if (quality === 'minimal' && overrides.resolutionStep > 0) {
                overrides.resolutionStep--;
            } else {
                const index = RENDER_QUALITY_LADDER.indexOf(quality);
                const next = this._capForCapability(RENDER_QUALITY_LADDER[Math.max(0, index - 1)]);
                if (next === quality) return;
                state.renderQuality = next;
                this.resetAdaptiveOverrides();
            }
            this._lastUpgradeAt = now;
            this._qualityCooldownUntil = now + ADAPTIVE_QUALITY.cooldownFastMs;
        }
    }

    /**
     * Effective display resolution scale for the current tier, including auto steps.
     * @returns {number}
     */
    getRenderScale() {
        const state = this.game.state;
        return resolveRenderScale(
            this.game.renderer.getQualityProfile(state.renderQuality),
            state.adaptiveOverrides.resolutionStep || 0
        );
    }

    /**
     * @param {number} dt
     * @param {number} [fps]
     */
    updatePerfMetrics(dt, fps) {
        const state = this.game.state;
        const metrics = state.perfMetrics;
        metrics.frameMs = dt;
        metrics.instantFps = dt > 0 ? 1000 / dt : 0;
        if (!metrics.smoothedFrameMs) metrics.smoothedFrameMs = dt;
        metrics.smoothedFrameMs += (dt - metrics.smoothedFrameMs) * 0.18;
        if (fps !== undefined) {
            metrics.fps = fps;
            metrics.smoothedFps = this._smoothedFps || fps;
        }
        metrics.particleCount = state.particles.length;
        const profile = this.game.renderer.getQualityProfile(state.renderQuality);
        metrics.particleLimit = profile.maxParticles;
        metrics.envParticleCount = state.envParticles.length;
        metrics.shockwaveCount = state.shockwaves.length;
        metrics.sporeCount = state.spores.length;
        metrics.energyRingCount = state.energyRings.length;
        metrics.particleStride = resolveParticleStride(
            profile,
            metrics.particleCount,
            state.adaptiveOverrides,
            metrics.smoothedFrameMs,
            metrics.instantFps > 0 ? 1000 / metrics.instantFps : metrics.smoothedFrameMs
        );

        if (state.devPerfOverlay) {
            let trails = 0;
            const particles = state.particles;
            for (let i = 0; i < particles.length; i++) {
                if (particles[i].isTrail) trails++;
            }
            metrics.trailCount = trails;
            this.updateFpsHud();
        }
    }

    updateFrameTimeAdaptive() {
        const budget = ADAPTIVE_FRAME_BUDGET;
        const overrides = this.game.state.adaptiveOverrides;
        const frameMs = this.game.state.perfMetrics.smoothedFrameMs;

        if (frameMs > budget.hardFrameMs) {
            overrides.particleStrideBoost = Math.min(
                budget.maxStrideBoost,
                overrides.particleStrideBoost + budget.strideStep
            );
            overrides.effectScale = Math.max(
                budget.minEffectScale,
                overrides.effectScale - budget.effectScaleStep
            );
        } else if (frameMs > budget.targetFrameMs) {
            overrides.particleStrideBoost = Math.min(
                budget.maxStrideBoost,
                overrides.particleStrideBoost + budget.strideStep * 0.5
            );
            overrides.effectScale = Math.max(
                budget.minEffectScale,
                overrides.effectScale - budget.effectScaleStep * 0.5
            );
        } else if (frameMs < budget.softFrameMs) {
            overrides.particleStrideBoost = Math.max(
                0,
                overrides.particleStrideBoost - budget.strideRecovery
            );
            overrides.effectScale = Math.min(1.0, overrides.effectScale + budget.effectScaleStep * 0.5);
        }
    }

    /**
     * @param {number} timestamp
     * @returns {number | undefined} fps when a second has elapsed
     */
    tickFpsCounter(timestamp) {
        if (!this._fpsLastTime) this._fpsLastTime = timestamp;
        if (!this._fpsFrames) this._fpsFrames = 0;
        this._fpsFrames++;
        if (timestamp - this._fpsLastTime >= 1000) {
            const fps = Math.round((this._fpsFrames * 1000) / (timestamp - this._fpsLastTime));
            this._fpsFrames = 0;
            this._fpsLastTime = timestamp;
            return fps;
        }
        return undefined;
    }

    updateFpsHud() {
        const { ui, state } = this.game;
        if (!ui.fps) return;
        const m = state.perfMetrics;
        const renderScale = this.getRenderScale();
        const qualityLabel = state.renderQuality.toUpperCase()
            + (renderScale < 1 ? ` @${Math.round(renderScale * 100)}%` : '')
            + (state.qualityMode === 'auto' ? ' AUTO' : state.qualityMode === 'dev' ? ' DEV' : '');
        if (state.devPerfOverlay) {
            ui.fps.textContent = `${Math.round(m.smoothedFps || m.fps || 0)} FPS · ${m.particleCount}/${m.particleLimit} · ${qualityLabel}`;
            ui.fps.classList.add('dev-active');
        } else if (m.fps) {
            ui.fps.textContent = `${m.fps} FPS · ${qualityLabel}`;
            ui.fps.classList.remove('dev-active');
        }
    }
}
