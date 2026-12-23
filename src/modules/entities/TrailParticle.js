// @ts-check
import { juiceRandom } from '../JuiceRng.js';

export class TrailParticle {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     */
    constructor(x, y, color) {
        // Declared here for their types; _init (shared with the pool's reset) sets the values.
        /** @type {true} */
        this.isTrail = true;
        this.x = x;
        this.y = y;
        this.color = color;
        this.isEnergy = false;
        this.life = 1.0;
        this.maxLife = 1.0;
        this.size = 0;
        this.wispStretch = 1;
        this.glowPhase = 0;
        this.rotation = 0;
        this.vx = 0;
        this.vy = 0;
        /** @type {number | undefined} Draw cache, unset until the first update. */
        this._drawAlpha = undefined;
        /** @type {number | undefined} */
        this._screenSize = undefined;
        /** @type {boolean | undefined} */
        this._onScreen = undefined;
        /** @type {number | undefined} Slot in ParticlePool#inUse. */
        this._poolIndex = undefined;

        this._init(x, y, color);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {boolean} [isEnergy]
     */
    _init(x, y, color, isEnergy = false) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.isEnergy = isEnergy;
        this.life = 1.0;
        this.maxLife = 1.0;
        if (isEnergy) {
            this.size = juiceRandom() * 3 + 3.5;
            this.wispStretch = 1.5 + juiceRandom() * 0.9;
            this.glowPhase = juiceRandom() * Math.PI * 2;
        } else {
            this.size = juiceRandom() * 4 + 2;
            this.wispStretch = 1;
            this.glowPhase = 0;
        }
        this.rotation = juiceRandom() * Math.PI * 2;
        this.vx = (juiceRandom() - 0.5) * 0.5;
        this.vy = (juiceRandom() - 0.5) * 0.5;
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {boolean} [isEnergy]
     */
    reset(x, y, color, isEnergy = false) {
        this._init(x, y, color, isEnergy);
    }

    /**
     * @param {number} [timeScale]
     * @param {number} [rendererWidth]
     * @param {number} [rendererHeight]
     */
    update(timeScale = 1.0, rendererWidth = 0, rendererHeight = 0) {
        this.x += this.vx * timeScale;
        this.y += this.vy * timeScale;
        const lifeDecayScale = Math.max(timeScale, 0.25);
        this.life -= 0.05 * lifeDecayScale; // Fade fast
        this.size *= (1 - 0.1 * timeScale); // Shrink
        this._drawAlpha = this.life;
        this._screenSize = this.size;
        const s = this.size;
        this._onScreen = rendererWidth > 0
            ? (this.x + s >= 0 && this.x - s <= rendererWidth && this.y + s >= 0 && this.y - s <= rendererHeight)
            : true;
    }
}
