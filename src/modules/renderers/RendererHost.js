/** @import { CaveGeometry, DistortionField, GlitchRect, RenderContext, RenderQualityLevel, RenderQualityProfile, RenderQualityProfileMap, ShaftDustMote } from '../types.js' */

import { GAME_CONFIG, RENDER_QUALITY_PROFILES } from '../RendererConstants.js';
import {
    attachWebGLContextLossHandling,
    buildBackendDiagnostics,
    createCanvas2DContext,
    createWebGL2Context,
    GRAIN_BUFFER_CONTEXT,
    installBackingStoreScale,
    MAIN_CANVAS_CONTEXT,
    OFFSCREEN_FX_CONTEXT,
    probeGpuRenderer,
    probeWebGL2Support,
    recordDisplayGpuRenderer,
    replaceCanvasElement,
} from './canvasContext.js';
/** @import { BackendDiagnostics, DisplayBackendId } from './canvasContext.js' */

/** How long to wait after a failed WebGL2 bind attempt before probing again. */
const WEBGL_RETRY_INTERVAL_MS = 4000;

/**
 * Shared canvas context, caches, and subsystem wiring for composed renderers.
 */
export class RendererHost {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {HTMLCanvasElement | null} [overlayCanvas]
     */
    constructor(canvas, overlayCanvas = null) {
        this.canvas = canvas;
        this.overlayCanvas = overlayCanvas;
        /** @type {CanvasRenderingContext2D | null} */
        this.overlayCtx = null;
        if (overlayCanvas) {
            const overlay = createCanvas2DContext(overlayCanvas, OFFSCREEN_FX_CONTEXT);
            this.overlayCtx = overlay.ctx;
            overlayCanvas.style.display = 'none';
        }

        this._sceneCanvas = document.createElement('canvas');
        const scene = createCanvas2DContext(this._sceneCanvas, MAIN_CANVAS_CONTEXT);
        /** @type {CanvasRenderingContext2D | null} */
        this._sceneCtx = scene.ctx;

        /**
         * Display backing-store resolution relative to CSS pixels (Canvas2D display only; the
         * WebGL2 path always runs at 1). Renderers keep drawing in CSS-pixel coordinates.
         */
        this.renderScale = 1;
        /** @type {import('./canvasContext.js').BackingScale} */
        this._backingScale = { sx: 1, sy: 1 };
        /** Multiplier for every Canvas2D shadowBlur; see {@link RendererHost#shadow}. */
        this.shadowScale = 1;
        /** Multiplier for additive light radii (current quality profile). */
        this.lightRadiusScale = 1;

        const main = createCanvas2DContext(canvas, MAIN_CANVAS_CONTEXT, { retryWithoutDesync: true });
        this.ctx = main.ctx;
        if (this.ctx) installBackingStoreScale(this.ctx, () => this._backingScale);
        this._desynchronizedActive = main.desynchronizedActive;
        /** @type {DisplayBackendId} */
        this._displayMode = 'canvas2d';
        /** @type {WebGL2RenderingContext | null} */
        this.postFxGl = null;
        this.postFxGlReady = probeWebGL2Support();
        /** True while the bound WebGL2 context is lost, waiting on `webglcontextrestored`. */
        this.webglContextLost = false;
        /** True once `postFxGl` has lived through a loss/restore cycle (see ensureWebGLDisplay). */
        this.postFxGlRestored = false;
        /** Bumped whenever `postFxGl` becomes a freshly-usable context (bind or restore). */
        this.postFxGlGeneration = 0;
        /** @type {(() => void) | null} */
        this._detachWebglLossHandling = null;
        this._webglRetryAt = 0;
        /**
         * Optional hook invoked with the fresh element whenever the display canvas is swapped.
         * @type {((canvas: HTMLCanvasElement) => void) | null}
         */
        this.onCanvasReplaced = null;

        this.width = canvas.width;
        this.height = canvas.height;
        this.laneWidth = this.width / GAME_CONFIG.lanes;
        /** @type {Map<string, CanvasGradient>} */
        this._gradientCache = new Map();

        this.scanlineCanvas = document.createElement('canvas');
        this.scanlineCanvas.width = 1;
        this.scanlineCanvas.height = 4;
        const scanline = createCanvas2DContext(this.scanlineCanvas, OFFSCREEN_FX_CONTEXT);
        const sctx = scanline.ctx;
        if (sctx) {
            sctx.fillStyle = 'rgba(0, 0, 0, 1)';
            sctx.fillRect(0, 0, 1, 2);
        }
        this.scanlinePattern = this.ctx ? this.ctx.createPattern(this.scanlineCanvas, 'repeat') : null;

        /** @type {GlitchRect[]} */
        this._glitchRects = [];
        this._glitchIntensity = -1;

        /** @type {CanvasGradient | null} */
        this._vignetteGradient = null;
        /** @type {CanvasGradient | null} */
        this._baseVignetteGradient = null;
        /** @type {CanvasGradient | null} */
        this._fogGradient = null;
        /** @type {CanvasGradient | null} */
        this._fogSweepGrad = null;
        /** @type {RenderQualityProfileMap} */
        this._qualityProfiles = RENDER_QUALITY_PROFILES;

        this._grainCanvas = document.createElement('canvas');
        this._grainCanvas.width = 256;
        this._grainCanvas.height = 256;
        this._grainCtx = createCanvas2DContext(this._grainCanvas, GRAIN_BUFFER_CONTEXT).ctx;
        /** @type {CanvasPattern | null} */
        this._grainPattern = null;

        this._bloomCanvas = document.createElement('canvas');
        this._bloomCanvas.width = Math.max(4, Math.floor(canvas.width / 4));
        this._bloomCanvas.height = Math.max(4, Math.floor(canvas.height / 4));
        this._bloomCtx = createCanvas2DContext(this._bloomCanvas, OFFSCREEN_FX_CONTEXT).ctx;
        /** @type {Map<string, CanvasGradient>} */
        this._bloomGradCache = new Map();
        /** @type {Map<string, CanvasGradient>} */
        this._shaftGradCache = new Map();
        this._shaftGradCacheH = 0;

        /** @type {CaveGeometry | null} */
        this._caveGeometry = null;
        this._caveGeometryW = 0;
        this._caveGeometryH = 0;

        /** @type {DistortionField | null} */
        this._distortionField = null;
        this._distortionLookupCount = 0;
        this._distortionFieldTrackLookups = false;
        /** @type {Map<string, string> | null} */
        this._darkenColorCache = null;
        this._lastGrainRefresh = 0;
        /** @type {ShaftDustMote[] | null} */
        this._shaftDustMotes = null;
        /** @type {CanvasGradient | null} */
        this._colorGradeBaseGrad = null;
        this._colorGradeBaseGradH = 0;
        /** @type {CanvasGradient | null} */
        this._colorGradeComboGrad = null;
        this._colorGradeComboGradW = 0;

        /** @type {import('./CrystalRenderer.js').CrystalRenderer | null} */
        this.crystal = null;
        /** @type {import('./CaveRenderer.js').CaveRenderer | null} */
        this.cave = null;
        /** @type {import('./PostEffectsRenderer.js').PostEffectsRenderer | null} */
        this.post = null;
        /** @type {import('./HudEffectsRenderer.js').HudEffectsRenderer | null} */
        this.hud = null;
        /** @type {import('./ParticleRenderer.js').ParticleRenderer | null} */
        this.particles = null;

        this.motionScale = 1;
        /** @type {import('../types.js').PaletteColor[]} */
        this.activePalette = [];
        this.colorBlindMode = false;

        this._syncSceneCanvasSize();
    }

