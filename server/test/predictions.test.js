// Prediction rules and API. Uses the local database.
import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../app.js';
import { bowlNextBall } from '../game/simulator.js';
import { pointsFor, scoreOvers } from '../game/scoring.js';
import { OVERS } from '../game/rules.js';
import { pool } from '../db/index.js';

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)) throw new Error('Tests need a local database');

const email = `predict-${Date.now()}@test.com`;
let server, base, token, userId;

const call = (method, path, body) => fetch(base + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  body: body && JSON.stringify(body),
});

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
  const res = await call('POST', '/api/auth/signup', { email, password: 'password123', name: 'Predictor' });
  const data = await res.json();
  token = data.token;
  userId = data.user.id;
});

after(async () => {
  await pool.query('DELETE FROM predictions WHERE user_id = $1', [userId]);
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  server.close();
  await pool.end();
});

test('10 for the right bucket, 3 for the next one', () => {
  assert.equal(pointsFor('0-5', 5), 10);
  assert.equal(pointsFor('6-10', 6), 10);
  assert.equal(pointsFor('11+', 11), 10);
  assert.equal(pointsFor('6-10', 5), 3);
  assert.equal(pointsFor('0-5', 11), 0);
});

test('predictions lock, cannot repeat, and are scored after the over', async () => {
  const ball = await bowlNextBall();
  const next = ball.over < OVERS ? { innings: ball.innings, over: ball.over + 1 }
    : { innings: ball.innings === 1 ? 2 : 1, over: 1 };
  const path = '/api/matches/demo/predictions';

  const started = { innings: ball.innings, over: ball.over, bucket: '0-5' };
  assert.equal((await call('POST', path, started)).status, 409);
  assert.equal((await call('POST', path, { ...next, bucket: '7' })).status, 400);
  assert.equal((await call('POST', path, { ...next, bucket: '0-5' })).status, 201);
  assert.equal((await call('POST', path, { ...next, bucket: '11+' })).status, 409);

  // bowl until the predicted over is over
  let current = ball, seen = false;
  for (let i = 0; i < 40; i++) {
    current = await bowlNextBall();
    const inOver = current.innings === next.innings && current.over === next.over;
    if (seen && !inOver) break;
    seen ||= inOver;
  }
  await scoreOvers();

  const { rows: [row] } = await pool.query('SELECT points FROM predictions WHERE user_id = $1', [userId]);
  // stays null only if the innings ended before this over was bowled
  if (seen) assert.ok([0, 3, 10].includes(row.points));
  const { leaderboard } = await (await call('GET', '/api/matches/demo/leaderboard')).json();
  assert.ok(leaderboard.some((entry) => entry.user_id === userId));
});
