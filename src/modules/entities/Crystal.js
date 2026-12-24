// @ts-check
/** @import { CrystalKind, CrystalType } from '../types.js' */

import { springStep } from '../easing.js';
import { juiceRandom } from '../JuiceRng.js';

export class Crystal {
    /**
     * @param {number} lane
     * @param {CrystalType} type
     * @param {number} height
     * @param {number} colorIdx
     * @param {number} [spawnDelay]
     */
    constructor(lane, type, height, colorIdx, spawnDelay = 0) {
        this.lane = lane;
        this.type = type; // 'top' or 'bottom'
        this.height = height;
        this.colorIdx = colorIdx;

        // Behaviour (CrystalKinds.js). Set through setCrystalKind(), never directly.
        /** @type {CrystalKind} */
        this.kind = 'normal';
        this.armor = 0;
        this.cracked = false;
        this.prismOffset = 0;
        this.facets = 0;
        this.colorSpan = 1;

        this.flash = 0;
        this.shapeSeed = juiceRandom();
        this.lightPhase = juiceRandom() * Math.PI * 2; // Randomize start phase for pulsing light
        this.spawnDelay = spawnDelay;
        this.spawnTimer = spawnDelay; // Frame counter for spawn delay
        this.hasSpawned = spawnDelay <= 0;

        // Elastic Juice properties
        this.scaleX = 1.0;
        this.scaleY = 0.0; // Start hidden for spawn animation
        this.velScaleX = 0;
        this.velScaleY = 0;
        this.age = 0; // Animation age

        // Critical State Juice
        this.isCritical = false;
        this.shakeX = 0;
        this.shakeY = 0;

        // Advanced visual state
        this.matchFlash = 0; // Energized sheen after match (fades over time)
        this.crackSeed = juiceRandom(); // Seeded internal crack pattern

        // Spring-animated display height — grows smoothly toward logical height
        this.displayHeight = height;
        this.displayHeightVel = 0;

        // Per-shard phase offsets for organic "living gem" feel
        this.shardPhaseOffsets = [
            juiceRandom() * Math.PI * 2,
            juiceRandom() * Math.PI * 2,
            juiceRandom() * Math.PI * 2,
            juiceRandom() * Math.PI * 2,
            juiceRandom() * Math.PI * 2
        ];
        // Modulates internal facet lattice density (renderer reads on high detail only)
        this.facetDensity = 0.55 + juiceRandom() * 0.45;

        // Micro-jitter state for critical feel
        this.jitterX = 0;
        this.jitterY = 0;

        // Cache shard config index to avoid per-frame lookup in renderer
        this.shardConfigIndex = this._getShardConfigIndex();
    }

    _getShardConfigIndex() {
        const seed = this.shapeSeed;
        if (seed < 0.2) return 0;
        if (seed < 0.4) return 1;
        if (seed < 0.6) return 2;
        if (seed < 0.8) return 3;
        return 4;
    }

    /**
     * @param {number} growthRate
     * @param {number} [timeScale]
     */
    update(growthRate, timeScale = 1.0) {
        this.height += growthRate;
        this.age += timeScale;

        if(this.flash > 0) this.flash -= 0.1 * timeScale;
        if(this.matchFlash > 0) this.matchFlash -= 0.02 * timeScale;

        // Handle spawn delay
        if (!this.hasSpawned) {
            this.spawnTimer -= 16.67 * timeScale; // Approximate frame time
            if (this.spawnTimer <= 0) {
                this.hasSpawned = true;
            } else {
                this.scaleY = 0.0;
                this.displayHeight = this.height;
                return;
            }
        }

        // Spring-animate displayHeight toward logical height for "push upward" feel
        const dhResult = springStep(this.displayHeight, this.displayHeightVel, this.height, 0.14, 0.80, timeScale);
        this.displayHeight = dhResult.pos;
        this.displayHeightVel = dhResult.vel;

        // Determine Target Scales for Organic Feel
        let targetScaleX = 1.0;
        let targetScaleY = 1.0;

        if (this.isCritical) {
            // Aggressive Throbbing (Squash and Stretch) — faster and more extreme
            const pulse = Math.sin(this.age * 0.28 + this.lightPhase);
            // Volume preservation: one expands, other contracts
            targetScaleX = 1.0 + (pulse * 0.22); // Wider swing
            targetScaleY = 1.0 - (pulse * 0.15);

            // Micro-jitter for menacing feel
            this.jitterX = (juiceRandom() - 0.5) * 2.5;
            this.jitterY = (juiceRandom() - 0.5) * 2.5;
        } else {
            // Gentle Breathing with subtle per-shard character (tracked via lightPhase)
            const breathe = Math.sin(this.age * 0.05 + this.lightPhase);
            const breathe2 = Math.sin(this.age * 0.031 + this.lightPhase + 1.1); // Second harmonic
            targetScaleX = 1.0 + (breathe * 0.02) + (breathe2 * 0.005);
            targetScaleY = 1.0 + (breathe * 0.02) + (breathe2 * 0.005);
            this.jitterX = 0;
            this.jitterY = 0;
        }

        // Spring physics for scale
        const k = 0.2; // Spring constant
        const d = 0.85; // Damping

        // Apply timeScale to spring physics
        const fx = (targetScaleX - this.scaleX) * k;
        this.velScaleX += fx * timeScale;
        this.velScaleX *= (1 - (1 - d) * timeScale);
        this.scaleX += this.velScaleX * timeScale;

        const fy = (targetScaleY - this.scaleY) * k;
        this.velScaleY += fy * timeScale;
        this.velScaleY *= (1 - (1 - d) * timeScale);
        this.scaleY += this.velScaleY * timeScale;
    }
}
