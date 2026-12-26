import { useState } from 'react';
import { useLiveMatch } from './useLiveMatch.js';
import { session } from './api.js';
import Account from './Account.jsx';
import { Predict, Leaderboard } from './Predictions.jsx';
import Chat from './Chat.jsx';
import Ask from './Ask.jsx';
import { summarize, isLegal, OVERS } from '../../server/game/rules.js';
import { TEAMS } from '../../server/game/teams.js';

const HOW_OUT = { bowled: 'is bowled', caught: 'is caught', lbw: 'is out lbw', stumped: 'is stumped', runout: 'is run out' };
const STATUS = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting' };

// the short mark for the circle, and the words for the feed
function describe(ball) {
  const total = ball.runs_bat + ball.extras;
  const runs = total === 1 ? '1 run' : `${total} runs`;
  if (ball.wicket_type) return { mark: 'W', kind: 'wicket', text: `Wicket! ${ball.player_out} ${HOW_OUT[ball.wicket_type]}` };
  if (ball.extra_type === 'wide') return { mark: 'wd', kind: 'extra', text: `Wide, ${runs}` };
  if (ball.extra_type === 'noball') return { mark: 'nb', kind: 'extra', text: `No-ball, ${runs}` };
  if (ball.extra_type) return { mark: 'lb', kind: 'extra', text: `Leg bye, ${runs}` };
  if (total === 4) return { mark: '4', kind: 'four', text: 'Four!' };
  if (total === 6) return { mark: '6', kind: 'six', text: 'Six!' };
  return { mark: String(total), kind: 'plain', text: total ? runs : 'No run' };
}

function Mark({ ball }) {
  const { mark, kind } = describe(ball);
  return <span className={`mark ${kind}`} aria-hidden="true">{mark}</span>;
}

function Scoreboard({ game, innings }) {
  const last = game.at(-1);
  const score = summarize(innings);
  const first = summarize(game.filter((b) => b.innings === 1));
  const needed = first.runs + 1 - score.runs;
  const ballsLeft = OVERS * 6 - innings.filter(isLegal).length;

  return (
    <section className="board" aria-labelledby="batting">
      <h2 id="batting">{TEAMS[last.innings - 1].name}</h2>
      <p className="score">
        {score.runs}<span aria-hidden="true">/</span><span className="sr-only"> for </span>{score.wickets}
      </p>
      <p>Overs {score.overs} of {OVERS}. Run rate {score.run_rate}</p>
      {last.innings === 2 && (
        <p className="chase">
          {needed <= 0
            ? `${TEAMS[1].name} have won`
            : ballsLeft === 0 || score.wickets === 10
              ? needed === 1 ? 'Match tied' : `${TEAMS[0].name} won by ${needed - 1} runs`
              : `Need ${needed} from ${ballsLeft} balls. ${TEAMS[0].name} made ${first.runs}/${first.wickets}`}
        </p>
      )}
    </section>
  );
}

export default function App() {
  const { balls, status, chat } = useLiveMatch('demo');
  const [auth, setAuth] = useState(session.load);
  const changeAuth = (value) => { session.save(value); setAuth(value); };
  const last = balls.at(-1);
  const game = last ? balls.filter((b) => b.game_no === last.game_no) : [];
  const innings = last ? game.filter((b) => b.innings === last.innings) : [];
  const thisOver = last ? innings.filter((b) => b.over === last.over) : [];
  const bigMoment = last && ['wicket', 'four', 'six'].includes(describe(last).kind);

  return (
    <main>
      <header>
        <h1>Krikbuzz Live</h1>
        <p className={`status ${status}`} role="status">{STATUS[status]}</p>
      </header>

      {/* screen readers hear only the big moments, not every ball */}
      <p className="sr-only" aria-live="polite">{bigMoment ? describe(last).text : ''}</p>

      {!last && status !== 'reconnecting' && <p className="notice">Loading the match…</p>}
      {!last && status === 'reconnecting' && (
        <div className="notice">
          <p>Can’t reach the match. Check your connection; we’ll keep trying.</p>
          <button type="button" onClick={() => window.location.reload()}>Try now</button>
        </div>
      )}

      {last && (
        <>
          <Scoreboard game={game} innings={innings} />

          <section aria-labelledby="over">
            <h2 id="over">This over</h2>
            <ol className="over">
              {thisOver.map((b) => (
                <li key={b.seq}><Mark ball={b} /><span className="sr-only">{describe(b).text}</span></li>
              ))}
            </ol>
          </section>

          {auth ? (
            <Predict last={last} user={auth.user} token={auth.token}
              onExpired={() => changeAuth(null)} onLogout={() => changeAuth(null)} />
          ) : (
            <Account onLogin={changeAuth} />
          )}

          <Leaderboard overKey={`${last.game_no}-${last.innings}-${last.over}`} />

          <Ask auth={auth} onExpired={() => changeAuth(null)} />

          <Chat live={chat} status={status} auth={auth} onExpired={() => changeAuth(null)} />

          <section aria-labelledby="feed">
            <h2 id="feed">Ball by ball</h2>
            <ol className="feed">
              {[...innings].reverse().map((b) => (
                <li key={b.seq}>
                  <span className="when">{b.over - 1}.{b.ball}</span>
                  <Mark ball={b} />
                  <div>
                    <strong>{describe(b).text}</strong>
                    {b.commentary && <p className="commentary">{b.commentary}</p>}
                    <p>{b.bowler} to {b.batter}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
