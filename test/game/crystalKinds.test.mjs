import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    applySpawnTable,
    applySpecialHit,
    presentKinds,
    secondColorIdx,
    setCrystalKind,
    splitCrystal,
    wouldAdvance,
} from '../../src/modules/CrystalKinds.js';
import { CONTENT } from '../../src/modules/content/ContentRegistry.js';
import { GAME_CONFIG } from '../../src/modules/Constants.js';
import { BossController } from '../../src/modules/BossController.js';
import { Crystal } from '../../src/modules/entities/Crystal.js';
import { resolveSporeCrystalCollision } from '../../src/modules/systems/CollisionSystem.js';

const tuning = CONTENT.crystalKinds;
const HEIGHT = 800;
const COLORS_IN_LEVEL = 4;

function crystal(kind, { lane = 0, type = 'top', height = 300, colorIdx = 0 } = {}) {
    const c = new Crystal(lane, type, height, colorIdx);
    if (kind !== 'normal') setCrystalKind(c, kind, COLORS_IN_LEVEL, () => 0);
    return c;
}

/** Fire a spore that reaches only the top crystal. */
function hit(target, colorIdx, { rainbow = false } = {}) {
    const scores = [];
    const events = [];
    let draws = 0;
    const spore = { x: 10, y: 100, radius: 10, lane: target.lane, colorIdx, modifiers: rainbow ? { rainbow } : {} };
    const far = crystal('normal', { type: 'bottom', height: 10 });
    target.height = Math.max(target.height, 95);
    const before = target.height;
    resolveSporeCrystalCollision(spore, target, far, HEIGHT, {
        createParticles: () => {},
        score: (points, isMatch, x, y, color, partial = false) => scores.push({ points, isMatch, partial }),
        onCrystalEvent: event => events.push(event.type),
    }, undefined, { colorCount: COLORS_IN_LEVEL, rng: () => { draws += 1; return 0.5; } });
    return { delta: target.height - before, scores, events, draws };
}

describe('normal crystals', () => {
    it('behave exactly as before: one recolor draw on a match, none on a miss', () => {
        const match = hit(crystal('normal'), 0);
        assert.ok(match.delta < 0);
        assert.deepEqual(match.scores, [{ points: 10, isMatch: true, partial: false }]);
        assert.equal(match.draws, 1);
        assert.deepEqual(match.events, []);

        const miss = hit(crystal('normal'), 1);
        assert.equal(miss.delta, GAME_CONFIG.penaltyGrowth);
        assert.deepEqual(miss.scores, [{ points: 0, isMatch: false, partial: false }]);
        assert.equal(miss.draws, 0);
    });
});

describe('armored', () => {
    it('only cracks on the first matching hit, then is normal', () => {
        const c = crystal('armored');
        const first = hit(c, 0);
        assert.equal(first.delta, 0);
        assert.deepEqual(first.scores, [{ points: tuning.armored.partialPoints, isMatch: true, partial: true }]);
        assert.deepEqual(first.events, ['crack']);
        assert.equal(first.draws, 0);
        assert.equal(c.kind, 'normal');
        assert.equal(c.cracked, true);
        assert.equal(c.colorIdx, 0, 'keeps its color for the follow-up');

        assert.ok(hit(c, 0).delta < 0);
    });

    it('grows on a wrong color and keeps its armor', () => {
        const c = crystal('armored');
        assert.equal(hit(c, 1).delta, GAME_CONFIG.penaltyGrowth);
        assert.equal(c.kind, 'armored');
        assert.equal(c.armor, tuning.armored.hits);
    });
});

describe('prism', () => {
    it('shrinks only after both colors, in either order', () => {
        for (const order of [[0, 1], [1, 0]]) {
            const c = crystal('prism'); // offset 1 with rng 0 → colors 0 and 1
            assert.equal(secondColorIdx(c), 1);
            const first = hit(c, order[0]);
            assert.equal(first.delta, 0);
            assert.deepEqual(first.events, ['facet']);
            assert.equal(first.scores[0].partial, true);
            assert.equal(wouldAdvance(c, order[0]), false);
            assert.equal(wouldAdvance(c, order[1]), true);

            const second = hit(c, order[1]);
            assert.ok(second.delta < 0);
            assert.equal(second.scores[0].partial, false);
            assert.equal(c.kind, 'prism', 'stays a prism');
            assert.equal(c.facets, 0);
        }
    });

    it('treats a repeated or foreign color as a miss', () => {
        const c = crystal('prism');
        hit(c, 0);
        assert.equal(hit(c, 0).delta, GAME_CONFIG.penaltyGrowth);
        assert.equal(hit(c, 3).delta, GAME_CONFIG.penaltyGrowth);
        assert.equal(c.facets, 1);
    });

    it('keeps its two colors distinct after a recolor', () => {
        const c = crystal('prism');
        for (let color = 0; color < COLORS_IN_LEVEL; color++) {
            c.colorIdx = color;
            assert.notEqual(secondColorIdx(c), color);
        }
    });

    it('is finished by one rainbow spore', () => {
        assert.ok(hit(crystal('prism'), 3, { rainbow: true }).delta < 0);
    });
});

