// @ts-check
/** @import { CollisionResult, Crystal, CrystalHitEvent, Spore } from '../types.js' */

import { COLORS, GAME_CONFIG } from '../Constants.js';
import { CONTENT } from '../content/ContentRegistry.js';
import { applySpecialHit } from '../CrystalKinds.js';
import { next as gameplayRandom } from '../GameplayRng.js';
import { resolveCollisionResult } from '../PowerUpEffects.js';
import { wasmManager } from '../WasmManager.js';

/**
 * @typedef {Object} SporeScoreEvent
 * @property {number} points
 * @property {boolean} isMatch
 * @property {number} x
 * @property {number} y
 * @property {string} color
 */

/**
 * @typedef {Object} SporeCollisionCallbacks
 * @property {import('../types.js').CreateParticlesCallback} createParticles
 * @property {import('../types.js').SporeScoreCallback} score
 * @property {import('../types.js').CreateShockwaveCallback} [createShockwave]
 * @property {import('../types.js').CreateDebrisCallback} [createDebris]
 * @property {import('../types.js').CreateChunkCallback} [createChunk]
 * @property {(event: CrystalHitEvent) => void} [onCrystalEvent] Special-crystal hits.
 */

/**
 * @typedef {Object} SporeCollisionResult
 * @property {boolean} hitOccurred
 */

/**
 * @param {number} topHeight
 * @param {number} bottomHeight
 * @param {number} canvasHeight
 * @returns {{ isCritical: boolean, intensity: number, gameOver: boolean }}
 */
export function evaluateLanePressure(topHeight, bottomHeight, canvasHeight) {
    const totalHeight = topHeight + bottomHeight;
    const dangerThreshold = canvasHeight * 0.75;
    const gameOver = wasmManager.checkCrystalGameOver(topHeight, bottomHeight, canvasHeight);

    if (totalHeight <= dangerThreshold) {
        return { isCritical: false, intensity: 0, gameOver };
    }

    const over = totalHeight - dangerThreshold;
    const range = canvasHeight * 0.25;
    const intensity = Math.min(1.0, over / range);
    return { isCritical: true, intensity, gameOver };
}

/**
 * @param {Crystal} crystal
 * @param {Crystal | null | undefined} opposite
 * @param {number} canvasHeight
 * @returns {{ isCritical: boolean, intensity: number, gameOver: boolean }}
 */
export function evaluateCrystalPressure(crystal, opposite, canvasHeight) {
    if (!opposite) {
        return { isCritical: false, intensity: 0, gameOver: false };
    }
    return evaluateLanePressure(crystal.height, opposite.height, canvasHeight);
}

/** Points for a match that finishes a crystal off; partial hits use the kind's tuning. */
const MATCH_POINTS = 10;

/**
 * Change a crystal's height and color for one hit.
 * @param {typeof wasmManager} wasm
 * @param {Crystal} crystal
 * @param {import('../CrystalKinds.js').HitOutcome} outcome
 * @param {number} colorCount
 * @param {() => number} rng
 */
function applyCrystalHit(wasm, crystal, outcome, colorCount, rng) {
    if (outcome === 'shrink' || outcome === 'split') {
        crystal.height = wasm.calculateMatchHeight(crystal.height, GAME_CONFIG.matchShrink, 10);
        crystal.flash = 1;
        crystal.matchFlash = 1.0;
        crystal.velScaleY -= 0.3;
        crystal.velScaleX += 0.2;
        crystal.colorIdx = Math.floor(rng() * colorCount);
    } else if (outcome === 'crack' || outcome === 'facet') {
        crystal.flash = 1;
        crystal.velScaleY -= 0.15;
        crystal.velScaleX += 0.1;
    } else {
        const growth = outcome === 'feed' ? CONTENT.crystalKinds.void.growth : GAME_CONFIG.penaltyGrowth;
        crystal.height = wasm.calculatePenaltyHeight(crystal.height, growth);
        crystal.velScaleY += 0.1;
        crystal.velScaleX -= 0.1;
    }
}

/**
 * @param {Spore} spore
 * @param {Crystal} crystal
 * @param {boolean} isMatch Color match as the geometry check reported it (normal crystals).
 * @param {number} canvasHeight
 * @param {SporeCollisionCallbacks} callbacks
 * @param {typeof wasmManager} wasm
 * @param {number} colorCount
 * @param {() => number} rng
 */
