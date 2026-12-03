# AREIS performance, data-fetching and scalability audit

Date: 2026-12-03. Scope: Flutter app (`lib/`), web (`liveStreamMarketWeb/`), backend (`backend/src`), MongoDB, and Socket.IO.
Method: a full read of the code, plus measurements against the local backend (port 5010, local Mongo) with the iPhone simulator.
Nothing here touched production data.

## 1. Already fixed during the audit (security P0s found on the way)

| # | Problem | Where | Status |
|---|---|---|---|
| S1 | Any logged-in user could read or post in **any** chat by its id | `message.service.ts` | Fixed and verified locally (outsider read and write now 403). Backend `efc46ad`, **not deployed** |
| S2 | `GET /users/public/:id` (no login needed) returned the **password hash**, OTP state, email, Stripe ids and device token | `user.service.ts` | Fixed and verified (guest and other users see no private fields; the owner keeps their own). Backend `683c300`, **not deployed** |
| S3 | Giveaway winners endpoint (public) returned winners' email, phone and address | `giveaway.service.ts` | Only staff see contact details now. `683c300` |
| S4 | Anyone could open another user's notification by id | `notification.service.ts` | Ownership check added. `efc46ad` |
| S5 | Uploads were written to disk before the auth check on `POST /message` | `message.routes.ts` | Auth runs first now. `efc46ad` |
| S6 | Sign-out left the socket connected, so the next user on the phone got the previous user's live events | `profile_controller.dart`, `socket_service.dart` | Fixed and verified on the simulator (buyer goes offline at sign-out; the seller's login opens a fresh socket). App `5b8a81d` |
| S7 | Starting a chat from a profile posted to `POST /chat`, which does not exist (404) | `message_details_controller.dart` | Uses `POST /chat/:userId` now. `5b8a81d` |

## 2. Measured baseline (local, before any performance work)

- **Cold start of the buyer app: 31 API requests in 15 s.** Duplicates:
  - `notifications/my` ×4
  - `category?limit=100` ×3
  - `streams?status=scheduled` ×3
  - `chat`, `users/profile`, `orders/user` and `live-stream/user` ×2 each
- Slowest call: `orders/history?limit=1` at **583 ms**. It loads every order and settlement, then slices in JavaScript.
- **Idle cost:** `streams?status=live` is polled every 30 s by every open app, on every tab and in the background (`home_controller.dart:402`). A `live-streams-changed` socket event already exists.

These numbers are the "before" for the phases below. Each phase is measured again the same way.

## 3. Findings by priority

### P0: correctness, security, or cost that grows with every user

| Area | Problem | Where |
|---|---|---|
| Backend | No shared cap on `limit` or `page`; `limit=100000` is accepted everywhere | `paginationHelper.ts`, `QueryBuilder.ts` |
| Backend | Raw `req.query` goes into `find()` (`?x[$ne]=` operator injection), and `searchTerm` goes into `$regex` unescaped (ReDoS, full scans) | `QueryBuilder.ts:20,31-56`, `user.service.ts:182`, `payment.service.ts:559`, `chat.service.ts` |
| Backend | The User model has no `select:false` on `password` or `authentication`, so any un-scoped populate can leak them again (S2 was one case) | `user.model.ts` |
| App | Marketplace downloads 100 products and filters on the phone, then makes **one `/users/:id` call per product** (N+1). The grid is an eager Column, not a lazy sliver | `bidshwap_controller.dart:279,299-340`, `bidshwap_screen.dart:249` |
| App | All four tab controllers start at launch (IndexedStack). That plus duplicated fetches gives the 31-request cold start | `main_screen`, `profile_controller.dart:94-105` |
| Realtime | Sockets with a stale or missing token still connect as anonymous; socket auth is never enforced with `io.use` | `socketHelper.ts` |

### P1: slow or unbounded today, breaks at scale

