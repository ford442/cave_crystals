// @ts-check

import { GAME_CONFIG } from '../Constants.js';
import { SoundManager } from '../Audio.js';
import { DEFAULT_PALETTE } from '../ColorPalettes.js';
import { ARCS, getArcForLevelId } from '../LevelDefinitions.js';
import * as gameplayRng from '../GameplayRng.js';
import { juiceRandom } from '../JuiceRng.js';

/**
 * Level lifecycle: configures the active level, celebrates its completion and moves on to the
 * next one or the campaign-complete screen. Objective progress itself lives in
 * ProgressionManager.
 */
export class LevelSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
    }

    beginCurrentLevel() {
        const game = this.game;
        game.progression.beginLevel(game.state.score);
        game.applyLevelConfig();
        game.systems.collision.setGameplayContext(
            game.progression.getSpawnConfig().colorCount,
            gameplayRng.next
        );
        game.state.nextSporeColorIdx = game.progression.pickRandomColorIndex();
        game.state.crystals = [];
        game.state.spores = [];
        game.updateLaneMap();
        game.updateUI();
        game.updatePowerUpHud();
        game.initCrystals();
        game.systems.crystals.spawnSpecials();
        this.applyLevelContent();
        game.systems.encounters.maybeStartBoss();
    }

    applyLevelConfig() {
        const game = this.game;
        const spawn = game.progression.getSpawnConfig();
        GAME_CONFIG.lanes = spawn.lanes;
        game.resize();
        game.state.level = game.progression.isEndless()
            ? 1
            : /** @type {import('../types.js').LevelDefinition} */ (game.progression.getActiveConfig()).id;
    }

    /**
     * Configure the data-driven parts of the active level: lane hazards, the power-up drop
     * pool, and the arc banner when a new arc begins.
     */
    applyLevelContent() {
        const game = this.game;
        const spawn = game.progression.getSpawnConfig();
        if (game.progression.isEndless()) {
            game.hazards.reset();
            game.powerUps.setPool(null);
            game.state.hazards = null;
            return;
        }
        const level = /** @type {import('../types.js').LevelDefinition} */ (game.progression.getActiveConfig());
        game.hazards.configure(level.hazards, { lanes: spawn.lanes, colorCount: spawn.colorCount });
        game.powerUps.setPool(level.powerUpPool);
        game.state.hazards = game.hazards.getRenderState();

        if (game.progression.isDaily() || game.progression.isCustom()) return;

        // Arc banner on the first level of every arc after the first.
        const arc = getArcForLevelId(level.id);
        if (arc && arc !== ARCS[0] && arc.levels[0]?.id === level.id) {
            const color = arc.color || '#FFD700';
            const title = arc.subtitle ? `${arc.subtitle}: ${arc.name}` : arc.name;
            game.createFloatingText(game.renderer.width / 2, game.renderer.height * 0.4, title.toUpperCase(), color, 2.4);
            game.createShockwave(game.renderer.width / 2, game.renderer.height / 2, color);
        }
    }

    triggerLevelUp() {
        const game = this.game;
        SoundManager.levelUp();
        const m = game.state.motionScale;

        if (m >= 1) {
            game.state.targetTimeScale = 0.05;
            game.state.slowMoTimer = 2000;
        }

        game.state.shake = 30 * m;
        game.state.impactFlash = 0.8 * m;
        game.state.impactFlashColor = '#FFD700';

        const label = game.progression.isEndless() ? 'LEVEL UP!' : 'LEVEL COMPLETE!';
        game.createFloatingText(game.renderer.width / 2, game.renderer.height / 2, label, '#FFD700', 3.0);

        // Shockwave
        game.createShockwave(game.renderer.width / 2, game.renderer.height / 2, '#FFD700');

        // Particles (Confetti)
        for (let i = 0; i < 50; i++) {
            const x = game.renderer.width / 2;
            const y = game.renderer.height / 2;
            const colorCount = game.progression.getSpawnConfig().colorCount;
            const palette = game.state.colorPalette || DEFAULT_PALETTE;
            const color = palette[Math.floor(juiceRandom() * colorCount)].hex;
            game.state.particles.push(game.particlePool.acquire(x, y, color));
        }

        // Juice: All crystals jump
        game.state.crystals.forEach(c => {
             c.velScaleY += 0.5;
        });
    }

    handleLevelComplete() {
        const game = this.game;
        if (game.progression.transitioning) return;
        game.systems.achievements.onLevelComplete({
            endless: game.progression.isEndless(),
            mismatches: game.progression.levelMismatches,
        });
        game.progression.startTransition(2500);
        game.triggerLevelUp();

        const sessionId = game.sessionId;
        setTimeout(() => {
            // The run was restarted or abandoned while the celebration played.
            if (sessionId !== game.sessionId) return;
            if (game.progression.hasNextLevel()) {
                game.progression.advanceLevel();
                game.progression.transitioning = false;
                game.beginCurrentLevel();
                return;
            }

            game.progression.campaignComplete = true;
            game.progression.transitioning = false;
            game.state.active = false;
            SoundManager.stopSession();
            game.save.recordGameEnd({
                score: game.state.score,
                combo: game._sessionBestCombo || 0,
                playTimeMs: game.state.gameClockMs,
            });
            game.showGameOverStats();
            if (game.ui.gameOverTitle) {
                game.ui.gameOverTitle.textContent = game.progression.isCustom() ? 'LEVEL CLEARED!' : 'CAMPAIGN COMPLETE!';
            }
            game.ui.finalScore.innerText = String(game.state.score);
            game.ui.gameOver.classList.remove('hidden');
        }, 2500);
    }

    /**
     * The daily target was reached. The run keeps going so the score can climb; this only
     * celebrates and marks the run as cleared.
     */
    handleChallengeCleared() {
        const game = this.game;
        const challenge = game.progression.challenge;
        if (!challenge || game.progression.challengeCleared) return;
        game.progression.challengeCleared = true;
        game.replay.recorder.onMilestone(game, { kind: 'dailyCleared', score: game.state.score });

        SoundManager.levelUp();
        const m = game.state.motionScale;
        const cx = game.renderer.width / 2;
        const cy = game.renderer.height / 2;
        game.state.shake = Math.max(game.state.shake, 20 * m);
        game.state.impactFlash = 0.6 * m;
        game.state.impactFlashColor = '#FFD700';
        game.createFloatingText(cx, cy, 'DAILY CLEARED!', '#FFD700', 3.0);
        game.createShockwave(cx, cy, '#FFD700');
        game.updateUI();
    }
}
