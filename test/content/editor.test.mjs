import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { validateCustomLevel } from '../../src/modules/content/customLevel.js';
import { LEVELS } from '../../src/modules/LevelDefinitions.js';
import {
    HAZARD_FIELDS,
    blankLevel,
    defaultHazard,
    serializeLevel,
    setSpawnCount,
    shippedLevel,
} from '../../src/modules/editor/editorModel.js';

describe('level editor model', () => {
    it('starts from levels that validate', () => {
        assert.deepEqual(validateCustomLevel(blankLevel()), []);
        for (const level of LEVELS) assert.deepEqual(validateCustomLevel(shippedLevel(level.id)), [], level.name);
    });

    it('hands out editable copies of shipped levels', () => {
        const copy = shippedLevel(11);
        copy.spawnTable.armored = 1;
        assert.equal(LEVELS[10].spawnTable.armored, 5);
    });

    it('adds hazards that validate as they are', () => {
        for (const kind of Object.keys(HAZARD_FIELDS)) {
            assert.deepEqual(validateCustomLevel({ ...blankLevel(), hazards: [defaultHazard(kind)] }), [], kind);
        }
    });

    it('drops the spawn table once it is empty', () => {
        const draft = blankLevel();
        setSpawnCount(draft, 'void', 2);
        assert.deepEqual(draft.spawnTable, { void: 2 });
        setSpawnCount(draft, 'void', 0);
        assert.equal('spawnTable' in draft, false);
    });

    it('exports JSON that reads back identically', () => {
        for (const level of LEVELS) {
            assert.deepEqual(JSON.parse(serializeLevel(shippedLevel(level.id))), structuredClone(level));
        }
    });
});
