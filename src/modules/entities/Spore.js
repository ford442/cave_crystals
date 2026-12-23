// @ts-check
/** @import { CreateChunkCallback, CreateDebrisCallback, CreateParticlesCallback, CreateShockwaveCallback, CreateTrailCallback, Crystal, SporeLightningArc, SporeModifiers, SporeScoreCallback } from '../types.js' */
/** @import { CollisionSystem } from '../systems/CollisionSystem.js' */

import { COLORS, GAME_CONFIG } from '../Constants.js';
import { juiceRandom } from '../JuiceRng.js';

export class Spore {
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} lane
     * @param {number} colorIdx
     * @param {SporeModifiers} [modifiers]
     */
    constructor(x, y, lane, colorIdx, modifiers = {}) {
        this.x = x;
        this.y = y;
        this.lane = lane;
        this.radius = 10;
        this.colorIdx = colorIdx;
        /** @type {SporeModifiers} */
        this.modifiers = modifiers;
        this.active = true;
        this.spawnTime = performance.now(); // For elastic animation
        this.maxRadius = 10; // Will be set by expansion, but starts small visually

        // In-flight wobble state
        this.wobblePhase = juiceRandom() * Math.PI * 2;
        this.inFlightAge = 0;

        // Pre-generate lightning arcs so draw loop doesn't call juiceRandom()
        /** @type {SporeLightningArc[]} */
        this.lightningArcs = [];
        const numArcs = 2 + Math.floor(juiceRandom() * 3);
        for (let i = 0; i < numArcs; i++) {
            /** @type {SporeLightningArc} */
            const arc = {
                angle: juiceRandom() * Math.PI * 2,
                lenRatio: 1.5 + juiceRandom() * 0.8,
                jaggedOffsets: []
            };
            const steps = 4;
            for (let j = 0; j < steps; j++) {
                arc.jaggedOffsets.push(juiceRandom() - 0.5);
            }
            this.lightningArcs.push(arc);
        }
    }

    /**
     * @param {Crystal | null} topCry
     * @param {Crystal | null} botCry
     * @param {number} height
     * @param {CreateParticlesCallback} createParticlesCallback
     * @param {SporeScoreCallback} scoreCallback
     * @param {CreateShockwaveCallback | undefined} createShockwaveCallback
     * @param {CreateTrailCallback | undefined} createTrailCallback
     * @param {CreateDebrisCallback | undefined} createDebrisCallback
     * @param {CreateChunkCallback | undefined} createChunkCallback
     * @param {number} [timeScale]
     * @param {CollisionSystem} [collisionSystem]
     */
    update(
        topCry,
        botCry,
        height,
        createParticlesCallback,
        scoreCallback,
        createShockwaveCallback,
        createTrailCallback,
        createDebrisCallback,
        createChunkCallback,
        timeScale = 1.0,
        collisionSystem
    ) {
        if (!this.active) return;

        this.inFlightAge += timeScale;

        if (createTrailCallback && juiceRandom() < 0.7 * timeScale) {
             const trailColor = this.modifiers.rainbow
                 ? `hsl(${(this.inFlightAge * 12) % 360}, 100%, 70%)`
                 : COLORS[this.colorIdx].hex;
             createTrailCallback(this.x, this.y, trailColor);
        }

        this.radius += GAME_CONFIG.sporeExpandRate * timeScale;

        if (!topCry || !botCry || !collisionSystem) return;

        const hitOccurred = collisionSystem.resolveSporeHit(
            this,
            topCry,
            botCry,
            height,
            {
                createParticles: createParticlesCallback,
                score: scoreCallback,
                createShockwave: createShockwaveCallback,
                createDebris: createDebrisCallback,
                createChunk: createChunkCallback,
            }
        );

        if (hitOccurred) {
            this.active = false;
        }
    }
}
