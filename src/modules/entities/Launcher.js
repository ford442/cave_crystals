// @ts-check
/** @import { CreateTrailCallback } from '../types.js' */

import { springStep } from '../easing.js';
import { juiceRandom } from '../JuiceRng.js';

export class Launcher {
    /**
     * @param {number} laneWidth
     * @param {number} height
     */
    constructor(laneWidth, height) {
        this.laneWidth = laneWidth;
        this.rendererHeight = height;

        // Logical state
        this.targetLane = 3; // Start at middle

        // Visual state
        this.x = (this.targetLane * laneWidth) + (laneWidth / 2);
        this.y = height / 2;
        this.tilt = 0;
        this.recoil = 0;
        this.scaleX = 1.0;
        this.scaleY = 1.0;
        this.speed = 0;

        // Spring-based horizontal movement
        this.velX = 0;

        // Constants
        this.lerpFactor = 0.2;
        this.tiltFactor = 0.5;
        this.recoilRecovery = 0.1;
        this.squashRecovery = 0.1;

        // Juice
        this.age = 0;

        // Secondary motion: wing flutter
        this.wingPhase = 0;

        // Secondary motion: antenna spring
        this.antennaOffset = 0;
        this.antennaVel = 0;

        // Anticipation flag: brief pre-fire squash
        this._anticipating = false;
        this._anticipateTimer = 0;
    }

    /** @param {number} lane */
    setTargetLane(lane) {
        this.targetLane = lane;
    }

    fire() {
        // Anticipation squash (compress briefly before recoil kick)
        this.scaleX = 0.8;
        this.scaleY = 1.25;
        this._anticipating = true;
        this._anticipateTimer = 4; // frames of anticipation before full recoil
    }

    /**
     * @param {CreateTrailCallback | undefined} createTrailCallback
     * @param {number} [timeScale]
     */
    update(createTrailCallback, timeScale = 1.0) {
        this.age += timeScale;

        // Spring-based horizontal movement (allows slight overshoot on lane change)
        const targetX = (this.targetLane * this.laneWidth) + (this.laneWidth / 2);
        const dxToTarget = targetX - this.x;
        const springK = 0.045;
        const springDamp = 0.78;
        this.velX += dxToTarget * springK * timeScale;
        this.velX *= Math.pow(springDamp, timeScale);
        this.x += this.velX * timeScale;
        this.speed = Math.abs(this.velX);

        // Anticipation → recoil sequencing
        if (this._anticipating) {
            this._anticipateTimer -= timeScale;
            if (this._anticipateTimer <= 0) {
                this._anticipating = false;
                this.recoil = 15;   // Kick back
                this.scaleX = 1.3;  // Stretch horizontal
                this.scaleY = 0.7;  // Squash vertical
            }
        }

        // JUICE: Organic Hover Effect — primary bob + secondary higher-frequency wobble
        const primaryBob = Math.sin(this.age * 0.05) * 5.0;
        const secondaryBob = Math.sin(this.age * 0.13 + 0.7) * 1.5;
        this.y = (this.rendererHeight / 2) + primaryBob + secondaryBob;

        // JUICE: Speed Trail
        if (this.speed > 2.0 && createTrailCallback) {
             const offset = (juiceRandom() - 0.5) * 15;
             createTrailCallback(this.x + offset, this.y + 15, 'rgba(0, 255, 255, 0.5)');
        }

        // Calculate tilt based on spring velocity (velX) — bank into the turn
        const targetTilt = this.velX * 0.08;
        const fTilt = 1 - Math.pow(1 - 0.15, timeScale);
        this.tilt += (targetTilt - this.tilt) * fTilt;

        // Recover recoil
        if (this.recoil > 0) {
            this.recoil -= ((this.recoil * 0.2) + 0.1) * timeScale;
            if (this.recoil < 0) this.recoil = 0;
        }

        // Recover squash/stretch (spring back to rest)
        this.scaleX += (1.0 - this.scaleX) * this.squashRecovery * timeScale;
        this.scaleY += (1.0 - this.scaleY) * this.squashRecovery * timeScale;

        // Wing flutter — phase advances faster with speed
        this.wingPhase += (0.08 + this.speed * 0.04) * timeScale;

        // Antenna secondary spring — responds to speed with delay/overshoot
        const antennaTarget = Math.min(this.speed * 2.5, 8.0);
        const antennaResult = springStep(this.antennaOffset, this.antennaVel, antennaTarget, 0.18, 0.80, timeScale);
        this.antennaOffset = antennaResult.pos;
        this.antennaVel = antennaResult.vel;
    }
}
