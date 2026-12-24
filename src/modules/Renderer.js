/** @import { GameState, Launcher, RenderQualityLevel, RenderQualityProfile } from './types.js' */

import { resolveParticleStride, resolveRenderScale } from './RendererConstants.js';
import { DEFAULT_PALETTE } from './ColorPalettes.js';
import { RendererHost } from './renderers/RendererHost.js';
import { CrystalRenderer } from './renderers/CrystalRenderer.js';
import { drawCrystalKind } from './renderers/CrystalKindOverlay.js';
import { CaveRenderer } from './renderers/CaveRenderer.js';
import { PostEffectsRenderer } from './renderers/PostEffectsRenderer.js';
import { HudEffectsRenderer } from './renderers/HudEffectsRenderer.js';
import { ParticleRenderer } from './renderers/ParticleRenderer.js';
import { ClassicRenderer } from './renderers/ClassicRenderer.js';
import { particleWorkerBridge } from './ParticleWorkerBridge.js';
import { juiceRandom } from './JuiceRng.js';

export class Renderer {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {HTMLCanvasElement | null} [overlayCanvas]
     */
    constructor(canvas, overlayCanvas = null) {
        const overlay = overlayCanvas || /** @type {HTMLCanvasElement | null} */ (
            typeof document !== 'undefined' ? document.getElementById('postOverlayCanvas') : null
        );
        this.host = new RendererHost(canvas, overlay);
        const context = this.host.asRenderContext();
        this.crystal = new CrystalRenderer(context);
        this.cave = new CaveRenderer(context);
        this.post = new PostEffectsRenderer(context);
        this.hud = new HudEffectsRenderer(context);
        this.particles = new ParticleRenderer(context);
        // Renderers reach each other through the context (the HUD grid asks the crystal
        // renderer for its distortion field, post-FX for its scanlines and glitch).
        this.host.crystal = this.crystal;
        this.host.cave = this.cave;
        this.host.post = this.post;
        this.host.hud = this.hud;
        this.host.particles = this.particles;
        /** Crystal/spore/lighting art of the Classic look (see ClassicRenderer.js). */
        this.classic = new ClassicRenderer(context);
        /**
         * Look the last frame was drawn with (`gameState.visualStyle`).
         * @type {import('./types.js').VisualStyle}
         */
        this.visualStyle = 'modern';
    }

    /** @returns {HTMLCanvasElement} */
    get canvas() { return this.host.canvas; }

    /** @returns {CanvasRenderingContext2D | null} */
    get ctx() { return this.host.ctx; }

    /** @returns {number} */
    get width() { return this.host.width; }

    /** @returns {number} */
    get height() { return this.host.height; }

    /** @returns {number} */
    get laneWidth() { return this.host.laneWidth; }

    /** Back-compat for GameRuntime drip spawn positions. */
    get _caveGeometry() { return this.host._caveGeometry; }

    /**
     * @param {number} w
     * @param {number} h
     */
    resize(w, h) {
        this.host.resize(w, h);
    }

    clear() {
        // No-op: clear is combined with the dark overlay in draw()
    }

    /** @returns {import('./renderers/PostEffectsRenderer.js').PostEffectsRenderer['postFxBackend']} */
    get postFxBackend() {
        return this.post.postFxBackend;
    }

    /**
     * Effective backend diagnostics for the dev perf overlay and verification scripts:
     * display context (Canvas2D/WebGL2), capability/loss flags, and the WebGPU particle
     * compute integrator's live status (already re-probes/downgrades on device loss).
     * @returns {import('./renderers/canvasContext.js').BackendDiagnostics & {
     *   particleIntegratorPath: import('./ParticleWorkerBridge.js').IntegratorPath,
     *   webgpuParticlesReady: boolean,
     *   webgpuStatus: string,
     * }}
     */
    getBackendDiagnostics() {
        const status = particleWorkerBridge.getStatus();
        return {
            ...this.host.getBackendDiagnostics(),
            particleIntegratorPath: status.path,
            webgpuParticlesReady: status.webgpuReady,
            webgpuStatus: status.webgpuStatus,
        };
    }

