# Web ↔ App feature parity

Goal: every feature of the Flutter app also exists on the web (`liveStreamMarketWeb`),
designed and wired to the real API (no demo data).

Status: ✅ done · 🟡 partial · ❌ missing

## Buying
- ✅ Marketplace, product detail, saved, buy-now checkout (Stripe)
- ✅ **Unpaid auction wins**: "Awaiting payment" on `/orders`, pay on `/orders/pay/[paymentId]`; the live room win card links there (2026-12-02)
- ✅ **Order tracking page** `/orders/[id]`: progress, timeline, tracking number, payment, address; rows on `/orders` link to it (2026-12-02)
- ✅ **Confirm delivery** (buyer "I received it" → `PATCH /orders/journey/:id` delivered)
- ✅ **Refund request** (5 reasons + details → `/refunds/request`; status from `/refunds/my-requests`)
- ✅ **Review the seller** after delivery (`POST /review`); profile reviews now read `/review/provider/:id` (they were on a wrong endpoint and field names)
- ❌ Seller side of refunds (`/refunds/seller-requests`, `/refunds/seller-disputes`)

## Live shows
- ✅ Live list, live room (Agora video, chat, bids, likes, reactions, tips, giveaway/spin events)
- ✅ **Host spin wheel** (2–4 prizes, server picks; prize goes onto the last lot winner's order from this show; every viewer's wheel spins and lands on the same prize) (2026-12-02)
- ✅ **Host giveaway** ("Give away" on each show item → random signed-in viewer, $0 order) (2026-12-02)
- ✅ Live room layout at 1024–1279px: the chat panel no longer covers the host's item buttons
- ✅ **Add a new item during a show** (host Add → "New item": photo, name, price, category, condition, giveaway; goes straight to Start auction or Run giveaway) (2026-12-02)
- ✅ **Per-show shipping** `/sell/shows` and `/sell/shows/[id]`: one box per buyer, awaiting-payment list, label via the shared ShipDialog (2026-12-02). Known backend issue: giveaway orders get a placeholder address (state "Pending"), so Shippo refuses the label (`address_to` 400).

## Selling
- ✅ Sell, new listing, go live, inventory, sold (labels, journey), seller apply and Stripe onboarding, earnings
- 🟡 Sold page labels mock-provider shipments "sample label" (`sell/sold/page.tsx`)

## Trades
- ✅ Trades, offers, trade detail, settlement pay, community vote
- ✅ **Trade status, pay my side, extra charge** (`/trades/[id]` rebuilt on `GET /trades/:id`: all items per side, stage progress, labels/tracking, fee+packing+shipping breakdown, 409 → add address; `/trades/[id]/pay` now redirects) (2026-12-02). Not verified end to end locally: the card form needs the matching Stripe key and payment marking needs the Stripe webhook.

## Social / account
- ✅ Messages, notifications (read and mark all), public profile (follow, reviews), settings
- 🟡 Notifications: no archive or delete (`PATCH /notifications/:id/archive`, `DELETE /notifications/:id`)
- ❌ Subscriptions (`/subscription` module)
- ❓ Check: user preferences, terms page, onboarding screens, category/discover browse

## Turn off demo data
`src/lib/demo.ts` `DEMO_DATA = true`. Fake data is shown for the marketplace, product, offers,
votes, seller profile, follow, reviews and favourites (`src/lib/resources.ts`). Turn it off once
the real data is checked.

## Local setup notes
- The web's `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (account `51NJLdJF…`) does not match the local
  backend's `STRIPE_API_SECRET` (account `51UcAUvE…`), and `backend/.env` has no
  `STRIPE_PUBLISHABLE_KEY`. Until the matching `pk_test_51UcAUvE…` is added, the Stripe card form
  fails to load locally (checkout, win payment, trade settlement).
