import { Router } from 'express';
import { pool } from '../db/index.js';
import { buildAnswer, understand } from '../ai/ask.js';
import { requireAuth } from '../middleware/auth.js';

export const askRouter = Router();
const asked = new Map(); // user id -> times of recent questions

askRouter.post('/:id/ask', requireAuth, async (req, res) => {
  if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 200) {
    return res.status(400).json({ error: 'Ask a question of 1-200 characters' });
  }
  const now = Date.now();
  const recent = (asked.get(req.user.id) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return res.status(429).json({ error: 'Slow down: 10 questions a minute' });
  asked.set(req.user.id, [...recent, now]);

  const intent = await understand(question);
  const { rows } = await pool.query(
    `SELECT * FROM balls WHERE match_id = $1
        AND game_no = (SELECT max(game_no) FROM balls WHERE match_id = $1)
      ORDER BY seq`,
    [req.params.id]
  );
  res.json({ answer: buildAnswer(intent, question, rows) });
});