| Area | Problem | Where |
|---|---|---|
| Backend | Unpaginated lists: `/order/user`, `/order/history` (paged in JS), trade offers, chat list, **full message history on every chat open**, saved shows, `/auction/streams` (50 with full inventory) | services listed in the backend report |
| Backend | Missing indexes on hot paths: `Order.paymentIntentId` (checked on every order create, and should be unique), `Payment.orderId` / `metadata.checkoutSessionId` (`$or` → full scan on every webhook), `Subscription.lastWebhookEventId` (full scan on **every** Stripe event), `User.blockedUsers` (every `/streams` call), `{buyerId,createdAt}` / `{sellerId,createdAt}` on Order, and **no indexes at all** on Review | models |
| Backend | Order create checks then inserts with no unique index, so a double tap can create two orders | `order.service.ts:157,229` |
| Backend | Cron jobs (ship-deadline refunds, auction sweeper, reminders) run in every instance with no lock; a second instance would duplicate refunds | cron files |
| Backend | 50 MB JSON body limit; uploads buffered in memory up to 30 MB × 10 files | `app.ts:73`, `fileUploadHandler.ts:83` |
| Backend | One global rate limit (1000 per 15 min) and none stricter on login, OTP or forgot-password | `app.ts:58` |
| Backend | Dashboard N+1: about 100 queries for 50 users, plus one query per product and per category | `dashboard.service.ts` |
| Backend | Going live fans out notifications and pushes to every follower in one unbounded `Promise.all` | `notification.integration.ts:226` |
| Realtime | No missed-message sync after reconnect, no client message id (idempotency), no failed or retry state | app and web chat |
| Realtime | One order event triggers about 7 HTTP refetches; "seen" is sent through 3 paths | app controllers |
| App | Many unpaginated lists (notifications, chat, offers, orders, my products, reviews). No search debounce or stale-response guard | various controllers |
| App | 64 `Image.network` uses with no `cacheWidth` (full-size decode); the `CustomNetworkImage` wrapper exists but is unused. `base64Decode` runs in `build()` in 17 places | widgets |
| App | Push permission is awaited before `runApp` (slow first frame). `AgoraLiveController` is created permanently and fetches a list nobody uses | `main.dart:87` |
| Web | `useApi` has no cache or dedup. Marketplace "load more" refetches `limit=PAGE_SIZE*page` (quadratic). `streams.get` downloads the whole list to find one stream | `liveStreamMarketWeb/src/lib` |
| Web | The socket is rebuilt on token refresh while the old one keeps its handlers; rooms are not rejoined after reconnect | web socket provider |

### P2: worth doing, lower impact

- Backend:
  - `countDocuments` runs alongside every paginated public list.
  - Ratings are averaged by loading every review.
  - `express-session` uses MemoryStore in production; `morgan('dev')` is on in production.
  - An email is sent inside an open Mongo transaction (`payment.service.ts:284`).
  - `sharp` resizing and the invoice PDF run inside the request.
  - Invalid FCM tokens are never pruned.
  - Tip confirm can broadcast twice.
- Device tokens:
  - Stored as one field per user.
  - Not cleared on server-side logout.
  - Not removed from the previous owner when another user logs in on that device.
- App:
  - `Get.put` inside `build()` in about 18 screens.
  - TextEditingControllers are never disposed.
  - A new `http` client is created per call.
  - The unread count is computed from only 10 items.
- Web:
  - `next/image` is not used.
  - Every page is a client component.
  - App-shell badges are never refreshed.

### P3: polish

- Pushes awaited inline on trade-accept.
- `dataRetentionCron` re-anonymizes every deleted user every day.
- Cross-node `fetchSockets()` per stream every 60 s in the stale-stream sweeper (only matters with Redis).

## 4. Implementation plan (phased, each phase verified before the next)

Every phase follows the same rules:
- Business logic stays as it is.
- Phases are measured before and after with the same method as section 2.
- Each phase is tested locally on the simulator and web first.
- Nothing is deployed without approval.

**Index creation on the production database is a production change.** It is listed separately and needs explicit approval. Indexes are built in the background, and no data is modified or migrated.

| Phase | What | Expected effect | Risk |
|---|---|---|---|
| **0 — Deploy security fixes** | Push backend `efc46ad` and `683c300` (S1–S5) | Closes live data leaks | Low: verified locally |
| **1 — Backend safety rails** | Shared pagination helper with a max limit (for example 50) and capped page; escape search regex; whitelist filter and sort keys; `select:false` on password and authentication | Stops `limit=100000`, operator injection and ReDoS, and prevents future secret leaks | Low to medium: response shapes stay the same |
| **2 — Indexes (needs approval)** | Order `paymentIntentId` (unique sparse) plus buyer and seller by date; Payment `orderId` and checkoutSessionId; Subscription `lastWebhookEventId`; User `blockedUsers`; Review indexes; Product default-feed index | Removes full collection scans on webhooks, checkout and feeds | Low: additive, background build |
| **3 — App startup and polling** | Remove duplicated startup fetches; load tab data lazily on first visit; replace the 30 s live poll with the existing socket event (and pause it in the background); stop awaiting push permission before `runApp` | Cold start from 31 requests to roughly 12–15 (to be measured); no idle polling | Medium |
| **4 — Marketplace** | Server-side filter, search and pagination; seller info populated in the same query (no N+1); lazy sliver grid; debounced search | One request per page instead of 1 + N | Medium |
| **5 — Chat at scale** | Paginate messages (newest 30, load older on scroll) and the chat list; unread-count endpoint; resync after reconnect; client message id for dedup; enforce socket auth with `io.use` | Chat open no longer grows with history length | Medium |
| **6 — Images and lists** | `CustomNetworkImage` with `memCacheWidth` everywhere; paginate notifications, orders, offers and reviews; decode base64 once | Lower memory use and smoother scrolling | Low |
| **7 — Web** | Request cache and dedup in `useApi`; fix quadratic "load more"; single-stream endpoint; socket lifecycle fix; `next/image` | Fewer duplicate requests, faster navigation | Medium |
| **8 — Ops** | Cron lock (Redis) or a single worker; stricter auth rate limits; smaller JSON limit; Mongo-backed sessions; FCM token pruning | Safe to run more than one instance | Medium: needs a deploy plan |

