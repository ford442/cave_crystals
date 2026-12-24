// @ts-check

import { QualitySystem } from './QualitySystem.js';
import { JuiceSystem } from './JuiceSystem.js';
import { CollisionSystem } from './CollisionSystem.js';
import { ComboSystem } from './ComboSystem.js';
import { AchievementSystem } from './AchievementSystem.js';
import { SpawnSystem } from './SpawnSystem.js';
import { LevelSystem } from './LevelSystem.js';
import { ScoringSystem } from './ScoringSystem.js';
import { PowerUpSystem } from './PowerUpSystem.js';
import { EncounterSystem } from './EncounterSystem.js';
import { CrystalSystem } from './CrystalSystem.js';
import { EndlessSystem } from './EndlessSystem.js';
import { GameLoop } from './GameLoop.js';

/**
 * @typedef {Object} GameSystems
 * @property {QualitySystem} quality
 * @property {JuiceSystem} juice
 * @property {CollisionSystem} collision
 * @property {ComboSystem} combo
 * @property {AchievementSystem} achievements
 * @property {SpawnSystem} spawn
 * @property {LevelSystem} levels
 * @property {ScoringSystem} scoring
 * @property {PowerUpSystem} powerUps
 * @property {EncounterSystem} encounters
 * @property {CrystalSystem} crystals
 * @property {EndlessSystem} endless
 * @property {GameLoop} loop
 */

/**
 * Wire explicit game subsystems. Called from the Game constructor.
 *
 * @param {import('../Game.js').Game} game
 * @returns {GameSystems}
 */
export function registerSystems(game) {
    const quality = new QualitySystem(game);
    const juice = new JuiceSystem(game, quality);
    const collision = new CollisionSystem();
    const combo = new ComboSystem(game, juice);
    const achievements = new AchievementSystem(game);
    const loop = new GameLoop(game, { quality, juice, collision, combo });
    const crystals = new CrystalSystem(game);
    collision.onCrystalEvent = (event) => crystals.onHitEvent(event);

    game.systems = {
        quality,
        juice,
        collision,
        combo,
        achievements,
        spawn: new SpawnSystem(game),
        levels: new LevelSystem(game),
        scoring: new ScoringSystem(game),
        powerUps: new PowerUpSystem(game),
        encounters: new EncounterSystem(game),
        crystals,
        endless: new EndlessSystem(game),
        loop,
    };
    return game.systems;
}
