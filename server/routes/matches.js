import { Router } from 'express';
import { pool } from '../db/index.js';
import { summarize } from '../game/rules.js';
import { toBall } from '../game/ball.js';
import { bowlNextBall } from '../game/simulator.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const matchesRouter = Router();

async function currentScore(match) {
    const { rows } = await pool.query(
        `SELECT * FROM balls WHERE match_id = $1
       AND game_no = (SELECT max(game_no) FROM balls WHERE match_id = $1)
     ORDER BY seq`,
        [match.id]
    );
    const teams = [match.team_a, match.team_b];
    const innings = [1, 2]
        .map((n) => ({ number: n, balls: rows.filter((b) => b.innings === n) }))
        .filter((i) => i.balls.length)
        .map((i) => ({ innings: i.number, batting_team: teams[i.number - 1], ...summarize(i.balls) }));
    return { innings, last_seq: rows.at(-1)?.seq ?? 0 };
}

matchesRouter.get('/', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM matches ORDER BY id');
    const matches = await Promise.all(rows.map(async (m) => ({ ...m, ...(await currentScore(m)) })));
    res.json({ matches });
});

matchesRouter.get('/:id/balls', async (req, res) => {
    const since = Number(req.query.since ?? 0);
    if (!Number.isInteger(since) || since < 0 || since > 2147483647) {
        return res.status(400).json({ error: 'since must be a whole number, 0 or more' });
    }
    const found = await pool.query('SELECT 1 FROM matches WHERE id = $1', [req.params.id]);
    if (!found.rowCount) return res.status(404).json({ error: 'Match not found' });

    const { rows } = await pool.query(
        'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq',
        [req.params.id, since]
    );
    res.json({ balls: rows.map(toBall) });
});

matchesRouter.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({ ball: await bowlNextBall() });
});