describe('void', () => {
    it('is fed by its own color and shrunk by any other', () => {
        const fed = hit(crystal('void'), 0);
        assert.equal(fed.delta, tuning.void.growth);
        assert.equal(fed.scores[0].isMatch, false);
        assert.deepEqual(fed.events, ['feed']);

        const shrunk = hit(crystal('void'), 2);
        assert.ok(shrunk.delta < 0);
        assert.equal(shrunk.scores[0].isMatch, true);
    });

    it('is never fed by a rainbow spore', () => {
        assert.equal(applySpecialHit(crystal('void'), 0, true), 'shrink');
    });

    it('points the reticle at the colors that work', () => {
        const c = crystal('void');
        assert.equal(wouldAdvance(c, 0), false);
        assert.equal(wouldAdvance(c, 1), true);
    });
});

describe('splitter', () => {
    it('shrinks, reports a split and becomes normal', () => {
        const c = crystal('splitter');
        const result = hit(c, 0);
        assert.ok(result.delta < 0);
        assert.deepEqual(result.events, ['split']);
        assert.equal(c.kind, 'normal');
    });

    it('sprouts taller children of its color next door, on its side only', () => {
        const board = [];
        for (let lane = 0; lane < 4; lane++) {
            board.push(crystal('normal', { lane, type: 'top', height: 100, colorIdx: 1 }));
            board.push(crystal('void', { lane, type: 'bottom', height: 100, colorIdx: 1 }));
        }
        const parent = board[2]; // lane 1, top
        const children = splitCrystal(board, parent, 3, { lanes: 4, maxHeight: 500 });
        assert.deepEqual(children.map(c => [c.lane, c.type]), [[0, 'top'], [2, 'top']]);
        for (const child of children) {
            assert.equal(child.height, 100 + tuning.splitter.childGrowth);
            assert.equal(child.colorIdx, 3);
            assert.equal(child.kind, 'normal');
            assert.ok(board.includes(child), 'replaced in place');
        }
        assert.equal(board.length, 8);
        assert.equal(board[1].kind, 'void');
    });

    it('stops at the board edge and never shrinks a neighbour already past the cap', () => {
        const board = [0, 1].map(lane => crystal('normal', { lane, height: 450 }));
        const children = splitCrystal(board, board[0], 0, { lanes: 2, maxHeight: 400 });
        assert.equal(children.length, 1);
        assert.equal(children[0].height, 450);
    });
});

describe('spawn tables', () => {
    function board() {
        return Array.from({ length: 12 }, (_, i) => crystal('normal', { lane: i >> 1, type: i % 2 ? 'bottom' : 'top' }));
    }
    function lcg(seed) {
        return () => {
            seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
            return seed / 0x80000000;
        };
    }
    const layout = crystals => crystals.map(c => [c.kind, c.prismOffset]);

    it('places exactly the requested counts, the same way for the same seed', () => {
        const a = board();
        const b = board();
        applySpawnTable(a, { void: 2, prism: 3 }, COLORS_IN_LEVEL, lcg(7));
        applySpawnTable(b, { prism: 3, void: 2 }, COLORS_IN_LEVEL, lcg(7));
        assert.equal(a.filter(c => c.kind === 'prism').length, 3);
        assert.equal(a.filter(c => c.kind === 'void').length, 2);
        assert.deepEqual(layout(a), layout(b), 'JSON key order must not matter');
        assert.deepEqual(presentKinds(a), ['prism', 'void']);
    });

    it('draws nothing without a table', () => {
        applySpawnTable(board(), undefined, COLORS_IN_LEVEL, () => assert.fail('unexpected draw'));
    });
});

describe('arc III bosses', () => {
    for (const id of ['iron_geode', 'void_choir']) {
        it(`${id} announces every phase so its crystals can be placed`, () => {
            const boss = new BossController();
            assert.equal(boss.start(id, { seed: 5, lanes: 7 }), true);
            const started = [];
            const tick = () => {
                const result = boss.update(16, 1);
                if (result.phaseStarted) started.push(result.phaseStarted.id);
            };
            boss.timerMs = boss.definition.introMs + 1;
            tick();
            for (const phase of boss.definition.phases) {
                boss.timerMs = phase.telegraphMs + 1; tick();
                boss.timerMs = phase.surgeMs + 1; tick();
                assert.ok(boss.vulnerableMask > 0);
                boss.timerMs = phase.vulnerableMs + 1; tick();
            }
            assert.deepEqual(started, boss.definition.phases.map(p => p.id));
        });
    }
});
