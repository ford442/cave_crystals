// @ts-check

import { SoundManager } from '../Audio.js';
import { getLevelIndexForBoss } from '../LevelDefinitions.js';
import * as gameplayRng from '../GameplayRng.js';

/**
 * Boss encounters and lane-hazard events: starts them, and turns what BossController and
 * HazardController report into rewards and feedback.
 */
export class EncounterSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
    }

    /**
     * Juice for hazard warnings/triggers returned by HazardController.update().
     * @param {import('../HazardController.js').HazardEvent} event
     */
    onHazardEvent(event) {
        const game = this.game;
        const laneW = game.renderer.laneWidth;
        const color = event.kind === 'tremor' ? '#FF8844' : '#FF77E1';
        const m = game.state.motionScale;
        if (event.type === 'warning') {
            SoundManager.hazardWarning();
            return;
        }
        for (const lane of event.lanes) {
            const x = lane * laneW + laneW / 2;
            const y = game.renderer.height / 2;
            game.createShockwave(x, y, color);
            game.createParticles(x, y, color, 14);
        }
        const label = event.kind === 'tremor' ? 'TREMOR!' : 'SHIFT!';
        const firstX = event.lanes.length ? event.lanes[0] * laneW + laneW / 2 : game.renderer.width / 2;
        game.createFloatingText(firstX, game.renderer.height * 0.3, label, color, 1.6);
        if (event.kind === 'tremor') {
            game.state.shake = Math.max(game.state.shake, 18 * m);
            SoundManager.bossSting();
        } else {
            SoundManager.powerUpActivate();
        }
        game.updateLaneMap();
    }

    /**
     * Start a boss encounter when the active level declares a bossId.
     * @param {string} [forceBossId]
     */
    maybeStartBoss(forceBossId) {
        const game = this.game;
        game.boss.reset();
        game.state.boss = null;
        const cfg = game.progression.getActiveConfig();
        const bossId = forceBossId
            || /** @type {import('../types.js').LevelDefinition} */ (cfg).bossId;
        if (!bossId || game.progression.isEndless()) return;

        const seed = (gameplayRng.next() * 0xffffffff) >>> 0;
        const lanes = game.progression.getSpawnConfig().lanes;
        if (!game.boss.start(bossId, { seed, lanes })) return;

        game.boss.applyFormationToCrystals(
            game.state.crystals,
            game.progression.getSpawnConfig().colorCount
        );
        game.state.boss = game.boss.getHudState();
        SoundManager.bossSting();
        const name = game.boss.definition?.name || 'BOSS';
        game.createFloatingText(
            game.renderer.width / 2,
            game.renderer.height * 0.28,
            name.toUpperCase(),
            game.boss.definition?.colors?.primary || '#FF4466',
            2.6
        );
        game.createShockwave(
            game.renderer.width / 2,
            game.renderer.height / 2,
            game.boss.definition?.colors?.telegraph || '#FF8800'
        );
    }

    /**
     * Test/debug hook: force-start a boss mid-session (used by verify_boss_encounter.py).
     * @param {string} [bossId]
     */
    forceStartBoss(bossId = 'convergence') {
        const game = this.game;
        if (!game.state.active) {
            game.startGame();
        }
        // Jump campaign to the boss level when possible
        const defLevel = /** @type {import('../types.js').LevelDefinition | undefined} */ (
            game.progression.getActiveConfig()
        );
        const bossLevelIndex = getLevelIndexForBoss(bossId);
        if (!game.progression.isEndless() && defLevel && defLevel.bossId !== bossId && bossLevelIndex >= 0) {
            game.progression.levelIndex = bossLevelIndex;
            game.beginCurrentLevel();
            if (game.boss.isBusy()) return true;
        }
        this.maybeStartBoss(bossId);
        return game.boss.isBusy();
    }

    handleBossDefeat() {
        const game = this.game;
        const def = game.boss.definition;
        const rewards = def?.rewards || {};
        const color = def?.colors?.secondary || '#FFD700';

        SoundManager.bossDefeat();
        game.save.recordBossDefeat();
        game.systems.achievements.onBossDefeat(def?.id);
        game.state.score += rewards.scoreBonus || 0;
        for (const [typeId, count] of Object.entries(rewards.powerUps || {})) {
            for (let i = 0; i < count; i++) game.grantPowerUp(typeId);
        }

        game.state.shake = Math.max(game.state.shake, 35 * game.state.motionScale);
        game.state.impactFlash = 0.9 * game.state.motionScale;
        game.state.impactFlashColor = color;
        game.state.targetTimeScale = 0.08;
        game.state.slowMoTimer = 1600;
        game.createShockwave(game.renderer.width / 2, game.renderer.height / 2, color);
        game.createShockwave(game.renderer.width / 2, game.renderer.height / 2, def?.colors?.primary || '#FF4466');
        game.createFloatingText(
            game.renderer.width / 2,
            game.renderer.height / 2,
            'BOSS DEFEATED!',
            color,
            3.2
        );

        game.state.boss = null;
        game.boss.reset();
        game.handleLevelComplete();
    }
}
