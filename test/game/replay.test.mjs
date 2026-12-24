import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    REPLAY_VERSION,
    parseReplayFile,
    isInputEvent,
    snapshotReplayConfig,
} from '../../src/modules/replayFormat.js';
import { ReplayRecorder } from '../../src/modules/ReplayRecorder.js';
import { ReplayPlayer } from '../../src/modules/ReplayPlayer.js';
import * as gameplayRng from '../../src/modules/GameplayRng.js';
import { validateCustomLevel } from '../../src/modules/content/customLevel.js';
import { CONTENT } from '../../src/modules/content/ContentRegistry.js';

/** @returns {import('../../src/modules/Game.js').Game} */
function makeMockGame() {
    return /** @type {import('../../src/modules/Game.js').Game} */ ({
        state: {
            active: true,
            paused: false,
            gameClockMs: 0,
            score: 0,
            soulParticles: [],
            spores: [],
            sleepTimer: 0,
        },
        launcher: { targetLane: 0 },
        setTargetLane(lane, options = {}) {
            this.launcher.targetLane = lane;
            if (!options.fromReplay) {
                this.replay.recorder.onAim(this, lane);
            }
        },
        shootSpore(options = {}) {
            if (!options.fromReplay) {
                this.replay.recorder.onFire(this);
            }
        },
        update() {},
        replay: {
            recorder: new ReplayRecorder(),
            player: new ReplayPlayer(),
        },
        startGameFromReplay() {},
    });
}

describe('replayFormat', () => {
    it('parses valid replay files', () => {
        const file = parseReplayFile({
            version: REPLAY_VERSION,
            seed: 42,
            config: { gameMode: 'campaign', graphics: 'high', levelIndex: 0 },
            events: [
                { t: 0, type: 'start' },
                { t: 100, type: 'aim', lane: 2 },
                { t: 100, type: 'fire' },
            ],
        });

        assert.equal(file.seed, 42);
        assert.equal(file.events.length, 3);
        assert.equal(file.events[1].type, 'aim');
        assert.equal(file.events[2].type, 'fire');
    });

    it('rejects unsupported versions', () => {
        assert.throws(
            () => parseReplayFile({ version: 99, seed: 1, config: {}, events: [{ t: 0, type: 'start' }] }),
            /Unsupported replay version/
        );
    });

    it('sorts same-timestamp events with aim before fire', () => {
        const file = parseReplayFile({
            version: REPLAY_VERSION,
            seed: 1,
            config: { gameMode: 'campaign', graphics: 'high', levelIndex: 0 },
            events: [
                { t: 50, type: 'fire' },
                { t: 50, type: 'aim', lane: 1 },
                { t: 0, type: 'start' },
            ],
        });
        assert.equal(file.events[1].type, 'aim');
        assert.equal(file.events[2].type, 'fire');
    });
});

describe('ReplayRecorder', () => {
    it('dedupes aim events for the same lane', () => {
        const game = makeMockGame();
        game.replay.recorder.onStart(7, { gameMode: 'campaign', graphics: 'high', levelIndex: 0 });
        game.state.gameClockMs = 10;
        game.setTargetLane(2);
        game.setTargetLane(2);
        game.setTargetLane(3);
        const exported = game.replay.recorder.export();
        const aims = exported.events.filter((ev) => ev.type === 'aim');
        assert.equal(aims.length, 2);
        assert.deepEqual(aims.map((ev) => ev.lane), [2, 3]);
    });
});

describe('ReplayPlayer', () => {
    it('dispatches aim before fire at the same timestamp', () => {
        const game = makeMockGame();
        const actions = [];
        game.setTargetLane = (lane, options = {}) => {
            game.launcher.targetLane = lane;
            actions.push(`aim:${lane}:${options.fromReplay ? 'replay' : 'live'}`);
        };
        game.shootSpore = (options = {}) => {
            actions.push(`fire:${options.fromReplay ? 'replay' : 'live'}`);
        };

        const player = game.replay.player;
        player.load({
            version: REPLAY_VERSION,
            seed: 1,
            config: { gameMode: 'campaign', graphics: 'high', levelIndex: 0 },
            events: [
                { t: 0, type: 'start' },
                { t: 16, type: 'fire' },
                { t: 16, type: 'aim', lane: 4 },
            ],
        });
        player._active = true;
        player.applyEvents(game, 32);

        assert.deepEqual(actions, ['aim:4:replay', 'fire:replay']);
    });

    it('applies an input stamped t at the start of the first frame past t, like live play', () => {
        // Live: the frame that advances the clock to 16 simulates, then the player fires
        // (stamped 16), then the frame advancing to 32 simulates with the new spore.
        const game = makeMockGame();
        const fired = [];
        game.shootSpore = () => { fired.push(game.state.gameClockMs); };
        game.update = () => {};
        const player = game.replay.player;
        player.load({
            version: REPLAY_VERSION,
            seed: 1,
            config: { gameMode: 'campaign', graphics: 'high', levelIndex: 0 },
            events: [{ t: 0, type: 'start' }, { t: 16, type: 'fire' }],
        });
        player.start(game);
        player.step(game, 16);
        assert.deepEqual(fired, [], 'not before the frame that reached t has simulated');
        assert.equal(player.isComplete(), false);
        player.step(game, 16);
        assert.deepEqual(fired, [32]);
        assert.equal(player.isComplete(), true);
    });
});

