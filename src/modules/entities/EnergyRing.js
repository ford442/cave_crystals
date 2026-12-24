// @ts-check
/** @import { EnergyRingOptions } from '../types.js' */

export class EnergyRing {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} [comboLevel]
     * @param {EnergyRingOptions} [options]
     */
    constructor(x, y, color, comboLevel = 1, options = {}) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.isFlash = options.flash === true;
        this.comboLevel = this.isFlash ? 1 : Math.min(comboLevel, 8);
        this.radius = this.isFlash ? 6 : 5;
        this.life = this.isFlash ? 0.75 : 1.0;
        this.maxLife = this.life;
        this.width = this.isFlash ? 2.5 : (5 + this.comboLevel * 0.8);
    }

    update(timeScale = 1.0) {
        const ts = Math.max(timeScale, 0.25);
        if (this.isFlash) {
            this.radius += 22 * timeScale;
            this.life -= 0.13 * ts;
            this.width = Math.max(0.5, this.width - 0.45 * timeScale);
            return;
        }
        const speed = 5 + this.comboLevel * 0.5;
        this.radius += speed * timeScale;
        this.life -= 0.05 * ts;
        this.width = Math.max(0, this.width - 0.25 * timeScale);
    }
}
