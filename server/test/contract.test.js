// Checks the API contract from the problem statement. Uses the local database.
import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { app } from '../app.js';
import { attachHub } from '../ws/hub.js';
import { bowlNextBall } from '../game/simulator.js';
import { pool } from '../db/index.js';

// these tests write data, so never run them against the live database
if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)) throw new Error('Tests need a local database');

const user = { email: `test-${Date.now()}@test.com`, password: 'password123', name: 'Test Fan' };
let server, wss, base, token;

before(async () => {
    server = app.listen(0); // any free port
    wss = attachHub(server);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://localhost:${server.address().port}`;
});

after(async () => {
    await pool.query('DELETE FROM users WHERE email = $1', [user.email]);
    wss.close();
    server.close();
    await pool.end();
});

const post = (path, body, auth) => fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: JSON.stringify(body),
});

test('health check', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.deepEqual(await res.json(), { status: 'ok' });
});

test('signup and login return a token and a fan user', async () => {
    const signup = await post('/api/auth/signup', { ...user, role: 'admin' });
    assert.equal(signup.status, 201);
    assert.equal((await signup.json()).user.role, 'fan'); // the role can't be chosen

    assert.equal((await post('/api/auth/signup', user)).status, 409);
    assert.equal((await post('/api/auth/login', { ...user, password: 'wrong-password' })).status, 401);

    const login = await post('/api/auth/login', user);
    assert.equal(login.status, 200);
    token = (await login.json()).token;
});

test('simulate is admin only', async () => {
    assert.equal((await post('/api/matches/demo/simulate', {})).status, 401);
    assert.equal((await post('/api/matches/demo/simulate', {}, token)).status, 403);
});

test('balls after seq arrive in order over REST and WebSocket', async () => {
    const first = await bowlNextBall();
    await bowlNextBall();

    const { balls } = await (await fetch(`${base}/api/matches/demo/balls?since=${first.seq}`)).json();
    assert.equal(balls[0].seq, first.seq + 1);

    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${first.seq - 1}`);
    const seqs = [];
    await new Promise((resolve, reject) => {
        ws.on('error', reject);
        ws.on('message', (data) => {
            const ball = JSON.parse(data);
            assert.equal(ball.type, 'ball');
            seqs.push(ball.seq);
            if (seqs.length === 3) resolve();
        });
        ws.once('open', () => bowlNextBall()); // one live ball after the replay
    });
    ws.close();
    assert.deepEqual(seqs, [first.seq, first.seq + 1, first.seq + 2]);
});