describe('GameplayRng', () => {
    it('produces deterministic sequences from a seed', () => {
        gameplayRng.setGameplaySeed(12345);
        const a = gameplayRng.nextInt(10);
        const b = gameplayRng.nextInt(10);
        gameplayRng.setGameplaySeed(12345);
        assert.equal(gameplayRng.nextInt(10), a);
        assert.equal(gameplayRng.nextInt(10), b);
    });
});

describe('isInputEvent', () => {
    it('classifies milestone events as non-input', () => {
        assert.equal(isInputEvent({ t: 1, type: 'fire' }), true);
        assert.equal(isInputEvent({ t: 1, type: 'milestone', kind: 'match' }), false);
    });
});

describe('daily replay config (v2)', () => {
    const events = [{ t: 0, type: 'start' }, { t: 16, type: 'fire' }];

    it('round-trips dailyKey and challengeId', () => {
        const file = parseReplayFile({
            version: 2,
            seed: 7,
            config: { gameMode: 'daily', graphics: 'high', levelIndex: 0, dailyKey: '2026-12-08', challengeId: 'wide_open' },
            events,
        });
        assert.equal(file.version, 2);
        assert.equal(file.config.dailyKey, '2026-12-08');
        assert.equal(file.config.challengeId, 'wide_open');
    });

    it('rejects a daily replay without its day or challenge', () => {
        assert.throws(() => parseReplayFile({
            version: 2, seed: 7, config: { gameMode: 'daily', challengeId: 'wide_open' }, events,
        }), /dailyKey/);
        assert.throws(() => parseReplayFile({
            version: 2, seed: 7, config: { gameMode: 'daily', dailyKey: '2026-12-08' }, events,
        }), /challengeId/);
    });

    it('still loads version 1 files and drops daily fields outside daily mode', () => {
        const v1 = parseReplayFile({ version: 1, seed: 1, config: { gameMode: 'campaign' }, events });
        assert.equal(v1.version, 1);
        assert.equal(v1.config.dailyKey, undefined);
        assert.deepEqual(
            Object.keys(snapshotReplayConfig({ gameMode: 'endless', graphics: 'high', levelIndex: 0, dailyKey: 'x' })),
            ['gameMode', 'graphics', 'levelIndex']
        );
    });

    it('the recorder writes the current version with daily fields', () => {
        const recorder = new ReplayRecorder();
        recorder.onStart(99, { gameMode: 'daily', graphics: 'high', levelIndex: 0, dailyKey: '2026-12-08', challengeId: 'wide_open' });
        const out = recorder.export({ finalScore: 0 });
        assert.equal(out.version, REPLAY_VERSION);
        assert.equal(out.config.challengeId, 'wide_open');
        assert.deepEqual(parseReplayFile(out).config, out.config);
    });
});

describe('replays that embed a level', () => {
    const replayWith = level => ({
        version: REPLAY_VERSION,
        seed: 7,
        config: { gameMode: 'campaign', graphics: 'high', levelIndex: 0, level },
        events: [{ t: 0, type: 'start' }],
    });
    const newLevel = () => ({
        ...structuredClone(CONTENT.levels[10]),
        id: CONTENT.levels.length + 1,
        name: 'Draft',
    });

    it('round-trips the level through the recorder', () => {
        const recorder = new ReplayRecorder();
        recorder.onStart(7, replayWith(newLevel()).config);
        const file = parseReplayFile(JSON.stringify(recorder.export()));
        assert.deepEqual(file.config.level, newLevel());
    });

    it('accepts a valid new level or an edited shipped one', () => {
        assert.deepEqual(validateCustomLevel(newLevel()), []);
        assert.deepEqual(validateCustomLevel(structuredClone(CONTENT.levels[4])), []);
        assert.doesNotThrow(() => new ReplayPlayer().load(replayWith(newLevel())));
    });

    it('refuses to load a replay whose level is invalid', () => {
        const bad = { ...newLevel(), lanes: 400 };
        assert.deepEqual(validateCustomLevel(bad), ['level.lanes: must be <= 12, got 400']);
        assert.throws(() => new ReplayPlayer().load(replayWith(bad)), /level\.lanes/);
        assert.deepEqual(validateCustomLevel('nope'), ['level: expected an object']);
        assert.match(validateCustomLevel({ ...newLevel(), id: 40 })[0], /level\.id: expected 17/);
    });
});
