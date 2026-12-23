// @ts-check
import { juiceRandom } from '../JuiceRng.js';

export class DustParticle {
    /**
     * @param {number} x
     * @param {number} y
     */
    constructor(x, y) {
        this.x = x;
        this.y = y;
        // Slow drift
        this.baseVx = (juiceRandom() - 0.5) * 0.5;
        this.baseVy = (juiceRandom() - 0.5) * 0.5;
        this.vx = this.baseVx;
        this.vy = this.baseVy;

        this.size = juiceRandom() * 2 + 0.5;
        this.alpha = juiceRandom() * 0.3 + 0.1;
        this.renderAlpha = this.alpha;
        this.phase = juiceRandom() * Math.PI * 2;
    }

    /**
     * @param {number} width
     * @param {number} height
     * @param {number} [timeScale]
     */
    update(width, height, timeScale = 1.0) {
        // Apply velocity
        this.x += this.vx * timeScale;
        this.y += this.vy * timeScale;

        // Pulse alpha slightly
        this.phase += 0.05 * timeScale;
        const alphaPulse = 1.0 + Math.sin(this.phase) * 0.2;
        this.renderAlpha = Math.min(1.0, Math.max(0, this.alpha * alphaPulse));

        // Wrap around
        if (this.x < 0) this.x += width;
        if (this.x > width) this.x -= width;
        if (this.y < 0) this.y += height;
        if (this.y > height) this.y -= height;

        // Return to base velocity (drag)
        const drag = 0.05 * timeScale;
        this.vx += (this.baseVx - this.vx) * drag;
        this.vy += (this.baseVy - this.vy) * drag;

        // Dust is atmospheric background fluff — no shockwave interaction
        // (Removed O(dust * shockwaves) loop that tanked framerate)
    }
}
