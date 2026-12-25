import { EventEmitter } from 'node:events';
import { Router } from 'express';
import { pool } from '../db/index.js';
import { isAbusive } from '../ai/moderation.js';
import { requireAuth } from '../middleware/auth.js';

export const chatRouter = Router();
export const chatEvents = new EventEmitter(); // the WebSocket hub listens here

const LIMIT = 5;
const WINDOW_MS = 10_000;
const sent = new Map(); // user id -> times of their recent messages

function tooFast(userId, now = Date.now()) {
  const recent = (sent.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  const limited = recent.length >= LIMIT;
  if (!limited) recent.push(now);
  sent.set(userId, recent);
  return limited;
}

chatRouter.param('id', (req, res, next, id) => {
  if (id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  next();
});

chatRouter.get('/:id/chat', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.id, u.name, c.text, c.created_at FROM chat_messages c
       JOIN users u ON u.id = c.user_id
      WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`,
    [req.params.id]
  );
  res.json({ messages: rows.reverse() });
});

chatRouter.post('/:id/chat', requireAuth, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300 || text.includes('\0')) {
    return res.status(400).json({ error: 'Messages must be 1-300 characters' });
  }
  // counted before the AI check, so spam can't use up the AI quota
  if (tooFast(req.user.id)) {
    return res.status(429).json({ error: 'Slow down: 5 messages per 10 seconds' });
  }
  if (await isAbusive(text)) {
    return res.status(422).json({ error: 'That message looks abusive, so it was not sent' });
  }

  const { rows: [message] } = await pool.query(
    `WITH saved AS (
       INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3) RETURNING *
     )
     SELECT saved.id, u.name, saved.text, saved.created_at FROM saved JOIN users u ON u.id = saved.user_id`,
    [req.params.id, req.user.id, text]
  );
  chatEvents.emit('message', { type: 'chat', ...message });
  res.status(201).json({ message });
});
