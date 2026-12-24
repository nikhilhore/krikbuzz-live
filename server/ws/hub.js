import { WebSocketServer } from 'ws';
import { pool } from '../db/index.js';
import { ballEvents } from '../game/simulator.js';
import { toBall } from '../game/ball.js';

const HEARTBEAT_MS = 30_000;
const MAX_BUFFERED = 8 * 1024 * 1024; // drop clients that can't keep up

export function attachHub(server) {
    const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
    const clients = new Set();

    function send(client, ball) {
        if (client.ws.readyState !== client.ws.OPEN) return;
        if (client.ws.bufferedAmount > MAX_BUFFERED) return client.ws.terminate();
        client.ws.send(JSON.stringify(ball));
        client.lastSeq = ball.seq;
    }

    // everything this client hasn't received yet, oldest first
    async function sendMissed(client) {
        const { rows } = await pool.query(
            'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq',
            [client.matchId, client.lastSeq]
        );
        for (const row of rows) send(client, toBall(row));
    }

    // each client has its own queue, so a live ball can't overtake the replay
    function enqueue(client, task) {
        client.queue = client.queue.then(task).catch((err) => {
            console.error('WebSocket delivery failed:', err.message);
            client.ws.close(1011, 'Please reconnect');
        });
        return client.queue;
    }

    wss.on('connection', (ws, req) => {
        // without this handler, one broken socket could crash the server
        ws.on('error', (err) => console.error('Socket error:', err.message));

        const params = new URL(req.url, 'http://localhost').searchParams;
        const matchId = params.get('matchId');
        const since = params.has('since') ? Number(params.get('since')) : null;
        const validSince = since === null || (Number.isInteger(since) && since >= 0 && since <= 2147483647);
        if (!matchId || !validSince) return ws.close(1008, 'Bad matchId or since');

        const client = { ws, matchId, lastSeq: since ?? 0, queue: Promise.resolve() };
        // join BEFORE reading the database, so no ball can slip in between
        clients.add(client);
        ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; });
        ws.on('close', () => clients.delete(client));

        enqueue(client, async () => {
            const { rows: [match] } = await pool.query(
                `SELECT (SELECT coalesce(max(seq), 0) FROM balls WHERE match_id = $1) AS last_seq
           FROM matches WHERE id = $1`,
                [matchId]
            );
            if (!match) return ws.close(1008, 'Match not found');
            if (since === null) client.lastSeq = match.last_seq; // live balls only
            else await sendMissed(client);
        });
    });

    ballEvents.on('ball', (ball) => {
        const started = Date.now();
        const deliveries = [];
        for (const client of clients) {
            if (client.matchId !== ball.match_id) continue;
            deliveries.push(enqueue(client, async () => {
                if (ball.seq <= client.lastSeq) return; // already sent by the replay
                if (ball.seq > client.lastSeq + 1) await sendMissed(client); // fill a gap
                else send(client, ball);
            }));
        }
        // shows in the logs whether a slow ball was the server's fault
        Promise.all(deliveries).then(() => {
            const ms = Date.now() - started;
            if (ms > 500) console.warn(`Slow fan-out: ball ${ball.seq}, ${ms} ms, ${deliveries.length} fans`);
        });
    });

    // remove connections that died without saying goodbye (lost network)
    const heartbeat = setInterval(() => {
        for (const { ws } of clients) {
            if (!ws.isAlive) { ws.terminate(); continue; }
            ws.isAlive = false;
            ws.ping();
        }
    }, HEARTBEAT_MS);

    wss.on('close', () => clearInterval(heartbeat));
    wss.on('error', (err) => console.error('WebSocket server error:', err.message));
}