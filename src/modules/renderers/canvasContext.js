/** @typedef {CanvasRenderingContext2DSettings} Canvas2DOptions */
/** @typedef {'canvas2d' | 'webgl2'} DisplayBackendId */

/**
 * Main game canvas: opaque framebuffer, low-latency presentation where supported.
 * Background PNG is a separate DOM layer; every frame clears with an opaque fill.
 */
export const MAIN_CANVAS_CONTEXT = /** @type {const} */ ({
    alpha: false,
    desynchronized: true,
    willReadFrequently: false,
});

/**
 * Offscreen FX buffers (bloom, scanline pattern): draw-only, no CPU readback.
 * Alpha required so cleared regions stay transparent for additive compositing.
 */
export const OFFSCREEN_FX_CONTEXT = /** @type {const} */ ({
    alpha: true,
    willReadFrequently: false,
});

/**
 * Film-grain tile buffer: refreshed via createImageData + putImageData (CPU write path).
 * willReadFrequently: true keeps a CPU-backed bitmap suited to frequent pixel uploads.
 */
export const GRAIN_BUFFER_CONTEXT = /** @type {const} */ ({
    alpha: true,
    willReadFrequently: true,
});

/**
 * @typedef {Object} CreateCanvas2DResult
 * @property {CanvasRenderingContext2D | null} ctx
 * @property {boolean | undefined} desynchronizedActive
 */

/**
 * Create a 2D canvas context with explicit attributes and optional desync fallback.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Canvas2DOptions} options
 * @param {{ retryWithoutDesync?: boolean }} [opts]
 * @returns {CreateCanvas2DResult}
 */
export function createCanvas2DContext(canvas, options, { retryWithoutDesync = false } = {}) {
    /** @type {CanvasRenderingContext2D | null} */
    let ctx = canvas.getContext('2d', options);
    let desynchronizedActive;

    if (!ctx && retryWithoutDesync && options.desynchronized) {
        const { desynchronized, ...rest } = options;
        void desynchronized;
        ctx = /** @type {CanvasRenderingContext2D | null} */ (canvas.getContext('2d', rest));
        desynchronizedActive = false;
    } else if (ctx && typeof ctx.getContextAttributes === 'function') {
        desynchronizedActive = ctx.getContextAttributes().desynchronized === true;
    }

    return { ctx, desynchronizedActive };
}

/**
 * @typedef {Object} BackingScale
 * @property {number} sx Backing-store pixels per CSS pixel, horizontally.
 * @property {number} sy Backing-store pixels per CSS pixel, vertically.
 */

/**
 * Lets a canvas's backing store run below CSS resolution (fewer pixels to rasterise on a
 * software renderer) while every renderer keeps drawing in CSS-pixel gameplay coordinates.
 *
 * The renderers reset the transform with absolute `setTransform(1, 0, 0, 1, …)` calls all
 * over the place, so a one-off `ctx.scale()` at the start of the frame would be lost. Instead
 * this wraps the context's own `setTransform`/`resetTransform` to pre-multiply by the current
 * scale. Relative calls (`translate`, `scale`, `rotate`) and `save`/`restore` already compose
 * with it. Install once per context; `getScale` is read on every call, so changing the scale
 * needs no reinstall.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {() => BackingScale} getScale
 */
