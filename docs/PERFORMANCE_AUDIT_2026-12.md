# AREIS web performance audit — December 2026

Scope: www.areisco.com (Next.js on Vercel) and api.areisco.com (Express + MongoDB on EC2 us-east-1).
No load testing was run against production, and no production data or settings were changed.

Every number below is marked as one of these:
- **Measured**: we measured it.
- **Simulated**: measured locally with a 200 ms database round trip added.
- **Estimate**: not measured.

## Summary

The website itself is fast. The slowness comes from the API.

Each database query takes about **0.2 s** to come back from the API server. Several endpoints ran their queries one after another, so the waits added up. The likely cause is that the database runs in a different region from the EC2 server, but **this is not confirmed**.

The changes below cut the slowest endpoints to between a third and a fifth of their time in simulation. They need no infrastructure change and return the same responses as before.

## What was measured on production (from Bangladesh, ~250 ms from the US)

| What | Result | Kind |
|---|---|---|
| Web page time to first byte (Vercel CDN) | 36–43 ms | Measured |
| Time from page start until the last API response finishes | 2.7–3.4 s | Measured |
| Slowest endpoint: `GET /users/profile` | 1.6–2.4 s | Measured |
| Duplicate API requests on a page | none found on any page | Measured |
| Marketplace layout shift (CLS) | 0.187, caused by the giveaway banner arriving at ~2 s | Measured |
| API protocol | HTTP/1.1 with gzip, behind nginx | Measured |
| LCP | could not be measured reliably (hidden test frame) | — |

## Root cause

The API server waits about 0.2 s for each database round trip (inferred from production timings; reproduced locally with a lag proxy, which gave matching numbers).

Each endpoint costs roughly the number of sequential queries times 0.2 s. For example, the old `/users/profile` made about 6 queries one after another, which works out to about 1.2 s.

## Changes made (committed locally, not pushed)

### Backend: branch `perf/audit`, commit `9cce3c7`

- `user.service.ts`: the user stats (trades, reviews, followers, following) now run in parallel. The profile, stats and upcoming shows also run in parallel. The public profile still returns 404 for a missing user.
- `giveaway.service.ts` `getMyStatus`: the user and the active config load in parallel.
- New file `category.cache.ts`: the category list is kept in memory for 60 s. It is cleared after every category create, update and delete.
- `product.service.ts`: category lookups use that cache. An unknown category falls back to the original query.

### Web: branch `feat/web-app-parity`, commit `d749645`

- `useApi.ts`: a stale-while-revalidate cache. A page you return to shows its last data at once while a fresh copy loads. The cache is:
  - in memory only, never in storage;
  - per account, and cleared on sign-out;
  - limited to 5 minutes and 100 entries.

  A failed background refresh keeps the old data on screen, unless the session has expired.
- `GiveawayCard.tsx`: a placeholder the same size as the banner holds its place while it loads.

## Before and after (simulated, 200 ms database round trip, median of 5)

| Endpoint | Before | After |
|---|---|---|
| `GET /users/:id/public` (profile page) | 1.03 s | **0.21 s** |
| `GET /users/profile` (own account) | 1.27 s | **0.45 s** |
| `GET /products?limit=20` (marketplace) | 0.62 s | **0.42 s** |
| `GET /products/:id` (product page) | 0.62 s | **0.41 s** |
| `GET /giveaway/my-status` | 0.86 s | **0.65 s** |
| Other endpoints checked (config, category, streams, reviews, notifications, chat, trades, orders) | unchanged | unchanged |

How the changes were checked:
- **Regression:** for 12 endpoints, the old and new JSON responses were identical (measured).
- **Category cache:** a create, rename or delete shows up on the next read (measured).
- **Marketplace CLS on localhost:** 0 at 375 px and 1280 px across 4 loads. This was with a fast local API. Production may still shift a little when the "Upcoming shows" strip arrives after the listings; measure it again after deploy.
- **Revisits:** a page you return to shows its data with no skeleton (measured).

Expected on production (**estimate**): profile pages about 0.8 s faster and your own account about 0.8 s faster. Product and marketplace pages about 0.2 s faster.

## Production after deploy (5 December 2026, from Bangladesh)

Time from request to first byte, after the connection is open (includes one ~0.25 s network round trip), median of 5 (measured):

| Endpoint | Time |
|---|---|
| `GET /users/public/:id` | 0.48 s |
| `GET /products/:id` | 0.70 s |
| `GET /products?limit=20` | 1.00 s |
| `GET /category`, `GET /giveaway/config` (one query each) | 0.48 s |

There is no per-endpoint production baseline from before, so these are not a before/after comparison. On the marketplace, the slowest calls are still `/auctions/streams?status=scheduled` (~2 s) and `/giveaway/my-status` (~2 s), which makes them the next candidates.

## Remaining issues, ranked

| Priority | Issue | Proposed fix | Risk / approval |
|---|---|---|---|
| **P0** | Every database round trip costs ~0.2 s, which points to the database and API being in different regions (unconfirmed) | First confirm it: a read-only GitHub workflow on the server that reports the MongoDB ping, the Atlas region, CPU and RAM, and the nginx config. If confirmed, move Atlas to us-east-1 (AWS N. Virginia) or move EC2 next to Atlas. | High. This is an infrastructure change, so it needs approval and a maintenance window. Roll back by keeping the old cluster until the new one is verified. Expected effect (estimate): most endpoints under 0.1 s. |
| P1 | The auth middleware does one `users.findOne` on every request, which adds ~0.2 s to every signed-in call | A short (5–10 s) per-process cache of the user lookup, cleared on ban, role change or password change | Security-sensitive: it delays the effect of a ban by up to the cache time. Not done; needs a decision. |
| P1 | Other endpoints still make sequential queries (orders/user ~0.66 s, list endpoints ~0.42 s) | Run them in parallel endpoint by endpoint, or use `$facet` for count plus page | Low |
| P2 | nginx serves HTTP/1.1 | Enable HTTP/2 and upstream keepalive | Low to medium: server config, needs access and approval. Roll back by restoring the config file. |
| P2 | The "Upcoming shows" strip arrived last (~2 s) and pushed the page down: CLS 0.187 on production after the first deploy (measured) | A placeholder of the strip's exact height while it loads (319 px phone, 342 px desktop, measured) | Low. Done in a follow-up commit |
| P3 | No performance monitoring | Response-time logging per route (p50/p95), Vercel Speed Insights for real-user LCP, INP and CLS | Low |
| P3 | Load testing | Run k6 or Artillery against a staging copy, never production | Needs a staging environment |

## Rollback

Both changes are single commits:
- Web: revert `d749645`. Vercel redeploys automatically.
- Backend: revert `9cce3c7`. EC2 redeploys automatically.

Neither changes data or the database schema.

## Not done (rules of the audit)

- No load test against production.
- No production data, Stripe, database or server settings changed.
- No infrastructure changes. Those wait for approval.
