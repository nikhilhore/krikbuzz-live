import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, isLegal, OVERS } from '../game/rules.js';
import { generateGame } from '../game/generator.js';

const ball = (fields) => ({ runs_bat: 0, extras: 0, extra_type: null, wicket_type: null, ...fields });

test('wides and no-balls add runs but not legal balls', () => {
    const score = summarize([
        ball({ runs_bat: 4 }),
        ball({ extras: 1, extra_type: 'wide' }),
        ball({ runs_bat: 1, extras: 1, extra_type: 'noball' }),
    ]);
    assert.deepEqual(score, { runs: 7, wickets: 0, overs: '0.1', run_rate: 42 });
});

test('the same seed gives the same match', () => {
    assert.deepEqual(generateGame(), generateGame());
});

test('innings limits and the chase are respected', () => {
    for (let seed = 1; seed <= 500; seed++) {
        const game = generateGame(seed);
        const first = game.filter((b) => b.innings === 1);
        const second = game.filter((b) => b.innings === 2);
        for (const innings of [first, second]) {
            assert.ok(innings.filter(isLegal).length <= OVERS * 6);
            assert.ok(summarize(innings).wickets <= 10);
            assert.ok(innings.every((b) => b.batter && b.bowler));
        }
        // play stops as soon as the target is passed
        assert.ok(summarize(second.slice(0, -1)).runs <= summarize(first).runs);
    }
});