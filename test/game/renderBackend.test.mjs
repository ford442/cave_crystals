import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    buildBackendDiagnostics,
    formatBackendBadge,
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
