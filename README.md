# Krikbuzz Live

A mobile-first real-time cricket match centre with a live ball simulator, gapless WebSocket catch-up replay, full innings scorecard & Playing XI, over predictions & leaderboard, AI-moderated fan chat, and grounded AI commentary, innings summaries & voice Q&A.

- **Live Web App (Vercel):** https://krikkbuzz-rho.vercel.app
- **Live API & WebSocket (Render):** https://krikkbuzz-p8rh.onrender.com/api/health (`wss://krikkbuzz-p8rh.onrender.com/ws`)

## Highlights & Features Implemented

### Core Match Centre (M1–M7)
- **Auth & Role Enforcement (M1)**: JWT Bearer auth (`signup`, `login`, `/me`) with server-verified `fan` and `admin` roles.
- **Live Ball Engine & Scorecard (M2)**: Persistent MongoDB ball feed with monotonic `seq`, legal-ball-only overs (`0.1`..`10.0`), run rate, and an always-live `demo` simulator (`2.5s`/ball, looping across match cycles without resetting `seq`).
- **Gapless Real-Time WebSockets (M3)**: Native `ws` hub (`/ws?matchId=<id>&since=<seq>`) with single-serialization fan-out (`<1s` across 50+ concurrent clients) and buffered replay-to-live deduplication on reconnect.
- **Over Predictions & Leaderboard (M4)**: Bucket predictions (`0-5`, `6-10`, `11+`) locked once an over starts, unique DB constraint (1 prediction/fan/over), automatic scoring (`10` exact / `3` adjacent), and live leaderboard.
- **Moderated Fan Chat (M5)**: Real-time match chat with `5 msgs / 10s` sliding-window rate limit (`429`) and Gemini AI moderation (`422` block).
- **Grounded AI Commentary & Q&A (M6)**: Non-blocking async 1-line ball commentary (`gemini-3.5-flash-lite`) + deterministic DB-aggregated `MATCH_FACTS` JSON for "Ask the Match" (`gemini-3.6-flash`) with strict anti-hallucination refusal guardrails.

### Full Cricket Broadcast Enhancements (Added Beyond Core Spec)
- **2nd Innings Required Run Rate (`RRR`) & Chase Counter**: Live `RRR` and `Need X runs off Y balls` displayed dynamically during the chase.
- **Live At-the-Crease Strip**: Real-time **Striker\***, **Non-Striker**, and **Current Bowler** stats (`runs(balls)` and `wickets/runs (overs)`) in the sticky scoreboard header.
- **Full Scorecard & Playing XI Tab (`GET /api/matches/:id/scorecard`)**: Innings 1 & 2 batting cards (`R`, `B`, `4s`, `6s`, `SR`, dismissals), bowling figures (`O`, `R`, `W`, `Econ`), **Extras** (`wd`, `nb`, `b`, `lb`), **Yet to Bat**, **Fall of Wickets**, and full **11-player Squads** for both teams.

### Good-to-Have & Bonus Features
- **Multi-Instance WebSocket Scaling with Redis Pub/Sub (G1)**: `ioredis` pub/sub adapter (`REDIS_URL` optional) syncs ball & match events across 2+ backend instances with zero duplicate local deliveries, plus an atomic Redis Lua leader lock so only one instance ticks the `demo` simulator.
- **AI Innings Summary (G2)**: Automatically generates 3 grounded highlights when an innings ends, persists them on the match document, broadcasts via WebSocket (`innings_summary`), and renders an Innings Highlights card in the Live Feed.
- **Wicket Push Notifications**: Header toggle (`Alerts`) requests Notification permission and fires browser/Service Worker notifications (`WICKET!`) + in-app alert banner on live wickets (ignoring historical replay balls).
- **Offline PWA Scorecard**: `web/public/manifest.webmanifest`, `web/public/sw.js` (network-first cache for app shell & `/api/matches`), plus `localStorage` snapshot fallback (including scorecard & squads) so the scorecard still loads offline.
- **Voice "Ask the Match"**: Web Speech API (`SpeechRecognition`) mic input in `AskTab` that auto-submits spoken questions and reads grounded AI answers aloud via `speechSynthesis`.

## Tech Stack

- **Frontend (`web/`)**: Next.js (App Router, TypeScript, Tailwind CSS)
- **Backend (`server/`)**: Node.js, Express 5, native WebSockets (`ws`), TypeScript
- **Database**: MongoDB (Mongoose)
- **Pub/Sub Scaling (Optional G1)**: Redis (`ioredis`) for multi-instance WebSocket fan-out & simulator leader election
- **AI**: Google Gemini (`@google/genai` — `gemini-3.5-flash-lite` for commentary/moderation, `gemini-3.6-flash` for grounded Q&A)

