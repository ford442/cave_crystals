/** @import { AudioChannel, AudioSessionState, AudioSettingsData } from './types.js' */
import { AmbientMusic } from './audio/AmbientMusic.js';
import { bindAudioLifecycle } from './audio/AudioLifecycle.js';
import { loadPersistedAudioSettings, persistAudioSettings } from './audio/AudioPersistence.js';
import {
    applyToBuses,
    getIntensityMultiplier,
    normalizeSettings,
} from './audio/AudioSettings.js';
import { juiceRandom } from './JuiceRng.js';

// --- AUDIO SYSTEM (WEB AUDIO API) ---
export const SoundManager = {
    /**
     * Created lazily by `init()` (browsers require a user gesture first); null until then.
     * @type {AudioContext | null}
     */
    ctx: null,
    /** @type {GainNode | null} */
    masterGain: null,
    /** @type {GainNode | null} */
    sfxGain: null,
    /** @type {GainNode | null} */
    musicGain: null,
    /** @type {GainNode | null} */
    uiGain: null,
    ambient: new AmbientMusic(),
    settings: normalizeSettings(),
    /** @type {Set<AudioNode>} */
    _activeVoices: new Set(),
    _musicDuck: 1,
    _sessionActive: false,
    _lifecycleBound: false,
    _gestureSeen: false,
    _unlockArmed: false,
    /** @type {((audio: AudioSettingsData) => void) | null} */
    _persistHook: null,

    /**
     * Register a callback invoked when volume/mute changes are persisted (e.g. sync SaveManager).
     * @param {(audio: AudioSettingsData) => void} hook
     */
    onPersist(hook) {
        this._persistHook = hook;
    },

    /**
     * Restore persisted volume/mute preferences and, once the page has had a user gesture,
     * build the audio graph. Browsers refuse to start an AudioContext created before any
     * gesture (and log "The AudioContext was not allowed to start"), so before the first
     * gesture this only arms a one-shot listener that builds the graph on it.
     * @param {AudioSettingsData} [audioSettings]
     */
    init(audioSettings) {
        if (audioSettings) {
            this.settings = normalizeSettings(audioSettings);
        } else {
            const persisted = loadPersistedAudioSettings();
            if (persisted) this.settings = persisted;
        }

        if (this._hasUserActivation()) {
            this._createContext();
        } else {
            this._armGestureUnlock();
        }

        this.resume();
        this._applySettings();
    },

    /** @returns {boolean} The page has received a gesture that lets audio start. */
    _hasUserActivation() {
        if (this._gestureSeen) return true;
        const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
        return Boolean(activation?.hasBeenActive);
    },

    _createContext() {
        // Without Web Audio the graph is never built and every sound method stays a silent no-op
        // (they all guard on `ctx`).
        const AudioContextCtor = typeof window !== 'undefined'
            ? (window.AudioContext || window.webkitAudioContext)
            : undefined;
        if (this.ctx || !AudioContextCtor) return;
        const ctx = new AudioContextCtor();
        const masterGain = ctx.createGain();
        const sfxGain = ctx.createGain();
        const musicGain = ctx.createGain();
        const uiGain = ctx.createGain();

        sfxGain.connect(masterGain);
        musicGain.connect(masterGain);
        uiGain.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.sfxGain = sfxGain;
        this.musicGain = musicGain;
        this.uiGain = uiGain;

        this._bindLifecycle();
    },

    /**
     * Build the graph on the first activation-granting gesture (Chrome grants activation on
     * keydown, mousedown, mouse pointerdown, pointerup and touchend; not on touchstart).
     */
    _armGestureUnlock() {
        if (this._unlockArmed || typeof document === 'undefined') return;
        this._unlockArmed = true;
        const events = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'keydown', 'click'];
        const unlock = () => {
            const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
            if (activation && !activation.isActive && !activation.hasBeenActive) return;
            this._gestureSeen = true;
            for (const name of events) document.removeEventListener(name, unlock, true);
            this._createContext();
            this.resume()?.catch(() => { /* resumed on the next gesture by AudioLifecycle */ });
            this._applySettings();
        };
        for (const name of events) document.addEventListener(name, unlock, true);
    },

    /**
     * Resume the AudioContext after browser suspension (tab switch, interruption).
     * @returns {Promise<void> | undefined} Undefined when there is nothing to resume.
     */
    resume() {
        if (!this.ctx || this.ctx.state === 'closed') return;
        if (this.ctx.state === 'suspended') {
            return this.ctx.resume();
        }
    },

    _bindLifecycle() {
        if (this._lifecycleBound) return;
        this._lifecycleBound = true;
        bindAudioLifecycle(this);
    },

    /**
     * Master output volume (0..1). Clears mute when volume is set.
     * @param {number} volume
     * @returns {number}
     */
    setVolume(volume) {
        this.applySettings(
            { ...this.settings, master: volume, muted: false },
            { persist: true }
        );
        return this.getVolume();
    },

    /** @returns {number} */
    getVolume() {
        return this.settings.master;
    },

    /** @returns {boolean} */
    isMuted() {
        return this.settings.muted;
    },

    mute() {
        this.applySettings({ ...this.settings, muted: true }, { persist: true });
    },

    unmute() {
        this.applySettings({ ...this.settings, muted: false }, { persist: true });
    },

    /**
     * Channel bus for routing synthesized audio (future per-channel mixer can replace these nodes).
     * @param {AudioChannel} channel
     * @returns {GainNode | null}
     */
    getChannelBus(channel) {
        switch (channel) {
            case 'master': return this.masterGain;
            case 'music': return this.musicGain;
            case 'sfx': return this.sfxGain;
            case 'ui': return this.uiGain;
            default: return this.sfxGain;
        }
    },

    _persistSettings() {
        persistAudioSettings(this.settings);
        this._persistHook?.(this.settings);
    },

    /**
     * @param {AudioSettingsData} audioSettings
     * @param {{ persist?: boolean }} [options]
     */
    applySettings(audioSettings, options = {}) {
        this.settings = normalizeSettings(audioSettings);
        this._applySettings();
        if (this.ambient.running) {
            this.ambient.reducedIntensity = this.settings.reducedIntensity;
        }
        if (options.persist) this._persistSettings();
    },

    _applySettings() {
        // The four buses are created together in init(), so one missing means none exist yet.
        const { masterGain, musicGain, sfxGain, uiGain } = this;
        if (!masterGain || !musicGain || !sfxGain || !uiGain) return;
        applyToBuses(
            { masterGain, musicGain, sfxGain, uiGain },
            this.settings,
            { musicDuck: this._musicDuck }
        );
    },

    /**
     * Scale the music bus (1 = full, <1 = ducked under gameplay stings).
     * @param {number} duck
     */
    setMusicDuck(duck) {
        this._musicDuck = duck;
        this._applySettings();
    },

    async startSession() {
        this.init();
        if (this.ambient.running) {
            this.ambient.dispose();
        }
        this._sessionActive = true;
        const { ctx, musicGain } = this;
        if (!ctx || !musicGain) return;
        this.ambient.start(ctx, musicGain, this.settings.reducedIntensity);
    },

    /**
     * @param {AudioSessionState} state
     */
    updateSession(state) {
        if (!this._sessionActive) return;
        this.ambient.update({
            ...state,
            reducedIntensity: this.settings.reducedIntensity,
        });
    },

    stopSession() {
        this._sessionActive = false;
        this.ambient.fadeOutAndStop(0.8);
    },

    /**
     * @param {number} vol
     * @returns {number}
     */
    _intensityVol(vol) {
        return vol * getIntensityMultiplier(this.settings);
    },

    /**
     * @param {GainNode} bus
     * @param {OscillatorNode} osc
     * @param {GainNode} gain
     */
    _trackVoice(bus, osc, gain) {
        this._activeVoices.add(osc);
        this._activeVoices.add(gain);
        const cleanup = () => {
            try { osc.disconnect(); } catch { /* noop */ }
            try { gain.disconnect(); } catch { /* noop */ }
            this._activeVoices.delete(osc);
            this._activeVoices.delete(gain);
        };
        osc.onended = cleanup;
    },

    /**
     * @param {number} freq
     * @param {OscillatorType} type
     * @param {number} duration
     * @param {number} [vol]
     * @param {number} [delaySec]
     * @param {GainNode | null} [bus] Defaults to the SFX bus.
     */
    scheduleTone(freq, type, duration, vol = 0.1, delaySec = 0, bus = null) {
        if (!this.ctx || !this.sfxGain) return;
        const targetBus = bus || this.sfxGain;
        const t0 = this.ctx.currentTime + delaySec;
        const scaledVol = this._intensityVol(vol);

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(scaledVol, t0);
        gain.gain.exponentialRampToValueAtTime(0.01, t0 + duration);

        osc.connect(gain);
        gain.connect(targetBus);
        this._trackVoice(targetBus, osc, gain);

        osc.start(t0);
        osc.stop(t0 + duration);
    },

    /**
     * @param {number} freq
     * @param {OscillatorType} type
     * @param {number} duration
     * @param {number} [vol]
     */
    playTone(freq, type, duration, vol = 0.1) {
        this.scheduleTone(freq, type, duration, vol, 0, this.sfxGain);
    },

    shoot() {
        if (!this.ctx || !this.sfxGain) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const vol = this._intensityVol(0.1);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, t0);
        osc.frequency.exponentialRampToValueAtTime(100, t0 + 0.2);
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.exponentialRampToValueAtTime(0.01, t0 + 0.2);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        this._trackVoice(this.sfxGain, osc, gain);
        osc.start(t0);
        osc.stop(t0 + 0.2);
    },

    match(pitchMultiplier = 1.0) {
        if (!this.ctx) return;
        const base = (400 + juiceRandom() * 200) * pitchMultiplier;
        [base, base * 1.25, base * 1.5].forEach((freq, i) => {
            this.scheduleTone(freq, 'sine', 0.6, 0.1, i * 0.05, this.sfxGain);
        });
    },

    mismatch() {
        if (!this.ctx || !this.sfxGain) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const vol = this._intensityVol(0.1);

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, t0);
        osc.frequency.linearRampToValueAtTime(50, t0 + 0.3);
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.linearRampToValueAtTime(0.01, t0 + 0.3);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        this._trackVoice(this.sfxGain, osc, gain);
        osc.start(t0);
        osc.stop(t0 + 0.3);
    },

    gameOver() {
        if (!this.ctx || !this.uiGain) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const vol = this._intensityVol(0.3);

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(300, t0);
        osc.frequency.exponentialRampToValueAtTime(10, t0 + 2.0);
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.linearRampToValueAtTime(0.01, t0 + 2.0);

        osc.connect(gain);
        gain.connect(this.uiGain);
        this._trackVoice(this.uiGain, osc, gain);
        osc.start(t0);
        osc.stop(t0 + 2.0);
    },

    levelUp() {
        if (!this.ctx || !this.uiGain) return;
        const freqs = [261.63, 329.63, 392.00, 523.25];
        freqs.forEach((freq, i) => {
            this.scheduleTone(freq, 'triangle', 0.8, 0.15, i * 0.1, this.uiGain);
        });
        this.scheduleTone(1046.50, 'sine', 1.0, 0.1, 0.4, this.uiGain);
    },

    heartbeat() {
        if (!this.ctx || !this.sfxGain) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const vol = this._intensityVol(0.5);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, t0);
        osc.frequency.exponentialRampToValueAtTime(40, t0 + 0.1);
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.exponentialRampToValueAtTime(0.01, t0 + 0.15);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        this._trackVoice(this.sfxGain, osc, gain);
        osc.start(t0);
        osc.stop(t0 + 0.15);
    },

    powerUpPickup() {
        if (!this.ctx) return;
        [523.25, 659.25, 783.99].forEach((freq, i) => {
            this.scheduleTone(freq, 'sine', 0.25, 0.12, i * 0.06, this.sfxGain);
        });
    },

    powerUpActivate() {
        if (!this.ctx) return;
        this.scheduleTone(880, 'triangle', 0.35, 0.14, 0, this.sfxGain);
        this.scheduleTone(1320, 'sine', 0.25, 0.1, 0.08, this.sfxGain);
    },

    /** Lane hazard telegraph — two quick descending pings. */
    hazardWarning() {
        if (!this.ctx) return;
        this.scheduleTone(660, 'square', 0.12, 0.07, 0, this.sfxGain);
        this.scheduleTone(440, 'square', 0.12, 0.07, 0.11, this.sfxGain);
    },

    /** Boss intro / telegraph sting — low brass-like stack with a rising edge. */
    bossSting() {
        const { ctx, uiGain } = this;
        if (!ctx || !uiGain) return;
        const t0 = ctx.currentTime;
        const freqs = [110, 165, 220, 330];
        freqs.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const vol = this._intensityVol(0.22 - i * 0.03);
            osc.type = i < 2 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(freq, t0);
            osc.frequency.linearRampToValueAtTime(freq * 1.5, t0 + 0.45);
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.exponentialRampToValueAtTime(Math.max(0.01, vol), t0 + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.01, t0 + 0.7);
            osc.connect(gain);
            gain.connect(uiGain);
            this._trackVoice(uiGain, osc, gain);
            osc.start(t0);
            osc.stop(t0 + 0.75);
        });
    },

    /** Victory sting when a boss is defeated. */
    bossDefeat() {
        if (!this.ctx || !this.uiGain) return;
        const freqs = [196, 247, 294, 392, 523];
        freqs.forEach((freq, i) => {
            this.scheduleTone(freq, i % 2 === 0 ? 'triangle' : 'sine', 0.9, 0.16, i * 0.08, this.uiGain);
        });
        this.scheduleTone(784, 'sine', 1.1, 0.12, 0.45, this.uiGain);
    },

    getActiveVoiceCount() {
        return this._activeVoices.size + this.ambient.getLayerCount();
    },
};
