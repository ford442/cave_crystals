// @ts-check
/**
 * In-browser level editor (dev mode, `?dev&editor`). Edit one level's playfield, hazards and
 * spawn table, see validation as you type, play it immediately, then export the JSON for
 * campaign.json and a `.ccreplay` of the playtest for a regression fixture.
 *
 * Loaded on demand from main.js, so players never download it. Playtests never touch the save.
 */

/** @import { Game } from '../Game.js' */
/** @import { Draft } from './editorModel.js' */

import './editor.css';
import { validateCustomLevel } from '../content/customLevel.js';
import { HAZARD_KINDS, OBJECTIVE_TYPE_IDS } from '../content/validateContent.js';
import { getAllBosses } from '../BossDefinitions.js';
import { rollRunSeed } from '../GameplayRng.js';
import { LEVELS } from '../LevelDefinitions.js';
import { POWER_UPS } from '../PowerUpDefinitions.js';
import {
    CRYSTAL_KIND_IDS,
    HAZARD_FIELDS,
    blankLevel,
    defaultHazard,
    serializeLevel,
    setSpawnCount,
    shippedLevel,
} from './editorModel.js';

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Partial<HTMLElementTagNameMap[K]> | Record<string, unknown>} [props]
 * @param {(Node | string)[]} children
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
}

/**
 * @param {string} filename
 * @param {string} text
 */
