// @ts-check
/** @import { GameState, QualityMode } from './types.js' */

import { GAME_CONFIG } from './Constants.js';
import { SoundManager } from './Audio.js';
import { DEFAULT_PALETTE } from './ColorPalettes.js';
import { SettingsManager } from './SettingsManager.js';
import { SaveManager } from './SaveManager.js';
import { InputManager } from './InputManager.js';
import { Launcher, Particle, ParticlePool, TrailParticle } from './Entities.js';
import { Renderer } from './Renderer.js';
import { Background } from './Background.js';
import { wasmManager } from './WasmManager.js';
import { particleWorkerBridge } from './ParticleWorkerBridge.js';
import { registerSystems } from './systems/registerSystems.js';
import { ProgressionManager } from './ProgressionManager.js';
import { PowerUpManager } from './PowerUpManager.js';
import { POWER_UPS, ACTIVATION_MODES } from './PowerUpDefinitions.js';
import { LEVELS } from './LevelDefinitions.js';
import { HazardController } from './HazardController.js';
import { TutorialManager } from './TutorialManager.js';
import { BossController } from './BossController.js';
import * as gameplayRng from './GameplayRng.js';
import { ReplayRecorder } from './ReplayRecorder.js';
import { ReplayPlayer } from './ReplayPlayer.js';
import { parseReplayFile } from './replayFormat.js';
import { getDailyChallenge, getDailyKey } from './ChallengeDefinitions.js';
import { DailyChallengeUi } from './DailyChallengeUi.js';
import { EndlessUi } from './EndlessUi.js';
import { BackendBadge } from './BackendBadge.js';

/** Keys that use a held on-activate power-up (from each definition's `activateKey`). */
const ACTIVATE_KEYS = new Set(
    Object.values(POWER_UPS)
        .filter(def => def.activation === ACTIVATION_MODES.ON_ACTIVATE && def.activateKey)
        .map(def => def.activateKey)
);

/**
 * An element index.html always ships. Failing here names the missing id, instead of a null
 * dereference later in the run.
 * @param {string} id
 * @returns {HTMLElement}
 */
function requireElement(id) {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required element #${id}`);
    return el;
}

/**
 * Core game controller composed from explicit subsystems in ./systems/.
 *
 * @property {ReturnType<typeof registerSystems>} systems
 * @property {number} [_lastScoreScale]
 * @property {() => void} [_boundLoop]
 * @property {import('./types.js').CreateParticlesCallback} [_boundCreateParticles]
 * @property {() => void} [_boundCreateShockwave]
 * @property {import('./types.js').CreateTrailCallback} [_boundCreateTrailParticle]
 * @property {import('./types.js').CreateDebrisCallback} [_boundCreateDebris]
 * @property {import('./types.js').CreateChunkCallback} [_boundCreateCrystalChunk]
 * @property {import('./types.js').ImpactDustCallback} [_boundCreateImpactDust]
 * @property {() => void} [_boundUpdateUI]
 * @property {import('./types.js').SporeScoreCallback} [_boundOnSporeScore]
 * @property {import('./Entities.js').Particle[]} [_ambientBatch]
 * @property {import('./InputManager.js').InputManager} input
 * @property {SettingsManager} settings
 * @property {SaveManager} save
 * @property {number} [_sessionBestCombo]
 * @property {number} sessionId Bumped whenever a run starts or is abandoned, so delayed
 *   callbacks from an older run can tell they're stale.
 */
