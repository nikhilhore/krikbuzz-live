# Krikbuzz Live

A real-time cricket match centre. A built-in simulator plays a demo match (id `demo`) ball by ball, forever, and every connected fan receives each ball over a WebSocket.

**Live link:** https://krikbuzz-live-ddip.onrender.com
**Health check:** https://krikbuzz-live-ddip.onrender.com/api/health

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `Fan@Demo2026` |
| Admin | `admin@krikbuzz.test` | `Admin@Demo2026` |

These are demo accounts for evaluation only.

## Feature status

| Requirement | State |
|---|---|
| M1 Auth and roles | Done |
| M2 Live feed and scorecard | Done (API) |
| M3 Realtime and reconnect replay | Done |
| M4 Predictions and leaderboard | Not yet built |
| M5 Fan chat and moderation | Not yet built |
| M6 AI commentary and "Ask the match" | Not yet built |
| M7 Web client | Not yet built |
| G1 Redis pub/sub, G2 innings summary | Not yet built |
| Bonus | Not yet built |

## Stack

Node.js, Express 5, `ws`, PostgreSQL with `pg`, JWT and bcrypt. Tests use the Node test runner. Hosted on Render.

## Setup

You need Node.js (version in `.node-version`) and PostgreSQL.

```bash
git clone https://github.com/nikhilhore/krikbuzz-live.git
cd krikbuzz-live/server
npm install
createdb krikbuzz
psql -d krikbuzz -f db/schema.sql
cp .env.example .env    # then set JWT_SECRET
npm run dev
```

The server runs on http://localhost:3000 and starts bowling at once.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string used to sign tokens |
| `PORT` | Optional, defaults to 3000 |

To create an admin, sign up, run this, then log in again (the role is stored in the token):

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@krikbuzz.test';
```

## Tests

Stop `npm run dev`, then:

```bash
npm test
```

This runs unit and contract tests. Contract tests write data, so they refuse to run against a non-local database.

50-client fan-out check:

```bash
node scripts/fanout.js <base-url>      # live balls
node scripts/fanout.js <base-url> 0    # with full replay
```

## API

| Method and path | Auth | Result |
|---|---|---|
| `GET /api/health` | none | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email,password,name}` | none | `201` `{token,user}` |
| `POST /api/auth/login` `{email,password}` | none | `{token,user}` |
| `GET /api/matches` | none | `{matches}` with runs, wickets, overs, run rate |
| `GET /api/matches/:id/balls?since=<seq>` | none | `{balls}` after `seq` |
| `POST /api/matches/:id/simulate` | admin | Bowls the next ball at once |
| `WS /ws?matchId=demo&since=<seq>` | none | Missed balls first, then live balls |

Send tokens as `Authorization: Bearer <token>`.

```json
{
  "type": "ball", "seq": 42, "match_id": "demo", "game_no": 1, "innings": 1,
  "over": 7, "ball": 2, "batter": "Aarav Shah", "bowler": "Aditya Phadke",
  "runs_bat": 4, "extras": 0, "extra_type": null,
  "wicket_type": null, "player_out": null, "commentary": null
}
```

## Assumptions and limits

- Matches are 10 overs a side between fictional teams. Overs are numbered from 1.
- A ball is bowled every 2.5 seconds. `seq` keeps increasing across match loops.
- Replay covers about the last 50 minutes of play (10 games). Older balls are deleted.
- A WebSocket opened without `since` receives live balls only.
- Passwords are 8 to 72 characters.

## AI usage log

I used **Claude** (Anthropic) throughout. Claude explained concepts, proposed the plan and design, and wrote most of the backend code, tests and documentation. I set up the tools and services, added the code to the repository, ran it, tested it, deployed it and reported problems back.

| Date (2026) | Work done with Claude |
|---|---|
| 22 Dec | Requirements and plan, project setup, first deploy, database schema |
| 23 Dec | Auth and roles, validation, cricket rules, simulator, match APIs |
| 24 Dec | WebSocket hub and replay, load test, contract tests, documentation |

The 50-client test found that large replays failed or were slow. The fix was to replay from memory and shorten the replay window.

## Deployment

- Render web service and PostgreSQL. Build: `npm --prefix server install`. Start: `node server/index.js`.
- Health check path: `/api/health`.
- Run `server/db/schema.sql` once against the hosted database.
- Working versions are tagged in Git for rollback.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.
