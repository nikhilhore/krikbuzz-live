# Architecture

## Diagram

```mermaid
flowchart LR
  F[React web client]
  subgraph Server[One Node.js process]
    A[Express API]
    H[WebSocket hub]
    S[Simulator]
    C[Commentary writer]
  end
  DB[(PostgreSQL on Supabase)]
  G[Gemini]

  F -->|REST| A
  H -->|balls and chat| F
  A --> DB
  S -->|insert ball| DB
  S -->|ball event| H
  A -->|chat event| H
  DB -->|history, gaps| H
  C -->|lines in advance| G
  C --> DB
  C -->|line from memory| S
  A -->|moderation, question intent| G
```

| Path | Responsibility |
|---|---|
| `server/index.js`, `app.js` | Startup, and the Express app (separate so tests can import it) |
| `server/routes/`, `middleware/`, `utils/` | Endpoints, token and role checks, validation |
| `server/game/` | Cricket rules, match generator, simulator, prediction scoring |
| `server/ws/hub.js` | Fan-out and replay |
| `server/ai/` | Gemini client, commentary, questions, moderation |
| `client/src/` | Screens and the reconnecting WebSocket hook |

## Data model

```mermaid
erDiagram
  matches ||--o{ balls : has
  matches ||--o{ predictions : has
  matches ||--o{ chat_messages : has
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : sends
```

| Table | Key columns and rules |
|---|---|
| `users` | Unique email, bcrypt hash, role `fan` or `admin` |
| `matches` | Text id, two teams, status |
| `balls` | Primary key `(match_id, seq)`; game, innings, over, players, runs, extras, wicket, commentary |
| `predictions` | Unique per user, match, game, innings and over; bucket and points |
| `chat_messages` | Match, user, text, time |
| `commentary_lines` | Ball facts as key, one AI line each |

Scores are never stored. They are calculated from `balls`. `game_no` separates one loop of the demo match from the next.

## Life of a ball

1. Every 2.5 s the simulator reads the last saved ball and works out the next.
2. It takes a commentary line from memory and inserts the ball. A queue stops the timer and the admin route bowling together.
3. It announces the ball. The hub sends it to every fan, and finished overs are scored.

## Reconnecting without missing a ball

1. The client remembers the last `seq` and connects with `since`.
2. The hub keeps recent balls in memory and sends everything after that `seq`.
3. New balls and new fans pass through one queue, so a live ball can't overtake a replay.
4. A jump in `seq` is filled from the database.

The client retries with growing delays, and treats 10 seconds of silence as a lost connection.

## Predictions

- The server works out which game loop a request means, because the request has no game number.
- One SQL statement checks that the over has no ball and inserts, so locking has no separate check step.
- A unique constraint blocks a second prediction.
- After each ball, finished overs are scored: 10, 3 or 0. Unscored rows are picked up after a restart.

## Chat

A limit of 5 messages per 10 seconds is checked first, so spam can't use the AI quota. A word list blocks obvious abuse, then Gemini judges the rest. If Gemini fails, chat stays open with the word list only.

## How the AI is stopped from inventing numbers

**Ask the match:** the model only chooses what is being asked, from a fixed list. Code calculates every number from stored balls and writes the sentence. Common leader questions skip the model, keywords take over if it fails, and questions outside the data are refused.

**Commentary:** lines are written ahead of time from ball data only, so the live feed never waits. A line is rejected if it has a wrong number, a milestone, a wicket that didn't happen or another player's name. A template line is used until an AI line exists. The demo match repeats, so lines are reused.

## Reliability

- After a restart the simulator resumes from the last saved ball.
- Dead sockets are removed by a 30 s ping, and very slow clients are dropped.
- During a deploy two copies can run briefly. The primary key rejects a duplicate ball.
- A monitor pings `/api/health` so the free service doesn't sleep.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One process | Simple to run and debug | Can't just add instances: each would bowl |
| Plain `ws` | Matches the `/ws` contract | Reconnect logic is ours |
| Replay from memory | No database query per fan | Rebuilt on restart, one copy per instance |
| Keep 10 games | Bounded memory and responses | Older balls are lost |
| Fixed match seed | Restart-safe, commentary reused | Outcomes repeat each loop |
| Commentary in advance | No delay, little quota | Not written live |
| AI picks intent only | No invented numbers | Narrower range of questions |
| Moderation fails open | Chat survives AI outages | Some abuse could pass |
| Rate limits in memory | No extra service | Reset on restart, per instance |
| JWT | No session storage | No revocation; role changes need a new login |
| Free hosting | No cost | Small CPU, provider limits |

## What breaks first at 100,000 fans

The single hub process. It holds every connection and sends each ball to each fan in turn.

Reconnect storms are worst, because the data sent is missed balls times number of fans. In an earlier test with 50 clients on one laptop, replaying about 2,800 balls to each delayed live balls by about 15 s, while live-only delivery stayed within about 0.3 s. The replay window was then cut to about 1,300 balls.

To scale: run several hubs fed by Redis pub/sub, run the simulator in only one place, serve replay from a shared cache, move rate limits to Redis, and have clients reconnect after random delays.
