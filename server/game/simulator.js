import { EventEmitter } from 'node:events';
import { pool } from '../db/index.js';
import { generateGame } from './generator.js';
import { toBall } from './ball.js';
import { commentaryFor } from '../ai/commentary.js';

const MATCH_ID = 'demo';
// 2.5 s leaves a margin under the 3 s requirement
const INTERVAL_MS = 2500;
// Old games are deleted so the database doesn't fill up
// about 50 minutes of play: any reconnect within this gets every missed ball
const KEEP_GAMES = 10;
const script = generateGame();

// Announces each saved ball; the WebSocket hub listens here
export const ballEvents = new EventEmitter();

// works out the next ball from what is already saved, so restarts are safe
async function saveNextBall() {
    const { rows: [last] } = await pool.query(
        'SELECT seq, game_no FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1',
        [MATCH_ID]
    );

    let seq = 1, gameNo = 1, index = 0;
    if (last) {
        const { rows: [{ count }] } = await pool.query(
            'SELECT count(*)::int AS count FROM balls WHERE match_id = $1 AND game_no = $2',
            [MATCH_ID, last.game_no]
        );
        seq = last.seq + 1;
        gameNo = last.game_no;
        index = count;
        if (index >= script.length) {
            gameNo += 1;
            index = 0;
        }
    }

    const b = script[index];
    const { rows: [row] } = await pool.query(
        `INSERT INTO balls (match_id, seq, game_no, innings, over_no, ball_no, batter, bowler,
                        runs_bat, extras, extra_type, wicket_type, player_out, commentary)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [MATCH_ID, seq, gameNo, b.innings, b.over_no, b.ball_no, b.batter, b.bowler,
            b.runs_bat, b.extras, b.extra_type, b.wicket_type, b.player_out, commentaryFor(b)]
    );

    // at the start of a new game, delete very old ones
    if (index === 0) {
        await pool
            .query('DELETE FROM balls WHERE match_id = $1 AND game_no <= $2', [MATCH_ID, gameNo - KEEP_GAMES])
            .catch((err) => console.error('Cleanup failed:', err.message));
    }
    return toBall(row);
}

// balls are bowled one at a time, even if the admin and the timer ask together
let queue = Promise.resolve();

export function bowlNextBall() {
    const result = queue.then(async () => {
        const ball = await saveNextBall();
        ballEvents.emit('ball', ball);
        return ball;
    });
    queue = result.catch(() => { });
    return result;
}

// setTimeout after each ball, so slow saves never overlap
export function startSimulator() {
    const tick = async () => {
        const started = Date.now();
        try {
            await bowlNextBall();
        } catch (err) {
            console.error('Simulator error:', err.message);
        }
        setTimeout(tick, Math.max(0, INTERVAL_MS - (Date.now() - started)));
    };
    tick();
}
