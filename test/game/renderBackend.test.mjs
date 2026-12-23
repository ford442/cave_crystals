import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    MAIN_CANVAS_CONTEXT,
    WEBGL2_DISPLAY_CONTEXT,
    buildBackendDiagnostics,
    createWebGL2Context,
    formatBackendBadge,
    probeGpuRenderer,
    probeWebGL2Support,
    recordDisplayGpuRenderer,
    resetGpuRendererProbe,
    resolveDisplayBackend,
} from '../../src/modules/renderers/canvasContext.js';

const base = {
    webgl2Supported: true,
    webgl2ContextLost: false,
    wantsWebGL: true,
    forceCanvas2D: false,
    forceWebGL2: false,
};

describe('resolveDisplayBackend', () => {
    it('prefers webgl2 when supported and wanted', () => {
        const decision = resolveDisplayBackend(base);
        assert.equal(decision.backend, 'webgl2');
        assert.equal(decision.fallback, false);
        assert.equal(decision.blocked, false);
    });

    it('blocks (no silent fallback) when webgl2 is wanted but unsupported', () => {
        const decision = resolveDisplayBackend({ ...base, webgl2Supported: false });
        assert.equal(decision.backend, 'none');
        assert.equal(decision.blocked, true);
        assert.equal(decision.fallback, false);
        assert.equal(decision.unavailableReason, 'webgl2-unsupported');
    });

    it('blocks while the webgl2 context is lost unless a fallback was opted into', () => {
        const decision = resolveDisplayBackend({ ...base, webgl2ContextLost: true });
        assert.equal(decision.backend, 'none');
        assert.equal(decision.blocked, true);
        assert.equal(decision.unavailableReason, 'webgl2-context-lost');
    });

    it('uses a labelled canvas2d fallback only with allowFallback', () => {
        for (const input of [{ webgl2Supported: false }, { webgl2ContextLost: true }]) {
            const decision = resolveDisplayBackend({ ...base, ...input, allowFallback: true });
            assert.equal(decision.backend, 'canvas2d');
            assert.equal(decision.fallback, true);
            assert.equal(decision.blocked, false);
            assert.ok(decision.unavailableReason);
        }
    });

    it('stays on canvas2d (not a fallback) when quality does not want webgl2', () => {
        const decision = resolveDisplayBackend({ ...base, wantsWebGL: false, webgl2Supported: false });
        assert.equal(decision.backend, 'canvas2d');
        assert.equal(decision.fallback, false);
        assert.equal(decision.blocked, false);
        assert.equal(decision.unavailableReason, null);
    });

    it('forceCanvas2D wins over every other input, including forceWebGL2, and is marked forced', () => {
        const decision = resolveDisplayBackend({ ...base, forceCanvas2D: true, forceWebGL2: true });
        assert.equal(decision.backend, 'canvas2d');
        assert.equal(decision.forced, true);
        assert.equal(decision.fallback, false);
    });

    it('forceWebGL2 ignores quality intent but still respects real availability', () => {
        const wanted = resolveDisplayBackend({ ...base, wantsWebGL: false, forceWebGL2: true });
        assert.equal(wanted.backend, 'webgl2');

        const unavailable = resolveDisplayBackend({
            ...base, wantsWebGL: false, forceWebGL2: true, webgl2Supported: false,
        });
        assert.equal(unavailable.backend, 'none');
        assert.equal(unavailable.blocked, true);
    });
});

describe('buildBackendDiagnostics', () => {
    it('carries the display/capability inputs through untouched', () => {
        const diagnostics = buildBackendDiagnostics({
            display: 'webgl2',
            webgl2Supported: true,
            webgl2ContextLost: false,
            desynchronizedActive: true,
        });
        assert.equal(diagnostics.display, 'webgl2');
        assert.equal(diagnostics.webgl2Supported, true);
        assert.equal(diagnostics.webgl2ContextLost, false);
        assert.equal(diagnostics.desynchronizedActive, true);
        assert.equal(typeof diagnostics.webgpuSupported, 'boolean');
        assert.equal(diagnostics.decision.backend, 'webgl2');
        assert.equal(diagnostics.renderScale, 1);
    });
});

