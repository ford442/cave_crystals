// @ts-check
/**
 * Markings for the special crystal kinds, drawn over a crystal in either Look. Flat fills and
 * strokes only, so they cost about the same on every quality tier. Normal, uncracked crystals
 * draw nothing here.
 *
 * Each kind has a shape cue inside the crystal and, where color matters, pips just past its
 * tip, where the HUD never covers them.
 */

/** @import { Crystal, PaletteColor, RenderContext } from '../types.js' */

import { DEFAULT_PALETTE, drawColorShape } from '../ColorPalettes.js';
import { secondColorIdx } from '../CrystalKinds.js';

const PIP_RADIUS = 9;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {PaletteColor} color
 * @param {number} x
 * @param {number} y
 * @param {boolean} colorBlind Draw the palette's shape instead of a disc.
 */
function pip(ctx, color, x, y, colorBlind) {
    if (colorBlind) {
        drawColorShape(ctx, color.shape, x, y, PIP_RADIUS, '#fff', color.hex);
        return;
    }
    ctx.beginPath();
    ctx.arc(x, y, PIP_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = color.hex;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
}

/**
 * A pip the player has already dealt with: dimmed, with a tick.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
function tick(ctx, x, y) {
    ctx.beginPath();
    ctx.arc(x, y, PIP_RADIUS + 1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 10, 0.75)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x - 1, y + 4);
    ctx.lineTo(x + 5, y - 4);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
}

/**
 * Trace the crystal's outline scaled to `widthScale` × `heightScale`.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} baseY
 * @param {number} dir 1 grows downward (top crystals), -1 upward.
 * @param {number} width
 * @param {number} height
 */
function triangle(ctx, x, baseY, dir, width, height) {
    ctx.beginPath();
    ctx.moveTo(x - width / 2, baseY);
    ctx.lineTo(x, baseY + dir * height);
    ctx.lineTo(x + width / 2, baseY);
    ctx.closePath();
}

/**
 * @param {RenderContext} host
 * @param {Crystal} c
 * @param {number} distortionX
 * @param {number} distortionY
 */
export function drawCrystalKind(host, c, distortionX, distortionY) {
    const kind = c.kind ?? 'normal';
    if (kind === 'normal' && !c.cracked) return;

    const ctx = host.ctx;
    const palette = host.activePalette || DEFAULT_PALETTE;
    const colorBlind = host.colorBlindMode;
    const x = (c.lane + 0.5) * host.laneWidth + (c.shakeX || 0) + (c.jitterX || 0) + distortionX;
    const top = c.type === 'top';
    const dir = top ? 1 : -1;
    const baseY = (top ? 0 : host.height) + (c.shakeY || 0) + (c.jitterY || 0) + distortionY;
    const width = host.laneWidth * 0.8 * (c.scaleX || 1);
    const height = (c.displayHeight ?? c.height) * (c.scaleY || 1);
    // Clear the renderer's own shape marker on the tip, which is larger in color-blind mode.
    const pipY = baseY + dir * (height + PIP_RADIUS + (colorBlind ? 22 : 14));

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.lineJoin = 'round';

    if (kind === 'armored') {
        // Riveted steel plates across the crystal.
        triangle(ctx, x, baseY, dir, width, height);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#cfd8dc';
        ctx.stroke();
        for (const at of [0.2, 0.45, 0.68]) {
            const half = (width * (1 - at)) / 2;
            const y = baseY + dir * height * at;
            ctx.beginPath();
            ctx.moveTo(x - half, y);
            ctx.lineTo(x + half, y);
            ctx.lineWidth = Math.max(3, height * 0.06);
            ctx.strokeStyle = 'rgba(176, 190, 197, 0.92)';
            ctx.stroke();
        }
    } else if (kind === 'prism') {
        // The second color fills the inner half.
        const second = palette[secondColorIdx(c)];
        triangle(ctx, x, baseY, dir, width * 0.55, height * 0.82);
        ctx.fillStyle = second.hex;
        ctx.globalAlpha = 0.92;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        const first = palette[c.colorIdx];
        pip(ctx, first, x - PIP_RADIUS - 2, pipY, colorBlind);
        pip(ctx, second, x + PIP_RADIUS + 2, pipY, colorBlind);
        if (c.facets & 1) tick(ctx, x - PIP_RADIUS - 2, pipY);
        if (c.facets & 2) tick(ctx, x + PIP_RADIUS + 2, pipY);
    } else if (kind === 'splitter') {
        // A forked seam, with arrows toward the lanes it will sprout into.
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x, baseY + dir * height * 0.35);
        ctx.lineTo(x - width * 0.2, baseY + dir * height * 0.6);
        ctx.moveTo(x, baseY + dir * height * 0.35);
        ctx.lineTo(x + width * 0.2, baseY + dir * height * 0.6);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        ctx.fillStyle = '#ffd180';
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(x + side * 20, pipY);
            ctx.lineTo(x + side * 6, pipY - 8);
            ctx.lineTo(x + side * 6, pipY + 8);
            ctx.closePath();
            ctx.fill();
        }
    } else if (kind === 'void') {
        // A black core, and a struck-through pip for the one color not to shoot.
        triangle(ctx, x, baseY, dir, width * 0.78, height * 0.88);
        ctx.fillStyle = 'rgba(6, 0, 14, 0.94)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#b388ff';
        ctx.stroke();
        pip(ctx, palette[c.colorIdx], x, pipY, colorBlind);
        ctx.beginPath();
        ctx.moveTo(x - PIP_RADIUS - 3, pipY + PIP_RADIUS + 3);
        ctx.lineTo(x + PIP_RADIUS + 3, pipY - PIP_RADIUS - 3);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
    } else {
        // Cracked armor: a permanent fracture.
        ctx.beginPath();
        ctx.moveTo(x - width * 0.12, baseY);
        ctx.lineTo(x + width * 0.06, baseY + dir * height * 0.28);
        ctx.lineTo(x - width * 0.07, baseY + dir * height * 0.5);
        ctx.lineTo(x + width * 0.02, baseY + dir * height * 0.78);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.stroke();
    }

    ctx.restore();
}