function downloadText(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    el('a', { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
}

export class LevelEditor {
    /** @param {Game} game */
    constructor(game) {
        this.game = game;
        /** @type {Draft} */
        this.draft = blankLevel();
        /** @type {string[]} */
        this.errors = [];

        this.form = el('div', { className: 'editor-form' });
        this.json = el('textarea', { id: 'editorJson', spellcheck: false, rows: 14 });
        this.json.setAttribute('aria-label', 'Level JSON');
        this.problems = el('ul', { id: 'editorErrors' });
        this.problems.setAttribute('aria-live', 'polite');
        this.seed = el('input', { id: 'editorSeed', type: 'number', min: '0', placeholder: 'random' });
        this.status = el('div', { id: 'editorStatus' });
        this.status.setAttribute('role', 'status');
        this.playButton = this._button('editorPlay', 'Play-test', () => this.play());

        const start = el('select', { id: 'editorStart' },
            el('option', { value: '' }, 'New level'),
            ...LEVELS.map(l => el('option', { value: String(l.id) }, `${l.id}. ${l.name}`)));
        start.addEventListener('change', () => {
            this.setDraft(start.value ? shippedLevel(Number(start.value)) : blankLevel());
        });
        this.json.addEventListener('input', () => this._readJson());

        this.panel = el('div', { id: 'levelEditor', className: 'level-editor' },
            el('div', { className: 'editor-toolbar' },
                el('strong', {}, 'Level editor'),
                this._button('editorStop', 'Stop & edit', () => this.stop()),
                this._button('editorRestart', 'Restart', () => this.game.resetGame()),
                this._button('editorReplay', 'Export replay', () => this.exportReplay()),
                this._button('editorClose', 'Close', () => this.close())),
            el('div', { className: 'editor-body' },
                el('label', {}, 'Start from', start),
                this.form,
                el('details', { open: true }, el('summary', {}, 'JSON'), this.json),
                this.problems,
                el('label', {}, 'Playtest seed', this.seed),
                el('div', { className: 'editor-actions' },
                    this.playButton,
                    this._button('editorExportJson', 'Export JSON', () => this.exportJson()))),
            this.status);

        // Keep clicks and typing in the panel away from the game's window-level input handlers.
        for (const type of ['mousedown', 'mousemove', 'keydown', 'touchstart']) {
            this.panel.addEventListener(type, e => e.stopPropagation());
        }
    }

    open() {
        document.body.append(this.panel);
        this.game.ui.start.classList.add('hidden');
        this.setDraft(this.draft);
    }

    close() {
        this.game.endPlaytest();
        this.game.ui.start.classList.remove('hidden');
        this.panel.remove();
    }

    /** @param {Draft} draft */
    setDraft(draft) {
        this.draft = draft;
        this._renderForm();
        this.json.value = serializeLevel(draft);
        this._validate();
    }

    play() {
        this._validate();
        if (this.errors.length) return;
        const seed = this.seed.value === '' ? rollRunSeed() : Number(this.seed.value) >>> 0;
        this.seed.placeholder = `random (last: ${seed})`;
        this.panel.classList.add('playing');
        this.status.textContent = '';
        this.game.startPlaytest(/** @type {import('../types.js').LevelDefinition} */ (/** @type {unknown} */ (this.draft)), seed);
    }

    stop() {
        this.game.endPlaytest();
        this.game.ui.start.classList.add('hidden');
        this.panel.classList.remove('playing');
    }

    exportJson() {
        downloadText(`level-${this.draft.id}.json`, `${serializeLevel(this.draft)}\n`);
    }

    /** Download the last playtest; it replays the level exactly, embedded in the file. */
    exportReplay() {
        const recorder = this.game.replay.recorder;
        if (!recorder.isRecording() || !recorder.export().config.level) {
            this.status.textContent = 'Play-test the level first.';
            return;
        }
        // A shot still in the air would score in the replay but not in expect.finalScore.
        if (this.game.state.spores.length > 0) {
            this.status.textContent = 'A shot is still in flight. Try again.';
            return;
        }
        recorder.download(`level-${this.draft.id}.ccreplay`, { finalScore: this.game.state.score, tolerance: 0 });
        const { width, height } = this.game.renderer;
        this.status.textContent = `Replay exported (score ${this.game.state.score}, ${width}×${height}).`
            + (width === 1280 && height === 800 ? '' : ' CI fixtures need a 1280×800 window.');
    }

    /**
     * @param {string} id
     * @param {string} label
     * @param {() => void} onClick
     */
    _button(id, label, onClick) {
        const button = el('button', { id, type: 'button' }, label);
        button.addEventListener('click', () => {
            // A focused button would swallow Space, which fires.
            button.blur();
            onClick();
        });
        return button;
    }

    _readJson() {
        try {
            const parsed = JSON.parse(this.json.value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('expected an object');
            this.draft = parsed;
            this._renderForm();
            this._validate();
        } catch (err) {
            this._showErrors([`JSON: ${err instanceof Error ? err.message : String(err)}`]);
        }
    }

    /** A form control changed the draft. */
    _changed() {
        this.json.value = serializeLevel(this.draft);
        this._validate();
    }

    _validate() {
        this._showErrors(validateCustomLevel(this.draft));
    }

    /** @param {string[]} errors */
    _showErrors(errors) {
        this.errors = errors;
        this.playButton.disabled = errors.length > 0;
        this.problems.className = errors.length ? 'invalid' : 'valid';
        this.problems.replaceChildren(...(errors.length ? errors : ['Level is valid.']).map(e => el('li', {}, e)));
    }

    /**
     * @param {string} label
     * @param {string} field Dotted path in the draft, e.g. `growth.scoreDivisor`.
     * @param {'text' | 'number'} type
     */
    _field(label, field, type) {
        const keys = field.split('.');
        const last = /** @type {string} */ (keys.pop());
        const value = keys.reduce((o, k) => o?.[k], this.draft)?.[last];
        const input = el('input', { type, value: value ?? '', step: 'any', name: field });
        input.addEventListener('input', () => {
            let target = this.draft;
            for (const key of keys) target = (target[key] ??= {});
            // An emptied number becomes a missing field, which validation reports.
            if (input.value === '') delete target[last];
            else target[last] = type === 'number' ? Number(input.value) : input.value;
            this._changed();
        });
        return el('label', {}, label, input);
    }

    /**
     * @param {string} label
     * @param {string} name
     * @param {[value: string, text: string][]} options
     * @param {string} value
     * @param {(value: string) => void} onChange
     */
    _select(label, name, options, value, onChange) {
        const select = el('select', { name }, ...options.map(([v, text]) => el('option', { value: v }, text)));
        select.value = value;
        select.addEventListener('change', () => {
            onChange(select.value);
            this._changed();
        });
        return el('label', {}, label, select);
    }

    _renderForm() {
        const draft = this.draft;
        this.form.replaceChildren(
            this._field('Id', 'id', 'number'),
            this._field('Name', 'name', 'text'),
            this._field('Description', 'description', 'text'),
            this._field('Lanes', 'lanes', 'number'),
            this._field('Colors', 'colorCount', 'number'),
            this._field('Crystal height min', 'crystalHeight.min', 'number'),
            this._field('Crystal height max', 'crystalHeight.max', 'number'),
            this._field('Growth multiplier', 'growth.baseMultiplier', 'number'),
            this._field('Growth score divisor', 'growth.scoreDivisor', 'number'),
            this._select('Objective', 'objective.type', OBJECTIVE_TYPE_IDS.map(t => [t, t]), draft.objective?.type ?? '',
                type => { draft.objective = { ...draft.objective, type }; }),
            this._field('Objective target', 'objective.target', 'number'),
            this._select('Boss', 'bossId', [['', 'none'], ...getAllBosses().map(b => /** @type {[string, string]} */ ([b.id, b.name]))],
                draft.bossId ?? '', id => {
                    if (id) draft.bossId = id;
                    else delete draft.bossId;
                }),
            this._spawnTable(),
            this._hazards(),
            this._powerUpPool()
        );
    }

    _spawnTable() {
        return el('fieldset', {}, el('legend', {}, 'Spawn table (crystals per level)'),
            ...CRYSTAL_KIND_IDS.map(kind => {
                const input = el('input', {
                    type: 'number', min: '0', step: '1', name: `spawnTable.${kind}`,
                    value: String(this.draft.spawnTable?.[kind] ?? 0),
                });
                input.addEventListener('input', () => {
                    setSpawnCount(this.draft, kind, Number(input.value) || 0);
                    this._changed();
                });
                return el('label', {}, kind, input);
            }));
    }

    _hazards() {
        /** @type {Draft[]} */
        const hazards = Array.isArray(this.draft.hazards) ? this.draft.hazards : [];
        const kinds = /** @type {[string, string][]} */ (Object.keys(HAZARD_KINDS).map(k => [k, k]));
        // Structural edits re-render the form.
        const commit = (/** @type {Draft[]} */ next) => {
            if (next.length) this.draft.hazards = next;
            else delete this.draft.hazards;
            this._renderForm();
            this._changed();
        };

        const rows = hazards.map((hazard, i) => el('div', { className: 'editor-hazard' },
            this._select('Hazard', `hazards.${i}.kind`, kinds, hazard?.kind ?? '',
                kind => commit(hazards.map((h, j) => (j === i ? defaultHazard(kind) : h)))),
            ...(HAZARD_FIELDS[hazard?.kind] ?? []).map(field => {
                const isLanes = field === 'lanes';
                const value = hazard[field];
                const input = el('input', {
                    type: isLanes ? 'text' : 'number',
                    name: `hazards.${i}.${field}`,
                    placeholder: isLanes ? 'any' : '',
                    value: Array.isArray(value) ? value.join(', ') : String(value ?? ''),
                });
                input.addEventListener('input', () => {
                    const text = input.value.trim();
                    if (text === '') delete hazard[field];
                    else hazard[field] = isLanes ? text.split(/[\s,]+/).filter(Boolean).map(Number) : Number(text);
                    this._changed();
                });
                return el('label', {}, isLanes ? 'lanes (from 0)' : field, input);
            }),
            this._button(`editorRemoveHazard${i}`, 'Remove hazard', () => commit(hazards.filter((_, j) => j !== i)))));

        return el('fieldset', {}, el('legend', {}, 'Hazards'), ...rows,
            this._button('editorAddHazard', 'Add hazard', () => commit([...hazards, defaultHazard('tremor')])));
    }

    _powerUpPool() {
        /** @type {string[]} */
        const pool = Array.isArray(this.draft.powerUpPool) ? this.draft.powerUpPool : [];
        return el('fieldset', {}, el('legend', {}, 'Power-up pool (none ticked: default pool)'),
            ...Object.values(POWER_UPS).map(def => {
                const box = el('input', { type: 'checkbox', checked: pool.includes(def.id), name: `powerUpPool.${def.id}` });
                box.addEventListener('change', () => {
                    const current = Array.isArray(this.draft.powerUpPool) ? this.draft.powerUpPool : [];
                    const next = box.checked ? [...current, def.id] : current.filter((/** @type {string} */ id) => id !== def.id);
                    if (next.length) this.draft.powerUpPool = next;
                    else delete this.draft.powerUpPool;
                    this._changed();
                });
                return el('label', { className: 'editor-check' }, box, def.name);
            }));
    }
}

/**
 * @param {Game} game
 * @returns {LevelEditor}
 */
export function openLevelEditor(game) {
    const editor = new LevelEditor(game);
    editor.open();
    return editor;
}
