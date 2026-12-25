// Chat rules and API. Uses the local database and never calls the real AI.
import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { app } from '../app.js';
import { attachHub } from '../ws/hub.js';
import { isAbusive } from '../ai/moderation.js';
import { pool } from '../db/index.js';

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)) throw new Error('Tests need a local database');
process.env.AI_ENABLED = 'false';

const email = `chat-${Date.now()}@test.com`;
let server, wss, base, token, userId;

const post = (path, body, auth) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
  body: JSON.stringify(body),
});

before(async () => {
  server = app.listen(0);
  wss = attachHub(server);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
  const res = await post('/api/auth/signup', { email, password: 'password123', name: 'Chatter' });
  ({ token, user: { id: userId } } = await res.json());
});

after(async () => {
  await pool.query('DELETE FROM chat_messages WHERE user_id = $1', [userId]);
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  wss.close();
  server.close();
  await pool.end();
});

test('the AI decides, and its failure does not stop the chat', async () => {
  const enabled = true;
  assert.equal(await isAbusive('nasty thing one', { enabled, ask: async () => ({ abusive: true }) }), true);
  assert.equal(await isAbusive('lovely shot', { enabled, ask: async () => ({ abusive: false }) }), false);
  assert.equal(await isAbusive('any text', { enabled, ask: async () => { throw new Error('quota'); } }), false);
  assert.equal(await isAbusive('you idiot', { enabled, ask: async () => ({ abusive: false }) }), true);
});

test('chat reaches fans, blocks abuse and limits speed', async () => {
  const path = '/api/matches/demo/chat';
  assert.equal((await post(path, { text: 'hi' })).status, 401);

  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo`);
  await new Promise((resolve) => ws.once('open', resolve));
  const received = new Promise((resolve) => ws.on('message', (data) => {
    const message = JSON.parse(data);
    if (message.type === 'chat') resolve(message);
  }));

  assert.equal((await post(path, { text: 'What a shot' }, token)).status, 201); // 1
  assert.equal((await received).text, 'What a shot');
  ws.close();

  assert.equal((await post(path, { text: 'you idiot' }, token)).status, 422); // 2
  assert.equal((await post(path, { text: '   ' }, token)).status, 400); // not counted
  for (const text of ['three', 'four', 'five']) {
    assert.equal((await post(path, { text }, token)).status, 201);
  }
  assert.equal((await post(path, { text: 'six' }, token)).status, 429);
});