    /**
     * Can the `high` tier render with its own backend? It needs WebGL2 (or an explicit
     * `__FORCE_CANVAS_POSTFX__`). Auto quality uses this to avoid *selecting* a tier that
     * could only run as a fallback; it says nothing about transient context loss.
     * @returns {boolean}
     */
    isHighTierAvailable() {
        const forced = typeof window !== 'undefined' && !!window.__FORCE_CANVAS_POSTFX__;
        return this.host.postFxGlReady || forced;
    }

    /**
     * @param {RenderQualityLevel} [quality]
     * @returns {RenderQualityProfile}
     */
    getQualityProfile(quality = 'high') {
        const profile = this.host.getQualityProfile(quality);
        const status = particleWorkerBridge.getStatus();
        if (quality === 'high' && status.webgpuReady) {
            return {
                ...profile,
                maxDust: profile.webgpuMaxDust ?? profile.maxDust,
                maxParticles: profile.webgpuMaxParticles ?? profile.maxParticles,
                maxEnvParticles: profile.webgpuMaxEnvParticles ?? profile.maxEnvParticles,
            };
        }
        return profile;
    }

    /**
     * @param {GameState} gameState
     * @param {Launcher} launcher
     * @param {number} [timestamp]
     */
    draw(gameState, launcher, timestamp = performance.now()) {
        const { host, crystal, cave, post, hud, particles } = this;
        const profile = this.getQualityProfile(gameState.renderQuality);
        post.syncBackend(profile, gameState);
        host.setRenderScale(resolveRenderScale(profile, gameState.adaptiveOverrides?.resolutionStep));
        host.shadowScale = profile.shadowScale ?? 1;
        host.lightRadiusScale = profile.lightRadiusScale ?? 1;
        if (!host.ctx) return;
        if (post.displayDecision.blocked) {
            // No silent fallback: the tier needs WebGL2 and none was opted into. Draw nothing
            // (black, where the display still has a 2D context); the HUD badge says why.
            if (host._displayMode === 'canvas2d') {
                host.ctx.setTransform(1, 0, 0, 1, 0, 0);
                host.ctx.fillStyle = '#000';
                host.ctx.fillRect(0, 0, host.width, host.height);
            }
            return;
        }
        const motionScale = gameState.motionScale ?? 1;
        host.motionScale = motionScale;
        host.activePalette = gameState.colorPalette || DEFAULT_PALETTE;
        host.colorBlindMode = Boolean(gameState.colorBlindMode);
        const classic = gameState.visualStyle === 'classic';
        this.visualStyle = classic ? 'classic' : 'modern';

        // Start every frame from a known state so a composite op/alpha leaked by a prior
        // frame (or inherited by a freshly swapped display canvas) can't tint this one.
        host.ctx.setTransform(1, 0, 0, 1, 0, 0);
        host.ctx.globalCompositeOperation = 'source-over';
        host.ctx.globalAlpha = 1.0;
        host.ctx.fillStyle = 'rgba(0, 0, 10, 1.0)';
        host.ctx.fillRect(0, 0, host.width, host.height);

        cave.drawCaveLayers(gameState, timestamp);
        if (classic) {
            this.classic.drawLighting(gameState, launcher, profile, timestamp);
        } else {
            post.drawLighting(gameState, launcher, profile, timestamp);
        }

        if (gameState.impactFlash > 0.3) {
            host.ctx.fillStyle = gameState.impactFlashColor || '#000';
            host.ctx.globalAlpha = gameState.impactFlash * 0.2 * motionScale;
            host.ctx.fillRect(0, 0, host.width, host.height);
            host.ctx.globalAlpha = 1.0;
        }

        host.ctx.save();

        const launcherSpeed = launcher ? launcher.speed : 0;
        const warpMagnitude = gameState.shake + (launcherSpeed * 2.5);
        const particleCount = gameState.particles ? gameState.particles.length : 0;
        const isWarping = warpMagnitude > 3.0;

        crystal.prepareShockwaveDistortionField(gameState, profile, particleCount, launcher);

        if (gameState.zoom && gameState.zoom > 1.0) {
            const zx = gameState.zoomFocus ? gameState.zoomFocus.x : host.width / 2;
            const zy = gameState.zoomFocus ? gameState.zoomFocus.y : host.height / 2;
            const zoomAmount = 1 + (gameState.zoom - 1) * motionScale;
            host.ctx.translate(zx, zy);
            host.ctx.scale(zoomAmount, zoomAmount);
            host.ctx.translate(-zx, -zy);
        }

        if (gameState.shakeOffset) {
            const cx = host.width / 2;
            const cy = host.height / 2;
            host.ctx.translate(cx, cy);
            host.ctx.rotate((gameState.shakeOffset.angle || 0) * motionScale);
            host.ctx.translate(-cx, -cy);
            host.ctx.translate(
                (gameState.shakeOffset.x || 0) * motionScale,
                (gameState.shakeOffset.y || 0) * motionScale
            );
        } else if (gameState.shake > 0) {
            const dx = (juiceRandom() - 0.5) * gameState.shake * motionScale;
            const dy = (juiceRandom() - 0.5) * gameState.shake * motionScale;
            host.ctx.translate(dx, dy);
        }

        if (gameState.dustParticles) {
            post.drawDust(gameState.dustParticles, profile.maxDust);
        }

        if (gameState.envParticles && gameState.envParticles.length > 0) {
            cave.drawEnvironmentalParticles(gameState.envParticles, gameState, timestamp);
        }

        if (profile.fog) {
            post.drawVolumetricFog(gameState, profile, timestamp);
        }

        cave.drawCaveWallOverlays(gameState, timestamp);
        hud.drawHoloGrid(gameState, launcher, profile, timestamp);
        hud.drawTargetingSystem(gameState, launcher, timestamp);
        hud.drawLaneHazards(gameState, timestamp);
        hud.drawBossEncounter(gameState, timestamp);

        // Classic: red/cyan offset copies of every crystal whenever the view is moving
        // (the old build's chromatic fringe, from a lower threshold than the launcher's).
        const classicChroma = classic && warpMagnitude > 1.0 && motionScale > 0;
        for (let i = 0; i < gameState.crystals.length; i++) {
            const c = gameState.crystals[i];
            const distortion = crystal.getCrystalDistortion(i);
            if (classic) {
                if (classicChroma) {
                    const offset = (3 + warpMagnitude * 0.1) * motionScale;
                    host.ctx.globalCompositeOperation = 'screen';
                    this.classic.drawCrystal(c, 'red', timestamp, distortion.x - offset, distortion.y);
                    this.classic.drawCrystal(c, 'blue', timestamp, distortion.x + offset, distortion.y);
                    host.ctx.globalCompositeOperation = 'source-over';
                }
                this.classic.drawCrystal(c, null, timestamp, distortion.x, distortion.y);
                drawCrystalKind(crystal.host, c, distortion.x, distortion.y);
                continue;
            }
            crystal.drawComplexCrystal(
                c, null, particleCount, profile, timestamp, launcher, gameState.spores,
                distortion.x, distortion.y
            );
            drawCrystalKind(crystal.host, c, distortion.x, distortion.y);
        }

        if (launcher) {
            const distortion = crystal.getLauncherDistortion();
            const hasDist = distortion.x !== 0 || distortion.y !== 0;
            if (hasDist || isWarping) {
                host.ctx.save();
                if (hasDist) host.ctx.translate(distortion.x, distortion.y);

                if (isWarping) {
                    host.ctx.globalCompositeOperation = 'screen';
                    const chromaOffset = (4 + (warpMagnitude * 0.2)) * motionScale;
                    host.ctx.save();
                    host.ctx.translate(-chromaOffset, 0);
                    hud.drawCursor(gameState, launcher, 'red');
                    host.ctx.restore();

                    host.ctx.save();
                    host.ctx.translate(chromaOffset, 0);
                    hud.drawCursor(gameState, launcher, 'blue');
                    host.ctx.restore();

                    host.ctx.globalCompositeOperation = 'source-over';
                }
                hud.drawCursor(gameState, launcher);
                host.ctx.restore();
            } else {
                hud.drawCursor(gameState, launcher);
            }
        }

        for (let i = 0; i < gameState.spores.length; i++) {
            if (classic) {
                this.classic.drawSpore(gameState.spores[i], timestamp);
            } else {
                hud.drawSpore(gameState.spores[i], timestamp);
            }
        }

        const particleLimit = Math.min(profile.maxParticles, particleCount);
        const frameMs = gameState.perfMetrics ? gameState.perfMetrics.smoothedFrameMs : 16.7;
        const instantFrameMs = gameState.perfMetrics?.instantFps > 0
            ? 1000 / gameState.perfMetrics.instantFps
            : frameMs;
        const stride = resolveParticleStride(profile, particleCount, gameState.adaptiveOverrides, frameMs, instantFrameMs);
        if (gameState.perfMetrics) {
            gameState.perfMetrics.particleStride = stride;
        }
        particles.drawParticlesBatched(gameState.particles, particleLimit, stride, gameState);

        if (gameState.shockwaves) {
            for (let i = 0; i < gameState.shockwaves.length; i++) {
                const sw = gameState.shockwaves[i];
                if (sw.x + sw.radius < 0 || sw.x - sw.radius > host.width || sw.y + sw.radius < 0 || sw.y - sw.radius > host.height) continue;
                particles.drawShockwave(sw);
            }
        }

        if (gameState.energyRings) {
            for (let i = 0; i < gameState.energyRings.length; i++) {
                const ring = gameState.energyRings[i];
                if (ring.x + ring.radius < 0 || ring.x - ring.radius > host.width || ring.y + ring.radius < 0 || ring.y - ring.radius > host.height) continue;
                particles.drawEnergyRing(ring);
            }
        }

        if (gameState.floatingTexts) {
            for (let i = 0; i < gameState.floatingTexts.length; i++) {
                const ft = gameState.floatingTexts[i];
                if (ft.y + 40 < 0 || ft.y - 40 > host.height) continue;
                particles.drawFloatingText(ft);
            }
        }

        if (gameState.soulParticles) {
            for (let i = 0; i < gameState.soulParticles.length; i++) {
                const sp = gameState.soulParticles[i];
                if (sp.x + sp.size < 0 || sp.x - sp.size > host.width || sp.y + sp.size < 0 || sp.y - sp.size > host.height) continue;
                particles.drawSoulParticle(sp);
            }
        }

        host.ctx.restore();

        if (gameState.devPerfOverlay && gameState.perfMetrics) {
            gameState.perfMetrics.distortionLookupCount = host._distortionLookupCount || 0;
        }

        const useWebGL = post.usesWebGL(profile, gameState);

        if (useWebGL) {
            const uniforms = post.buildUniforms(gameState, profile, launcher, timestamp);
            post.runGpuPass(uniforms, host._sceneCanvas);

            if (host.overlayCtx) {
                host.overlayCtx.clearRect(0, 0, host.width, host.height);
            }
            const overlayCtx = host.overlayCtx;

            if (profile.lightShafts) {
                post.drawLightShafts(gameState, launcher, timestamp, profile, overlayCtx);
            }
            if (profile.postFX) {
                post.drawOverlayFilmPass(gameState, timestamp, profile, overlayCtx);
            } else if (gameState.criticalIntensity > 0.01) {
                post.drawVignette(gameState.criticalIntensity * motionScale, timestamp, overlayCtx);
            }
            if (gameState.impactFlash > 0) {
                post.drawImpactFlash(gameState.impactFlash * motionScale, gameState.impactFlashColor, overlayCtx);
            }
        } else {
            if (profile.bloom) {
                post.drawBloom(gameState, profile);
            }

            if (profile.lightShafts) {
                post.drawLightShafts(gameState, launcher, timestamp, profile);
            }

            if (profile.colorGrade) {
                post.drawColorGrade(gameState, timestamp);
            }

            if (profile.postFX) {
                post.drawFilmPass(gameState, timestamp, profile);
            } else if (gameState.criticalIntensity > 0.01) {
                post.drawVignette(gameState.criticalIntensity * motionScale, timestamp);
            }

            if (gameState.impactFlash > 0) {
                post.drawImpactFlash(gameState.impactFlash * motionScale, gameState.impactFlashColor);
            }
        }

        if (gameState.devPerfOverlay) {
            if (useWebGL && host.overlayCtx) {
                const prevCtx = host.ctx;
                host.ctx = host.overlayCtx;
                hud.drawDevMetricsOverlay(gameState, profile);
                host.ctx = prevCtx;
            } else {
                hud.drawDevMetricsOverlay(gameState, profile);
            }
        }
    }
}
