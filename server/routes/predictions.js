import { Router } from 'express';
import { pool } from '../db/index.js';
import { OVERS } from '../game/rules.js';
import { BUCKETS } from '../game/scoring.js';
import { requireAuth } from '../middleware/auth.js';

export const predictionsRouter = Router();

predictionsRouter.param('id', (req, res, next, id) => {
  if (id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  next();
});

predictionsRouter.post('/:id/predictions', requireAuth, async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > OVERS
      || !BUCKETS.includes(bucket)) {
    return res.status(400).json({ error: `Send innings 1-2, over 1-${OVERS} and bucket ${BUCKETS.join(', ')}` });
  }

  const { rows: [last] } = await pool.query(
    'SELECT game_no, innings, over_no FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1',
    [req.params.id]
  );

  // the request has no game number, so work out which loop of the match it means
  let gameNo = last?.game_no ?? 1;
  const upcoming = !last || innings > last.innings || (innings === last.innings && over > last.over_no);
  if (!upcoming) {
    // during the very last over, the next over belongs to the next game
    const nextGame = last.innings === 2 && last.over_no === OVERS && innings === 1 && over === 1;
    if (!nextGame) return res.status(409).json({ error: 'That over has already started' });
    gameNo += 1;
  }

  try {
    // one statement: checks that the over has no ball yet and saves in the same step
    const { rows: [saved] } = await pool.query(
      `INSERT INTO predictions (user_id, match_id, game_no, innings, over_no, bucket)
       SELECT $1::int, $2::text, $3::int, $4::smallint, $5::smallint, $6::text
        WHERE NOT EXISTS (SELECT 1 FROM balls
                           WHERE match_id = $2 AND game_no = $3 AND innings = $4 AND over_no = $5)
       RETURNING innings, over_no AS over, bucket`,
      [req.user.id, req.params.id, gameNo, innings, over, bucket]
    );
    if (!saved) return res.status(409).json({ error: 'That over has already started' });
    res.status(201).json({ prediction: saved });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'You already predicted this over' });
    throw err;
  }
});

predictionsRouter.get('/:id/leaderboard', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id AS user_id, u.name, coalesce(sum(p.points), 0)::int AS points
       FROM predictions p JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1
      GROUP BY u.id, u.name
      ORDER BY points DESC, u.id
      LIMIT 50`,
    [req.params.id]
  );
  res.json({ leaderboard: rows.map((row, i) => ({ rank: i + 1, ...row })) });
});
