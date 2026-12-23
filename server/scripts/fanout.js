// 50 fans at once. Usage: node scripts/fanout.js https://your-app.onrender.com
import WebSocket from 'ws';

const base = process.argv[2] || 'http://localhost:3000';
const CLIENTS = 50;
const SECONDS = 20;

const { matches } = await (await fetch(`${base}/api/matches`)).json();
const since = matches.find((m) => m.id === 'demo').last_seq;
const url = `${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;

const startedAt = Date.now();
const firstSeen = new Map();
let worstSpread = 0;

const fans = Array.from({ length: CLIENTS }, () => {
    const fan = { seqs: [], ws: new WebSocket(url) };
    fan.ws.on('message', (data) => {
        const { type, seq } = JSON.parse(data);
        if (type !== 'ball') return;
        fan.seqs.push(seq);
        const now = Date.now();
        if (!firstSeen.has(seq)) firstSeen.set(seq, now);
        // skip the first 3 s, while fans are still connecting
        if (now - startedAt > 3000) worstSpread = Math.max(worstSpread, now - firstSeen.get(seq));
    });
    fan.ws.on('error', (err) => console.error(err.message));
    return fan;
});

setTimeout(() => {
    const inOrder = fans.every((f) => f.seqs.every((seq, i) => seq === since + 1 + i));
    const counts = fans.map((f) => f.seqs.length);
    console.log(`balls per fan: ${Math.min(...counts)} to ${Math.max(...counts)}`);
    console.log(`no gaps or duplicates: ${inOrder}`);
    console.log(`slowest fan behind fastest: ${worstSpread} ms`);
    fans.forEach((f) => f.ws.close());
    const ok = inOrder && Math.min(...counts) > 0 && Math.max(...counts) - Math.min(...counts) <= 1 && worstSpread < 1000;
    console.log(ok ? 'PASS' : 'FAIL');
    process.exitCode = ok ? 0 : 1;
}, SECONDS * 1000);