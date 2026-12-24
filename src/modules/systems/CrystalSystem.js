// @ts-check
/** @import { BossPhaseDefinition, CrystalHitEvent } from '../types.js' */

import { SoundManager } from '../Audio.js';
import { GAME_CONFIG } from '../Constants.js';
import { CONTENT } from '../content/ContentRegistry.js';
import { applySpawnTable, presentKinds, setCrystalKind, splitCrystal } from '../CrystalKinds.js';
import * as gameplayRng from '../GameplayRng.js';

/**
 * Game side of the special crystal kinds: places them (level start, boss phases), reacts to
 * their hits, and keeps the HUD legend that explains the rules on screen. The rules themselves
 * are pure functions in CrystalKinds.js.
 */
export class CrystalSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
        this.legend = typeof document !== 'undefined' ? document.getElementById('kindLegend') : null;
        /** @type {string} */
        this._legendKey = '';
    }

    /** Apply the active level's spawn table to the crystals that just spawned. */
    spawnSpecials() {
        const game = this.game;
        const config = /** @type {{ spawnTable?: import('../types.js').SpawnTable }} */ (game.progression.getActiveConfig());
        applySpawnTable(game.state.crystals, config.spawnTable, game.progression.getSpawnConfig().colorCount, gameplayRng.next);
    }

    /**
     * A boss phase that declares `crystals` puts that many special crystals on the lanes it is
     * about to leave vulnerable, so the player has to deal with them to do damage.
     * @param {BossPhaseDefinition} phase
     */
    armBossPhase(phase) {
        if (!phase.crystals) return;
        const game = this.game;
        const { kind, count } = phase.crystals;
        const mask = game.boss.vulnerableMask;
        const slots = game.state.crystals.filter(c => ((mask >>> c.lane) & 1) === 1 && c.kind !== kind);
        for (let i = 0; i < count && slots.length > 0; i++) {
            const [crystal] = slots.splice(Math.floor(gameplayRng.next() * slots.length), 1);
            setCrystalKind(crystal, kind, game.progression.getSpawnConfig().colorCount, gameplayRng.next);
            crystal.flash = 1;
            crystal.velScaleY += 0.3;
        }
        game.createFloatingText(
            game.renderer.width / 2,
            game.renderer.height * 0.36,
            `${CONTENT.crystalKinds[kind].name.toUpperCase()}!`,
            game.boss.definition?.colors?.secondary || '#FFD700',
            1.8
        );
    }

    /** @param {CrystalHitEvent} event */
    onHitEvent(event) {
        const game = this.game;
        const { type, crystal, x, y } = event;
        const textY = crystal.type === 'top' ? y + 34 : y - 34;
        switch (type) {
            case 'crack':
                game.createFloatingText(x, textY, 'CRACK!', '#CFD8DC', 1.6);
                game.createDebris(x, y, '#B0BEC5', 6);
                break;
            case 'facet':
                game.createFloatingText(x, textY, '1 OF 2', '#FFFFFF', 1.5);
                break;
            case 'feed':
                game.createFloatingText(x, textY, 'VOID FED!', '#B388FF', 1.6);
                game.createShockwave(x, y, '#6A1B9A');
                break;
            case 'split': {
                game.createFloatingText(x, textY, 'SPLIT!', '#FFD180', 1.8);
                const children = splitCrystal(game.state.crystals, crystal, event.colorIdx, {
                    lanes: GAME_CONFIG.lanes,
                    maxHeight: game.renderer.height * 0.48,
                });
                for (const child of children) {
                    const childX = (child.lane + 0.5) * game.renderer.laneWidth;
                    game.createShockwave(childX, child.type === 'top' ? child.height : game.renderer.height - child.height, '#FFD180');
                }
                game.updateLaneMap();
                SoundManager.powerUpActivate();
                break;
            }
        }
    }

    /**
     * Show one rule line per special kind currently on the board. Cheap enough for every
     * frame: the DOM is only touched when the set of kinds changes.
     */
    updateLegend() {
        if (!this.legend) return;
        const kinds = this.game.state.active ? presentKinds(this.game.state.crystals) : [];
        const key = kinds.join();
        if (key === this._legendKey) return;
        this._legendKey = key;
        this.legend.replaceChildren(...kinds.map(kind => {
            const line = document.createElement('div');
            line.textContent = CONTENT.crystalKinds[kind].hint;
            return line;
        }));
    }
}
