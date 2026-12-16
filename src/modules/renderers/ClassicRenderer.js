// @ts-check

/**
 * "Classic" look: the crystal, spore and lighting art of the build that shipped as
 * go.1ink.us/cave-crystals (commit 559e662, Feb 2026), selectable with the Look setting.
 *
 * Ported from that build's monolithic Renderer.js with three deliberate differences, none of
 * which change what a frame looks like:
 *  - Gradients are cached in unit space and drawn under a scale, so they are pixel-equivalent
 *    to the old per-frame `createRadialGradient` calls without allocating every frame.
 *  - Every shadowBlur goes through `host.shadow()`, so the low/minimal tiers can still shrink
 *    or drop the Gaussian shadows that dominate software rasterisation.
 *  - The spore lightning used `Math.random()` while drawing. Here it is a hash of the spore
 *    and the frame number: it still re-crackles every frame, but the renderer no longer draws
 *    from the seeded juice RNG, so fixed-step tests and replays stay deterministic.
 */

/** @import { RendererHost } from './RendererHost.js' */
/** @import { Crystal, Spore } from '../Entities.js' */
/** @import { GameState, Launcher, RenderQualityProfile } from '../types.js' */

import { DEFAULT_PALETTE, drawColorShape } from '../ColorPalettes.js';
import { COLORS, GAME_CONFIG } from '../Constants.js';

/** Frame period the classic lightning re-rolls on (the old build re-rolled every frame). */
const LIGHTNING_FRAME_MS = 1000 / 60;

/**
 * @typedef {Object} ClassicShard
 * @property {number} offsetX  Fraction of crystal width.
 * @property {number} hScale
 * @property {number} wScale
 * @property {number} tilt
 * @property {'standard' | 'multifacet'} facetStyle
 */

/** Shard layouts by `shapeSeed` band, exactly as in the old build. @type {ReadonlyArray<{ maxSeed: number, shards: ReadonlyArray<ClassicShard> }>} */
const CLASSIC_SHARD_CONFIGS = [
    // Symmetric cluster
    { maxSeed: 0.2, shards: [
        { offsetX: -0.4, hScale: 0.65, wScale: 0.35, tilt: -8, facetStyle: 'standard' },
        { offsetX: 0.4, hScale: 0.65, wScale: 0.35, tilt: 8, facetStyle: 'standard' },
        { offsetX: 0, hScale: 1.0, wScale: 0.65, tilt: 0, facetStyle: 'multifacet' },
    ] },
    // Asymmetric, left-heavy
    { maxSeed: 0.4, shards: [
        { offsetX: -0.45, hScale: 0.75, wScale: 0.4, tilt: -12, facetStyle: 'multifacet' },
        { offsetX: -0.15, hScale: 0.55, wScale: 0.3, tilt: -5, facetStyle: 'standard' },
        { offsetX: 0.25, hScale: 0.5, wScale: 0.3, tilt: 6, facetStyle: 'standard' },
        { offsetX: 0, hScale: 1.0, wScale: 0.6, tilt: -3, facetStyle: 'multifacet' },
    ] },
    // Asymmetric, right-heavy
    { maxSeed: 0.6, shards: [
        { offsetX: -0.25, hScale: 0.5, wScale: 0.3, tilt: -6, facetStyle: 'standard' },
        { offsetX: 0.15, hScale: 0.55, wScale: 0.3, tilt: 5, facetStyle: 'standard' },
        { offsetX: 0.45, hScale: 0.75, wScale: 0.4, tilt: 12, facetStyle: 'multifacet' },
        { offsetX: 0, hScale: 1.0, wScale: 0.6, tilt: 3, facetStyle: 'multifacet' },
    ] },
    // Triple spire
    { maxSeed: 0.8, shards: [
        { offsetX: -0.35, hScale: 0.8, wScale: 0.38, tilt: -7, facetStyle: 'multifacet' },
        { offsetX: 0, hScale: 1.0, wScale: 0.55, tilt: 0, facetStyle: 'multifacet' },
        { offsetX: 0.35, hScale: 0.8, wScale: 0.38, tilt: 7, facetStyle: 'multifacet' },
    ] },
    // Dense cluster
    { maxSeed: Infinity, shards: [
        { offsetX: -0.4, hScale: 0.6, wScale: 0.35, tilt: -10, facetStyle: 'standard' },
        { offsetX: -0.15, hScale: 0.7, wScale: 0.3, tilt: -4, facetStyle: 'standard' },
        { offsetX: 0.15, hScale: 0.7, wScale: 0.3, tilt: 4, facetStyle: 'standard' },
        { offsetX: 0.4, hScale: 0.6, wScale: 0.35, tilt: 10, facetStyle: 'standard' },
        { offsetX: 0, hScale: 1.0, wScale: 0.6, tilt: 0, facetStyle: 'multifacet' },
    ] },
];

