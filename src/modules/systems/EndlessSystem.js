// @ts-check

import { CONTENT } from '../content/ContentRegistry.js';
import { setCrystalKind } from '../CrystalKinds.js';
import { buildEndlessWave } from '../EndlessEscalation.js';
import * as gameplayRng from '../GameplayRng.js';
import { ENDLESS_CONFIG } from '../LevelDefinitions.js';

/**
 * Applies the Endless escalation schedule as waves are reached: growth tempo, hazards and new
 * special crystals. The schedule itself is EndlessEscalation.js.
 */
export class EndlessSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
        /** @type {number} */
        this.seed = 0;
        /** @type {number} Highest wave already applied. */
        this.wave = 1;
        /** @type {string} */
        this._hazardKey = '';
    }

    /** @param {number} seed Run seed. */
    reset(seed) {
        this.seed = seed >>> 0;
        this.wave = 1;
        this._hazardKey = '';
    }

    /**
     * Catch up with `state.level`. Called once per frame after spores resolve, so a wave never
     * changes crystals in the middle of a collision.
     */
    sync() {
        const game = this.game;
        if (!game.progression.isEndless()) return;
        while (this.wave < game.state.level) {
            this.wave += 1;
            this._apply(buildEndlessWave(this.seed, this.wave, ENDLESS_CONFIG.escalation));
        }
    }

    /** @param {import('../EndlessEscalation.js').EndlessWave} wave */
    _apply(wave) {
        const game = this.game;
        const { lanes, colorCount } = game.progression.getSpawnConfig();
        game.progression.endlessTempo = wave.tempo;

        // Reconfiguring restarts hazard timers, so only do it when the set changes.
        const key = JSON.stringify(wave.hazards);
        if (key !== this._hazardKey) {
            this._hazardKey = key;
            game.hazards.configure(wave.hazards, { lanes, colorCount });
            game.state.hazards = game.hazards.getRenderState();
        }

        const maxAlive = ENDLESS_CONFIG.escalation?.mutations.maxAlive ?? 0;
        const slots = game.state.crystals.filter(c => c.kind === 'normal');
        const specials = game.state.crystals.filter(c => c.kind !== 'normal');
        let alive = specials.length;
        for (const kind of wave.mutations) {
            if (slots.length === 0) break;
            const [crystal] = slots.splice(Math.floor(gameplayRng.next() * slots.length), 1);
            // Voids and prisms never wear off, so at the cap an old special makes way;
            // otherwise the first ones would block every later kind.
            if (alive >= maxAlive && specials.length > 0) {
                const [retired] = specials.splice(Math.floor(gameplayRng.next() * specials.length), 1);
                setCrystalKind(retired, 'normal', colorCount, gameplayRng.next);
                retired.flash = 1;
                slots.push(retired);
                alive -= 1;
            }
            alive += 1;
            setCrystalKind(crystal, kind, colorCount, gameplayRng.next);
            crystal.flash = 1;
            crystal.velScaleY += 0.4;
        }

        if (wave.mutations.length > 0) {
            const names = [...new Set(wave.mutations)].map(kind => CONTENT.crystalKinds[kind].name.toUpperCase());
            game.createFloatingText(game.renderer.width / 2, game.renderer.height * 0.38, names.join(' + '), '#4DD0E1', 1.8);
        }
    }
}
