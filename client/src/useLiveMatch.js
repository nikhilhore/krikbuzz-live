import { useEffect, useState } from 'react';

const KEEP = 300; // more balls than one whole game has
const STALE_MS = 10_000; // a ball is due every 2.5 s, so silence means trouble

// Keeps a WebSocket open and returns the latest balls plus the connection state
export function useLiveMatch(matchId) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [chat, setChat] = useState([]); // messages that arrived while connected

  useEffect(() => {
    let ws = null;
    let since = null; // last seq we received
    let failures = 0;
    let run = 0; // lets an old, slow attempt know it has been replaced
    let retryTimer, staleTimer;

    function drop() {
      run++;
      clearTimeout(retryTimer);
      clearTimeout(staleTimer);
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = null;
        ws.close();
        ws = null;
      }
    }

    function reconnect() {
      drop();
      setStatus('reconnecting');
      // wait longer after each failure; the random part stops fans returning all at once
      const delay = Math.min(10_000, 1000 * 2 ** failures++) + Math.random() * 1000;
      retryTimer = setTimeout(connect, delay);
    }

    function expectBall() {
      clearTimeout(staleTimer);
      staleTimer = setTimeout(reconnect, STALE_MS);
    }

    async function connect() {
      const mine = ++run;
      expectBall();
      if (since === null) {
        try {
          const res = await fetch('/api/matches');
          const { matches } = await res.json();
          if (mine !== run) return;
          since = Math.max(0, matches.find((m) => m.id === matchId).last_seq - KEEP);
        } catch {
          if (mine === run) reconnect();
          return;
        }
      }
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${protocol}://${window.location.host}/ws?matchId=${matchId}&since=${since}`);
      ws.onopen = () => setStatus('live');
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'chat') setChat((old) => [...old, message].slice(-50));
        if (message.type !== 'ball' || message.seq <= since) return;
        since = message.seq;
        failures = 0;
        expectBall();
        setBalls((old) => [...old, message].slice(-KEEP));
      };
      ws.onclose = reconnect;
    }

    // come back at once when the phone regains its network
    function online() {
      drop();
      failures = 0;
      connect();
    }

    window.addEventListener('online', online);
    connect();
    return () => {
      window.removeEventListener('online', online);
      drop();
    };
  }, [matchId]);

  return { balls, status, chat };
}
