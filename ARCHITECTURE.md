# Architecture

## Diagram

```mermaid
flowchart LR
  S[Simulator] -->|insert ball| DB[(PostgreSQL)]
  S -->|ball event| H[WebSocket hub]
  DB -->|history on start, gaps| H
  H -->|fan-out and replay| F[Fans]
  F -->|REST| A[Express API]
  A --> DB
```

One Node.js process runs the API, the WebSocket hub and the simulator.

| Path in `server/` | Responsibility |
|---|---|
| `index.js`, `app.js` | Startup, and the Express app (separate so tests can import it) |
| `routes/`, `middleware/`, `utils/` | Endpoints, token and role checks, input validation |
| `game/` | Cricket rules, match generator, simulator |
| `ws/hub.js` | Fan-out and replay |
| `db/` | Connection pool and schema |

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
| `matches` | Text id (`demo`), two teams, status |
| `balls` | Primary key `(match_id, seq)`; game, innings, over, ball, players, runs, extras, wicket, commentary |
| `predictions` | Unique per user, match, game, innings and over; bucket and points |
| `chat_messages` | Match, user, text, time |

`predictions` and `chat_messages` are created but not used yet. `game_no` separates one loop of the demo match from the next.

## Life of a ball

1. Every 2.5 s the simulator reads the last saved ball and works out the next one.
2. It inserts the ball. A queue stops the timer and the admin route bowling at the same moment.
3. It announces the ball, and the hub sends it to every connected fan.

## How a reconnecting fan gets missed balls

1. The fan connects with the last `seq` it saw.
2. The hub keeps recent balls in memory and sends everything after that `seq`.
3. New balls and new fans go through one queue, so a live ball can't overtake a replay and none can slip in between.
4. If the hub sees a jump in `seq`, it loads the missing balls from the database.

## Reliability

- After a restart the simulator resumes from the last saved ball and the hub reloads its history.
- A ping every 30 s removes dead connections. Clients that fall too far behind are dropped.
- During a deploy two copies can run briefly. The primary key rejects a duplicate ball.
- A monitor pings `/api/health` so the free web service doesn't sleep.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One process for everything | Simple to run and debug | Can't simply add instances: each would bowl |
| Plain `ws`, not Socket.IO | Matches the `/ws` contract | Reconnect logic is ours to write |
| Replay from memory | No database query per fan | Rebuilt on restart, held by each instance |
| Keep 10 games | Bounded memory and response size | Older balls can't be replayed |
| Scores calculated from balls | Score can't drift from the feed | Recalculated on each request |
| Fixed match seed | Reproducible and restart-safe | Every loop plays the same way |
| SQL with `pg`, no ORM | Queries are visible | No migration tool |
| JWT | No session storage | Role changes apply at next login; no revocation |
| Render free web service | No cost | Small CPU; large replays are slow |

## Keeping the AI from inventing numbers (planned)

Not built yet. Design: code and SQL compute every number, the model only puts it into words, and questions the data can't answer are refused. Commentary will be generated from ball data and sent after the ball, so it never delays the feed.

## What breaks first at 100,000 fans

The single hub process. It holds every connection and sends each ball to each fan in turn.

Reconnect storms are worst, because the data sent is missed balls times number of fans. In tests from one laptop against the live server with 50 clients:

| Replayed to each client | Gap between first and last client on live balls |
|---|---|
| Nothing | about 0.2 to 0.3 s |
| About 950 balls | 2.4 s |
| About 2,800 balls | about 15 s |

All 50 clients shared one connection, which adds to these delays. The replay window was then cut to about 1,300 balls.

To scale: run several hubs fed by Redis pub/sub, run the simulator in only one place, cache replay responses, and have clients reconnect after random delays.
