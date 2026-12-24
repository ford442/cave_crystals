// @ts-check
import { springStep } from '../easing.js';
import { juiceRandom } from '../JuiceRng.js';

export class FloatingText {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} text
     * @param {string} color
     * @param {number} [targetScale]
     */
    constructor(x, y, text, color, targetScale = 1.5) {
        this.x = x;
        this.y = y;
        this.text = text;
        /** Label without a merge counter; see JuiceSystem#createMergingFloatingText. */
        this.baseText = text;
        this.repeatCount = 1;
        this.color = color;
        this.life = 1.0;
        this.vy = -2; // Move upwards
        this.scale = 0.1; // Start very small for pop-in
        this.targetScale = targetScale;

        // Pop-in spring state for scale overshoot
        this.scaleVel = 0;

        // Slight rotation for high-value combos (targetScale > 2.0)
        this.rotation = 0;
        this.rotVel = targetScale > 2.0 ? (juiceRandom() - 0.5) * 0.15 : 0;
    }

    update(timeScale = 1.0) {
        this.y += this.vy * timeScale;
        this.life -= 0.02 * timeScale;

        // Spring-based scale overshoot (easeOutBack feel via spring)
        const scaleResult = springStep(this.scale, this.scaleVel, this.targetScale, 0.25, 0.75, timeScale);
        this.scale = scaleResult.pos;
        this.scaleVel = scaleResult.vel;

        // Decay rotation for high-combo texts
        if (this.rotVel !== 0) {
            this.rotation += this.rotVel * timeScale;
            this.rotVel *= Math.pow(0.88, timeScale);
        }

        // Slow down upward movement
        this.vy *= (1 - (1 - 0.95) * timeScale);
    }
}
