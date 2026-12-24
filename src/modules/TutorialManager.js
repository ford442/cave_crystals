import { wouldAdvance } from './CrystalKinds.js';

/** @import { Game } from './Game.js' */
/** @import { SaveManager } from './SaveManager.js' */
/** @import { TutorialCopyKey, TutorialStep } from './types.js' */

const HINTS_DURATION_MS = 60_000;

/** HUD elements the tutorial card must not cover (NEXT moves bottom-centre on narrow screens). */
const HUD_OBSTACLE_IDS = ['nextSporeContainer', 'powerUpPanel', 'scoreBoard', 'levelHud'];

/**
 * Viewport-space rectangle for one tutorial focus ring.
 * @typedef {Object} RingSpec
 * @property {'lane' | 'crystal' | 'hud'} variant
 * @property {number} left
 * @property {number} top
 * @property {number} width
 * @property {number} height
 */

/** @type {Record<TutorialCopyKey, string>} */
const STEP_COPY = {
    aim: 'Move your cursor (or tap a lane) to aim the launcher.',
    aimKeyboard: 'Move your cursor, tap a lane, or use arrow keys to aim the launcher.',
    match: 'Shoot when your spore color matches the crystal!',
    mismatch: 'Try shooting a different color — mismatches make crystals grow.',
    hints: 'Keep playing — combo and danger hints will appear as you go.',
    combo: 'Chain matches before the timer runs out for combo bonus.',
    critical: 'Red glow means crystals are dangerously close — match fast!',
};

export class TutorialManager {
    /**
     * @param {Game} game
     * @param {SaveManager} saveManager
     */
    constructor(game, saveManager) {
        this.game = game;
        this.saveManager = saveManager;

        /** @type {TutorialStep} */
        this.step = 'idle';
        /** @type {number} */
        this._initialLane = 0;
        /** @type {boolean} */
        this._sessionSkipped = false;
        /** @type {number} */
        this._hintsElapsed = 0;
        /** @type {boolean} */
        this._comboHintShown = false;
        /** @type {boolean} */
        this._criticalHintShown = false;
        /** @type {string} */
        this._contextHint = '';

        this.layer = document.getElementById('tutorialLayer');
        this.spotlights = document.getElementById('tutorialSpotlights');
        this.textEl = document.getElementById('tutorialText');
        this.card = document.getElementById('tutorialCard');
        /** Rounded geometry of the rings currently in the DOM; see updateLayout. */
        this._ringSignature = '';
        /** Last applied card `top` (px), or NaN before the first placement. */
        this._cardTop = NaN;
        /** Measured card height; 0 means "measure again" (text or viewport changed). */
        this._cardHeight = 0;
        this.skipBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('tutorialSkipBtn'));
        this.dismissCheckbox = /** @type {HTMLInputElement | null} */ (
            document.getElementById('tutorialDismissForever')
        );

