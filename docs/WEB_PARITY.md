# Web ↔ App feature parity

Goal: every feature of the Flutter app also exists on the web (`liveStreamMarketWeb`),
designed and wired to the real API (no demo data).

Status: ✅ done · 🟡 partial · ❌ missing · ➖ not needed

## Buying
- ✅ Marketplace, product detail, saved, buy-now checkout (Stripe)
- ✅ **Unpaid auction wins**: "Awaiting payment" on `/orders`, pay on `/orders/pay/[paymentId]`; the live room win card links there (2026-12-02)
- ✅ **Order tracking page** `/orders/[id]`: progress, timeline, tracking number, payment, address; rows on `/orders` link to it (2026-12-02)
- ✅ **Confirm delivery** (buyer "I received it" → `PATCH /orders/journey/:id` delivered)
- ✅ **Refund request** (5 reasons + details → `/refunds/request`; status from `/refunds/my-requests`)
- ✅ **Review the seller** after delivery (`POST /review`); profile reviews now read `/review/provider/:id` (they were on a wrong endpoint and field names)
- ✅ **Seller refunds and chargebacks** `/sell/refunds` (requests on the seller's sales, ARIES decision, Stripe disputes with deadline) (2026-12-02)

## Live shows
- ✅ Live list, live room (Agora video, chat, bids, likes, reactions, tips, giveaway/spin events)
- ✅ **Host spin wheel** (2–4 prizes, server picks; prize goes onto the last lot winner's order from this show; every viewer's wheel spins and lands on the same prize) (2026-12-02)
- ✅ **Host giveaway** ("Give away" on each show item → random signed-in viewer, $0 order) (2026-12-02)
- ✅ Live room layout at 1024–1279px: the chat panel no longer covers the host's item buttons
- ✅ **Add a new item during a show** (host Add → "New item": photo, name, price, category, condition, giveaway; goes straight to Start auction or Run giveaway) (2026-12-02)
- ✅ **Per-show shipping** `/sell/shows` and `/sell/shows/[id]`: one box per buyer, awaiting-payment list, label via the shared ShipDialog (2026-12-02).
- ✅ **Giveaway winner's address** (2026-12-03): a giveaway uses the winner's saved address; with none, the order starts "N/A" and the winner gets a notification plus a live-room card to add it. Buyers add or change it on `/orders/[id]` (`PATCH /shipping/orders/:id/address`, carrier-verified, applied to every unshipped order from that show, saved for next time). Sellers see "Waiting for address" on the show box and in the ship dialog, get a notification when it is added, and the label cannot be bought before. Also covers older auction wins that never had an address.

## Selling
- ✅ Sell, new listing, go live, inventory, sold (labels, journey), seller apply and Stripe onboarding, earnings
- ✅ Test labels are marked: every label records `shipment.test` (mock, Shippo test token, EasyPost test mode) and the ship dialog says "Test label, not real postage". With live Shippo keys the note disappears on its own.

## Trades
- ✅ Trades, offers, trade detail, settlement pay, community vote
- ✅ **Trade status, pay my side, extra charge** (`/trades/[id]` rebuilt on `GET /trades/:id`: all items per side, stage progress, labels/tracking, fee+packing+shipping breakdown, 409 → add address; `/trades/[id]/pay` now redirects) (2026-12-02). Not verified end to end locally: the card form needs the matching Stripe key and payment marking needs the Stripe webhook.

## Social / account
- ✅ Messages, notifications (read and mark all), public profile (follow, reviews), settings
- ✅ **Followers / following lists** (2026-12-04): the counts on `/profile` and `/u/[id]` open a dialog with both lists (`GET /follow/:id/followers|following`, paged, links to each profile). The counts now come from those lists' totals; the user record has no follower counts, so they used to read 0.
- ✅ **Live chat** (2026-12-04): "typing…" both ways, sent / delivered / seen ticks, and "Active now" / "Active 4m ago" under the name, on the same socket events as the app (`chat-typing`, `chat-seen`, `chat-delivered`, `presence-get` / `user-presence`).
- ✅ **Notification taps open the right page** (2026-12-04): routed by type and metadata like the app's `notification_router.dart` (chat, trade, order or sold item, live show, profile), with `actionUrl` as the fallback; opening one marks it read.
- 🟡 **Find listings by seller name**: backend change ready, not deployed. Backend branch `feat/product-search-seller-name` (commit `e90c27f`, local only) makes `GET /products?searchTerm=` also match the seller's name, full name and @username; tested locally. The web needs no change. Waiting for the OK to push to backend `main` (production).
- ✅ **Notifications: remove and clear read** (archive, like the app; hard delete is admin-only on the backend) (2026-12-02)
- ➖ Subscriptions: not an ARIES feature. The backend plans are template leftovers ("for photographers", "services", EUR) and the app has no subscription screen, so nothing to build. Worth removing from the backend.
- ✅ User preferences: Settings → Preferences (same 16 categories as the app) plus notification and privacy toggles.
- ✅ **Interest picker after signup** `/welcome` ("Choose what you're into", skippable), shown after OTP verify like the app's category screen (2026-12-02).
- ✅ Onboarding slides (bid live / trade / sell live): covered by the guest landing page on the web.
- ✅ Discover: live shows, trades and search exist on the web. ➖ The app's "Top Sellers" list is never filled and "Trending Tags" are hard-coded, so not copied.
- ➖ The app's Browse screen is static mock data and no route opens it; the web's marketplace category chips cover browsing.

## Still missing (audit 2026-12-05)
Every web page was opened as a guest, a buyer and a seller; all load without errors.
Fixed in the audit: public profiles (`/u/[id]`) and the seller card on product pages
failed for guests because they read `/users/:id` (needs a login); they now read
`/users/public/:id`.

Built on 2026-12-05, after the audit (tested locally as buyer, seller and guest):
- ✅ **Edit a listing**: "Edit" on `/inventory` and "Edit listing" on your own product page (name, description, condition, value, buy-now price, cash offers, open to trades) → `PATCH /products/:id` with only the changed fields.
- ✅ **Open to trades on/off from inventory**: a switch on each row.
- ✅ **Report a user or a live show**: ··· menu on `/u/[id]`, in the chat header and in the live room → `POST /support` (reason + what happened).
- ✅ **Block from a profile, a chat or the live room** → `POST /users/block/:id`; undo in Settings → Blocked users.
- ✅ **Save / remind me for a show**: bell on upcoming shows on `/live`, "Remind me" in the live room; `/saved` now lists saved shows above saved listings.
- ✅ **Promo code at signup**: optional field, filled from `?promo=` links, checked live with `GET /partner/validate-code`.
- ✅ **Invite friends**: Settings → Partner / promo code shows a `signup?promo=CODE` link with Copy and Share (same as the app: it shares the partner code you applied).
- ✅ **Accept / decline a trade inside the chat**: open offers between the two of you show as cards above the messages.
- ✅ **Share a profile** (··· menu on `/u/[id]`).
- Fixed: `/trades/offers` "From you" was always empty (the web only read received offers); it now reads both.

✅ Backend privacy fix (2026-12-05, backend `fa209ba`): `GET /trades/offers?userId=X` now returns 403 unless `X` is the caller or the caller is an admin.

Not worth porting (broken or unreachable in the app): the spin wheel screen, `TradeOfferScreen`,
the app's change-password screen (no API call), the live "custom offer" (posts to a route that
does not exist), `POST /auctions/stream/schedule` fallback.

## Demo data
✅ Removed (2026-12-03): `src/lib/demo.ts` and every `DEMO` branch in `resources.ts` are gone. Empty
lists now show the real empty states (marketplace, trades, community vote, profiles, saved).

## Legal documents
- ✅ Web pages `/legal/terms`, `/legal/privacy`, `/legal/marketplace-rules`, `/legal/seller-policy` (content from Admin → Terms & privacy). App links all four from the profile.
- Drafts for the two unpublished ones: `docs/legal-drafts/` (review, then paste into the dashboard).
- ✅ The signup page's Terms and Privacy links open these web pages (they used to open api.areisco.com) (2026-12-05).

## Local setup notes
- The web's `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (account `51NJLdJF…`) does not match the local
  backend's `STRIPE_API_SECRET` (account `51UcAUvE…`), and `backend/.env` has no
  `STRIPE_PUBLISHABLE_KEY`. Until the matching `pk_test_51UcAUvE…` is added, the Stripe card form
  fails to load locally (checkout, win payment, trade settlement).
