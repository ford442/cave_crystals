// @ts-check

import { GAME_CONFIG } from '../Constants.js';

/**
 * Routes scoring events: records replay milestones, applies boss damage and hands matches to
 * ComboSystem, which owns the points. Also stores the daily personal best.
 */
export class ScoringSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
    }

    /** @type {import('../types.js').SporeScoreCallback} */
    onSporeScore(points, isMatch, x, y, color) {
        const game = this.game;
        if (isMatch) {
            const lane = Math.min(
                Math.max(0, Math.floor(x / Math.max(1, game.renderer.laneWidth))),
                GAME_CONFIG.lanes - 1
            );
            game.replay.recorder.onMilestone(game, {
                kind: 'match',
                lane,
                score: game.state.score,
            });
            if (game.boss.isActive()) {
                const dmg = game.boss.onMatch(lane, true);
                if (dmg > 0) {
                    game.createFloatingText(x, y - 30, 'HIT!', game.boss.definition?.colors?.vulnerable || '#44FFAA', 1.8);
                    game.state.shake = Math.max(game.state.shake, 12 * game.state.motionScale);
                }
            }
        }
        return game.systems.combo.handleSporeScore(points, isMatch, x, y, color);
    }

    /**
     * Daily game over: store today's personal best. Replays never write records.
     */
    finishDailyRun() {
        const game = this.game;
        const challenge = game.progression.challenge;
        if (!challenge || !game.progression.isDaily() || !game._sessionIsLive) return;
        const { record, newBest } = game.save.recordDailyResult(challenge.dailyKey, challenge.definition.id, {
            score: game.state.score,
            cleared: game.progression.challengeCleared,
        });
        game.dailyUi.setLastResult({ record, newBest, score: game.state.score });
    }
}