## 5. Feature matrix (current state)

| Feature | Paginated | Server filter/search | Cached / deduped | Realtime |
|---|---|---|---|---|
| Home feed / live shows | Partly | Yes | No (polled every 30 s) | Socket event exists, unused for this |
| Marketplace | No (100 at once, filtered on the client) | No | No | — |
| Product detail | — | — | No | — |
| Chat list | No | Regex, unescaped | No | Yes (per-user rooms) |
| Messages | No (full history) | — | No | Yes: typing, delivered/seen, presence |
| Notifications | Backend yes, app no | — | No (fetched 4× at start) | Push plus socket |
| Orders (buyer / history) | No / in JS | — | No | Socket refresh (about 7 calls) |
| Trades / offers | No | — | No | Yes |
| Reviews | Backend yes, app no | — | No | — |
| Followers / following | Yes, no limit cap | — | No | — |
| Profile (other user) | — | — | Small in-memory user cache | Presence |
| Admin dashboard | Mixed | — | No | — |

## 6. Phase 2 index plan (awaiting approval)

How it is applied: each index is declared in its Mongoose schema. Mongoose `autoIndex` is on, so the server builds missing indexes when it starts after the deploy.
- All of these are **additive and non-unique**. No data is changed, and no existing index is dropped.
- MongoDB builds them online; reads and writes keep working during the build.
- Production data is small today, so each build should take seconds.

| Collection | New index | Query it serves (file) | Today without it |
|---|---|---|---|
| subscriptions | `{lastWebhookEventId: 1}` sparse | Dedup check on **every** Stripe event (`subscription/webhook.service.ts:16`) | Full collection scan per event |
| payments | `{orderId: 1}` | Order history `$or` (`orderHistory.service.ts:87`) | One `$or` branch without an index means the whole query scans |
| payments | `{"metadata.checkoutSessionId": 1}` sparse | Checkout webhook `$or` (`payment/webhook.service.ts:167,361`) | Full scan on every checkout webhook |
| orders | `{paymentIntentId: 1}` sparse | Duplicate-order check on every order create (`order.service.ts:157,229`) | Full scan per order |
| orders | `{buyerId: 1, createdAt: -1}`, `{sellerId: 1, createdAt: -1}` | My orders, order history (`order.service.ts:378`, `orderHistory.service.ts:117`) | Single-field index plus an in-memory sort |
| users | `{blockedUsers: 1}` | "Who blocked me" on every stream list (`auction.service.ts:386`) | Full users scan per request |
| reviews | `{reviewee: 1, createdAt: -1}`, `{reviewer: 1}`, `{orderId: 1}`, `{tradeOfferId: 1}` | Seller reviews, rating, "already reviewed?" (`review.service.ts`, `user.service.ts:29`) | No indexes at all on this collection |
| products | `{createdAt: -1}`, `{sellerId: 1, createdAt: -1}` | Default feed (sorted by newest), "my products" | Default feed filter is `$ne`, so no index fits |
| tradeoffers | `{senderId: 1, createdAt: -1}`, `{receiverId: 1, createdAt: -1}` | Sent and received offers (`trade.service.ts:214`) | Single-field index plus an in-memory sort |
| follows | `{followingId: 1, createdAt: -1}`, `{followerId: 1, createdAt: -1}` | Follower and following lists | In-memory sort |

**Not in this phase:**
- `orders.paymentIntentId` is **not** made unique yet. Three code paths create orders with it (normal checkout, the auction webhook and the auction confirm), so production might already hold a duplicate, and a unique build would fail. First run a read-only duplicate count on production, then decide.
- The P2 indexes (TradeSettlement, AuctionItem, LiveStream, Token TTL, Support) come later.

**Verification before push:**
- Build the indexes locally.
- Run `explain()` on each query above and confirm it changes from `COLLSCAN` (or an in-memory `SORT`) to `IXSCAN`.
- Run the app smoke test.

**After deploy:** check that each index exists in production, from the server logs or a read-only `getIndexes()`.