    /**
     * This host as the composed renderers see it: the same object, typed with the guarantees
     * that hold while a frame is drawn (see `RenderContext` in types.js).
     * @returns {RenderContext}
     */
    asRenderContext() {
        return /** @type {RenderContext} */ (/** @type {unknown} */ (this));
    }

    /**
     * Scaled shadow blur for the current quality profile. Gaussian shadows dominate frame
     * cost on a software rasteriser, so the cheap tiers shrink or drop them.
     * @param {number} blur
     * @returns {number}
     */
    shadow(blur) {
        return blur * this.shadowScale;
    }

    /**
     * Set the Canvas2D display's backing-store resolution (1 = native CSS pixels). Cheap to
     * call every frame: it only touches the canvas when the value changes.
     * @param {number} scale
     */
    setRenderScale(scale) {
        const next = Math.max(0.25, Math.min(1, scale));
        if (next === this.renderScale) return;
        this.renderScale = next;
        this._applyBackingSize();
    }

    /**
     * Size the display canvas's backing store for the current mode/scale and pin its CSS size
     * to the logical viewport, so a reduced backing store is stretched to fill it.
     */
    _applyBackingSize() {
        const scale = this._displayMode === 'canvas2d' ? this.renderScale : 1;
        const bw = Math.max(1, Math.round(this.width * scale));
        const bh = Math.max(1, Math.round(this.height * scale));
        if (this.canvas.width !== bw) this.canvas.width = bw;
        if (this.canvas.height !== bh) this.canvas.height = bh;
        this.canvas.style.width = `${this.width}px`;
        this.canvas.style.height = `${this.height}px`;
        this._backingScale = {
            sx: this.width > 0 ? bw / this.width : 1,
            sy: this.height > 0 ? bh / this.height : 1,
        };
    }