export function installBackingStoreScale(ctx, getScale) {
    const nativeSetTransform = ctx.setTransform.bind(ctx);
    /**
     * @param {number | DOMMatrix2DInit} [a]
     * @param {number} [b]
     * @param {number} [c]
     * @param {number} [d]
     * @param {number} [e]
     * @param {number} [f]
     */
    const scaledSetTransform = (a, b, c, d, e, f) => {
        const { sx, sy } = getScale();
        if (typeof a !== 'number') {
            const m = DOMMatrix.fromMatrix(a);
            nativeSetTransform(m.a * sx, m.b * sy, m.c * sx, m.d * sy, m.e * sx, m.f * sy);
            return;
        }
        if (sx === 1 && sy === 1) {
            nativeSetTransform(a, b ?? 0, c ?? 0, d ?? 1, e ?? 0, f ?? 0);
            return;
        }
        nativeSetTransform(a * sx, (b ?? 0) * sy, (c ?? 0) * sx, (d ?? 1) * sy, (e ?? 0) * sx, (f ?? 0) * sy);
    };
    ctx.setTransform = /** @type {CanvasRenderingContext2D['setTransform']} */ (scaledSetTransform);
    ctx.resetTransform = () => {
        const { sx, sy } = getScale();
        nativeSetTransform(sx, 0, 0, sy, 0, 0);
    };
}

/**
 * WebGL2 display canvas. Post-FX is a fullscreen-quad pipeline, so there is no depth, stencil
 * or MSAA buffer, and the framebuffer is opaque like MAIN_CANVAS_CONTEXT (`premultipliedAlpha`
 * is left out: it has no effect with `alpha: false`).
 *
 * `desynchronized` matches the 2D main context. It needs `preserveDrawingBuffer`: Chrome
 * otherwise clears the buffer between frames, which a low-latency canvas can show as flicker
 * (https://developer.chrome.com/blog/desynchronized).
 *
 * Capability probes use these same attributes (through {@link createWebGL2Context}), so a
 * probe cannot pass on a context unlike the one that will be bound.
 */
export const WEBGL2_DISPLAY_CONTEXT = /** @type {const} */ ({
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    desynchronized: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
});

/**
 * @template {RenderingContext} T
 * @typedef {Object} CaveatedContext
 * @property {T | null} gl
 * @property {boolean} majorPerformanceCaveat The browser only granted the context once
 *   `failIfMajorPerformanceCaveat` was dropped (typically a software rasteriser).
 */

/**
 * Asks for a context that fails on a major performance caveat, then accepts a slow one. A slow
 * WebGL2 context still counts as available (refusing it would block the `high` tier where it
 * works today); the caveat is reported so callers can label the machine as software.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {'webgl2' | 'webgl'} type
 * @returns {CaveatedContext<RenderingContext>}
 */
function createCaveatedContext(canvas, type) {
    for (const majorPerformanceCaveat of [false, true]) {
        try {
            const gl = canvas.getContext(type, {
                ...WEBGL2_DISPLAY_CONTEXT,
                failIfMajorPerformanceCaveat: !majorPerformanceCaveat,
            });
            if (gl) return { gl, majorPerformanceCaveat };
        } catch {
            // Treated like a null context: try the next attributes.
        }
    }
    return { gl: null, majorPerformanceCaveat: false };
}

/**
 * The one way to create a WebGL2 context, shared by the display bind and the probes. On a
 * canvas that already has a context this returns that context and reports no caveat.
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {CaveatedContext<WebGL2RenderingContext>}
 */
export function createWebGL2Context(canvas) {
    return /** @type {CaveatedContext<WebGL2RenderingContext>} */ (createCaveatedContext(canvas, 'webgl2'));
}

/**
 * One-time capability probe on a detached canvas, so it never touches the real display
 * canvas's context-type lock (see {@link replaceCanvasElement}).
 * @returns {boolean}
 */
export function probeWebGL2Support() {
    try {
        return !!createWebGL2Context(document.createElement('canvas')).gl;
    } catch {
        return false;
    }
}

/**
 * Sync capability probe: does this browser expose the WebGPU entry point at all?
 * Cheap and side-effect free; actual adapter/device acquisition is async and stays with
 * whichever subsystem needs it (see WebGpuParticleIntegrator).
 * @returns {boolean}
 */
export function probeWebGPUSupport() {
    return typeof navigator !== 'undefined' && !!navigator.gpu;
}