/**
 * Shard layout for a crystal's `shapeSeed` (0..1).
 * @param {number} seed
 * @returns {ReadonlyArray<ClassicShard>}
 */
export function classicShardsForSeed(seed) {
    for (const cfg of CLASSIC_SHARD_CONFIGS) {
        if (seed < cfg.maxSeed) return cfg.shards;
    }
    return CLASSIC_SHARD_CONFIGS[0].shards;
}

/**
 * Deterministic 0..1 value from three integers (mulberry32-style mix).
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @returns {number}
 */
export function hash01(a, b, c) {
    let t = (Math.imul(a | 0, 0x9E3779B1) ^ Math.imul(b | 0, 0x85EBCA77) ^ Math.imul(c | 0, 0xC2B2AE3D)) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class ClassicRenderer {
    /** @param {RendererHost} host */
    constructor(host) {
        this.host = host;
    }

    /** @returns {CanvasRenderingContext2D} */
    get ctx() {
        return /** @type {CanvasRenderingContext2D} */ (this.host.ctx);
    }

    /**
     * Unit-radius radial gradient, cached per key. Draw it under `scale(r, r)`.
     * @param {string} key
     * @param {number} innerRadius
     * @param {number} outerRadius
     * @param {ReadonlyArray<[number, string]>} stops
     * @returns {CanvasGradient}
     */
    _unitGradient(key, innerRadius, outerRadius, stops) {
        const cache = this.host._gradientCache;
        let grad = cache.get(key);
        if (!grad) {
            grad = this.ctx.createRadialGradient(0, 0, innerRadius, 0, 0, outerRadius);
            for (const [offset, color] of stops) grad.addColorStop(offset, color);
            cache.set(key, grad);
        }
        return grad;
    }

    // ------------------------------------------------------------------ lighting

    /**
     * Additive light pass: broad radial glows (alpha 1 → 0.3 at half radius → 0) around
     * crystals, spores, the launcher, soul orbs and large particles. Overlapping spore lights
     * of different colours are what paint the classic look's rainbow wash.
     * @param {GameState} gameState
     * @param {Launcher | null} launcher
     * @param {RenderQualityProfile} profile
     * @param {number} timestamp
     */
    drawLighting(gameState, launcher, profile, timestamp) {
        const ctx = this.ctx;
        const host = this.host;
        ctx.globalCompositeOperation = 'lighter';
        const time = timestamp / 1000;
        const radiusScale = host.lightRadiusScale;

        /**
         * @param {number} x
         * @param {number} y
         * @param {string} color
         * @param {number} radius
         * @param {number} intensity
         */
        const drawLight = (x, y, color, radius, intensity) => {
            const r = radius * radiusScale;
            if (r <= 0 || intensity <= 0) return;
            const rgb = host.hexToRgb(color) || { r: 255, g: 255, b: 255 };
            const grad = this._unitGradient(`classic-light-${color}`, 0, 1, [
                [0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 1)`],
                [0.5, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.3)`],
                [1, 'rgba(0, 0, 0, 0)'],
            ]);
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(r, r);
            ctx.globalAlpha = Math.min(1, intensity);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, 1, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };

        const lastLane = GAME_CONFIG.lanes - 1;
        for (const c of gameState.crystals) {
            const x = c.lane * host.laneWidth + host.laneWidth / 2;
            const h = c.height * (c.scaleY || 1.0);
            const y = c.type === 'top' ? h - 20 : host.height - h + 20;
            const pulse = Math.sin(time * 3 + c.lightPhase) * 0.2 + 0.8;
            const flashBonus = c.flash * 2.0;
            const radius = 150 + flashBonus * 100;
            const intensity = (0.3 + flashBonus * 0.5) * pulse;
            const col = COLORS[c.colorIdx].hex;
            drawLight(x, y, col, radius, intensity);

            // Wall wash on the outer lanes: a squashed light hugging the screen edge.
            if (c.lane === 0 || c.lane === lastLane) {
                ctx.save();
                ctx.translate(c.lane === 0 ? 0 : host.width, y);
                ctx.scale(0.3, 2.0);
                drawLight(0, 0, col, radius * 1.5, intensity * 0.5);
                ctx.restore();
            }
        }

        // Spore lights reach radius*4. Cheap tiers still cap how many and how far.
        const spores = gameState.spores;
        const maxSporeLights = profile.maxSporeLights ?? Infinity;
        const maxSporeLightRadius = profile.maxSporeLightRadius ?? Infinity;
        for (let i = Math.max(0, spores.length - maxSporeLights); i < spores.length; i++) {
            const s = spores[i];
            drawLight(s.x, s.y, COLORS[s.colorIdx].hex, Math.min(s.radius * 4, maxSporeLightRadius), 0.6);
        }

        if (launcher) {
            drawLight(launcher.x, launcher.y, '#00FFFF', 100 + launcher.recoil * 5, 0.4);
        }

        if (gameState.soulParticles) {
            for (const sp of gameState.soulParticles) drawLight(sp.x, sp.y, sp.color, 40, 0.6);
        }

        // The old build lit every particle over 4px; bound it so a big burst can't add
        // hundreds of full-size additive fills in one frame.
        const particles = gameState.particles || [];
        let lit = 0;
        for (let i = 0; i < particles.length && lit < 30; i++) {
            const p = particles[i];
            const size = p.size ?? 0;
            if (p.isTrail || size <= 4) continue;
            drawLight(p.x, p.y, p.color, size * 4, 0.3 * (p.life ?? 0));
            lit++;
        }

        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }

    // ------------------------------------------------------------------ crystals

    /**
     * One crystal as a cluster of faceted shards: colour → darker gradient body, white
     * outline, two translucent highlight facets and faint internal structure lines.
     * @param {Crystal} c
     * @param {'red' | 'blue' | null} [colorOverride] Chromatic-aberration copy.
     * @param {number} [timestamp]
     * @param {number} [distortionX]
     * @param {number} [distortionY]
     */
    drawCrystal(c, colorOverride = null, timestamp = performance.now(), distortionX = 0, distortionY = 0) {
        const ctx = this.ctx;
        const host = this.host;
        ctx.save();
        if (distortionX !== 0 || distortionY !== 0) ctx.translate(distortionX, distortionY);

        const shakeX = (c.shakeX || 0) + (c.jitterX || 0);
        const shakeY = (c.shakeY || 0) + (c.jitterY || 0);
        const xCenter = c.lane * host.laneWidth + host.laneWidth / 2 + shakeX;
        const width = host.laneWidth * 0.8 * (c.scaleX || 1.0);
        const heightScale = c.scaleY || 1.0;
        const renderHeight = c.displayHeight !== undefined ? c.displayHeight : c.height;
        const col = (host.activePalette || DEFAULT_PALETTE)[c.colorIdx];

        let fillColor = col.hex;
        let strokeColor = 'rgba(255,255,255,0.8)';
        if (colorOverride === 'red') {
            fillColor = strokeColor = 'rgba(255, 0, 0, 0.7)';
        } else if (colorOverride === 'blue') {
            fillColor = strokeColor = 'rgba(0, 255, 255, 0.7)';
        }

        // Critical crystals keep their colour body; only the outline and shadow turn red.
        if (c.isCritical && !colorOverride) {
            const pulse = Math.sin(timestamp / 100) * 0.5 + 0.5;
            ctx.shadowBlur = host.shadow(20 + pulse * 30);
            ctx.shadowColor = 'red';
            strokeColor = `rgba(255, 50, 50, ${0.8 + pulse * 0.2})`;
        } else if (c.flash > 0 && !colorOverride) {
            ctx.shadowBlur = host.shadow(50 * c.flash);
            ctx.shadowColor = 'white';
            strokeColor = '#fff';
        } else if (!colorOverride) {
            ctx.shadowBlur = host.shadow(35);
            ctx.shadowColor = col.glow;
        } else {
            ctx.shadowBlur = 0;
        }

        const baseLineWidth = 2;
        ctx.lineJoin = 'miter';
        // Set once, as the old build did: each shard's structure lines leave the stroke at 15%
        // white, so only the first shard gets the bright outline. That layering is the look.
        ctx.strokeStyle = strokeColor;
        const surfaceY = c.type === 'top' ? 0 : host.height;
        const darker = this._darken(col.hex, 0.3);

        for (const shard of classicShardsForSeed(c.shapeSeed)) {
            const h = renderHeight * shard.hScale * heightScale;
            const halfW = (width * shard.wScale) / 2;
            const tilt = shard.tilt;
            const baseY = surfaceY + shakeY;
            const tipY = (c.type === 'top' ? h : host.height - h) + shakeY;
            const cx = xCenter + width * shard.offsetX;

            if (colorOverride) {
                ctx.fillStyle = fillColor;
            } else {
                const grad = ctx.createLinearGradient(cx - halfW, baseY, cx + halfW, tipY);
                if (c.flash > 0) {
                    grad.addColorStop(0, '#fff');
                    grad.addColorStop(1, '#fff');
                } else {
                    grad.addColorStop(0, col.hex);
                    grad.addColorStop(0.4, col.hex);
                    grad.addColorStop(0.7, darker);
                    grad.addColorStop(1, 'rgba(0,0,0,0.2)');
                }
                ctx.fillStyle = grad;
            }
            ctx.lineWidth = baseLineWidth;

            ctx.beginPath();
            ctx.moveTo(cx - halfW, baseY);
            if (shard.facetStyle === 'multifacet') {
                // Bulging five-segment spire: out along one side, back along the other.
                const segments = 5;
                const bulge = tilt / segments;
                for (let i = 1; i < segments; i++) {
                    const t = i / segments;
                    ctx.lineTo(cx + Math.sin(t * Math.PI) * bulge + tilt * t, baseY + (tipY - baseY) * t);
                }
                ctx.lineTo(cx + tilt, tipY);
                for (let i = segments - 1; i > 0; i--) {
                    const t = i / segments;
                    ctx.lineTo(cx - Math.sin(t * Math.PI) * bulge + tilt * t, baseY + (tipY - baseY) * t);
                }
            } else {
                ctx.lineTo(cx + tilt, tipY);
            }
            ctx.lineTo(cx + halfW, baseY);
            ctx.fill();
            ctx.stroke();

            if (!colorOverride && c.flash < 0.5) {
                const along = (/** @type {number} */ f) => (c.type === 'top'
                    ? tipY * f
                    : host.height - (host.height - tipY) * f);
                const prevShadow = ctx.shadowBlur;
                ctx.shadowBlur = 0;

                // Primary highlight facet
                ctx.fillStyle = 'rgba(255,255,255,0.3)';
                ctx.beginPath();
                ctx.moveTo(cx - halfW * 0.6, baseY);
                ctx.lineTo(cx + tilt * 0.3, along(0.6));
                ctx.lineTo(cx + halfW * 0.2, baseY);
                ctx.fill();

                // Secondary highlight
                ctx.fillStyle = 'rgba(255,255,255,0.15)';
                ctx.beginPath();
                ctx.moveTo(cx + halfW * 0.2, baseY);
                ctx.lineTo(cx + tilt * 0.7, along(0.75));
                ctx.lineTo(cx + halfW * 0.6, baseY);
                ctx.fill();

                // Internal crystalline structure lines
                ctx.strokeStyle = 'rgba(255,255,255,0.15)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(cx - halfW * 0.3, baseY);
                ctx.lineTo(cx + tilt * 0.5, along(0.5));
                ctx.lineTo(cx + halfW * 0.3, baseY);
                ctx.stroke();
                ctx.shadowBlur = prevShadow;
            }
        }
        ctx.shadowBlur = 0;

        // The old build had no shape cues; keep them for the colour-blind setting only.
        if (!colorOverride && host.colorBlindMode && col.shape) {
            const tipY = (c.type === 'top' ? renderHeight * heightScale : host.height - renderHeight * heightScale) + shakeY;
            drawColorShape(ctx, col.shape, xCenter, tipY, 16, '#ffffff', col.hex);
            if (col.glyph) {
                ctx.fillStyle = '#031018';
                ctx.font = 'bold 9px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(col.glyph, xCenter, tipY);
            }
        }
        ctx.restore();
    }

    /**
     * @param {string} hex
     * @param {number} amount
     * @returns {string}
     */
    _darken(hex, amount) {
        const rgb = this.host.hexToRgb(hex);
        if (!rgb) return hex;
        const k = 1 - amount;
        return `rgb(${Math.floor(rgb.r * k)},${Math.floor(rgb.g * k)},${Math.floor(rgb.b * k)})`;
    }

    // ------------------------------------------------------------------ spores

    /**
     * Plasma spore: spinning white four-point star, a full-size white → colour radial halo
     * (it grows with the spore, so a late spore is a big glowing burst) and 2–4 jagged
     * lightning arcs that re-crackle every frame.
     * @param {Spore} s
     * @param {number} timestamp
     */
    drawSpore(s, timestamp) {
        const ctx = this.ctx;
        const host = this.host;
        const palette = host.activePalette || DEFAULT_PALETTE;
        const col = palette[s.colorIdx];
        const isRainbow = Boolean(s.modifiers?.rainbow);
        const glowHex = isRainbow ? `hsl(${(timestamp / 8) % 360}, 100%, 70%)` : col.hex;

        let scale = 1;
        if (s.spawnTime) {
            const age = (timestamp - s.spawnTime) / 500;
            if (age < 1) {
                const c4 = (2 * Math.PI) / 3;
                scale = age <= 0 ? 0 : Math.pow(2, -10 * age) * Math.sin((age * 10 - 0.75) * c4) + 1;
            }
        }
        const r = Math.max(0, s.radius * scale);
        if (r <= 0) return;

        ctx.save();
        ctx.translate(s.x, s.y);
        const spin = timestamp / 200;
        ctx.rotate(spin);

        // Core: four-point star
        ctx.shadowBlur = host.shadow(20);
        ctx.shadowColor = glowHex;
        ctx.fillStyle = '#fff';
        const outer = r * 0.8;
        const inner = outer * 0.3;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? outer : inner;
            const a = (i * Math.PI) / 4;
            ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();

        // Halo: white inside 0.5r, the spore colour at ~0.76r, gone by 1.8r.
        ctx.rotate(-spin * 2);
        ctx.shadowBlur = 0;
        const haloKey = isRainbow ? 'classic-halo-rainbow' : `classic-halo-${col.hex}`;
        const halo = this._unitGradient(haloKey, 0.5, 1.8, [
            [0, '#fff'],
            [0.2, isRainbow ? '#ff66ff' : col.hex],
            [1, 'rgba(0,0,0,0)'],
        ]);
        ctx.save();
        ctx.scale(r, r);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Lightning arcs
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.shadowBlur = host.shadow(10);
        ctx.shadowColor = '#fff';
        const seed = Math.floor((s.wobblePhase || 0) * 1e6) ^ (s.lane << 20);
        const frame = Math.floor(timestamp / LIGHTNING_FRAME_MS);
        const arcCount = 2 + Math.floor(hash01(seed, frame, 0) * 3);
        for (let i = 0; i < arcCount; i++) {
            const angle = hash01(seed, frame, i * 16 + 1) * Math.PI * 2;
            const len = r * (1.5 + hash01(seed, frame, i * 16 + 2) * 0.8);
            ctx.save();
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            const step = len / 4;
            let d = r * 0.5;
            for (let j = 0; d < len && j < 6; j++) {
                d += step;
                ctx.lineTo(d, (hash01(seed, frame, i * 16 + 3 + j) - 0.5) * r * 0.8);
            }
            ctx.stroke();
            ctx.restore();
        }

        // Colour-blind shape cue, outlined so the plasma core stays visible.
        if (host.colorBlindMode && !isRainbow && col.shape) {
            ctx.shadowBlur = 0;
            ctx.globalAlpha = 0.9;
            drawColorShape(ctx, col.shape, 0, 0, Math.min(r * 0.9, 28), col.hex);
            ctx.globalAlpha = 1;
        }

        ctx.restore();
        ctx.shadowBlur = 0;
    }
}
