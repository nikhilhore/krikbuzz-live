import { WebSocketServer } from 'ws';
import { pool } from '../db/index.js';
import { ballEvents } from '../game/simulator.js';
import { toBall } from '../game/ball.js';
import { chatEvents } from '../routes/chat.js';

const MATCH_ID = 'demo';
const HISTORY_SIZE = 1500; // a little more than the 10 games kept in the database
const HEARTBEAT_MS = 30_000;
const MAX_BUFFERED = 8 * 1024 * 1024; // drop clients that can't keep up

export function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const clients = new Set();
  let history = []; // recent balls as { seq, text }, oldest first

  const lastSeq = () => history.at(-1)?.seq ?? 0;
  const remember = (ball) => history.push({ seq: ball.seq, text: JSON.stringify(ball) });

  async function loadNewBalls() {
    const { rows } = await pool.query(
      'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq',
      [MATCH_ID, lastSeq()]
    );
    rows.forEach((row) => remember(toBall(row)));
  }

  // new balls and new fans are handled one at a time, so nothing can overtake
  let queue = Promise.resolve();
  function enqueue(task) {
    queue = queue.then(task).catch((err) => console.error('WebSocket hub error:', err.message));
  }

  // send a fan everything they haven't had yet, straight from memory
  function flush(client) {
    if (client.ws.readyState !== client.ws.OPEN) return;
    if (client.ws.bufferedAmount > MAX_BUFFERED) return client.ws.terminate();
    let i = history.length;
    while (i > 0 && history[i - 1].seq > client.lastSeq) i--;
    for (; i < history.length; i++) {
      client.ws.send(history[i].text);
      client.lastSeq = history[i].seq;
    }
  }

  // read the database once at startup, not once per fan
  enqueue(loadNewBalls);

  wss.on('connection', (ws, req) => {
    // without this handler, one broken socket could crash the server
    ws.on('error', (err) => console.error('Socket error:', err.message));
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    const params = new URL(req.url, 'http://localhost').searchParams;
    const since = params.has('since') ? Number(params.get('since')) : null;
    const validSince = since === null || (Number.isInteger(since) && since >= 0 && since <= 2147483647);
    if (!validSince) return ws.close(1008, 'Bad since');
    if (params.get('matchId') !== MATCH_ID) return ws.close(1008, 'Match not found');

    enqueue(() => {
      if (ws.readyState !== ws.OPEN) return; // left while waiting
      const client = { ws, lastSeq: since ?? lastSeq() };
      clients.add(client);
      ws.on('close', () => clients.delete(client));
      flush(client);
    });
  });

  ballEvents.on('ball', (ball) => {
    const started = Date.now();
    enqueue(async () => {
      if (history.length && ball.seq === lastSeq() + 1) remember(ball);
      else if (ball.seq > lastSeq()) await loadNewBalls(); // fill a gap
      history = history.slice(-HISTORY_SIZE);
      clients.forEach(flush);
      const ms = Date.now() - started;
      if (ms > 500) console.warn(`Slow fan-out: ball ${ball.seq}, ${ms} ms, ${clients.size} fans`);
    });
  });

  // remove connections that died without saying goodbye (lost network)
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);

  wss.on('close', () => clearInterval(heartbeat));
  wss.on('error', (err) => console.error('WebSocket server error:', err.message));

  // chat goes to every connected fan over the same socket
  const sendChat = (message) => {
    const text = JSON.stringify(message);
    for (const ws of wss.clients) if (ws.readyState === ws.OPEN) ws.send(text);
  };
  chatEvents.on('message', sendChat);
  wss.on('close', () => chatEvents.off('message', sendChat));

  return wss;
}