    _syncSceneCanvasSize() {
        this._sceneCanvas.width = this.width;
        this._sceneCanvas.height = this.height;
    }

    /** Swap the display canvas for a fresh, contextless clone (see `replaceCanvasElement`). */
    _replaceDisplayCanvas() {
        this.canvas = replaceCanvasElement(this.canvas);
        this.onCanvasReplaced?.(this.canvas);
    }

    /**
     * Ensure the display canvas is bound to WebGL2. A no-op once bound: while merely
     * *lost* (not rebound away), this intentionally does nothing further and waits for the
     * browser's own `webglcontextrestored` signal rather than tearing anything down.
     */
    ensureWebGLDisplay() {
        if (this._displayMode === 'webgl2' && this.postFxGl) return;

        const now = performance.now();
        if (!this.postFxGlReady && now < this._webglRetryAt) return;
        if (!probeWebGL2Support()) {
            this.postFxGlReady = false;
            this._webglRetryAt = now + WEBGL_RETRY_INTERVAL_MS;
            return;
        }
        this.postFxGlReady = true;

        this._replaceDisplayCanvas();
        // The clone inherits a possibly-reduced Canvas2D backing store; WebGL2 runs at 1.
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        this._backingScale = { sx: 1, sy: 1 };
        const { gl, majorPerformanceCaveat } = createWebGL2Context(this.canvas);
        if (!gl) {
            console.info('[PostFX] WebGL2 unavailable on display canvas; using Canvas2D post-processing.');
            this.postFxGlReady = false;
            this._webglRetryAt = now + WEBGL_RETRY_INTERVAL_MS;
            this.ensureCanvas2DDisplay();
            return;
        }

        this._detachWebglLossHandling?.();
        this.webglContextLost = false;
        // Once a context has lived through a real loss/restore cycle, this sandbox's software
        // WebGL implementation crashes on explicit gl.delete*() calls against it after its
        // canvas is later detached (verified in isolation: a *fresh* context disposes cleanly,
        // a *restored* one does not). The browser has already invalidated its old objects on
        // loss anyway, so skipping explicit cleanup for it is both safe and necessary.
        this.postFxGlRestored = false;
        this._detachWebglLossHandling = attachWebGLContextLossHandling(this.canvas, {
            onLost: () => {
                this.webglContextLost = true;
            },
            onRestored: () => {
                this.webglContextLost = false;
                this.postFxGlRestored = true;
                this.postFxGlGeneration++;
            },
        });

        recordDisplayGpuRenderer(gl, majorPerformanceCaveat);
        this._desynchronizedActive = gl.getContextAttributes()?.desynchronized === true;
        this.postFxGl = gl;
        this.postFxGlGeneration++;
        this._displayMode = 'webgl2';
        this.ctx = this._sceneCtx;
        if (this.overlayCanvas) {
            this.overlayCanvas.style.display = 'block';
        }
    }

