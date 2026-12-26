# Krikbuzz Live — System Architecture

## 1. High-Level Architecture Diagram

```mermaid
flowchart TB
  Fan["Mobile / Web Client (Next.js PWA)"]
  LB["Edge / Load Balancer"]
  WS1["API & WS Hub Instance 1 (Express 5 + ws)"]
  WS2["API & WS Hub Instance 2 (Express 5 + ws)"]
  Sim["Ball Simulator (2.5s loop, Redis Leader Lock)"]
  Redis["Redis Pub/Sub (ioredis) + Leader Lock"]
  DB[("MongoDB Atlas\nUsers, Matches, Balls, Predictions, Chat")]
  AI["Google Gemini\n3.5-flash-lite & 3.6-flash"]

  Fan -- "REST + WSS /ws?matchId=demo&since=seq" --> LB
  LB --> WS1
  LB --> WS2
  Sim --> WS1
  WS1 <--> |"Publish / Subscribe krikbuzz:ws:fanout"| Redis
  WS2 <--> |"Publish / Subscribe krikbuzz:ws:fanout"| Redis
  WS1 <--> DB
  WS2 <--> DB
  WS1 -- "Async commentary, moderation, grounded Q&A, summary" --> AI
```

### Text Flow Overview
1. **Live Ingestion**: The leader instance runs `startDemoSimulator(2500)` (gated by an atomic Redis Lua leader lock when `REDIS_URL` is configured). Each delivery acquires a per-match mutex (`runExclusive`), increments `Match.lastSeq`, updates scorecard state, and persists an immutable `Ball` document.
2. **Real-Time Fan-Out & Gapless Replay**: Immediately after DB write, `broadcastBall()` serializes the JSON payload once and pushes it to local WebSocket rooms while publishing to Redis (`krikbuzz:ws:fanout`) so peer instances deliver to their own clients within `<1s`. Reconnecting clients send `?since=<lastSeq>`; the hub buffers live events during the `seq > since` MongoDB query, drains deduplicated buffered balls, and transitions seamlessly to live mode.
3. **Non-Blocking AI & Grounding**: Ball commentary (`gemini-3.5-flash-lite`) and innings summaries (`gemini-3.6-flash`) run asynchronously *after* live WS broadcast. "Ask the Match" aggregates deterministic `MATCH_FACTS` JSON directly from MongoDB `balls` before invoking Gemini with strict refusal guardrails.

---

## 2. Data Model (MongoDB / Mongoose)

| Collection | Key Fields | Critical Indexes & Invariants |
| --- | --- | --- |
| `users` | `name`, `email`, `passwordHash`, `role` (`fan` \| `admin`) | Unique `{ email: 1 }`; server always enforces `role: "fan"` on public signup |
| `matches` | `_id` (`"demo"`), `title`, `oversLimit`, `status`, `cycle`, `lastSeq`, `currentInnings`, `teams`, `currentScore`, `innings1Score`, `inningsSummaries`, `target`, `resultText` | Monotonic `lastSeq` never resets across match restarts; `cycle` increments on new match |
| `balls` | `matchId`, `cycle`, `seq`, `innings`, `over`, `ballInOver`, `isLegal`, `runs`, `batterRuns`, `extras`, `extraType`, `isWicket`, `wicketType`, `batter`, `nonStriker`, `bowler`, `commentary`, `scorecard` | Unique `{ matchId: 1, seq: 1 }`; compound `{ matchId: 1, cycle: 1, innings: 1, over: 1 }`; only legal balls advance `overs` |
| `predictions` | `matchId`, `cycle`, `userId`, `userName`, `innings`, `over`, `bucket` (`0-5`\|`6-10`\|`11+`), `scored`, `points`, `actualRuns`, `actualBucket` | Unique `{ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }` prevents double predictions; locked once first ball of over exists |
| `chatMessages` | `matchId`, `userId`, `userName`, `text`, `createdAt` | `{ matchId: 1, createdAt: -1 }`; gated by 5/10s rate limit (`429`) and AI moderation (`422`) |

---

## 3. Key Trade-Offs & Scaling Decisions

| Decision | Chosen Approach | Alternative Considered | Why Chosen |
| --- | --- | --- | --- |
| **WebSocket Protocol** | Native `ws` at `/ws` | Socket.IO | Matches raw WebSocket test contract (`/ws?matchId=<id>&since=<seq>`) directly without custom framing overhead. |
| **Reconnect Catch-Up** | Server-side `replaying` flag + `pendingLive` buffer | Client-only deduplication | Guarantees zero gaps and zero duplicates for *any* WS client (including external test harnesses) during replay-to-live handoff. |
| **Simulator Looping** | Monotonic `lastSeq` + incrementing `cycle` | Resetting `seq` to `1` per match | Prevents `since=<seq>` clients from breaking or missing deliveries when the `demo` match loops. |
| **AI Grounding** | Deterministic MongoDB aggregation (`MATCH_FACTS` JSON) + strict refusal prompt | Raw ball-log RAG or LLM-computed math | LLMs miscount overs/run-rates; server-computed JSON ensures 100% numeric accuracy and deterministic fallback if quota is hit. |
| **AI Commentary Latency** | Detached async generation + `commentary_update` WS patch | Awaiting LLM before `broadcastBall` | Live ball latency stays `<50ms` regardless of LLM latency; only runs when `getConnectedClientCount > 0` to conserve quota. |
| **Multi-Instance Sync (G1)** | `ioredis` Pub/Sub + atomic Lua leader lock | Sticky sessions only / single node | Allows horizontal WS scaling across 2+ instances while ensuring only one leader ticks the `demo` simulator. |

---

## 4. What Breaks First at 100,000 Concurrent Fans?

1. **Single-Node Socket & Event-Loop Ceiling**: Holding 100k WebSocket descriptors on one Node process exhausts memory/file descriptors. *Mitigation*: Horizontally scale stateless WS gateway nodes behind an L7 load balancer using the built-in Redis Pub/Sub bus (`G1`).
2. **Reconnect Thundering Herd on MongoDB**: If 50k mobile fans drop during a tunnel/network blip and reconnect simultaneously with `?since=<seq>`, querying MongoDB `balls` per socket creates a read storm. *Mitigation*: Cache the current cycle's balls in a **Redis Sorted Set** (`ZRANGEBYSCORE` by `seq`) with MongoDB read replicas as cold fallback.
3. **LLM API Rate Limits on Chat**: Sudden wicket spikes trigger bursts of `POST /chat` moderation calls. *Mitigation*: Fast local blocklist pre-filter + per-user sliding-window rate limit (`5/10s`) before calling Gemini, plus graceful fallback on API throttling.
