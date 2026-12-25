import { useEffect, useState } from 'react';
import { api } from './api.js';
import { BUCKETS } from './buckets.js';
import { OVERS } from '../../server/game/rules.js';

function nextOver({ innings, over }) {
  if (over < OVERS) return { innings, over: over + 1 };
  return { innings: innings === 1 ? 2 : 1, over: 1 };
}

export function Predict({ last, user, token, onExpired, onLogout }) {
  const next = nextOver(last);
  const key = `${next.innings}-${next.over}`;
  const [result, setResult] = useState({}); // the message belongs to one over only

  async function pick(bucket) {
    try {
      await api('/api/matches/demo/predictions', { token, body: { ...next, bucket } });
      setResult({ key, message: `Locked in: ${bucket} runs` });
    } catch (err) {
      if (err.status === 401) return onExpired();
      setResult({ key, message: err.message });
    }
  }

  return (
    <section aria-labelledby="predict">
      <h2 id="predict">Runs in over {next.over}, innings {next.innings}?</h2>
      <div className="buckets">
        {BUCKETS.map((bucket) => (
          <button key={bucket} type="button" disabled={result.key === key} onClick={() => pick(bucket)}>
            {bucket}
          </button>
        ))}
      </div>
      <p role="status">{result.key === key ? result.message : '10 points if right, 3 if one step away.'}</p>
      <p className="who">
        Playing as {user.name}. <button type="button" className="link" onClick={onLogout}>Log out</button>
      </p>
    </section>
  );
}

// reloads shortly after each new over, when points have been given
export function Leaderboard({ overKey }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setRows((await api('/api/matches/demo/leaderboard')).leaderboard);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [overKey]);

  return (
    <section aria-labelledby="leaders">
      <h2 id="leaders">Leaderboard</h2>
      {failed && <p>The leaderboard didn’t load. It will retry next over.</p>}
      {!rows && !failed && <p>Loading…</p>}
      {rows?.length === 0 && <p>No predictions yet. Be the first.</p>}
      <ol className="leaders">
        {rows?.slice(0, 10).map((row) => (
          <li key={row.user_id}><span>{row.rank}. {row.name}</span><strong>{row.points}</strong></li>
        ))}
      </ol>
    </section>
  );
}
