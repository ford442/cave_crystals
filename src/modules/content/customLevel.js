// @ts-check
/**
 * Validation for a level that isn't (yet) in campaign.json: one being edited, or one embedded
 * in a replay. The level is dropped into a copy of the shipped content and the whole bundle
 * goes through `validateContent`, so it must pass exactly what a shipped level passes.
 */

import campaignData from '../../data/campaign.json' with { type: 'json' };
import powerUpData from '../../data/powerups.json' with { type: 'json' };
import bossData from '../../data/bosses.json' with { type: 'json' };
import challengeData from '../../data/challenges.json' with { type: 'json' };
import crystalData from '../../data/crystals.json' with { type: 'json' };
import { validateContent } from './validateContent.js';

/**
 * A level whose id exists replaces that level; any other id is appended after the last arc
 * (where validation insists on the next free number).
 * @param {unknown} level
 * @returns {string[]} Problems, with the level's own path shortened to `level`.
 */
export function validateCustomLevel(level) {
    if (!level || typeof level !== 'object' || Array.isArray(level)) return ['level: expected an object'];
    const id = /** @type {{ id?: unknown }} */ (level).id;

    const campaign = /** @type {{ arcs: { id: string, name: string, levels: any[] }[] }} */ (structuredClone(campaignData));
    let path = '';
    campaign.arcs.forEach((arc, a) => {
        const l = arc.levels.findIndex(existing => existing.id === id);
        if (l >= 0) {
            arc.levels[l] = level;
            path = `campaign.arcs[${a}].levels[${l}]`;
        }
    });
    if (!path) {
        path = `campaign.arcs[${campaign.arcs.length}].levels[0]`;
        campaign.arcs.push({ id: 'custom_arc', name: 'Custom', levels: [level] });
    }

    return validateContent({
        campaign,
        powerUps: powerUpData,
        bosses: bossData,
        challenges: challengeData,
        crystals: crystalData,
    }).map(error => error.split(path).join('level'));
}
