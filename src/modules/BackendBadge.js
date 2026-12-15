import { formatBackendBadge } from './renderers/canvasContext.js';
/** @import { BackendDiagnostics } from './renderers/canvasContext.js' */

/**
 * Always-visible HUD label for the active render backend, e.g.
 * `Canvas2D (software) · WebGPU N/A`. Fallbacks and blocked frames switch it to a loud,
 * colour-coded banner (see `formatBackendBadge`). Only touches the DOM when the text changes.
 */
export class BackendBadge {
    /** @param {HTMLElement | null} element */
    constructor(element) {
        this.element = element;
        this._text = '';
        this._level = '';
        this._title = '';
    }

    /**
     * @param {BackendDiagnostics & { webgpuParticlesReady: boolean, webgpuStatus?: string }} diagnostics
     */
    update(diagnostics) {
        const el = this.element;
        if (!el) return;
        const badge = formatBackendBadge(diagnostics, {
            webgpuReady: diagnostics.webgpuParticlesReady,
            webgpuStatus: diagnostics.webgpuStatus,
        });
        if (badge.text !== this._text) {
            this._text = badge.text;
            el.textContent = badge.text;
        }
        if (badge.level !== this._level) {
            this._level = badge.level;
            el.dataset.level = badge.level;
        }
        if (badge.title !== this._title) {
            this._title = badge.title;
            el.title = badge.title;
        }
    }
}
