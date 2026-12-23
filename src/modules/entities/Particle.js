// @ts-check
/** @import { ImpactDustCallback, ParticleType, PolyPoint } from '../types.js' */

import { juiceRandom } from '../JuiceRng.js';

export class Particle {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number | null} [vx]
     * @param {number | null} [vy]
     * @param {ParticleType} [type]
     */
    constructor(x, y, color, vx = null, vy = null, type = 'spark') {
        // Every field is declared here with a neutral value so its type is known; _init (shared
        // with the pool's reset) then assigns the real ones and makes all the random draws.
        this.x = x;
        this.y = y;
        /** @type {ParticleType} */
        this.type = type;
        /** @type {false} */
        this.isTrail = false;
        this.vx = 0;
        this.vy = 0;
        this.life = 1.0;
        this.maxLife = 1.0;
        this.color = color;
        this.size = 0;
        this.rotation = 0;
        this.rotationSpeed = 0;
        this.angleX = 0;
        this.angleY = 0;
        this.velAngleX = 0;
        this.velAngleY = 0;
        this.hitFloor = false;
        this.hitWall = false;
        this.gravity = 0;
        this.friction = 1;
        this.floorBounce = false;
        /** @type {number | undefined} Set for embers only. */
        this.emberHeat = undefined;
        /** @type {PolyPoint[] | undefined} Outline of debris, shards and chunks. */
        this.polyPoints = undefined;
        /** @type {number | undefined} Draw cache, unset until the first update. */
        this._drawAlpha = undefined;
        /** @type {number | undefined} */
        this._screenSize = undefined;
        /** @type {boolean | undefined} */
        this._onScreen = undefined;
        /** @type {number | undefined} Slot in ParticlePool#inUse. */
        this._poolIndex = undefined;

        this._init(x, y, color, vx, vy, type);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number | null} [vx]
     * @param {number | null} [vy]
     * @param {ParticleType} [type]
     */
    _init(x, y, color, vx = null, vy = null, type = 'spark') {
        this.x = x;
        this.y = y;
        this.type = type;
        this.isTrail = false;

        if (vx !== null && vy !== null) {
            this.vx = vx;
            this.vy = vy;
        } else if (type === 'aura') {
            const angle = juiceRandom() * Math.PI * 2;
            const speed = juiceRandom() * 0.6 + 0.2;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed - 0.4; // bias upward
        } else if (type === 'ember') {
            const angle = juiceRandom() * Math.PI * 2;
            const speed = juiceRandom() * 3 + 1.5;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
        } else {
            const angle = juiceRandom() * Math.PI * 2;
            const speed = type === 'debris' ? juiceRandom() * 8 + 4 : juiceRandom() * 5 + 2;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
        }

        this.life = 1.0;
        if (type === 'debris' || type === 'shard') {
            this.maxLife = 2.0;
        } else if (type === 'aura') {
            this.maxLife = 1.5 + juiceRandom() * 0.8;
        } else if (type === 'ember') {
            this.maxLife = 0.8;
        } else {
            this.maxLife = 1.0;
        }
        this.color = color;
        if (type === 'debris') {
            this.size = juiceRandom() * 8 + 12;
        } else if (type === 'shard') {
            this.size = juiceRandom() * 10 + 8; // Longer shards
        } else if (type === 'aura') {
            this.size = juiceRandom() * 2.5 + 0.8;
        } else if (type === 'ember') {
            this.size = juiceRandom() * 2 + 0.8;
        } else {
            this.size = juiceRandom() * 6 + 2;
        }

        // Juice properties
        this.rotation = juiceRandom() * Math.PI * 2;
        this.rotationSpeed = (juiceRandom() - 0.5) * ((type === 'debris' || type === 'shard' || type === 'chunk') ? 0.1 : 0.2);

        // 3D Rotation Juice
        this.angleX = juiceRandom() * Math.PI * 2;
        this.angleY = juiceRandom() * Math.PI * 2;
        this.velAngleX = (juiceRandom() - 0.5) * 0.2;
        this.velAngleY = (juiceRandom() - 0.5) * 0.2;

        this.hitFloor = false;
        this.hitWall = false;

        if (type === 'shard') {
            this.gravity = 0.8; // Heavy
            this.friction = 0.99; // Aerodynamic
            this.floorBounce = true;
        } else if (type === 'chunk') {
            this.gravity = 0.9; // Very Heavy
            this.friction = 0.99;
            this.floorBounce = false; // No bounce, shatter
            this.maxLife = 2.0;
            this.size = juiceRandom() * 10 + 20; // Large
        } else if (type === 'aura') {
            this.gravity = -0.03; // Float upward
            this.friction = 0.99;
            this.floorBounce = false;
        } else if (type === 'ember') {
            this.gravity = 0.12;
            this.friction = 0.97;
            this.floorBounce = false;
            this.emberHeat = 0.45 + juiceRandom() * 0.55;
        } else {
            this.gravity = type === 'debris' ? 0.6 : 0.4;
            this.friction = type === 'debris' ? 0.95 : 0.98;
            this.floorBounce = true;
        }

        if (type === 'debris') {
            if (!this.polyPoints) this.polyPoints = [];
            else this.polyPoints.length = 0;
            const numPoints = 4 + Math.floor(juiceRandom() * 4);
            for (let i = 0; i < numPoints; i++) {
                const angle = (i / numPoints) * Math.PI * 2 + (juiceRandom() - 0.5) * 0.55;
                const r = this.size * (0.45 + juiceRandom() * 0.55);
                this.polyPoints.push({
                    x: Math.cos(angle) * r,
                    y: Math.sin(angle) * r
                });
            }
        } else if (type === 'shard') {
            if (!this.polyPoints) this.polyPoints = [];
            else this.polyPoints.length = 0;
            // JUICE: Thin elongated crystal splinter — reads distinct from chunky debris
            const len = this.size;
            this.polyPoints.push({ x: 0, y: -len });
            this.polyPoints.push({ x: len * 0.1, y: -len * 0.15 });
            this.polyPoints.push({ x: len * 0.16, y: len * 0.9 });
            this.polyPoints.push({ x: -len * 0.16, y: len * 0.9 });
            this.polyPoints.push({ x: -len * 0.1, y: -len * 0.15 });
        } else if (type === 'chunk') {
            if (!this.polyPoints) this.polyPoints = [];
            else this.polyPoints.length = 0;
            // Random jagged polygon
            const numPoints = 5 + Math.floor(juiceRandom() * 3);
            for(let i=0; i<numPoints; i++) {
                const angle = (i / numPoints) * Math.PI * 2;
                const r = this.size * (0.8 + juiceRandom() * 0.4);
                this.polyPoints.push({
                    x: Math.cos(angle) * r,
                    y: Math.sin(angle) * r
                });
            }
        }
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number | null} [vx]
     * @param {number | null} [vy]
     * @param {ParticleType} [type]
     */
    reset(x, y, color, vx = null, vy = null, type = 'spark') {
        this._init(x, y, color, vx, vy, type);
    }

    /**
     * @param {number} rendererWidth
     * @param {number} rendererHeight
     * @param {ImpactDustCallback | undefined} onBounceCallback
     * @param {number} [timeScale]
     * @param {number} [minDecayScale] Floor on how far slow motion slows life decay. The
     *   default keeps particles from becoming immortal in slow-mo; classic debris physics
     *   passes 0 so debris hangs in the air for the whole slow-mo, as it used to.
     */
    update(rendererWidth, rendererHeight, onBounceCallback, timeScale = 1.0, minDecayScale = 0.25) {
        // Apply physics
        this.x += this.vx * timeScale;
        this.y += this.vy * timeScale;
        this.vy += this.gravity * timeScale;

        // Friction with timeScale
        const adjFriction = 1 - (1 - this.friction) * timeScale;
        this.vx *= adjFriction;
        this.vy *= adjFriction;

        // Angular drag to let them settle
        this.rotationSpeed *= (1 - 0.01 * timeScale);

        const isPhysical = this.type === 'shard' || this.type === 'debris' || this.type === 'chunk';

        // Wall Collisions
        if (isPhysical) {
            let bounced = false;
            if (this.x < 0) {
                this.x = 0;
                this.vx *= -0.6; // Wall bounce damping
                this.hitWall = true;
                bounced = true;
            } else if (this.x > rendererWidth) {
                this.x = rendererWidth;
                this.vx *= -0.6;
                this.hitWall = true;
                bounced = true;
            }

            if (bounced && onBounceCallback && (Math.abs(this.vx) > 2 || Math.abs(this.vy) > 2)) {
                onBounceCallback(this.x, this.y, this.color);
            }
        }

        if (this.y > rendererHeight) {
            this.hitFloor = true;
        }

        // Floor Bounce
        if (this.floorBounce && this.y > rendererHeight) {
            this.y = rendererHeight;
            // Use WASM for bounce calc if we wanted, but calling JS -> WASM for simple float math is overkill
            // so we stick to the JS logic calling the WASM helper if available, or direct logic.
            // Using the exposed method for prompt compliance:
            // Check impact speed for dust
            if (onBounceCallback && Math.abs(this.vy) > 3) {
                 onBounceCallback(this.x, this.y, this.color);
            }

            this.vy = -this.vy * 0.6;

            // Randomize X slightly on bounce
            this.vx += (juiceRandom() - 0.5) * 2;

            // Spin faster on bounce
            this.velAngleX += (juiceRandom() - 0.5) * 0.5;
        }

        // Update rotation
        this.rotation += this.rotationSpeed * timeScale;
        this.angleX += this.velAngleX * timeScale;
        this.angleY += this.velAngleY * timeScale;

        // Decay: clamp timeScale so slow-mo doesn't make particles immortal
        const lifeDecayScale = Math.max(timeScale, minDecayScale);
        this.life -= 0.015 * lifeDecayScale;
        this._cacheDrawState(rendererWidth, rendererHeight);
    }

    /**
     * JUICE: Fast integrator for aura/ember — no wall bounce callbacks.
     * @param {number} rendererWidth
     * @param {number} rendererHeight
     * @param {number} [timeScale]
     */
    updateAmbient(rendererWidth, rendererHeight, timeScale = 1.0) {
        this.x += this.vx * timeScale;
        this.y += this.vy * timeScale;
        this.vy += this.gravity * timeScale;
        const adjFriction = 1 - (1 - this.friction) * timeScale;
        this.vx *= adjFriction;
        this.vy *= adjFriction;
        this.rotation += this.rotationSpeed * timeScale;
        this.angleX += this.velAngleX * timeScale;
        this.angleY += this.velAngleY * timeScale;
        const lifeDecayScale = Math.max(timeScale, 0.25);
        this.life -= 0.015 * lifeDecayScale;
        this._cacheDrawState(rendererWidth, rendererHeight);
    }

    /**
     * @param {number} rendererWidth
     * @param {number} rendererHeight
     */
    _cacheDrawState(rendererWidth, rendererHeight) {
        this._drawAlpha = this.life / this.maxLife;
        this._screenSize = this.size * this._drawAlpha;
        const s = this._screenSize;
        this._onScreen = this.x + s >= 0 && this.x - s <= rendererWidth
            && this.y + s >= 0 && this.y - s <= rendererHeight;
    }
}
