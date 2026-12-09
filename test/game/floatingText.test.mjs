import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { JuiceSystem } from '../../src/modules/systems/JuiceSystem.js';

function makeJuice() {
    const game = { state: { floatingTexts: [] } };
    // @ts-ignore - only state.floatingTexts is touched by the methods under test
    return { game, juice: new JuiceSystem(game, {}) };
}

describe('JuiceSystem floating text', () => {
    it('merges repeated MISS popups at the same impact point into one counter', () => {
        const { game, juice } = makeJuice();
        juice.createMergingFloatingText(384, 656, 'MISS', '#f00');
        game.state.floatingTexts[0].life = 0.6;
        juice.createMergingFloatingText(384, 656, 'MISS', '#f00');
        juice.createMergingFloatingText(390, 650, 'MISS', '#f00');

        assert.equal(game.state.floatingTexts.length, 1);
        const ft = game.state.floatingTexts[0];
        assert.equal(ft.text, 'MISS x3');
        assert.equal(ft.life, 1.0);
        assert.equal(ft.x, 390);
        assert.equal(ft.y, 650);
    });

    it('keeps MISS popups at distant impact points separate and at their own coordinates', () => {
        const { game, juice } = makeJuice();
        juice.createMergingFloatingText(384, 95, 'MISS', '#f00');
        juice.createMergingFloatingText(384, 701, 'MISS', '#f00');
        juice.createMergingFloatingText(1152, 95, 'MISS', '#f00');

        const pos = game.state.floatingTexts.map((ft) => [ft.text, ft.x, ft.y]);
        assert.deepEqual(pos, [['MISS', 384, 95], ['MISS', 384, 701], ['MISS', 1152, 95]]);
    });

    it('does not merge into a different label or a nearly faded popup', () => {
        const { game, juice } = makeJuice();
        juice.createFloatingText(100, 100, '+10', '#fff');
        juice.createMergingFloatingText(100, 100, 'MISS', '#f00');
        game.state.floatingTexts[1].life = 0.2;
        juice.createMergingFloatingText(100, 100, 'MISS', '#f00');

        assert.deepEqual(game.state.floatingTexts.map((ft) => ft.text), ['+10', 'MISS', 'MISS']);
    });
});
