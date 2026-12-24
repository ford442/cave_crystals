// @ts-check
/** @import { EndlessEntry } from './types.js' */

const START_ROWS = 5;

/**
 * DOM for the Endless leaderboard: the start-screen panel and the game-over standing.
 * Gameplay never reads anything from here.
 */
export class EndlessUi {
    /** @param {import('./Game.js').Game} game */
    constructor(game) {
        this.game = game;
        /** @type {{ entry: EndlessEntry, rank: number | null } | null} */
        this._lastResult = null;
    }

    /** @param {string} id */
    _el(id) {
        return typeof document !== 'undefined' ? document.getElementById(id) : null;
    }

    bind() {
        if (typeof document === 'undefined') return;
        for (const select of document.querySelectorAll('select[data-setting="gameMode"]')) {
            select.addEventListener('change', () => {
                this.refresh(/** @type {HTMLSelectElement} */ (select).value);
            });
        }
        this.refresh();
    }

    /**
     * Rebuild the start-screen panel for the selected mode.
     * @param {string} [mode]
     */
    refresh(mode = this.game.settings.get().gameMode) {
        const panel = this._el('endlessPanel');
        if (!panel) return;
        panel.classList.toggle('hidden', mode !== 'endless');
        if (mode === 'endless') this._fill('endlessBoard', START_ROWS, null);
    }

    /** @param {{ entry: EndlessEntry, rank: number | null }} result */
    setLastResult(result) {
        this._lastResult = result;
    }

    /** Called with the game-over screen; hidden for other modes. */
    showGameOver() {
        const panel = this._el('endlessResult');
        const endless = this.game.progression.isEndless() && !this.game.progression.isCustom();
        panel?.classList.toggle('hidden', !endless);
        if (!endless) {
            this._lastResult = null;
            return;
        }
        const rank = this._lastResult?.rank ?? null;
        const title = this._el('endlessResultTitle');
        if (title) {
            title.textContent = rank === null
                ? 'Endless Leaderboard'
                : `Endless Leaderboard · #${rank}${rank === 1 ? ' (new best!)' : ''}`;
        }
        this._fill('endlessResultBoard', START_ROWS, rank);
        this.refresh();
    }

    /**
     * @param {string} id
     * @param {number} rows
     * @param {number | null} highlightRank
     */
    _fill(id, rows, highlightRank) {
        const list = this._el(id);
        if (!list) return;
        const board = this.game.save.getEndlessLeaderboard().slice(0, rows);
        if (board.length === 0) {
            const li = document.createElement('li');
            li.textContent = 'No runs yet';
            list.replaceChildren(li);
            return;
        }
        list.replaceChildren(...board.map((entry, i) => {
            const li = document.createElement('li');
            li.textContent = `${entry.score} · wave ${entry.wave}${entry.date ? ` · ${entry.date}` : ''}`;
            if (i + 1 === highlightRank) li.classList.add('leaderboard-current');
            return li;
        }));
    }
}