        if (this.skipBtn) {
            this.skipBtn.addEventListener('click', () => {
                this.skip(Boolean(this.dismissCheckbox?.checked));
            });
        }
    }

    shouldRun() {
        if (this._sessionSkipped) return false;
        const settings = this.saveManager.getSettings();
        return settings.showTutorial && !settings.tutorialCompleted;
    }

    isActive() {
        return this.step !== 'idle' && this.step !== 'complete';
    }

    /** @returns {TutorialStep} */
    getStep() {
        return this.step;
    }

    start() {
        if (!this.shouldRun()) return;

        this.step = 'aim';
        this._initialLane = this.game.launcher.targetLane;
        this._hintsElapsed = 0;
        this._comboHintShown = false;
        this._criticalHintShown = false;
        this._contextHint = '';

        if (this.dismissCheckbox) this.dismissCheckbox.checked = false;
        this._showLayer();
        this._setStepText();
        this.updateLayout();
    }

    /**
     * @param {boolean} [dismissForever]
     */
    skip(dismissForever = false) {
        if (dismissForever) {
            this._persistDismissal();
        } else {
            this._sessionSkipped = true;
        }
        this._complete();
    }

    onMatch() {
        if (this.step === 'match') {
            this._advanceTo('mismatch');
        }
    }

    onMismatch() {
        if (this.step === 'mismatch') {
            this._advanceTo('hints');
        }
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.isActive()) return;

        const game = this.game;
        const state = game.state;

        if (this.step === 'aim' && game.launcher.targetLane !== this._initialLane) {
            this._advanceTo('match');
        }

        if (this.step === 'hints') {
            this._hintsElapsed += dt;

            if (!this._comboHintShown && state.comboTimer > 0 && state.combo > 0) {
                this._comboHintShown = true;
                this._contextHint = STEP_COPY.combo;
                this._setStepText();
            }

            if (!this._criticalHintShown && state.criticalIntensity > 0.1) {
                this._criticalHintShown = true;
                this._contextHint = STEP_COPY.critical;
                this._setStepText();
            }

            const bothShown = this._comboHintShown && this._criticalHintShown;
            if (this._hintsElapsed >= HINTS_DURATION_MS || bothShown) {
                this._persistCompletion();
                this._complete();
            }
        }

        this.updateLayout();
    }

    /** Viewport changed: the card may rewrap, so measure it again. */
    onResize() {
        this._cardHeight = 0;
        this._cardTop = NaN;
        this.updateLayout();
    }

    updateLayout() {
        if (!this.isActive() || !this.spotlights || !this.layer) return;

        const game = this.game;
        const canvasRect = game.canvas.getBoundingClientRect();
        const laneWidth = game.renderer.laneWidth;
        const height = game.renderer.height;
        const lane = game.launcher.targetLane;

        this._applyMotionClass();

        /** @type {RingSpec[]} */
        const rings = [];

        if (this.step === 'aim' || this.step === 'match' || this.step === 'mismatch') {
            rings.push(this._laneRect(canvasRect, lane, laneWidth, height));
        }

        if (this.step === 'match') {
            rings.push(...this._matchingCrystalRects(canvasRect, lane, laneWidth, height));
        }

        if (this.step === 'mismatch') {
            rings.push(...this._laneCrystalRects(canvasRect, lane, laneWidth, height));
        }

        if (this.step === 'hints') {
            if (this._criticalHintShown) {
                rings.push(...this._criticalCrystalRects(canvasRect, laneWidth, height));
            }
            if (this._comboHintShown) {
                const scoreBoard = document.getElementById('scoreBoard');
                if (scoreBoard) {
                    rings.push(this._elementRect(scoreBoard));
                }
            }
        }

        // This runs every frame; rebuilding the rings each time restarted their pulse
        // animation and forced style/layout work every frame. Only touch the DOM when the
        // (rounded) geometry actually changes.
        const signature = rings
            .map((r) => `${r.variant}:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`)
            .join('|');
        if (signature !== this._ringSignature) {
            this._ringSignature = signature;
            this.spotlights.replaceChildren(...rings.map((r) => this._ringElement(r)));
        }

        this._placeCard(canvasRect, height);
    }

    /**
     * Keep the card out of the playfield's busy areas: the bottom crystal row (it used to sit
     * on top of it), the launcher row, and HUD pieces such as the NEXT preview (bottom-centre
     * on narrow screens). Prefers the gap between the launcher and the tallest bottom crystal,
     * then the gap between the tallest top crystal / top HUD and the launcher.
     * @param {DOMRect} canvasRect
     * @param {number} canvasHeight
     */
    _placeCard(canvasRect, canvasHeight) {
        const card = this.card;
        if (!card) return;
        const margin = 12;
        const launcherClearance = 44;

        let topCrystal = 0;
        let bottomCrystal = 0;
        for (const crystal of this.game.state.crystals) {
            const h = crystal.height * (crystal.scaleY || 1);
            if (crystal.type === 'top') topCrystal = Math.max(topCrystal, h);
            else bottomCrystal = Math.max(bottomCrystal, h);
        }
        const launcherY = canvasRect.top + this.game.launcher.y;
        let topLimit = canvasRect.top + topCrystal + margin;
        let bottomLimit = canvasRect.top + canvasHeight - bottomCrystal - margin;

        for (const id of HUD_OBSTACLE_IDS) {
            const el = document.getElementById(id);
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            if (rect.height <= 0 || rect.width <= 0) continue;
            if (rect.top + rect.height / 2 < launcherY) topLimit = Math.max(topLimit, rect.bottom + margin);
            else bottomLimit = Math.min(bottomLimit, rect.top - margin);
        }

        if (this._cardHeight === 0) this._cardHeight = card.offsetHeight;
        const cardHeight = this._cardHeight;
        const lower = { start: launcherY + launcherClearance, end: bottomLimit };
        const upper = { start: topLimit, end: launcherY - launcherClearance };
        const fits = (/** @type {{ start: number, end: number }} */ gap) => gap.end - gap.start >= cardHeight;
        let gap;
        if (fits(lower)) gap = lower;
        else if (fits(upper)) gap = upper;
        else gap = (lower.end - lower.start) >= (upper.end - upper.start) ? lower : upper;

        // Centre in the chosen gap; when nothing fits, hug the gap's launcher-side edge so
        // the crystals (the thing being taught) stay visible rather than the launcher row.
        const room = gap.end - gap.start;
        let top = room >= cardHeight
            ? gap.start + (room - cardHeight) / 2
            : (gap === lower ? gap.start : gap.end - cardHeight);
        const viewportBottom = (typeof window !== 'undefined' ? window.innerHeight : canvasHeight) - margin;
        top = Math.max(margin, Math.min(top, viewportBottom - cardHeight));
        // Crystals grow continuously; snap so the card doesn't creep a pixel at a time.
        const snapped = Math.round(top / 8) * 8;
        if (snapped !== this._cardTop) {
            this._cardTop = snapped;
            card.style.top = `${snapped}px`;
            card.style.bottom = 'auto';
        }
    }

    _applyMotionClass() {
        if (!this.layer) return;
        const reduced = this.game.state.reducedMotion
            || (typeof window !== 'undefined'
                && window.matchMedia
                && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        this.layer.classList.toggle('tutorial-reduced-motion', reduced);
    }

    _showLayer() {
        if (this.layer) this.layer.classList.remove('hidden');
    }

    _hideLayer() {
        if (this.layer) this.layer.classList.add('hidden');
        if (this.spotlights) this.spotlights.replaceChildren();
        this._ringSignature = '';
        this._cardTop = NaN;
    }

    /** @param {TutorialStep} step */
    _advanceTo(step) {
        this.step = step;
        this._contextHint = '';
        this._setStepText();
        this.updateLayout();
    }

    _setStepText() {
        if (!this.textEl) return;
        this._cardHeight = 0;

        if (this.step === 'hints' && this._contextHint) {
            this.textEl.textContent = this._contextHint;
            return;
        }

        if (this.step === 'aim') {
            const keyboard = this.game.settings.get().input.keyboard;
            this.textEl.textContent = keyboard ? STEP_COPY.aimKeyboard : STEP_COPY.aim;
            return;
        }

        // `idle` and `complete` have no copy; leave the text alone.
        if (this.step === 'idle' || this.step === 'complete') return;
        this.textEl.textContent = STEP_COPY[this.step];
    }

    _persistDismissal() {
        this.saveManager.updateSettings({
            tutorialCompleted: true,
            showTutorial: false,
        });
        this.saveManager.save();
        this.game.settings.syncAllUI();
    }

    _persistCompletion() {
        if (this.dismissCheckbox?.checked) {
            this._persistDismissal();
            return;
        }
        this.saveManager.updateSettings({ tutorialCompleted: true });
        this.saveManager.save();
    }

    _complete() {
        this.step = 'complete';
        this._hideLayer();
    }

    /**
     * @param {DOMRect} canvasRect
     * @param {number} lane
     * @param {number} laneWidth
     * @param {number} height
     */
    _laneRect(canvasRect, lane, laneWidth, height) {
        return /** @type {RingSpec} */ ({
            variant: 'lane',
            left: canvasRect.left + lane * laneWidth,
            top: canvasRect.top,
            width: laneWidth,
            height,
        });
    }

    /**
     * @param {DOMRect} canvasRect
     * @param {number} lane
     * @param {number} laneWidth
     * @param {number} height
     * @returns {RingSpec[]}
     */
    _laneCrystalRects(canvasRect, lane, laneWidth, height) {
        const laneCrystals = this.game.state.laneMap.get(lane);
        if (!laneCrystals) return [];

        const rects = [];
        if (laneCrystals.top) {
            rects.push(this._crystalRect(canvasRect, lane, laneWidth, laneCrystals.top.height, 'top', height));
        }
        if (laneCrystals.bottom) {
            rects.push(this._crystalRect(canvasRect, lane, laneWidth, laneCrystals.bottom.height, 'bottom', height));
        }
        return rects;
    }

    /**
     * @param {DOMRect} canvasRect
     * @param {number} lane
     * @param {number} laneWidth
     * @param {number} height
     * @returns {RingSpec[]}
     */
    _matchingCrystalRects(canvasRect, lane, laneWidth, height) {
        const colorIdx = this.game.state.nextSporeColorIdx;
        const laneCrystals = this.game.state.laneMap.get(lane);
        if (!laneCrystals) return this._laneCrystalRects(canvasRect, lane, laneWidth, height);

        const rects = [];
        for (const crystal of [laneCrystals.top, laneCrystals.bottom]) {
            if (crystal && wouldAdvance(crystal, colorIdx)) {
                rects.push(this._crystalRect(canvasRect, lane, laneWidth, crystal.height, crystal.type, height));
            }
        }
        return rects.length ? rects : this._laneCrystalRects(canvasRect, lane, laneWidth, height);
    }

    /**
     * @param {DOMRect} canvasRect
     * @param {number} laneWidth
     * @param {number} height
     * @returns {RingSpec[]}
     */
    _criticalCrystalRects(canvasRect, laneWidth, height) {
        const rects = [];
        for (const crystal of this.game.state.crystals) {
            if (!crystal.isCritical) continue;
            rects.push(this._crystalRect(canvasRect, crystal.lane, laneWidth, crystal.height, crystal.type, height));
        }
        return rects;
    }

    /**
     * @param {DOMRect} canvasRect
     * @param {number} lane
     * @param {number} laneWidth
     * @param {number} crystalHeight
     * @param {'top' | 'bottom'} type
     * @param {number} canvasHeight
     */
    _crystalRect(canvasRect, lane, laneWidth, crystalHeight, type, canvasHeight) {
        const padding = 8;
        const bandHeight = Math.max(crystalHeight + padding * 2, 40);
        return /** @type {RingSpec} */ ({
            variant: 'crystal',
            left: canvasRect.left + lane * laneWidth + padding,
            width: laneWidth - padding * 2,
            top: type === 'top' ? canvasRect.top : canvasRect.top + canvasHeight - bandHeight,
            height: bandHeight,
        });
    }

    /**
     * @param {HTMLElement} element
     * @returns {RingSpec}
     */
    _elementRect(element) {
        const rect = element.getBoundingClientRect();
        return {
            variant: 'hud',
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
        };
    }

    /**
     * @param {RingSpec} spec
     * @returns {HTMLElement}
     */
    _ringElement(spec) {
        const el = document.createElement('div');
        el.className = spec.variant === 'lane'
            ? 'tutorial-focus-ring'
            : `tutorial-focus-ring tutorial-focus-ring--${spec.variant}`;
        el.style.left = `${spec.left}px`;
        el.style.top = `${spec.top}px`;
        el.style.width = `${spec.width}px`;
        el.style.height = `${spec.height}px`;
        return el;
    }
}
