// @ts-check
/** @import { DailyRecord } from './types.js' */

import {
    describeChallengeModifiers,
    formatCountdown,
    getDailyChallenge,
    msUntilNextUtcDay,
} from './ChallengeDefinitions.js';

/**
 * DOM for daily challenges: the start-screen panel (today's challenge, personal best,
 * countdown to the next UTC day) and the game-over result line + replay export.
 * Gameplay never reads anything from here.
 */
export class DailyChallengeUi {
    /** @param {import('./Game.js').Game} game */
    constructor(game) {
        this.game = game;
        /** @type {{ record: DailyRecord, newBest: boolean, score: number } | null} */
        this._lastResult = null;
        /** @type {string} */
        this._shownKey = '';
        /** @type {ReturnType<typeof setInterval> | null} */
        this._timer = null;
    }

    /** @param {string} id */
    _el(id) {
        return typeof document !== 'undefined' ? document.getElementById(id) : null;
    }

    bind() {
        if (typeof document === 'undefined') return;
        for (const select of document.querySelectorAll('select[data-setting="gameMode"]')) {
            // Read the select itself: SettingsManager saves the change on a parent listener,
            // which runs after this one.
            select.addEventListener('change', () => {
                this.refresh(/** @type {HTMLSelectElement} */ (select).value);
            });
        }
        this._el('exportReplayBtn')?.addEventListener('click', () => this.exportReplay());
        this.refresh();
        this._timer = setInterval(() => this.tick(), 1000);
    }

    /** @returns {string} */
    _selectedMode() {
        return this.game.settings.get().gameMode;
    }

    /**
     * Rebuild the start-screen panel for the selected mode.
     * @param {string} [mode]
     */
    refresh(mode = this._selectedMode()) {
        const panel = this._el('dailyPanel');
        if (!panel) return;
        const show = mode === 'daily';
        panel.classList.toggle('hidden', !show);
        if (!show) return;

        const dailyKey = this.game.getCurrentDailyKey();
        const challenge = getDailyChallenge(dailyKey);
        const def = challenge.definition;
        this._shownKey = dailyKey;

        this._setText('dailyTitle', `Daily Challenge · ${dailyKey}`);
        this._setText('dailyName', def.name);
        this._setText('dailyDescription', def.description);

        const list = this._el('dailyModifiers');
        if (list) {
            list.replaceChildren(...describeChallengeModifiers(def).map((line) => {
                const li = document.createElement('li');
                li.textContent = line;
                return li;
            }));
        }

        const record = this.game.save.getDailyRecord(dailyKey);
        const best = record && record.challengeId === def.id ? record : null;
        this._setText('dailyBest', best
            ? `Today's best: ${best.bestScore}${best.cleared ? ' ✓' : ''} · ${best.attempts} attempt${best.attempts === 1 ? '' : 's'}`
            : "Today's best: —");
        this._updateCountdown();
    }

    /** Once a second: countdown, and a full refresh when the UTC day rolls over. */
    tick() {
        const panel = this._el('dailyPanel');
        if (!panel || panel.classList.contains('hidden')) return;
        if (this.game.getCurrentDailyKey() !== this._shownKey) {
            this.refresh();
            return;
        }
        this._updateCountdown();
    }

    _updateCountdown() {
        this._setText('dailyCountdown', `Next challenge in ${formatCountdown(msUntilNextUtcDay(Date.now()))}`);
    }

    /** @param {{ record: DailyRecord, newBest: boolean, score: number }} result */
    setLastResult(result) {
        this._lastResult = result;
    }

    /** Called with the game-over screen; hides the daily lines for other modes. */
    showGameOver() {
        const row = this._el('dailyResult');
        const exportBtn = this._el('exportReplayBtn');
        const progression = this.game.progression;
        const daily = progression.isDaily() && progression.challenge !== null;
        row?.classList.toggle('hidden', !daily);
        exportBtn?.classList.toggle('hidden', !(daily && this.game.replay.recorder.isRecording()));
        if (!daily || !progression.challenge) {
            this._lastResult = null;
            return;
        }

        const title = this._el('gameOverTitle');
        if (title) title.textContent = progression.challengeCleared ? 'DAILY CLEARED!' : 'DAILY OVER';
        const finalScore = this._el('finalScore');
        if (finalScore) finalScore.textContent = String(this.game.state.score);

        const record = this._lastResult?.record
            ?? this.game.save.getDailyRecord(progression.challenge.dailyKey);
        const best = record ? record.bestScore : this.game.state.score;
        this._setText('dailyBestVal', `${best}${this._lastResult?.newBest ? ' (new best!)' : ''}`);
        this.refresh();
    }

    /** Download the finished daily run as a `.ccreplay` anyone can play back. */
    exportReplay() {
        const challenge = this.game.progression.challenge;
        const recorder = this.game.replay.recorder;
        if (!challenge || !recorder.isRecording()) return;
        recorder.download(`cave-crystals-daily-${challenge.dailyKey}.ccreplay`, {
            finalScore: this.game.state.score,
            tolerance: 0,
        });
    }

    /**
     * @param {string} id
     * @param {string} text
     */
    _setText(id, text) {
        const el = this._el(id);
        if (el && el.textContent !== text) el.textContent = text;
    }
}
