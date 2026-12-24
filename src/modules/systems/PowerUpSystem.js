// @ts-check

import { GAME_CONFIG } from '../Constants.js';
import { SoundManager } from '../Audio.js';
import { POWER_UPS } from '../PowerUpDefinitions.js';

/**
 * Game-side effects of power-ups: pickup and activation feedback plus the HUD tray. Inventory
 * and timers live in PowerUpManager.
 */
export class PowerUpSystem {
    /** @param {import('../Game.js').Game} game */
    constructor(game) {
        this.game = game;
    }

    /** @param {string} typeId */
    grant(typeId) {
        const game = this.game;
        const def = POWER_UPS[typeId];
        if (!def || !game.powerUps.grant(typeId)) return;

        SoundManager.powerUpPickup();
        const cx = game.renderer.width / 2;
        const cy = game.renderer.height * 0.35;
        game.createFloatingText(cx, cy, def.name.toUpperCase(), def.color, 1.6);
        game.createParticles(cx, cy, def.color, 24);
        game.createShockwave(cx, cy, def.color);
        game.systems.juice.addEnergyRing(cx, cy, def.color, 2);
        game.updatePowerUpHud();
    }

    /**
     * @param {{ fromReplay?: boolean }} [options]
     */
    activateHeld(options = {}) {
        const game = this.game;
        if (!game.state.active) return;
        if (game.replay.player.isActive() && !options.fromReplay) return;
        const lane = game.launcher.targetLane;
        const result = game.powerUps.activateHeld(lane, game.state.crystals);
        if (!result) return;

        const def = POWER_UPS[result.typeId];
        const laneX = (lane * game.renderer.laneWidth) + (game.renderer.laneWidth / 2);
        const laneY = game.renderer.height / 2;

        SoundManager.powerUpActivate();
        for (const hitLane of result.lanes) {
            if (hitLane >= GAME_CONFIG.lanes) continue;
            const x = (hitLane * game.renderer.laneWidth) + (game.renderer.laneWidth / 2);
            game.createShockwave(x, laneY, def.color);
            game.createParticles(x, laneY, def.color, hitLane === lane ? 30 : 16);
        }
        game.systems.juice.addEnergyRing(laneX, laneY, def.color, 3);
        game.createFloatingText(laneX, laneY - 40, def.activateText || def.hudLabel, def.color, 2.0);
        const m = game.state.motionScale;
        game.state.shake = Math.max(game.state.shake, (result.lanes.length > 1 ? 26 : 20) * m);
        game.state.impactFlash = 0.4 * m;
        game.state.impactFlashColor = def.color;
        if (!options.fromReplay) {
            game.replay.recorder.onPowerUp(game);
        }
        game.updatePowerUpHud();
    }

    updateHud() {
        const game = this.game;
        if (!game.ui.powerUpHud) return;
        const slots = game.powerUps.getHudSlots();
        game.ui.powerUpHud.innerHTML = slots.map(slot => {
            const timerHtml = slot.remainingMs != null && slot.durationMs
                ? `<div class="powerup-timer"><div class="powerup-timer-fill" style="width:${Math.round((slot.remainingMs / slot.durationMs) * 100)}%"></div></div>`
                : '';
            const countHtml = slot.count > 1 ? `<span class="powerup-count">x${slot.count}</span>` : '';
            return `<div class="powerup-slot" data-type="${slot.typeId}" style="--powerup-color:${slot.color}">
                <span class="powerup-icon">${slot.icon}</span>
                <span class="powerup-label">${slot.label}</span>
                ${countHtml}
                ${timerHtml}
            </div>`;
        }).join('');

        if (game.ui.powerUpActivateBtn) {
            const showActivate = game.powerUps.hasActivatableHeld();
            game.ui.powerUpActivateBtn.classList.toggle('hidden', !showActivate);
        }
    }
}
