# Krikbuzz Live

A live cricket match centre with AI. A built-in simulator plays a demo match (id `demo`) ball by ball, forever. Every fan sees each ball live, predicts overs, chats and asks questions about the match.

**Live link:** https://krikbuzz-live-ddip.onrender.com
**Health check:** https://krikbuzz-live-ddip.onrender.com/api/health

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `Fan@Demo2026` |
| Admin | `admin@krikbuzz.test` | `Admin@Demo2026` |

Demo accounts for evaluation only.

## Feature status

| Requirement | State | Notes |
|---|---|---|
| M1 Auth and roles | Done | JWT, bcrypt, roles checked on the server |
| M2 Live feed and scorecard | Done | Older games are deleted, see limits |
| M3 Realtime and reconnect replay | Done | Native WebSocket |
| M4 Predictions and leaderboard | Done | |
| M5 Fan chat | Done | Rate limit and AI moderation |
| M6 AI commentary and "Ask the match" | Done | |
| M7 Product quality | Done | Mobile-first, loading, empty and error states, labels and live regions |
| G1 Redis pub/sub | Not built | Design in ARCHITECTURE.md |
| G2 Innings summary | Not built | |
| Bonus: voice "Ask the match" | Done | Needs a browser with speech recognition |
| Bonus: push notifications, offline PWA | Not built | |

## Stack

React with Vite, Node.js with Express 5, `ws`, PostgreSQL with `pg`, Google Gemini. Hosted on Render with a Supabase database.

## Setup

You need Node.js (version in `.node-version`) and PostgreSQL.

```bash
git clone https://github.com/nikhilhore/krikbuzz-live.git
cd krikbuzz-live
npm --prefix server install
npm --prefix client install
createdb krikbuzz
psql -d krikbuzz -f server/db/schema.sql
cp server/.env.example server/.env    # then set JWT_SECRET
```

Run the API and the web client in two terminals:

```bash
cd server && npm run dev     # http://localhost:3000
cd client && npm run dev     # http://localhost:5173
```

To run as deployed, build the client and open port 3000:

```bash
npm --prefix client run build
cd server && npm start
```

`server/.env.example`:

```
DATABASE_URL=postgresql://localhost:5432/krikbuzz
JWT_SECRET=replace-with-a-long-random-string
GEMINI_API_KEY=google-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
AI_ENABLED=true
PORT=3000
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string used to sign tokens |
| `GEMINI_API_KEY` | Optional. Without it, AI features use their fallbacks |
| `GEMINI_MODEL` | Optional, defaults to `gemini-3.5-flash-lite` |
| `AI_ENABLED` | Set to `false` to switch AI calls off |
| `PORT` | Optional, defaults to 3000 |

To create an admin, sign up, run this, then log in again:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@krikbuzz.test';
```

## Tests

Stop the dev server and use a local database:

```bash
cd server
npm test
```

This runs unit and contract tests. They never call the real AI. Tests that write data refuse a non-local database.

50-client WebSocket check:

```bash
node server/scripts/fanout.js <base-url>      # live balls
node server/scripts/fanout.js <base-url> 0    # with full replay
```

## API

| Method and path | Auth | Result |
|---|---|---|
| `GET /api/health` | none | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email,password,name}` | none | `201` `{token,user}` |
| `POST /api/auth/login` `{email,password}` | none | `{token,user}` |
| `GET /api/matches` | none | `{matches}` with runs, wickets, overs, run rate |
| `GET /api/matches/:id/balls?since=<seq>` | none | `{balls}` after `seq` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | user | `201`; `409` if locked or repeated |
| `GET /api/matches/:id/leaderboard` | none | `{leaderboard}` |
| `GET /api/matches/:id/chat` | none | Last 50 messages |
| `POST /api/matches/:id/chat` `{text}` | user | `201`; `429` too fast; `422` abusive |
| `POST /api/matches/:id/ask` `{question}` | user | `{answer}` |
| `POST /api/matches/:id/simulate` | admin | Bowls the next ball at once |
| `WS /ws?matchId=demo&since=<seq>` | none | Missed balls first, then live balls and chat |

Send tokens as `Authorization: Bearer <token>`. Every ball has `"type": "ball"` and an increasing `seq`. Chat messages on the socket have `"type": "chat"`.

## Assumptions and limits

- Matches are 10 overs a side between fictional teams. Overs are numbered from 1.
- A ball is bowled every 2.5 seconds. `seq` keeps increasing across match loops.
- The match comes from a fixed seed, so every loop plays the same way. A fan who has watched one loop could predict the next.
- Only about the last 50 minutes of balls (10 games) are kept.
- Predictions are accepted for any over that hasn't started, not only the very next one.
- "3 for the next one" is read as 3 points for a neighbouring bucket.
- "Ask the match" answers about the match being played now: score, batters, bowlers, wickets, boundaries, extras, run rate, target and last over. Anything else is refused.
- If the moderation AI is unavailable, only the word list applies.
- Chat text that passes the word list is sent to Gemini. Don't post personal information.

## AI usage log

**Coding assistant: Claude (Anthropic).** Claude explained concepts, proposed the plan and design, and wrote most of the code, tests and documentation. I set up the tools and services, added the code to the repository, ran and tested it, deployed it, and reported problems back.

| Date (Dec 2026) | Work done with Claude |
|---|---|
| 22 | Requirements, plan, setup, first deploy, database schema |
| 23 | Auth and roles, cricket rules, simulator, match APIs |
| 24 | WebSocket replay, load test, contract tests, move to Supabase, web client |
| 25 | Predictions, leaderboard, chat, moderation, AI commentary, "Ask the match", voice |
| 26 | Fixes to Ask and voice, documentation |

Problems found by testing and then fixed: large replays failing under 50 clients, "best bowler" being refused, a team's bowler question returning the other team, and voice input getting stuck.

**AI inside the product: Google Gemini**, for ball commentary, understanding questions and chat moderation.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.