/**
 * A canvas element's context type (2D vs WebGL) is fixed for its lifetime: once bound, a
 * `getContext()` call for a different type returns null rather than switching. The only way
 * to move a *display* canvas between backends is to replace it with a fresh, contextless
 * clone (same id/class/attributes/pixel size, no bound context, no listeners).
 * @param {HTMLCanvasElement} canvas
 * @returns {HTMLCanvasElement}
 */
export function replaceCanvasElement(canvas) {
    const fresh = /** @type {HTMLCanvasElement} */ (canvas.cloneNode(false));
    canvas.replaceWith(fresh);
    return fresh;
}

/**
 * Attach WebGL context-loss/restore handling to a display canvas. `preventDefault()` on loss
 * is required for the browser to ever fire `webglcontextrestored` afterwards.
 * @param {HTMLCanvasElement} canvas
 * @param {{ onLost?: () => void, onRestored?: () => void }} [handlers]
 * @returns {() => void} detach
 */
export function attachWebGLContextLossHandling(canvas, { onLost, onRestored } = {}) {
    /** @param {Event} event */
    const lostHandler = (event) => {
        event.preventDefault();
        onLost?.();
    };
    const restoredHandler = () => {
        onRestored?.();
    };
    canvas.addEventListener('webglcontextlost', lostHandler, false);
    canvas.addEventListener('webglcontextrestored', restoredHandler, false);
    return () => {
        canvas.removeEventListener('webglcontextlost', lostHandler, false);
        canvas.removeEventListener('webglcontextrestored', restoredHandler, false);
    };
}

/** @typedef {'webgl2-unsupported' | 'webgl2-context-lost'} WebGL2UnavailableReason */

/**
 * What draws the display this frame, and why.
 * @typedef {Object} DisplayDecision
 * @property {DisplayBackendId | 'none'} backend `'none'` = blocked: nothing is drawn.
 * @property {boolean} wantsWebGL2 The quality tier (or a force flag) asked for WebGL2.
 * @property {WebGL2UnavailableReason | null} unavailableReason Why WebGL2 couldn't be used, if wanted.
 * @property {boolean} fallback Canvas2D is standing in for a wanted WebGL2 (only ever with opt-in).
 * @property {boolean} blocked WebGL2 was wanted, is unavailable, and no fallback was opted into.
 * @property {boolean} forced A `__FORCE_*_POSTFX__` debug override decided the backend.
 */

/**
 * Pure backend-selection policy for the current frame: no DOM access, no side effects.
 *
 * Owner policy: **no silent fallback.** Canvas2D is the native backend of the tiers that
 * don't want WebGL2 (medium and below), and `__FORCE_CANVAS_POSTFX__` is an explicit choice;
 * neither is a fallback. But when WebGL2 *is* wanted and can't be had — unsupported, failed to
 * initialise, or the context is lost (`webglcontextlost`, waiting on restore) — Canvas2D only
 * stands in when `allowFallback` was opted into (the "Allow Canvas2D fallback" setting or
 * `window.__ALLOW_RENDER_FALLBACK__`), and the HUD labels it FALLBACK. Without the opt-in the
 * frame is blocked (`backend: 'none'`) and the HUD says why and how to fix it.
 *
 * During a context loss the canvas stays WebGL2-bound either way, so a native restore can
 * still happen; only what draws the frame changes.
 *
 * @param {{
 *   webgl2Supported: boolean,
 *   webgl2ContextLost: boolean,
 *   wantsWebGL: boolean,
 *   forceCanvas2D: boolean,
 *   forceWebGL2: boolean,
 *   allowFallback?: boolean,
 * }} input
 * @returns {DisplayDecision}
 */
