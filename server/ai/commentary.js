// One line of commentary per ball. Lines are written by the AI ahead of time and stored,
// so bowling a ball never waits for the AI. The same match repeats, so each line is paid for once.
import { pool } from '../db/index.js';
import { TEAMS } from '../game/teams.js';
import { aiAvailable, askModel } from './llm.js';

const BATCH = 25; // many balls per request saves quota
const MAX_TRIES = 3;
const lines = new Map();
const tries = new Map();

export const ballKey = (b) =>
  [b.innings, b.over_no, b.ball_no, b.batter, b.bowler, b.runs_bat, b.extras, b.extra_type, b.wicket_type].join('|');

// plain line from the ball data, used until the AI line exists
export function templateLine(b) {
  const total = b.runs_bat + b.extras;
  const runs = total === 1 ? '1 run' : `${total} runs`;
  if (b.wicket_type) return `OUT! ${b.bowler} gets ${b.batter}.`;
  if (b.extra_type === 'wide') return `${b.bowler} sprays it wide.`;
  if (b.extra_type === 'noball') return `No-ball from ${b.bowler}.`;
  if (b.extra_type) return `Off the pads, ${b.batter} takes a leg bye.`;
  if (total === 4) return `${b.batter} finds the boundary for four!`;
  if (total === 6) return `${b.batter} launches ${b.bowler} for six!`;
  return total ? `${b.batter} works ${b.bowler} away for ${runs}.` : `${b.bowler} keeps ${b.batter} quiet.`;
}

export const commentaryFor = (b) => lines.get(ballKey(b)) ?? templateLine(b);

// rejects a line that states something this one ball does not show
export function isSafeLine(line, b) {
  if (typeof line !== 'string' || !line.trim() || line.length > 160 || line.includes('\n')) return false;
  const total = b.runs_bat + b.extras;
  if ((line.match(/\d+/g) ?? []).some((n) => Number(n) !== total)) return false;
  if (/\b(century|fifty|hundred|thirty|forty|twenty|hat-?trick|consecutive|in a row)\b/i.test(line)) return false;
  if (!b.wicket_type && /\b(wicket|dismissed|lbw|stumped)\b/i.test(line)) return false;
  const others = TEAMS.flatMap((t) => t.players).filter((p) => p !== b.batter && p !== b.bowler);
  return !others.some((p) => line.includes(p));
}

const RULES = `You are a lively cricket commentator. You get a JSON list of balls.
Write one line of at most 20 words for each, using only that ball's data.
Never mention scores, totals, records, earlier balls, or anyone except that batter and bowler.
Reply only with JSON: {"lines":[{"id":0,"line":"..."}]}`;

async function fillMissing(script) {
  const missing = script.filter((b) => !lines.has(ballKey(b)) && (tries.get(ballKey(b)) ?? 0) < MAX_TRIES);
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH);
    const facts = batch.map((b, id) => ({
      id, batter: b.batter, bowler: b.bowler, runs_off_bat: b.runs_bat,
      extra_runs: b.extras, extra_type: b.extra_type, wicket: b.wicket_type,
    }));
    const reply = await askModel(RULES, JSON.stringify(facts), 30_000);
    batch.forEach((b) => tries.set(ballKey(b), (tries.get(ballKey(b)) ?? 0) + 1));

    for (const { id, line } of reply.lines ?? []) {
      const b = batch[id];
      if (!b || !isSafeLine(line, b)) continue;
      await pool.query(
        'INSERT INTO commentary_lines (ball_key, line) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [ballKey(b), line.trim()]
      );
      lines.set(ballKey(b), line.trim());
    }
    await new Promise((resolve) => setTimeout(resolve, 8000)); // stay under the per-minute limit
  }
}

// runs in the background; the match never waits for it
export async function startCommentary(script) {
  await pool.query('CREATE TABLE IF NOT EXISTS commentary_lines (ball_key TEXT PRIMARY KEY, line TEXT NOT NULL)');
  const { rows } = await pool.query('SELECT ball_key, line FROM commentary_lines');
  rows.forEach((row) => lines.set(row.ball_key, row.line));

  const fill = async () => {
    try {
      if (aiAvailable()) await fillMissing(script);
    } catch (err) {
      console.error('Commentary AI failed:', err.message);
    }
    setTimeout(fill, 10 * 60_000); // try the rest later
  };
  fill();
}
