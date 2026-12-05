# AREIS vs Whatnot: comparison and roadmap (5 December 2026)

Whatnot's side is based on public sources: their help center, engineering blog and an AWS case study. Their pages blocked direct reading, so some claims come from search excerpts.
AREIS's side comes from reading our own code (backend, web, Flutter app).
**The percentages are judgement, not measurements.**

## Where we stand

| Area | Whatnot | AREIS today | Strength (estimate) |
|---|---|---|---|
| Live video | Several WebRTC vendors (AWS IVS and others), under 0.5 s latency, OBS/WHIP from a laptop, two cameras on a phone, every show recorded | Agora (good WebRTC). App viewers get ultra-low latency, web viewers only low latency. Phone camera only, no recording, and the 2-hour token is never renewed, so long shows lose video | **55%** |
| Auction engine | One server process per lot owns the clock. Counter-bid timer or sudden death. Private max bid on by default, pre-bids | Atomic bids. **Fixed today:** server-owned clock, real winner charged, atomic anti-snipe, sudden death. Missing: max bid, pre-bids, bid history | **65%** (was ~45%) |
| Show formats | Auction, Buy It Now, flash sale, giveaways with rules, breaks (random / pick your spot), surprise sets | Auction, Buy It Now, giveaway, spin wheel. No breaks or flash sales | **50%** |
| Seller tools | Seller Hub: plan a show, build its item list ahead, CSV import, rehearsal mode, co-host on a second device, moderators | Scheduling, show item list, add items live, combined shipping per buyer. No moderators, co-host, analytics or CSV | **45%** |
| Chat and safety | Slow mode, mute words, moderators, chat filters, remove a user from the show | Rate limit, report, block. No host mute, ban or timeout, no word filter, no pinned messages | **35%** |
| Discovery | Machine-learning feed refreshed hourly, Following feed, alerts for followed sellers, saved searches, bookmarks | Live list sorted by "celebrity, then newest", go-live push to followers, saved shows. No feed ranking, no live search, no saved searches | **35%** |
| Payments | Card, Apple Pay, Klarna/Affirm, tips, fast payouts | Card, Google Pay in the app, saved cards, auto-charge on a win, tips, Stripe Connect. No Apple Pay | **60%** |
| Trust | ID checks for sellers (Persona/Stripe), authentication partners, buyer protection, recorded shows as evidence | Stripe seller onboarding, refund and dispute flows | **45%** |
| Scale | Built for 583,000 viewers in one show (Elixir/Phoenix, Kafka) | One Node server. Redis is optional, and timers run on every server | **25%** |
| Trades (our own) | Not offered | Card-for-card trades, community vote | **AREIS ahead** |

**Overall (estimate): about 50% of Whatnot's strength for live auctions.**
- Trades are unique to us.
- The biggest gaps are video, moderation, discovery and scale.

## What to do, in order

### A. Streaming that is easy and professional (highest impact)
1. **Recording and replays:** Agora Cloud Recording to S3. Buyers can watch a show they missed, sellers have evidence for disputes, and every show becomes a short clip.
2. **Token renewal:** handle `token-privilege-will-expire` → `renewToken` in the app and on the web, and stop video from ending at 2 hours.
3. **Same latency on the web as in the app:** set the web viewer to ultra-low latency (`level: 2`), add connection-state handling, and rejoin the socket room after a reconnect.
4. **Simple "Go live" flow:**
   - camera and microphone check;
   - a preview before going live;
   - a "Practice show" (rehearsal) only the seller sees;
   - one tap to flip the camera, plus an option for two cameras at once.
5. **OBS / laptop streaming for serious sellers:** a stream key using Agora Media Gateway (RTMP/SRT ingest), so sellers can use a real camera, overlays and a card-grading table view.
6. **Co-host / second device:** a helper runs lots and pins items while the seller talks.
7. **Live overlays:** the current lot, price, timer and top bidder drawn on the video, which also shows up in clips and replays.

### B. Share a show with anyone, without friction
1. **One link that always works:** `www.areisco.com/live/<id>`.
   - With the app installed, it opens the app (Universal Links / App Links).
   - Without the app, it opens the web live room directly. Guests can watch, and signing in is asked only for bidding or chat.
   - Today the app shares `api.areisco.com/live/<id>`, which only tries the `culturecards://` app link. **Someone without the app gets nowhere.**
   - `www.areisco.com/.well-known/apple-app-site-association` and `assetlinks.json` return 404, so Universal Links are not set up.
2. **Preview cards on WhatsApp, Facebook and Messenger:** show title, host, cover image and "LIVE now" through Open Graph on the web page (the web live page has no metadata today).
3. **Share at the right moments:** "Share" after going live, after a big win, and a referral credit when a friend joins through your link.
4. **Show trailer / countdown page** for scheduled shows, with "Remind me" for guests by email.

### C. Auctions on a par with Whatnot
1. **Private max bid** (on by default) and **pre-bids** before a show, plus a `Bid` collection for bid history.
2. **Count down on the server's clock in the app and on the web:** `serverNow` is now sent, so the clients only need to use it.
3. **Sudden death switch on the web host screen** (the app already has it).
4. **Breaks (random spot / pick your spot)** and **flash sales**, the core formats for trading cards.
5. **Giveaway rules:** followers only, must be present, can't be cancelled once started.

### D. Moderation and chat
1. Host and moderator actions: mute, timeout, remove from show, slow mode, blocked words, pinned message.
2. Move chat into its own collection with a time limit (it is an ever-growing array inside the show today).

### E. Marketplace and home
1. **Home page as a feed:**
   - "Live now";
   - "Starting soon";
   - "From sellers you follow";
   - one row per category;
   - "Ending soon" Buy It Now items.

   Rank by viewers, follows and recent sales, not just newest.
2. **Search across shows, sellers and items** with a proper index (Atlas Search or the `$text` index), filters (price, condition, graded / PSA), and **saved searches with alerts**.
3. **Product page:** more photos with zoom, a graded-card badge (PSA/BGS number), price history of similar sales, seller rating and shipping time.
4. **Seller storefront:** banner, pinned items, upcoming shows, reviews, all on one page.
5. **Faster first view:** render public pages on the server (product, profile, live) so they appear before JavaScript loads. This also helps Google and link previews.

### F. Trust and payments
1. Seller ID verification (Stripe Identity), "Verified seller" badges, buyer protection described on every product page.
2. Apple Pay (app and web) and the default card for auto-charge on a win. That charge should use an idempotency key and include shipping and tax, which is 0 today.
3. Lock down or remove the old `POST /payment/create-payment-intent`, which takes an amount from the client and uses EUR.

### G. Scale (before big shows)
1. Database in the same region as the server (see PERFORMANCE_AUDIT_2026-12.md).
2. Redis required in production: Socket.IO adapter, auction close timers and locks in Redis/BullMQ so several servers can run.
3. Rate-limit bids per user, not per IP.
4. Debounce viewer-count updates; send `live-streams-changed` only to people on list screens.

## Done today (5 December 2026, not yet deployed)
Backend `c6b470e` (branch `fix/live-auction`) and web `ad4990c`:
- The server closes each lot on its own clock, not the host's phone.
- The real winner and price are charged, never an outbid buyer at an old price.
- Bids and the anti-snipe extension are checked atomically against the timer.
- Sudden death works end to end (the app already sent it).
- Socket bids no longer send `new-bid` twice.
- `serverNow` is in the bid and lot events.

Ten local checks passed: on-time close without the host, correct winner and price, late bid refused, anti-snipe, sudden death, early host close held, two equal bids at once, and a last-moment top bid charged.