export function resolveDisplayBackend({
    webgl2Supported,
    webgl2ContextLost,
    wantsWebGL,
    forceCanvas2D,
    forceWebGL2,
    allowFallback = false,
}) {
    if (forceCanvas2D) {
        return { backend: 'canvas2d', wantsWebGL2: false, unavailableReason: null, fallback: false, blocked: false, forced: true };
    }
    const wantsWebGL2 = forceWebGL2 || wantsWebGL;
    if (!wantsWebGL2) {
        return { backend: 'canvas2d', wantsWebGL2: false, unavailableReason: null, fallback: false, blocked: false, forced: false };
    }
    /** @type {WebGL2UnavailableReason | null} */
    const unavailableReason = !webgl2Supported
        ? 'webgl2-unsupported'
        : webgl2ContextLost ? 'webgl2-context-lost' : null;
    if (!unavailableReason) {
        return { backend: 'webgl2', wantsWebGL2, unavailableReason: null, fallback: false, blocked: false, forced: forceWebGL2 };
    }
    return {
        backend: allowFallback ? 'canvas2d' : 'none',
        wantsWebGL2,
        unavailableReason,
        fallback: allowFallback,
        blocked: !allowFallback,
        forced: forceWebGL2,
    };
}

/**
 * @typedef {Object} GpuRendererInfo
 * @property {string | null} renderer Unmasked WebGL renderer string, when the browser exposes one.
 * @property {boolean} software No GPU acceleration: no WebGL context at all, or a software rasteriser
 *   (SwiftShader, llvmpipe, Microsoft Basic Render, …). Canvas2D is then CPU-rasterised too.
 */

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;

/** @type {GpuRendererInfo | null} */
let gpuRendererInfo = null;

/**
 * @param {WebGLRenderingContext | WebGL2RenderingContext | null} gl
 * @param {boolean} majorPerformanceCaveat
 * @returns {GpuRendererInfo}
 */
function describeGpu(gl, majorPerformanceCaveat) {
    /** @type {string | null} */
    let renderer = null;
    if (gl) {
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        const value = gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        renderer = typeof value === 'string' ? value : null;
    }
    return {
        renderer,
        software: !gl || majorPerformanceCaveat || (renderer !== null && SOFTWARE_RENDERER_PATTERN.test(renderer)),
    };
}

/**
 * Replace the cached probe result with what the bound display context actually reports.
 * @param {WebGL2RenderingContext} gl
 * @param {boolean} majorPerformanceCaveat
 */
export function recordDisplayGpuRenderer(gl, majorPerformanceCaveat) {
    gpuRendererInfo = describeGpu(gl, majorPerformanceCaveat);
}

/**
 * Cached GPU description, for the HUD label and for skipping work that can't succeed without
 * a GPU (e.g. a WebGPU adapter request). Once WebGL2 is bound to the display it describes that
 * context ({@link recordDisplayGpuRenderer}); before then, a probe on a detached canvas, so it
 * never touches the display canvas's context-type lock.
 * @returns {GpuRendererInfo}
 */
export function probeGpuRenderer() {
    if (gpuRendererInfo) return gpuRendererInfo;
    try {
        const probe = document.createElement('canvas');
        let result = createCaveatedContext(probe, 'webgl2');
        if (!result.gl) result = createCaveatedContext(probe, 'webgl');
        const gl = /** @type {WebGLRenderingContext | null} */ (result.gl);
        gpuRendererInfo = describeGpu(gl, result.majorPerformanceCaveat);
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
        gpuRendererInfo = { renderer: null, software: true };
    }
    return gpuRendererInfo;
}

/** Test hook: forget the cached probe. */
export function resetGpuRendererProbe() {
    gpuRendererInfo = null;
}

/**
 * @typedef {Object} BackendDiagnostics
 * @property {DisplayBackendId | 'none'} display What is drawing the display right now (`'none'` = blocked).
 * @property {boolean} webgl2Supported
 * @property {boolean} webgl2ContextLost
 * @property {boolean} webgpuSupported
 * @property {boolean | undefined} desynchronizedActive
 * @property {DisplayDecision} decision
 * @property {boolean} software
 * @property {string | null} gpuRenderer
 * @property {number} renderScale
 */