    ensureCanvas2DDisplay() {
        if (this._displayMode === 'canvas2d' && this.ctx && this.ctx.canvas === this.canvas) return;

        if (this._displayMode === 'webgl2') {
            this._detachWebglLossHandling?.();
            this._detachWebglLossHandling = null;
            this._replaceDisplayCanvas();
        }

        const main = createCanvas2DContext(this.canvas, MAIN_CANVAS_CONTEXT, { retryWithoutDesync: true });
        this.ctx = main.ctx;
        if (this.ctx) installBackingStoreScale(this.ctx, () => this._backingScale);
        this._desynchronizedActive = main.desynchronizedActive;
        this.postFxGl = null;
        this.webglContextLost = false;
        this._displayMode = 'canvas2d';
        this._applyBackingSize();
        if (this.overlayCanvas) {
            this.overlayCanvas.style.display = 'none';
            if (this.overlayCtx) {
                this.overlayCtx.clearRect(0, 0, this.width, this.height);
            }
        }
        if (this.ctx && !this.scanlinePattern) {
            this.scanlinePattern = this.ctx.createPattern(this.scanlineCanvas, 'repeat');
        }
    }

    /** @returns {BackendDiagnostics} */
    getBackendDiagnostics() {
        return buildBackendDiagnostics({
            display: this._displayMode,
            webgl2Supported: this.postFxGlReady,
            webgl2ContextLost: this.webglContextLost,
            desynchronizedActive: this._desynchronizedActive,
            decision: this.post?.displayDecision,
            gpu: probeGpuRenderer(),
            renderScale: this._displayMode === 'canvas2d' ? this.renderScale : 1,
        });
    }

    /**
     * @param {number} w
     * @param {number} h
     */
    resize(w, h) {
        this.width = w;
        this.height = h;
        const wasWebGL = this._displayMode === 'webgl2';

        this._sceneCanvas.width = w;
        this._sceneCanvas.height = h;
        if (this.overlayCanvas) {
            this.overlayCanvas.width = w;
            this.overlayCanvas.height = h;
        }

        this._applyBackingSize();
        this.laneWidth = w / GAME_CONFIG.lanes;
        this._vignetteGradient = null;
        this._baseVignetteGradient = null;
        this._fogGradient = null;
        this._fogSweepGrad = null;
        this._bloomCanvas.width = Math.max(4, Math.floor(w / 4));
        this._bloomCanvas.height = Math.max(4, Math.floor(h / 4));
        this._bloomGradCache.clear();
        this._shaftGradCache.clear();
        this._shaftGradCacheH = 0;
        this._caveGeometry = null;

        if (wasWebGL) {
            const { gl } = createWebGL2Context(this.canvas);
            if (gl) {
                this.postFxGl = gl;
                this.ctx = this._sceneCtx;
            } else {
                this.postFxGlReady = false;
                this.ensureCanvas2DDisplay();
            }
        }
    }

    /**
     * @param {RenderQualityLevel} [quality]
     * @returns {RenderQualityProfile}
     */
    getQualityProfile(quality = 'high') {
        return this._qualityProfiles[quality] || this._qualityProfiles.high;
    }

    /**
     * @param {string} hex
     * @returns {{ r: number, g: number, b: number } | null}
     */
    hexToRgb(hex) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16),
        } : null;
    }
}
