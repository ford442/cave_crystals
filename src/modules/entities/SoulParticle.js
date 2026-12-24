// @ts-check
/** @import { CreateTrailCallback } from '../types.js' */

import { juiceRandom } from '../JuiceRng.js';

export class SoulParticle {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} targetX
     * @param {number} targetY
     * @param {number} scoreValue
     */
    constructor(x, y, color, targetX, targetY, scoreValue) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.targetX = targetX;
        this.targetY = targetY;
        this.scoreValue = scoreValue;

        // Initial random burst
        this.vx = (juiceRandom() - 0.5) * 10;
        this.vy = (juiceRandom() - 0.5) * 10;

        this.life = 1.0;
        this.speed = 20.0; // Fast homing speed
        this.agility = 0.08; // Turn rate
        this.size = 8;
        this.trailTimer = 0;
        this.active = true;

        // Perpendicular sway for magical curved paths
        this.swayPhase = juiceRandom() * Math.PI * 2;
        this.swayAmplitude = 2.5 + juiceRandom() * 2.0;
    }

    /**
     * @param {CreateTrailCallback | undefined} createTrailCallback
     * @param {number} [timeScale]
     * @returns {boolean}
     */
    update(createTrailCallback, timeScale = 1.0) {
        // Inline homing physics to avoid WASM bridge overhead
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0) {
            const desiredVx = (dx / dist) * this.speed;
            const desiredVy = (dy / dist) * this.speed;
            const agilityScale = Math.max(timeScale, 0.25);
            this.vx += (desiredVx - this.vx) * this.agility * agilityScale;
            this.vy += (desiredVy - this.vy) * this.agility * agilityScale;

            // Perpendicular sway — adds sinusoidal offset orthogonal to travel direction
            // Only while far enough from target (fades within 60px)
            const swayFade = Math.min(1.0, dist / 60);
            this.swayPhase += 0.1 * timeScale;
            const swayStrength = Math.sin(this.swayPhase) * this.swayAmplitude * swayFade;
            // Perpendicular unit vector: (-dy/dist, dx/dist)
            this.x += (-dy / dist) * swayStrength * timeScale;
            this.y += (dx / dist) * swayStrength * timeScale;
        }

        this.x += this.vx * timeScale;
        this.y += this.vy * timeScale;

        // Visual Trail
        this.trailTimer++;
        if (this.trailTimer % 3 === 0 && createTrailCallback) {
             createTrailCallback(this.x, this.y, this.color);
        }

        // Check arrival
        const distSq = dx * dx + dy * dy;

        if (distSq < 900) { // 30px radius arrival threshold
            return true; // Arrived
        }

        const lifeDecayScale = Math.max(timeScale, 0.25);
        this.life -= 0.005 * lifeDecayScale;
        if (this.life <= 0) return true; // Timeout

        return false;
    }
}
