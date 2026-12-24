// @ts-check
/**
 * The level editor's data side: starting points, tidying and export. No DOM, so it can be
 * unit tested. A draft is a plain object that may be invalid while it is being edited.
 */

import { CRYSTAL_KIND_IDS, HAZARD_KINDS } from '../content/validateContent.js';
import { LEVELS } from '../LevelDefinitions.js';

/** @typedef {Record<string, any>} Draft */

/** @type {Record<string, Draft>} */
const HAZARD_DEFAULTS = {
    overgrowth: { lanes: [0], growthMultiplier: 1.4 },
    tremor: { intervalMs: 8000, warningMs: 1500, growth: 24, laneCount: 1 },
    color_shift: { intervalMs: 7000, warningMs: 1200, laneCount: 1 },
};

/** @returns {Draft} A valid level with the next free id. */
export function blankLevel() {
    return {
        id: LEVELS.length + 1,
        name: 'New Level',
        lanes: 6,
        colorCount: 4,
        crystalHeight: { min: 25, max: 55 },
        growth: { baseMultiplier: 0.9, scoreDivisor: 900 },
        objective: { type: 'score', target: 300 },
        description: 'Score 300 points',
    };
}

/**
 * @param {number} id A shipped level id.
 * @returns {Draft} A copy that can be edited.
 */
export function shippedLevel(id) {
    const level = LEVELS.find(l => l.id === id);
    return level ? structuredClone(/** @type {Draft} */ (level)) : blankLevel();
}

/**
 * @param {string} kind
 * @returns {Draft} A new hazard of this kind with workable values.
 */
export function defaultHazard(kind) {
    return { kind, ...structuredClone(HAZARD_DEFAULTS[kind] ?? {}) };
}

/** Field names of each hazard kind, in the validator's order. */
export const HAZARD_FIELDS = Object.fromEntries(
    Object.entries(HAZARD_KINDS).map(([kind, fields]) => [kind, Object.keys(fields)])
);

/**
 * Set or clear an optional spawn-table entry, dropping the table once it is empty.
 * @param {Draft} draft
 * @param {string} kind
 * @param {number} count 0 removes the kind.
 */
export function setSpawnCount(draft, kind, count) {
    const table = { ...draft.spawnTable };
    if (count === 0) delete table[kind];
    else table[kind] = count;
    if (Object.keys(table).length === 0) delete draft.spawnTable;
    else draft.spawnTable = table;
}

export { CRYSTAL_KIND_IDS };

/**
 * JSON in the layout campaign.json uses: one line per field, ready to paste into an arc.
 * @param {Draft} draft
 * @returns {string}
 */
export function serializeLevel(draft) {
    const inline = (/** @type {unknown} */ value) => JSON.stringify(value, null, 1)
        .replace(/\n\s*/g, ' ')
        .replace(/\[ /g, '[')
        .replace(/ \]/g, ']');
    const lines = Object.entries(draft).map(([key, value]) => {
        if (key === 'hazards' && Array.isArray(value) && value.length > 0) {
            return `  "hazards": [\n${value.map(h => `    ${inline(h)}`).join(',\n')}\n  ]`;
        }
        return `  ${JSON.stringify(key)}: ${inline(value)}`;
    });
    return `{\n${lines.join(',\n')}\n}`;
}
