// @ts-check

import { SoundManager } from '../Audio.js';
import { Crystal, DustParticle, Spore } from '../Entities.js';
import * as gameplayRng from '../GameplayRng.js';
import { juiceRandom } from '../JuiceRng.js';

/**
 * Puts entities into the world: a level's crystals, the player's spores and ambient dust.
 * Crystal heights and colours are Tier-1 draws; their order is part of the replay contract
 * (docs/DETERMINISM.md).
 */
export class SpawnSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
    }

    /** Scatter atmospheric dust over the canvas (visual only). */
    spawnDust() {
        const game = this.game;
        const dustCount = game.renderer.getQualityProfile(game.state.renderQuality).maxDust;
        for (let i = 0; i < dustCount; i++) {
            const x = juiceRandom() * game.renderer.width;
            const y = juiceRandom() * game.renderer.height;
            game.state.dustParticles.push(new DustParticle(x, y));
        }
    }

    initCrystals() {
        const game = this.game;
        const spawn = game.progression.getSpawnConfig();
        for (let i = 0; i < spawn.lanes; i++) {
            const delay = i * 100;
            const height = spawn.heightMin + gameplayRng.nextRange(0, spawn.heightMax - spawn.heightMin);
            const colorIdx = gameplayRng.nextInt(spawn.colorCount);
            game.state.crystals.push(new Crystal(i, 'top', height, colorIdx, delay));
            game.state.crystals.push(new Crystal(i, 'bottom', height, colorIdx, delay));
        }
        game.updateLaneMap();
    }

    updateLaneMap() {
        const game = this.game;
        game.state.laneMap.clear();
        game.state.crystals.forEach(c => {
            let pair = game.state.laneMap.get(c.lane);
            if (!pair) {
                pair = { top: null, bottom: null };
                game.state.laneMap.set(c.lane, pair);
            }
            pair[c.type] = c;
        });
    }

    /**
     * @param {{ fromReplay?: boolean }} [options]
     */
    shootSpore(options = {}) {
        const game = this.game;
        if (!game.state.active || game.state.paused) return;
        if (game.replay.player.isActive() && !options.fromReplay) return;

        const fireMul = game.boss.getFireRateMultiplier();
        if (fireMul < 1 && !options.fromReplay) {
            const now = game.state.gameClockMs || 0;
            const minInterval = 220 / fireMul;
            if (now - game._lastShotAt < minInterval) return;
            game._lastShotAt = now;
        }

        game.save.recordShot();
        SoundManager.shoot();
        game.launcher.fire();

        const colorIdx = game.state.nextSporeColorIdx;
        const modifiers = game.powerUps.consumeShotModifiers();
        const m = game.state.motionScale;

        const lane = game.launcher.targetLane;
        const x = game.launcher.x;
        const y = game.launcher.y;

        game.state.kickY = 15 * m;
        game.state.shake = Math.max(game.state.shake, 5 * m);

        // Visual fluff: Muzzle flash particles
        const flashColor = modifiers.rainbow ? '#ffffff' : '#fff';
        game.createParticles(x, y, flashColor, modifiers.rainbow ? 18 : 10);

        game.state.spores.push(new Spore(x, y, lane, colorIdx, modifiers));
        if (modifiers.rainbow) {
            SoundManager.powerUpActivate();
            game.createFloatingText(x, y - 20, 'RAINBOW!', '#ffffff', 1.4);
        }

        if (!options.fromReplay) {
            game.replay.recorder.onFire(game);
        }

        game.state.nextSporeColorIdx = game.progression.pickRandomColorIndex();
        game.updateUI();
    }
}
