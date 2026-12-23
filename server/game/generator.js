import { OVERS, isLegal } from './rules.js';
import { TEAMS } from './teams.js';

// random numbers that repeat exactly for the same seed
function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Picks one outcome; the cut-off numbers are cumulative probabilities
function delivery(random) {
    const none = { runs_bat: 0, extras: 0, extra_type: null, wicket_type: null };
    const r = random();
    if (r < 0.04) return { ...none, extras: 1, extra_type: 'wide' };
    if (r < 0.05) return { ...none, extras: 1, extra_type: 'noball' };
    if (r < 0.07) return { ...none, extras: 1, extra_type: 'legbye' };
    if (r < 0.13) {
        const types = ['bowled', 'caught', 'lbw', 'stumped', 'runout'];
        return { ...none, wicket_type: types[Math.floor(random() * types.length)] };
    }
    // [runs, upper limit of the random number]
    const outcomes = [[0, 0.4], [1, 0.72], [2, 0.82], [3, 0.83], [4, 0.94], [6, 1]];
    const x = random();
    return { ...none, runs_bat: outcomes.find(([, upTo]) => x < upTo)[0] };
}

// Plays one innings until overs, wickets or the target run out
function playInnings(innings, random, target) {
    const batting = TEAMS[innings - 1].players;
    // the last five players of the other team take turns bowling
    const bowlers = TEAMS[2 - innings].players.slice(6);
    const balls = [];
    let striker = 0, nonStriker = 1, nextIn = 2;
    let runs = 0, legal = 0, wickets = 0;

    while (legal < OVERS * 6 && wickets < 10 && runs < target) {
        const overNo = Math.floor(legal / 6) + 1;
        const d = delivery(random);
        const ball = {
            innings,
            over_no: overNo,
            ball_no: (legal % 6) + 1,
            batter: batting[striker],
            bowler: bowlers[(overNo - 1) % bowlers.length],
            ...d,
            player_out: d.wicket_type ? batting[striker] : null,
        };
        balls.push(ball);
        runs += d.runs_bat + d.extras;
        if (isLegal(ball)) legal++;

        if (d.wicket_type) {
            wickets++;
            striker = nextIn++;
        } else if (d.runs_bat % 2 === 1 || d.extra_type === 'legbye') { // odd runs and leg byes change the striker
            [striker, nonStriker] = [nonStriker, striker];
        }
        // batters swap ends when an over finishes
        if (isLegal(ball) && legal % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
    }
    return { balls, runs };
}

// Same seed, same match: restarts stay consistent and commentary can be reused
export function generateGame(seed = 2026) {
    const random = seeded(seed);
    const first = playInnings(1, random, Infinity);
    const second = playInnings(2, random, first.runs + 1);
    return [...first.balls, ...second.balls];
}