export class Game {
    constructor() {
        this.background = new Background();
        this.progression = new ProgressionManager();
        this.powerUps = new PowerUpManager();
        this.boss = new BossController();
        this.hazards = new HazardController();
        const initialCanvas = /** @type {HTMLCanvasElement} */ (document.getElementById('gameCanvas'));
        this.renderer = new Renderer(initialCanvas);
        this.launcher = new Launcher(this.renderer.laneWidth, this.renderer.height);

        /** @type {import('./types.js').GameUiElements} */
        this.ui = {
            start: requireElement('startScreen'),
            gameOver: requireElement('gameOverScreen'),
            score: requireElement('scoreVal'),
            finalScore: requireElement('finalScore'),
            level: requireElement('levelVal'),
            preview: requireElement('nextSporePreview'),
            startBtn: requireElement('startBtn'),
            restartBtn: requireElement('restartBtn'),
            fps: document.getElementById('fpsCounter'),
            objectiveLabel: document.getElementById('objectiveLabel'),
            objectiveProgress: document.getElementById('objectiveProgress'),
            objectiveBar: document.getElementById('objectiveBar'),
            levelName: document.getElementById('levelName'),
            gameOverTitle: document.getElementById('gameOverTitle'),
            powerUpHud: document.getElementById('powerUpHud'),
            powerUpActivateBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('powerUpActivateBtn')),
            pause: document.getElementById('pauseScreen'),
            resumeBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById('resumeBtn')),
            highScoreVal: document.getElementById('highScoreVal'),
            bestComboVal: document.getElementById('bestComboVal'),
            accuracyVal: document.getElementById('accuracyVal'),
            totalGamesVal: document.getElementById('totalGamesVal'),
            totalShotsVal: document.getElementById('totalShotsVal'),
            bossesDefeatedVal: document.getElementById('bossesDefeatedVal'),
            timePlayedVal: document.getElementById('timePlayedVal'),
            achievementsUnlockedCount: document.getElementById('achievementsUnlockedCount'),
            achievementsTotalCount: document.getElementById('achievementsTotalCount'),
            achievementsList: document.getElementById('achievementsList'),
        };

        this.save = new SaveManager();
        this.settings = new SettingsManager(this.save);
        this.tutorial = new TutorialManager(this, this.save);
        SoundManager.onPersist((audio) => {
            this.save.updateSettings({ audio });
            this.save.save();
            this.settings.syncAllUI();
        });
        this.input = new InputManager();
        /** @type {number} */
        this._suppressMouseUntil = 0;

        /** @type {import('./types.js').GameState} */
        this.state = {
            active: false,
            paused: false,
            score: 0,
            level: 1,
            lastTime: 0,
            crystals: [],
            spores: [],
            particles: [],
            shockwaves: [],
            floatingTexts: [],
            soulParticles: [],
            dustParticles: [],
            nextSporeColorIdx: 0,
            growthMultiplier: 1,
            shake: 0,
            shakeVel: 0, // Spring velocity for natural shake settle
            displayScore: 0,
            pendingOrbScore: 0,
            impactFlash: 0,
            impactFlashColor: '#fff',
            sleepTimer: 0, // For hit stop / impact freeze
            kickY: 0, // Recoil kick
            shakeOffset: { x: 0, y: 0, angle: 0 },
            combo: 0,
            comboTimer: 0,
            zoom: 1.0,
            zoomVel: 0, // Spring velocity for natural zoom settle
            zoomFocus: { x: 0, y: 0 },
            criticalIntensity: 0,
            heartbeatTimer: 0,
            timeScale: 1.0,
            targetTimeScale: 1.0,
            slowMoTimer: 0,
            qualityMode: 'auto',
            renderQuality: 'high',
            devPerfOverlay: false,
            perfMetrics: {
                fps: 0,
                smoothedFps: 60,
                frameMs: 0,
                smoothedFrameMs: 16.7,
                particleCount: 0,
                particleLimit: 0,
                particleStride: 1,
                envParticleCount: 0,
                shockwaveCount: 0,
                distortionPrecomputeMs: 0,
                distortionGridCells: 0,
                distortionLookupCount: 0,
                instantFps: 60,
                trailCount: 0,
                energyRingCount: 0,
                sporeCount: 0,
                particleDrawMs: 0,
                particleUpdateMs: 0,
                particleIntegratorPath: 'idle',
                particleWorkerMs: 0,
                particleWorkerBacklog: 0,
            },
            adaptiveOverrides: {
                particleStrideBoost: 0,
                effectScale: 1.0,
                resolutionStep: 0
            },
            allowRenderFallback: false,
            visualStyle: 'modern',
            debrisPhysics: 'modern',
            laneMap: new Map(), // key: lane, value: { top: crystal, bottom: crystal }
            energyRings: [],
            envParticles: [],
            motionScale: 1.0,
            reducedMotion: false,
            colorBlindMode: false,
            colorPalette: DEFAULT_PALETTE,
            gameClockMs: 0,
            boss: null,
            hazards: null,
        };

        this.replay = {
            recorder: new ReplayRecorder(),
            player: new ReplayPlayer(),
        };
        /** @type {boolean} True while the session is live play (not replay playback). */
        this._sessionIsLive = false;
        this.dailyUi = new DailyChallengeUi(this);
        this.endlessUi = new EndlessUi(this);
        this.sessionId = 0;
        /** @type {{ level: import('./types.js').LevelDefinition, seed: number } | null} */
        this._playtest = null;
        this.backendBadge = new BackendBadge(document.getElementById('backendBadge'));

        this._sessionBestCombo = 0;
        /** @type {number} */
        this._lastShotAt = 0;

        // Object pools for high-frequency particles (reduces GC pressure)
        this.particlePool = new ParticlePool(
            () => new Particle(0, 0, '#fff'),
            (obj, /** @type {Parameters<Particle['reset']>} */ ...args) => obj.reset(...args),
            400
        );
        this.trailPool = new ParticlePool(
            () => new TrailParticle(0, 0, '#fff'),
            (obj, /** @type {Parameters<TrailParticle['reset']>} */ ...args) => obj.reset(...args),
            300
        );

        this.systems = registerSystems(this);

        // Initialize WASM and particle worker asynchronously
        /**
         * Settles once WASM has loaded or the JS fallback took over. Fixed-step browser tests
         * await it before stepping any frames so the RNG draw order never depends on load timing.
         * @type {Promise<boolean>}
         */
        this.wasmReady = wasmManager.init().then((ok) => {
            console.log('WASM module initialization complete');
            return ok;
        }).catch(err => {
            console.warn('WASM initialization failed, using JavaScript fallback:', err);
            return false;
        });

        particleWorkerBridge.init().then((ok) => {
            if (ok) {
                console.log('Particle worker initialization complete');
            }
        }).catch(() => {
            console.warn('Particle worker unavailable, using main-thread integration');
        });

        // Cache bound callbacks to eliminate per-frame function allocations
        this._boundLoop = this.loop.bind(this);
        this._boundCreateParticles = this.createParticles.bind(this);
        this._boundCreateShockwave = this.createShockwave.bind(this);
        this._boundCreateTrailParticle = this.createTrailParticle.bind(this);
        this._boundCreateDebris = this.createDebris.bind(this);
        this._boundCreateCrystalChunk = this.createCrystalChunk.bind(this);
        this._boundCreateImpactDust = this.createImpactDust.bind(this);
        this._boundUpdateUI = this.updateUI.bind(this);
        this._boundOnSporeScore = this.systems.scoring.onSporeScore.bind(this.systems.scoring);

        this._ambientBatch = new Array(512);
        this._trailUpdateBatch = new Array(512);

        /** @type {number | undefined} */
        this._lastScoreScale = undefined;

        if (typeof window !== 'undefined' && window.__DEV_PERF__) {
            this.state.devPerfOverlay = true;
        }

        this.settings.load();
        SoundManager.init(this.settings.get().audio);
        this.bindEvents();
        this.settings.bindUI({
            startRoot: document.getElementById('startScreen'),
            pauseRoot: document.getElementById('pauseScreen'),
        }, this);
        this.settings.apply(this);
        this.resize();
        requestAnimationFrame(this._boundLoop);
    }

    /**
     * The renderer may swap the underlying element when switching display backends (a
     * canvas's context type is fixed for its lifetime), so this always reflects the live node.
     * @returns {HTMLCanvasElement}
     */
    get canvas() {
        return this.renderer.canvas;
    }

    /**
     * @param {number} value
     * @returns {number}
     */
    _motion(value) {
        return value * (this.state.motionScale ?? 1);
    }

    /**
     * @param {boolean} [force]
     * @returns {boolean}
     */
    toggleDevPerfOverlay(force) {
        this.state.devPerfOverlay = typeof force === 'boolean' ? force : !this.state.devPerfOverlay;
        this.systems.quality.updateFpsHud();
        return this.state.devPerfOverlay;
    }

    bindEvents() {
        this.ui.startBtn.addEventListener('click', () => this.startGame());
        this.ui.restartBtn.addEventListener('click', () => this.resetGame());
        if (this.ui.resumeBtn) {
            this.ui.resumeBtn.addEventListener('click', () => this.resumeGame());
        }
        window.addEventListener('resize', () => this.resize());
        window.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        window.addEventListener('mousedown', (e) => this.handleInput(e));
        // Bound to the stable container (not the canvas itself): the renderer may replace the
        // canvas element when switching display backends, which would silently drop a listener
        // attached directly to it.
        requireElement('gameContainer').addEventListener(
            'touchstart', (e) => this.handleTouch(e), { passive: false }
        );
        window.addEventListener('keydown', (e) => {
            if (this.state.active && !this.state.paused) {
                const gameKeys = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Enter'];
                if (gameKeys.includes(e.code)) {
                    e.preventDefault();
                }
            }
            if (e.code === 'Escape' && !e.repeat) {
                this.togglePause();
            }
            if (e.code === 'KeyP' && !e.repeat) {
                this.toggleDevPerfOverlay();
            }
            if (ACTIVATE_KEYS.has(e.code) && !e.repeat && this.state.active) {
                this.activateHeldPowerUp();
            }
            const devMode = import.meta.env?.DEV || new URLSearchParams(window.location.search).has('dev');
            if (devMode && e.code === 'KeyR' && e.ctrlKey && e.shiftKey && !e.repeat) {
                e.preventDefault();
                if (this.replay.recorder.isRecording()) {
                    this.replay.recorder.download('session.ccreplay', {
                        finalScore: this.state.score,
                        tolerance: 0,
                    });
                }
            }
        });
        if (this.ui.powerUpActivateBtn) {
            this.ui.powerUpActivateBtn.addEventListener('click', () => this.activateHeldPowerUp());
        }
        this.dailyUi.bind();
        this.endlessUi.bind();
    }

    resize() {
        this.renderer.resize(window.innerWidth, window.innerHeight);
        this.launcher.laneWidth = this.renderer.laneWidth;
        this.launcher.rendererHeight = this.renderer.height;
        this.launcher.y = this.renderer.height / 2;
        this.tutorial.onResize();
    }

    startGame() {
        this._playtest = null;
        if (typeof window !== 'undefined' && window.__pendingReplay__) {
            const replay = parseReplayFile(window.__pendingReplay__);
            window.__pendingReplay__ = undefined;
            this.replay.player.load(replay);
            this.replay.player.start(this);
            return;
        }
        const config = this._buildReplayConfigFromSettings();
        this._beginSession(config, this._createRunSeed(config), {
            skipTutorial: false,
            record: true,
        });
    }

    /**
     * @param {import('./replayFormat.js').ReplayConfig} config
     * @param {number} seed
     */
    startGameFromReplay(config, seed) {
        this._beginSession(config, seed, {
            skipTutorial: true,
            record: false,
        });
    }

    /**
     * Play one level that isn't part of the campaign (the level editor's Play-test). The run
     * is recorded so it can be exported as a replay, and nothing it does reaches the save.
     * The caller validates the level first (content/customLevel.js).
     * @param {import('./types.js').LevelDefinition} level
     * @param {number} seed
     */
    startPlaytest(level, seed) {
        this._playtest = { level: structuredClone(level), seed: seed >>> 0 };
        this.replay.player.stop();
        this._beginSession({
            gameMode: 'campaign',
            graphics: this.settings.get().graphics,
            levelIndex: 0,
            level: this._playtest.level,
        }, this._playtest.seed, { skipTutorial: true, record: true });
    }

    /** Abandon the playtest, if one is loaded, and return to the start screen. */
    endPlaytest() {
        if (!this.progression.isCustom()) return;
        this._playtest = null;
        this.sessionId += 1;
        this.state.active = false;
        this.state.paused = false;
        SoundManager.stopSession();
        this.replay.player.stop();
        this.progression.setCustomLevel(null);
        this.save.endSandbox();
        this.boss.reset();
        this.hazards.reset();
        this.state.boss = null;
        this.state.hazards = null;
        this.state.crystals = [];
        this.state.spores = [];
        this.updateLaneMap();
        this.ui.gameOver.classList.add('hidden');
        this.ui.pause?.classList.add('hidden');
        this.ui.start.classList.remove('hidden');
    }

    /** @returns {import('./replayFormat.js').ReplayConfig} */
    _buildReplayConfigFromSettings() {
        const settings = this.settings.get();
        /** @type {import('./replayFormat.js').ReplayConfig} */
        const config = {
            gameMode: /** @type {import('./types.js').GameMode} */ (settings.gameMode),
            graphics: settings.graphics,
            levelIndex: this.progression.levelIndex,
        };
        if (config.gameMode === 'daily') {
            const challenge = getDailyChallenge(this.getCurrentDailyKey());
            config.levelIndex = 0;
            config.dailyKey = challenge.dailyKey;
            config.challengeId = challenge.definition.id;
        }
        return config;
    }

    /**
     * Today's daily key (UTC), or the `window.__DAILY_KEY__` test override.
     * @returns {string}
     */
    getCurrentDailyKey() {
        const override = typeof window !== 'undefined' ? window.__DAILY_KEY__ : undefined;
        return override || getDailyKey(new Date());
    }

    /**
     * Daily runs use the day's seed so every player gets the same crystals and spores;
     * other modes roll a fresh one.
     * @param {import('./replayFormat.js').ReplayConfig} config
     * @returns {number}
     */
    _createRunSeed(config) {
        if (config.gameMode === 'daily' && config.dailyKey) {
            return getDailyChallenge(config.dailyKey, { challengeId: config.challengeId }).seed;
        }
        return gameplayRng.rollRunSeed();
    }

    /**
     * @param {import('./replayFormat.js').ReplayConfig} config
     * @param {number} seed
     * @param {{ skipTutorial: boolean, record: boolean }} options
     */
    _beginSession(config, seed, options) {
        this.sessionId += 1;
        const customLevel = config.level ?? null;
        if (customLevel) {
            // A custom level is a one-off: no records, and it isn't the player's mode choice.
            this.save.beginSandbox();
        } else {
            this.save.endSandbox();
            this.save.updateSettings({
                gameMode: config.gameMode,
                graphics: config.graphics,
            });
        }
        SoundManager.applySettings(this.settings.get().audio);
        SoundManager.startSession();
        this.systems.quality.setQualityMode(config.graphics);

        gameplayRng.setGameplaySeed(seed);
        wasmManager.setGameplaySeed(seed);
        this.progression.setRng(gameplayRng.next);
        this.powerUps.setRng(gameplayRng.next);
        this.hazards.setRng(gameplayRng.next);
        this.systems.collision.setGameplayContext(
            this.progression.getSpawnConfig().colorCount,
            gameplayRng.next
        );

        // Daily runs ignore the campaign level, but must not lose the player's place in it.
        const campaignLevelIndex = this.progression.levelIndex;

        this.save.recordGameStart();
        this._sessionBestCombo = 0;
        this.systems.achievements.resetSession();
        this.progression.reset();
        this.progression.setMode(config.gameMode);
        const challenge = config.gameMode === 'daily' && config.dailyKey
            ? getDailyChallenge(config.dailyKey, { challengeId: config.challengeId })
            : null;
        this.progression.setChallenge(challenge);
        this.progression.setCustomLevel(customLevel);
        this._sessionIsLive = options.record;
        if (challenge && options.record) {
            this.save.recordDailyStart(challenge.dailyKey, challenge.definition.id);
        }
        if (challenge || customLevel) {
            this.progression.levelIndex = campaignLevelIndex;
        } else if (config.levelIndex > 0) {
            this.progression.levelIndex = Math.min(config.levelIndex, LEVELS.length - 1);
        }
        this.powerUps.reset();
        this.boss.reset();
        this.hazards.reset();
        this.state.boss = null;
        this.state.hazards = null;
        this._lastShotAt = 0;

        this.state.active = true;
        this.state.paused = false;
        this.state.gameClockMs = 0;
        this.state.score = 0;
        this.state.pendingOrbScore = 0;
        this.state.level = 1;
        this.state.growthMultiplier = 1;
        this.state.combo = 0;
        this.state.comboTimer = 0;
        this.state.zoom = 1.0;
        this.state.zoomFocus = { x: this.renderer.width / 2, y: this.renderer.height / 2 };
        this.state.criticalIntensity = 0;
        this.state.heartbeatTimer = 0;
        this.state.timeScale = 1.0;
        this.state.targetTimeScale = 1.0;
        this.state.slowMoTimer = 0;
        this.state.crystals = [];
        this.state.spores = [];
        this.state.particles = [];
        this.state.shockwaves = [];
        this.state.floatingTexts = [];
        this.state.soulParticles = [];
        this.state.dustParticles = [];
        this.state.energyRings = [];
        this.state.envParticles = [];
        this.state.impactFlash = 0;

        this.systems.spawn.spawnDust();
        this.systems.endless.reset(seed);

        this.settings.apply(this);

        this.ui.start.classList.add('hidden');
        this.ui.gameOver.classList.add('hidden');
        if (this.ui.pause) {
            this.ui.pause.classList.add('hidden');
        }
        SoundManager.setMusicDuck(1);
        if (this.ui.gameOverTitle) {
            this.ui.gameOverTitle.textContent = 'GAME OVER';
        }

        this.beginCurrentLevel();

        if (customLevel) {
            // The launcher's hover and lane carry over between runs and affect when a spore
            // hits, so a level that may be exported as a fixture starts from a fresh one.
            this.launcher = new Launcher(this.renderer.laneWidth, this.renderer.height);
            const lane = Math.min(this.launcher.targetLane, customLevel.lanes - 1);
            this.launcher.targetLane = lane;
            this.launcher.x = (lane + 0.5) * this.renderer.laneWidth;
        }

        if (options.record) {
            this.replay.recorder.onStart(seed, config);
        } else {
            this.replay.recorder.stop();
        }

        if (!options.skipTutorial && this.tutorial.shouldRun()) {
            this.tutorial.start();
        }
    }

    beginCurrentLevel() {
        return this.systems.levels.beginCurrentLevel();
    }

    /**
     * @param {import('./HazardController.js').HazardEvent} event
     */
    onHazardEvent(event) {
        return this.systems.encounters.onHazardEvent(event);
    }

    /**
     * @param {string} [bossId]
     */
    forceStartBoss(bossId) {
        return this.systems.encounters.forceStartBoss(bossId);
    }

    handleBossDefeat() {
        return this.systems.encounters.handleBossDefeat();
    }

    applyLevelConfig() {
        return this.systems.levels.applyLevelConfig();
    }

    initCrystals() {
        return this.systems.spawn.initCrystals();
    }

    resetGame() {
        if (this._playtest) {
            this.startPlaytest(this._playtest.level, this._playtest.seed);
            return;
        }
        this.startGame();
    }

    togglePause() {
        if (!this.state.active) return;
        if (this.ui.gameOver && !this.ui.gameOver.classList.contains('hidden')) return;

        this.state.paused = !this.state.paused;
        if (this.state.paused) {
            if (this.ui.pause) this.ui.pause.classList.remove('hidden');
            SoundManager.setMusicDuck(0.7);
        } else {
            this.resumeGame();
        }
    }

    resumeGame() {
        if (!this.state.active) return;
        this.state.paused = false;
        if (this.ui.pause) this.ui.pause.classList.add('hidden');
        SoundManager.setMusicDuck(1);
    }

    updateLaneMap() {
        return this.systems.spawn.updateLaneMap();
    }

    /**
     * @param {number} lane
     * @param {{ fromReplay?: boolean }} [options]
     */
    setTargetLane(lane, options = {}) {
        if (this.replay.player.isActive() && !options.fromReplay) return;
        const clamped = Math.min(Math.max(0, lane), GAME_CONFIG.lanes - 1);
        if (clamped === this.launcher.targetLane) return;
        this.launcher.setTargetLane(clamped);
        if (!options.fromReplay) {
            this.replay.recorder.onAim(this, clamped);
        }
    }

    /** @param {MouseEvent} e */
    handleMouseMove(e) {
        if (!this.state.active || this.replay.player.isActive()) return;
        const lane = Math.floor(e.clientX / this.renderer.laneWidth);
        this.setTargetLane(lane);
    }

    /** @param {MouseEvent} e */
    handleInput(e) {
        if (!this.state.active || this.replay.player.isActive()) return;
        if (performance.now() < this._suppressMouseUntil) {
            e.preventDefault();
            return;
        }
        this.shootSpore();
    }

    /** @param {TouchEvent} e */
    handleTouch(e) {
        if (!this.state.active || this.replay.player.isActive()) return;
        const touch = e.changedTouches[0] || e.touches[0];
        if (!touch) return;

        e.preventDefault();
        this._suppressMouseUntil = performance.now() + 500;

        const touchX = touch.clientX;
        const lane = Math.floor(touchX / this.renderer.laneWidth);
        this.setTargetLane(lane);
        this.shootSpore();
    }

    /**
     * @param {{ fromReplay?: boolean }} [options]
     */
    shootSpore(options) {
        return this.systems.spawn.shootSpore(options);
    }

    /** @param {string} typeId */
    grantPowerUp(typeId) {
        return this.systems.powerUps.grant(typeId);
    }

    /**
     * @param {{ fromReplay?: boolean }} [options]
     */
    activateHeldPowerUp(options) {
        return this.systems.powerUps.activateHeld(options);
    }

    updatePowerUpHud() {
        return this.systems.powerUps.updateHud();
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     */
    createImpactDust(x, y, color) {
        return this.systems.juice.createImpactDust(x, y, color);
    }

    /** @param {import('./types.js').Crystal} crystal */
    createCrystalAura(crystal) {
        return this.systems.juice.createCrystalAura(crystal);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} combo
     */
    createMatchBurst(x, y, color, combo) {
        return this.systems.juice.createMatchBurst(x, y, color, combo);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} [count]
     */
    createImpactSparks(x, y, color, count = 4) {
        return this.systems.juice.createImpactSparks(x, y, color, count);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} [count]
     * @param {number | null} [angle]
     * @param {number} [spread]
     * @param {import('./types.js').ParticleType} [type]
     */
    createParticles(x, y, color, count = 20, angle = null, spread = 1.5, type = 'spark') {
        return this.systems.juice.createParticles(x, y, color, count, angle, spread, type);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} [count]
     * @param {number | null} [angle]
     * @param {number} [spread]
     */
    createDebris(x, y, color, count = 4, angle = null, spread = 1.0) {
        return this.systems.juice.createDebris(x, y, color, count, angle, spread);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     * @param {number} [dirY]
     */
    createCrystalChunk(x, y, color, dirY = -1) {
        return this.systems.juice.createCrystalChunk(x, y, color, dirY);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     */
    createTrailParticle(x, y, color) {
        return this.systems.juice.createTrailParticle(x, y, color);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     */
    createShockwave(x, y, color) {
        return this.systems.juice.createShockwave(x, y, color);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} text
     * @param {string} color
     * @param {number} [scale]
     */
    createFloatingText(x, y, text, color, scale = 1.5) {
        return this.systems.juice.createFloatingText(x, y, text, color, scale);
    }

    /** @param {string} hexColor */
    triggerResonance(hexColor) {
        return this.systems.juice.triggerResonance(hexColor);
    }

    calculateShake() {
        return this.systems.juice.calculateShake();
    }

    triggerLevelUp() {
        return this.systems.levels.triggerLevelUp();
    }

    handleLevelComplete() {
        return this.systems.levels.handleLevelComplete();
    }

    showGameOverStats() {
        this.settings.updateGameOverStats();
        this.dailyUi.showGameOver();
        this.endlessUi.showGameOver();
    }

    handleChallengeCleared() {
        return this.systems.levels.handleChallengeCleared();
    }

    finishDailyRun() {
        return this.systems.scoring.finishDailyRun();
    }

    /** @param {number} dt */
    update(dt) {
        return this.systems.loop.update(dt);
    }

    /** @param {number} dt @param {number} [timeScale] */
    updateSharedVisuals(dt, timeScale) {
        return this.systems.loop.updateSharedVisuals(dt, timeScale);
    }

    updateUI() {
        return this.systems.loop.updateUI();
    }

    getQualityScale() {
        return this.systems.quality.getQualityScale();
    }

    /**
     * @param {number} fps
     * @param {number} lowThreshold
     * @param {number} mediumThreshold
     * @returns {import('./types.js').RenderQualityLevel}
     */
    resolveQualityForFps(fps, lowThreshold, mediumThreshold) {
        return this.systems.quality.resolveQualityForFps(fps, lowThreshold, mediumThreshold);
    }

    /** @param {QualityMode} [mode] */
    setQualityMode(mode) {
        return this.systems.quality.setQualityMode(mode);
    }

    resetAdaptiveOverrides() {
        return this.systems.quality.resetAdaptiveOverrides();
    }

    /** @param {number} fps */
    updateAdaptiveQuality(fps) {
        return this.systems.quality.updateAdaptiveQuality(fps);
    }

    /** @param {number} dt @param {number} [fps] */
    updatePerfMetrics(dt, fps) {
        return this.systems.quality.updatePerfMetrics(dt, fps);
    }

    updateFrameTimeAdaptive() {
        return this.systems.quality.updateFrameTimeAdaptive();
    }

    /** @param {number} timestamp */
    loop(timestamp) {
        return this.systems.loop.loop(timestamp);
    }

    shatterAllCrystals() {
        return this.systems.juice.shatterAllCrystals();
    }

    /** @param {number} dt */
    updateVisuals(dt) {
        return this.systems.loop.updateVisuals(dt);
    }
}
