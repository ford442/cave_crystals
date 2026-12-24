// @ts-check
/**
 * Special crystal behaviours. A crystal's `kind` decides what a spore hit does to it:
 *
 * - normal   — matching color shrinks it, any other color grows it.
 * - prism    — carries two colors and shrinks only once both have hit it.
 * - armored  — the first matching hit only cracks the armor; after that it is normal.
 * - splitter — matching it shrinks it and sprouts child crystals in the neighbouring lanes;
 *              it is normal afterwards.
 * - void     — inverted: any color but its own shrinks it, its own color feeds it.
 *
 * Tuning is in `src/data/crystals.json`. Pure logic with no DOM or audio; every random draw
 * comes from the injected gameplay RNG. Feedback lives in systems/CrystalSystem.js.
 */

/** @import { Crystal as CrystalState, CrystalKind, SpawnTable, SpecialCrystalKind } from './types.js' */

import { CONTENT } from './content/ContentRegistry.js';
import { CRYSTAL_KIND_IDS } from './content/validateContent.js';
import { Crystal } from './entities/Crystal.js';

export { CRYSTAL_KIND_IDS };

/** What one spore hit does. `shrink`, `split`, `crack` and `facet` count as matches. */
/** @typedef {'shrink' | 'penalty' | 'crack' | 'facet' | 'split' | 'feed'} HitOutcome */

/**
 * @param {CrystalState} crystal
 * @param {CrystalKind} kind
 * @param {number} colorCount The level's palette size.
 * @param {() => number} rng Drawn from only for a prism's second color.
 */
export function setCrystalKind(crystal, kind, colorCount, rng) {
    crystal.kind = kind;
    crystal.colorSpan = colorCount;
    crystal.cracked = false;
    crystal.facets = 0;
    crystal.armor = kind === 'armored' ? CONTENT.crystalKinds.armored.hits : 0;
    crystal.prismOffset = kind === 'prism' ? 1 + Math.floor(rng() * Math.max(1, colorCount - 1)) : 0;
}

/**
 * A prism's second color. Derived from the first, so anything that recolors a crystal
 * (match, color_shift, boss color lock) keeps the two distinct.
 * @param {CrystalState} crystal
 * @returns {number}
 */
export function secondColorIdx(crystal) {
    return (crystal.colorIdx + crystal.prismOffset) % Math.max(1, crystal.colorSpan);
}

/**
 * Turn a level's freshly spawned crystals into the special kinds its spawn table asks for.
 * Kinds are filled in `CRYSTAL_KIND_IDS` order, whatever order the JSON lists them in.
 * @param {CrystalState[]} crystals
 * @param {SpawnTable | undefined} table
 * @param {number} colorCount
 * @param {() => number} rng
 */
export function applySpawnTable(crystals, table, colorCount, rng) {
    if (!table) return;
    const slots = crystals.filter(c => c.kind === 'normal');
    for (const kind of CRYSTAL_KIND_IDS) {
        for (let i = 0; i < (table[kind] ?? 0) && slots.length > 0; i++) {
            const [crystal] = slots.splice(Math.floor(rng() * slots.length), 1);
            setCrystalKind(crystal, kind, colorCount, rng);
        }
    }
}

/**
 * Resolve a spore hit on a special crystal, updating its armor, facets and kind. The caller
 * changes height and color.
 * @param {CrystalState} crystal
 * @param {number} sporeColorIdx
 * @param {boolean} rainbow A rainbow spore matches everything and never feeds a void.
 * @returns {HitOutcome}
 */
export function applySpecialHit(crystal, sporeColorIdx, rainbow) {
    const matches = rainbow || sporeColorIdx === crystal.colorIdx;
    switch (crystal.kind) {
        case 'void':
            return !rainbow && sporeColorIdx === crystal.colorIdx ? 'feed' : 'shrink';
        case 'armored':
            if (!matches) return 'penalty';
            crystal.armor -= 1;
            if (crystal.armor > 0) return 'crack';
            crystal.kind = 'normal';
            crystal.cracked = true;
            return 'crack';
        case 'splitter':
            if (!matches) return 'penalty';
            crystal.kind = 'normal';
            return 'split';
        case 'prism': {
            let facet = 0;
            if (rainbow) facet = 3;
            else if (sporeColorIdx === crystal.colorIdx) facet = 1;
            else if (sporeColorIdx === secondColorIdx(crystal)) facet = 2;
            // Repeating a color that is already lit is a miss, like any other wrong color.
            if ((facet & ~crystal.facets) === 0) return 'penalty';
            crystal.facets |= facet;
            if (crystal.facets !== 3) return 'facet';
            crystal.facets = 0;
            return 'shrink';
        }
        default:
            return matches ? 'shrink' : 'penalty';
    }
}

/**
 * Would a spore of this color do the player any good here? Drives the targeting reticle.
 * @param {CrystalState} crystal
 * @param {number} colorIdx
 * @returns {boolean}
 */
export function wouldAdvance(crystal, colorIdx) {
    if (crystal.kind === 'void') return colorIdx !== crystal.colorIdx;
    if (crystal.kind === 'prism') {
        if (colorIdx === crystal.colorIdx) return (crystal.facets & 1) === 0;
        if (colorIdx === secondColorIdx(crystal)) return (crystal.facets & 2) === 0;
        return false;
    }
    return colorIdx === crystal.colorIdx;
}

/**
 * Sprout children from a matched splitter: each neighbour on the same side is replaced by a
 * normal crystal of the splitter's color, `childGrowth` taller than the one it replaces.
 * Replaces entries of `crystals` in place; the caller rebuilds its lane map.
 * @param {CrystalState[]} crystals
 * @param {CrystalState} parent
 * @param {number} colorIdx The parent's color when it was hit.
 * @param {{ lanes: number, maxHeight: number }} opts
 * @returns {CrystalState[]} The new children.
 */
export function splitCrystal(crystals, parent, colorIdx, { lanes, maxHeight }) {
    const { childGrowth, radius } = CONTENT.crystalKinds.splitter;
    /** @type {CrystalState[]} */
    const children = [];
    for (let i = 0; i < crystals.length; i++) {
        const old = crystals[i];
        const distance = Math.abs(old.lane - parent.lane);
        if (old.type !== parent.type || distance === 0 || distance > radius || old.lane >= lanes) continue;
        // A crystal already past the cap keeps its height; splitting never shrinks a neighbour.
        const height = Math.max(old.height, Math.min(maxHeight, old.height + childGrowth));
        const child = new Crystal(old.lane, old.type, height, colorIdx);
        child.displayHeight = old.height;
        child.flash = 1;
        crystals[i] = child;
        children.push(child);
    }
    return children;
}

/**
 * The special kinds currently on the board, in canonical order (for the HUD legend).
 * @param {CrystalState[]} crystals
 * @returns {SpecialCrystalKind[]}
 */
export function presentKinds(crystals) {
    return CRYSTAL_KIND_IDS.filter(kind => crystals.some(c => c.kind === kind));
}
