import { pool } from '../db/index.js';
import { ballEvents } from './simulator.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

export const bucketFor = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

// 10 for the right bucket, 3 for the one next to it
export function pointsFor(picked, runs) {
  const distance = Math.abs(BUCKETS.indexOf(picked) - BUCKETS.indexOf(bucketFor(runs)));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

// Scores every waiting prediction whose over has finished. Safe to run again and after a restart.
export async function scoreOvers(matchId = 'demo') {
  const { rows: overs } = await pool.query(
    `SELECT game_no, innings, over_no, sum(runs_bat + extras)::int AS runs
       FROM balls
      WHERE match_id = $1
        AND (game_no, innings, over_no) IN
            (SELECT game_no, innings, over_no FROM predictions WHERE match_id = $1 AND points IS NULL)
      GROUP BY game_no, innings, over_no
     HAVING count(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide'
                               AND extra_type IS DISTINCT FROM 'noball') = 6
         OR max(seq) < (SELECT max(seq) FROM balls WHERE match_id = $1)`,
    [matchId]
  );

  for (const over of overs) {
    for (const bucket of BUCKETS) {
      await pool.query(
        `UPDATE predictions SET points = $1
          WHERE match_id = $2 AND game_no = $3 AND innings = $4 AND over_no = $5
            AND bucket = $6 AND points IS NULL`,
        [pointsFor(bucket, over.runs), matchId, over.game_no, over.innings, over.over_no, bucket]
      );
    }
  }
}

export function startScoring() {
  ballEvents.on('ball', () => {
    scoreOvers().catch((err) => console.error('Scoring error:', err.message));
  });
}
