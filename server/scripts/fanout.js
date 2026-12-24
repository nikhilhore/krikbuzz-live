// 50 fans at once. Usage: node scripts/fanout.js <url> [since]
import WebSocket from 'ws';

const base = process.argv[2] || 'http://localhost:3000';
const CLIENTS = 50;
const SECONDS = 60;

const lastSeq = async () => {
    const { matches } = await (await fetch(`${base}/api/matches`)).json();
    return matches.find((m) => m.id === 'demo').last_seq;
};

const since = process.argv[3] === undefined ? await lastSeq() : Number(process.argv[3]);
const url = `${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;

const firstSeen = new Map();
let connected = 0;
let liveFrom = Infinity; // balls after this were bowled with all fans connected
let worstSpread = 0;
let timed = 0;

const fans = Array.from({ length: CLIENTS }, () => {
    const fan = { seqs: [], ws: new WebSocket(url) };
    fan.ws.on('open', async () => {
        if (++connected === CLIENTS) liveFrom = await lastSeq();
    });
    fan.ws.on('message', (data) => {
        const { type, seq } = JSON.parse(data);
        if (type !== 'ball') return;
        fan.seqs.push(seq);
        if (seq <= liveFrom) return;
        const now = Date.now();
        if (!firstSeen.has(seq)) firstSeen.set(seq, now);
        worstSpread = Math.max(worstSpread, now - firstSeen.get(seq));
        timed++;
    });
    fan.ws.on('error', (err) => console.error(err.message));
    return fan;
});

setTimeout(() => {
    const inOrder = fans.every((f) => f.seqs.every((seq, i) => i === 0 || seq === f.seqs[i - 1] + 1));
    const ends = fans.map((f) => f.seqs.at(-1) ?? 0);
    const counts = fans.map((f) => f.seqs.length);
    console.log(`connected: ${connected}, balls per fan: ${Math.min(...counts)} to ${Math.max(...counts)}`);
    console.log(`no gaps or duplicates: ${inOrder}`);
    console.log(`slowest fan behind fastest: ${worstSpread} ms (over ${timed} deliveries)`);
    fans.forEach((f) => f.ws.close());
    const ok = connected === CLIENTS && inOrder && timed > 0
        && Math.max(...ends) - Math.min(...ends) <= 1 && worstSpread < 1000;
    console.log(ok ? 'PASS' : 'FAIL');
    process.exitCode = ok ? 0 : 1;
}, SECONDS * 1000);