## Project Structure

```text
├── server/
│   ├── src/
│   │   ├── config/env.ts
│   │   ├── db/models/         # User, Match, Ball, Prediction, ChatMessage
│   │   ├── middleware/        # requireAuth, requireAdmin, createRateLimiter
│   │   ├── routes/            # health, auth, matches, predictions, chat, ask
│   │   ├── services/          # cricket engine, simulator, wsHub, predictions, ai
│   │   └── utils/cricket.ts   # pure overs, run rate, legal delivery, bucket helpers
│   └── tests/                 # unit + contract + 50-client WS tests (Vitest)
└── web/
    ├── app/                   # Next.js App Router pages & styles
    ├── components/            # ScoreboardHeader, LiveFeedTab, ScorecardTab, PredictTab, ChatTab, AskTab, AuthModal
    ├── hooks/useMatchSocket.ts
    └── lib/                   # types & API client
```

## Local Setup & Running

### 1. Backend (`server/`)

Create `server/.env` from `server/.env.example`:

```env
PORT=4000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/krikbuzz?retryWrites=true&w=majority
JWT_SECRET=<random-64-char-hex>
GEMINI_API_KEY=<your-gemini-api-key>
ADMIN_EMAIL=admin@krikbuzz.live
ADMIN_PASSWORD=Admin@12345
CLIENT_ORIGIN=http://localhost:3000
# Optional (G1 multi-instance WebSocket scaling):
REDIS_URL=rediss://<user>:<pass>@<upstash-host>:6379
ENABLE_SIMULATOR=true
```

Install, build, and start:

```bash
cd server
npm install
npm run build
npm run dev
```

### 2. Frontend (`web/`)

Create `web/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_WS_URL=ws://localhost:4000/ws
```

Install and start:

```bash
cd web
npm install
npm run dev
```

Open **http://localhost:3000**.

## Running Automated Tests

Tests use `mongodb-memory-server` and run completely isolated from Atlas/external APIs (15/15 unit, contract, 50-client WS, replay, predictions, moderation, AI grounding, G1 2-instance Pub/Sub, G2 summary & scorecard tests passing):

```bash
cd server
npm test
```

## API & WebSocket Contract

| Endpoint / Channel | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | Creates `fan` user; returns `{ token, user }` |
| `POST /api/auth/login` | Public | Returns `{ token, user }` |
| `GET /api/matches` | Public | Lists matches including always-live `demo` |
| `GET /api/matches/:id/scorecard` | Public | Full batting/bowling scorecard, RRR, active batters/bowler, FoW & Playing XI |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls }` with `seq > since` ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls `seq > since`, then streams `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }`; locks on over start, 1 per fan/over |
| `GET /api/matches/:id/leaderboard` | Public | Ranked fan prediction leaderboard |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`; 5 msgs/10s limit (`429`), AI moderation (`422`) |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer }` strictly grounded in stored DB stats |
| `POST /api/matches/:id/simulate` | Admin | Admin-only simulation step/override (`401`/`403` enforced) |

## Architecture Walkthrough Notes

1. **How does a reconnecting fan get missed balls without gaps or duplicates?**
   On connecting to `/ws?matchId=<id>&since=<seq>`, the server immediately registers the socket in the match room with `replaying = true` and a per-client `pendingLive` buffer *before* querying MongoDB for `seq > since`. While historical balls stream, any newly arriving live balls go into `pendingLive`. Once replay completes, `pendingLive` is drained deduplicating against `lastSentSeq` before flipping `replaying = false`. Across `demo` match restarts, `cycle` increments while `seq` remains strictly monotonic.

2. **How do you prevent the AI from inventing stats?**
   `computeMatchFacts()` deterministically aggregates every batter, bowler, score, over, and recent delivery directly from MongoDB `balls` in Node.js. Gemini receives only that `MATCH_FACTS` JSON under strict system instructions forbidding outside knowledge or estimation, with an explicit refusal instruction when data is absent. Ball commentary is generated asynchronously *after* live WS broadcast so AI latency never blocks the feed.

3. **What breaks first at 100,000 concurrent fans, and how do we scale?**
   Single-process WebSocket memory/socket limits and MongoDB read storms when thousands of fans reconnect simultaneously. Fix: run multiple stateless WS gateway nodes behind a load balancer connected via **Redis Pub/Sub** for live fan-out, serve `since=<seq>` replay from a **Redis Sorted Set** cache of recent balls instead of hitting MongoDB per socket, and add MongoDB read replicas.