function resolveHit(spore, crystal, isMatch, canvasHeight, callbacks, wasm, colorCount, rng) {
    const isTop = crystal.type === 'top';
    const tipY = () => (isTop ? crystal.height : canvasHeight - crystal.height);
    const away = isTop ? Math.PI / 2 : -Math.PI / 2;
    const colorBefore = crystal.colorIdx;
    const kind = crystal.kind ?? 'normal';
    const impactColor = spore.modifiers.rainbow
        ? COLORS[colorBefore].hex
        : COLORS[spore.colorIdx].hex;

    const outcome = kind === 'normal'
        ? (isMatch ? 'shrink' : 'penalty')
        : applySpecialHit(crystal, spore.colorIdx, Boolean(spore.modifiers.rainbow));
    applyCrystalHit(wasm, crystal, outcome, colorCount, rng);

    if (outcome === 'shrink' || outcome === 'split') {
        callbacks.createParticles(spore.x, tipY(), impactColor, 40, away, 1.2, 'shard');
        if (callbacks.createDebris) callbacks.createDebris(spore.x, tipY(), impactColor, 4, away);
        if (callbacks.createChunk) callbacks.createChunk(spore.x, tipY(), impactColor, isTop ? 1 : -1);
        if (callbacks.createShockwave) callbacks.createShockwave(spore.x, tipY(), impactColor);
        callbacks.score(MATCH_POINTS, true, spore.x, tipY(), impactColor);
    } else if (outcome === 'crack' || outcome === 'facet') {
        const points = CONTENT.crystalKinds[outcome === 'crack' ? 'armored' : 'prism'].partialPoints;
        callbacks.createParticles(spore.x, tipY(), impactColor, 15, away, 1.5);
        callbacks.score(points, true, spore.x, tipY(), impactColor, true);
    } else {
        callbacks.createParticles(spore.x, tipY(), '#777', 15, away, 2.0);
        callbacks.score(0, false, spore.x, tipY(), '#555');
    }

    if (callbacks.onCrystalEvent && (outcome === 'split' || outcome === 'crack' || outcome === 'facet' || outcome === 'feed')) {
        callbacks.onCrystalEvent({ type: outcome, crystal, colorIdx: colorBefore, x: spore.x, y: tipY() });
    }
}

/**
 * @param {Spore} spore
 * @param {Crystal} topCry
 * @param {Crystal} botCry
 * @param {number} canvasHeight
 * @param {SporeCollisionCallbacks} callbacks
 * @param {typeof wasmManager} [wasm]
 * @param {{ colorCount?: number, rng?: () => number }} [gameplay]
 * @returns {SporeCollisionResult}
 */
export function resolveSporeCrystalCollision(
    spore,
    topCry,
    botCry,
    canvasHeight,
    callbacks,
    wasm = wasmManager,
    gameplay = {}
) {
    const colorCount = gameplay.colorCount ?? COLORS.length;
    const rng = gameplay.rng ?? gameplayRandom;
    const rawCollision = wasm.checkCollisions(spore, topCry, botCry, canvasHeight);
    const collision = resolveCollisionResult(rawCollision, spore.modifiers);

    if (collision.topHit) {
        resolveHit(spore, topCry, collision.topMatch, canvasHeight, callbacks, wasm, colorCount, rng);
    }
    if (collision.bottomHit) {
        resolveHit(spore, botCry, collision.bottomMatch, canvasHeight, callbacks, wasm, colorCount, rng);
    }

    return { hitOccurred: collision.topHit || collision.bottomHit };
}

export class CollisionSystem {
    constructor() {
        /** @type {number} */
        this._colorCount = COLORS.length;
        /** @type {() => number} */
        this._rng = gameplayRandom;
        /** @type {((event: CrystalHitEvent) => void) | undefined} */
        this.onCrystalEvent = undefined;
    }

    /**
     * @param {number} colorCount
     * @param {() => number} rng
     */
    setGameplayContext(colorCount, rng) {
        this._colorCount = colorCount;
        this._rng = rng;
    }

    /**
     * @param {Spore} spore
     * @param {Crystal | null} topCry
     * @param {Crystal | null} botCry
     * @param {number} canvasHeight
     * @param {SporeCollisionCallbacks} callbacks
     * @returns {boolean} whether a hit occurred
     */
    resolveSporeHit(spore, topCry, botCry, canvasHeight, callbacks) {
        if (!topCry || !botCry) return false;
        const result = resolveSporeCrystalCollision(
            spore,
            topCry,
            botCry,
            canvasHeight,
            { ...callbacks, onCrystalEvent: this.onCrystalEvent },
            wasmManager,
            { colorCount: this._colorCount, rng: this._rng }
        );
        return result.hitOccurred;
    }
}