describe('formatBackendBadge', () => {
    /** @param {object} overrides */
    const diag = (overrides = {}) => buildBackendDiagnostics({
        display: 'canvas2d',
        webgl2Supported: false,
        webgl2ContextLost: false,
        gpu: { renderer: 'SwiftShader', software: true },
        ...overrides,
    });

    it('labels a software Canvas2D display and missing WebGPU', () => {
        const badge = formatBackendBadge(diag(), { webgpuReady: false, webgpuStatus: 'no GPU' });
        assert.equal(badge.level, 'ok');
        assert.equal(badge.text, 'Canvas2D (software) · WebGPU N/A');
    });

    it('shows the reduced internal resolution', () => {
        const badge = formatBackendBadge(diag({ renderScale: 0.5 }), { webgpuReady: false });
        assert.equal(badge.text, 'Canvas2D (software) @50% · WebGPU N/A');
    });

    it('labels WebGL2 with a GPU and WebGPU ready', () => {
        const badge = formatBackendBadge(diag({
            display: 'webgl2',
            webgl2Supported: true,
            decision: resolveDisplayBackend(base),
            gpu: { renderer: 'ANGLE (NVIDIA)', software: false },
        }), { webgpuReady: true });
        assert.equal(badge.text, 'WebGL2 · WebGPU OK');
    });

    it('is loud about an opted-in fallback', () => {
        const badge = formatBackendBadge(diag({
            decision: resolveDisplayBackend({ ...base, webgl2ContextLost: true, allowFallback: true }),
        }), { webgpuReady: false });
        assert.equal(badge.level, 'fallback');
        assert.match(badge.text, /FALLBACK/);
        assert.match(badge.text, /context lost/);
    });

    it('explains a blocked frame and how to fix it', () => {
        const badge = formatBackendBadge(diag({
            decision: resolveDisplayBackend({ ...base, webgl2Supported: false }),
        }), { webgpuReady: false });
        assert.equal(badge.level, 'blocked');
        assert.match(badge.text, /nothing is being drawn/);
        assert.match(badge.text, /Allow Canvas2D fallback/);
    });
});

/**
 * Canvas stand-in that records every getContext() call.
 * @param {{ types?: string[], caveat?: boolean, renderer?: string }} [options]
 */
function fakeCanvas({ types = ['webgl2'], caveat = false, renderer = 'ANGLE (NVIDIA)' } = {}) {
    const calls = [];
    const gl = {
        RENDERER: 1,
        getExtension: () => null,
        getParameter: () => renderer,
    };
    return {
        calls,
        gl,
        getContext(type, attributes) {
            calls.push({ type, attributes });
            if (!types.includes(type)) return null;
            return caveat && attributes.failIfMajorPerformanceCaveat ? null : gl;
        },
    };
}

/** Run `fn` with `document.createElement` returning `canvas`. */
function withDocument(canvas, fn) {
    const previous = globalThis.document;
    globalThis.document = /** @type {any} */ ({ createElement: () => canvas });
    resetGpuRendererProbe();
    try {
        return fn();
    } finally {
        globalThis.document = previous;
        resetGpuRendererProbe();
    }
}

describe('WebGL2 context attributes', () => {
    it('requests an opaque, low-latency, high-performance context with no unused buffers', () => {
        assert.deepEqual({ ...WEBGL2_DISPLAY_CONTEXT }, {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            desynchronized: true,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
        });
        assert.equal(WEBGL2_DISPLAY_CONTEXT.desynchronized, MAIN_CANVAS_CONTEXT.desynchronized);
    });

    it('first asks to fail on a major performance caveat', () => {
        const canvas = fakeCanvas();
        const result = createWebGL2Context(/** @type {any} */ (canvas));
        assert.equal(result.gl, canvas.gl);
        assert.equal(result.majorPerformanceCaveat, false);
        assert.deepEqual(canvas.calls.map((c) => c.attributes), [
            { ...WEBGL2_DISPLAY_CONTEXT, failIfMajorPerformanceCaveat: true },
        ]);
    });

    it('accepts a caveated context and reports it', () => {
        const canvas = fakeCanvas({ caveat: true });
        const result = createWebGL2Context(/** @type {any} */ (canvas));
        assert.equal(result.gl, canvas.gl);
        assert.equal(result.majorPerformanceCaveat, true);
        assert.equal(canvas.calls[1].attributes.failIfMajorPerformanceCaveat, false);
    });

    it('returns no context when WebGL2 is unavailable', () => {
        const result = createWebGL2Context(/** @type {any} */ (fakeCanvas({ types: [] })));
        assert.deepEqual(result, { gl: null, majorPerformanceCaveat: false });
    });

    it('probes with the same attributes as the display bind', () => {
        const bound = fakeCanvas({ caveat: true });
        createWebGL2Context(/** @type {any} */ (bound));
        const probed = fakeCanvas({ caveat: true });
        assert.equal(withDocument(probed, probeWebGL2Support), true);
        assert.deepEqual(probed.calls, bound.calls);
    });

    it('marks a caveated GPU as software even with an unrecognised renderer string', () => {
        const info = withDocument(fakeCanvas({ caveat: true }), probeGpuRenderer);
        assert.deepEqual(info, { renderer: 'ANGLE (NVIDIA)', software: true });
    });

    it('lets the bound display context replace the detached probe result', () => {
        withDocument(fakeCanvas({ renderer: 'SwiftShader' }), () => {
            assert.equal(probeGpuRenderer().software, true);
            recordDisplayGpuRenderer(/** @type {any} */ (fakeCanvas().gl), false);
            assert.deepEqual(probeGpuRenderer(), { renderer: 'ANGLE (NVIDIA)', software: false });
        });
    });
});