/**
 * Builds the effective-capability snapshot shared by the HUD badge, the dev perf overlay and
 * verification scripts. Pure given its inputs; only `webgpuSupported` re-reads live browser state.
 * @param {{
 *   display: DisplayBackendId | 'none',
 *   webgl2Supported: boolean,
 *   webgl2ContextLost: boolean,
 *   desynchronizedActive?: boolean,
 *   decision?: DisplayDecision,
 *   gpu?: GpuRendererInfo,
 *   renderScale?: number,
 * }} input
 * @returns {BackendDiagnostics}
 */
export function buildBackendDiagnostics({
    display,
    webgl2Supported,
    webgl2ContextLost,
    desynchronizedActive,
    decision,
    gpu,
    renderScale = 1,
}) {
    return {
        display,
        webgl2Supported,
        webgl2ContextLost,
        webgpuSupported: probeWebGPUSupport(),
        desynchronizedActive,
        decision: decision ?? {
            backend: display, wantsWebGL2: display === 'webgl2', unavailableReason: null,
            fallback: false, blocked: display === 'none', forced: false,
        },
        software: gpu?.software ?? false,
        gpuRenderer: gpu?.renderer ?? null,
        renderScale,
    };
}

/**
 * @typedef {Object} BackendBadge
 * @property {string} text
 * @property {'ok' | 'fallback' | 'blocked'} level
 * @property {string} title Longer explanation for the tooltip.
 */

/**
 * Text for the always-visible HUD backend label, e.g. `Canvas2D (software) · WebGPU N/A`.
 * Fallbacks and blocked frames are spelled out loudly; normal operation stays compact.
 * @param {BackendDiagnostics} diag
 * @param {{ webgpuReady: boolean, webgpuStatus?: string }} webgpu
 * @returns {BackendBadge}
 */
export function formatBackendBadge(diag, webgpu) {
    const { decision } = diag;
    const reason = decision.unavailableReason === 'webgl2-context-lost'
        ? 'WebGL2 context lost'
        : 'WebGL2 unavailable';
    const webgpuLabel = webgpu.webgpuReady ? 'WebGPU OK' : 'WebGPU N/A';
    const webgpuWhy = webgpu.webgpuStatus ? ` (${webgpu.webgpuStatus})` : '';

    if (decision.blocked) {
        return {
            level: 'blocked',
            text: `⛔ ${reason}: nothing is being drawn. This quality needs WebGL2. `
                + 'Pick Medium or lower, or tick "Allow Canvas2D fallback" in Settings.',
            title: `GPU: ${diag.gpuRenderer ?? 'unknown'}`,
        };
    }

    const scale = diag.renderScale < 1 ? ` @${Math.round(diag.renderScale * 100)}%` : '';
    if (decision.fallback) {
        return {
            level: 'fallback',
            text: `⚠ FALLBACK: Canvas2D standing in for WebGL2 (${reason})${scale} · ${webgpuLabel}`,
            title: `Opted in via "Allow Canvas2D fallback". GPU: ${diag.gpuRenderer ?? 'unknown'}`,
        };
    }

    const display = decision.backend === 'webgl2' ? 'WebGL2' : 'Canvas2D';
    const qualifiers = [
        diag.software ? 'software' : '',
        decision.forced ? 'forced' : '',
    ].filter(Boolean).join(', ');
    return {
        level: 'ok',
        text: `${display}${qualifiers ? ` (${qualifiers})` : ''}${scale} · ${webgpuLabel}`,
        title: `GPU: ${diag.gpuRenderer ?? 'unknown'} · WebGL2 ${diag.webgl2Supported ? 'available' : 'N/A'}`
            + ` · WebGPU ${webgpu.webgpuReady ? 'ready' : 'N/A'}${webgpuWhy}`,
    };
}
