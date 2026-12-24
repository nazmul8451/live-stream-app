/**
 * Typed reads and writes for each part of the platform.
 *
 * Pages call these instead of `api.get(endpoints...)` directly, so the quirks
 * of each endpoint — which ones paginate, which nest their list under
 * `data.data`, which take `searchTerm` and which take `q` — are settled once.
 */
import { api, type ApiEnvelope } from "./api";
import { endpoints, type LegalDocType } from "./endpoints";
import type {
  AppNotification,
  AuctionItem,
  Category,
  Chat,
  LiveStream,
  Message,
  Order,
  DisputeRecord,
  Product,
  RefundReason,
  RefundRequest,
  ShowShipments,
  Review,
  SavedCard,
  SellerHistory,
  ShippingRate,
  ShipFromAddress,
  TradeDetailData,
  TradeOffer,
  TradePaymentIntent,
  TradeVote,
  TradeVoteResult,
  UnpaidWin,
  User,
  UserSummary,
  VoteOption,
  WinShippingAddress,
} from "./types";

type QueryValue = string | number | boolean | undefined | null;

/** Builds `?a=1&b=2`, dropping anything empty so blank filters are absent. */
export function query(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/**
 * Coerces whatever a list endpoint returned into an array.
 *
 * Not every endpoint here agrees on a shape: some answer with the array, some
 * with `{ data: [...] }`, some with `{ data: { data: [...] } }`, and one or
 * two answer with an object keyed by id. A screen that calls `.map` on the
 * wrong one crashes the whole route, so the coercion happens here instead of
 * being re-guessed at each call site.
 */
function toArray<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (!payload || typeof payload !== "object") return [];

  const source = payload as Record<string, unknown>;
  for (const key of [
    "data",
    "result",
    "results",
    "items",
    "docs",
    // `/chat` answers with `{ chats, totalUnreadChats }`, and a few others
    // name their array after the thing in it rather than `data`.
    "chats",
    "messages",
    "notifications",
    "orders",
    "products",
    "streams",
  ]) {
    const value = source[key];
    if (Array.isArray(value)) return value as T[];
    if (value && typeof value === "object") {
      const nested = (value as Record<string, unknown>).data;
      if (Array.isArray(nested)) return nested as T[];
    }
  }
  return [];
}

export interface Page<T> {
  items: T[];
  total: number;
  totalPages: number;
  page: number;
}

/** The two envelope shapes the API uses for a list, flattened into one. */
function toPage<T>(payload: unknown, fallbackPage = 1): Page<T> {
  const envelope = payload as {
    data?: T[] | { data?: T[]; meta?: ApiEnvelope<T>["meta"] };
    meta?: ApiEnvelope<T>["meta"];
  };

  // `/products` puts meta beside data; `/category` nests both under data.
  const nested =
    envelope?.data && !Array.isArray(envelope.data) ? envelope.data : undefined;
  const items = (nested?.data ?? envelope?.data ?? []) as T[];
  const meta = nested?.meta ?? envelope?.meta;

  return {
    items: Array.isArray(items) ? items : [],
    total: meta?.total ?? (Array.isArray(items) ? items.length : 0),
    totalPages: meta?.totalPages ?? 1,
    page: meta?.page ?? fallbackPage,
  };
}

export interface ProductFilters {
  searchTerm?: string;
  category?: string;
  condition?: string;
  allowTrade?: boolean;
  status?: string;
  sellerId?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export const products = {
  async list(filters: ProductFilters = {}, signal?: AbortSignal): Promise<Page<Product>> {
    const payload = await api.withMeta<Product[]>(
      `${endpoints.products.list}${query({ ...filters })}`,
      { signal },
    );
    return toPage<Product>(payload, filters.page ?? 1);
  },

  get: (id: string, signal?: AbortSignal) =>
    api.get<Product>(endpoints.products.byId(id), { signal }),

  async mine(
    filters: ProductFilters = {},
    signal?: AbortSignal,
  ): Promise<Page<Product>> {
    const payload = await api.withMeta<Product[]>(
      `${endpoints.products.mine}${query({ limit: 100, ...filters })}`,
      { signal },
    );
    return toPage<Product>(payload);
  },

  create: (body: Record<string, unknown>) =>
    api.post<Product>(endpoints.products.list, body),

  update: (id: string, body: Record<string, unknown>) =>
    api.patch<Product>(endpoints.products.byId(id), body),

  remove: (id: string) => api.delete<unknown>(endpoints.products.byId(id)),

  /** Counts a share; the link itself is copied or shared by the browser. */
  share: (id: string) => api.patch<unknown>(endpoints.products.share(id), {}),
};

/** Icons the home page can draw; an uploaded picture wins over these. */
export type HomeIcon =
  | "fashion" | "jewelry" | "cards" | "electronics" | "sneakers" | "collectibles"
  | "watch" | "coin" | "gamepad" | "book" | "home" | "sparkle"
  | "shield" | "bolt" | "people" | "truck" | "star" | "tag";

export type HomeContent = {
  hero: {
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    ctaLabel: string;
    ctaLink: string;
    imageUrl?: string;
  };
  tiles: { label: string; icon: HomeIcon; imageUrl?: string; categoryId?: string; link?: string; enabled: boolean }[];
  trust: { icon: HomeIcon; text: string }[];
};

/** The top of the home page, as the admins last saved it. */
export const homeContent = {
  get: (signal?: AbortSignal) => api.get<HomeContent>(endpoints.homeContent, { signal }),
};

export const categories = {
  async list(signal?: AbortSignal): Promise<Category[]> {
    const payload = await api.withMeta<Category[]>(endpoints.categories.all, {
      signal,
    });
    return toPage<Category>(payload).items;
  },
  async popular(signal?: AbortSignal): Promise<Category[]> {
    return toArray<Category>(
      await api.get<unknown>(endpoints.categories.popular, { signal }),
    );
  },
};

let savedShows: { at: number; promise: Promise<LiveStream[]> } | undefined;

export const streams = {
  /** `status` is one of live / scheduled / upcoming / ended. */
  list: (status?: string, signal?: AbortSignal) =>
    api
      .get<unknown>(`${endpoints.auctions.streams}${query({ status })}`, { signal })
      .then(toArray<LiveStream>),

  /**
   * The API has no single-show route, so this reads the list and picks the
   * show out of it, the way the app does. Live shows are checked first since
   * that list is short and it is the one people arrive from.
   */
  async get(id: string, signal?: AbortSignal): Promise<LiveStream> {
    for (const status of ["live", undefined] as const) {
      const list = toArray<LiveStream>(
        await api.get<unknown>(`${endpoints.auctions.streams}${query({ status })}`, { signal }),
      );
      const found = list.find((stream) => stream._id === id);
      if (found) return found;
    }
    throw new Error("This show could not be found.");
  },

  forSeller: (userId: string, status?: string, signal?: AbortSignal) =>
    api
      .get<unknown>(`${endpoints.liveStream.forUser(userId)}${query({ status })}`, {
        signal,
      })
      .then(toArray<LiveStream>),

  /**
   * Your saved upcoming shows. Every "Remind me" button on a page asks for
   * this list, so one request is shared for a few seconds.
   */
  saved(signal?: AbortSignal): Promise<LiveStream[]> {
    void signal; // shared between callers, so one caller leaving must not cancel it
    const now = Date.now();
    if (!savedShows || now - savedShows.at > 5000) {
      const promise = api.get<unknown>(endpoints.auctions.savedShows).then(toArray<LiveStream>);
      savedShows = { at: now, promise };
      promise.catch(() => {
        if (savedShows?.promise === promise) savedShows = undefined;
      });
    }
    return savedShows.promise;
  },

  /** Saves or un-saves a show. The API answers `{ isBookmarked }`. */
  async toggleBookmark(streamId: string) {
    savedShows = undefined;
    return api.post<{ isBookmarked: boolean }>(endpoints.auctions.bookmark(streamId));
  },

  inventory: (streamId: string, signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.auctions.inventory(streamId), { signal })
      .then(toArray<AuctionItem>),

  /** The lots queued in a show, in the order the host will run them. */
  items: (streamId: string, signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.auctions.items(streamId), { signal })
      .then(toArray<AuctionItem>),

  /** The Agora credentials for one channel, issued per viewer. */
  token: (channelName: string, role: "publisher" | "subscriber" = "subscriber") =>
    api.get<{ token: string; appId?: string; uid?: number; channelName?: string }>(
      `${endpoints.auctions.token}${query({ channelName, uid: "0", role })}`,
    ),

  /** Starts a tip. Saved card: may succeed outright; otherwise a client secret to confirm. */
  createTip: (body: { streamId: string; amount: number; message?: string; paymentMethodId?: string }) =>
    api.post<{
      status: string;
      clientSecret?: string;
      paymentIntentId?: string;
      stripeAccountId?: string;
      publishableKey?: string;
      amount?: number;
      processingFee?: number;
      totalCharged?: number;
    }>(endpoints.tip.createIntent, body),

  confirmTip: (body: { streamId: string; paymentIntentId: string; amount: number; message?: string }) =>
    api.post<unknown>(endpoints.tip.confirm, body),

  /** Opens a show. `status: "live"` starts it now; "scheduled" with a time lists it as coming up. */
  create: (body: {
    title: string;
    description?: string;
    coverImage?: string;
    agoraChannelName: string;
    inventoryIds?: string[];
    status?: "live" | "scheduled";
    scheduledAt?: string;
  }) => api.post<LiveStream>(endpoints.auctions.stream, body),

  setStatus: (streamId: string, status: "live" | "ended" | "scheduled") =>
    api.patch<LiveStream>(endpoints.auctions.status(streamId), { status }),

  startScheduled: (streamId: string) => api.post<LiveStream>(endpoints.auctions.startScheduled(streamId), {}),

  /** Replaces the show's shop with these listings. */
  setInventory: (streamId: string, inventoryIds: string[]) =>
    api.patch<unknown>(endpoints.auctions.inventory(streamId), { inventoryIds }),

  /** Puts a listing on the block and starts its timer. */
  quickStart: (body: { streamId: string; productId: string; startingBid: number; bidIncrement: number; timerDuration: number; shippingWeight?: number; packageType?: string }) =>
    api.post<AuctionItem>(endpoints.auctions.quickStart, body),

  /** Closes a lot when its timer runs out; the server makes the winner's checkout. */
  completeItem: (itemId: string) =>
    api.post<{ checkoutUrl?: string; status?: string }>(endpoints.auctions.completeItem(itemId), {}),

  summary: (streamId: string, signal?: AbortSignal) =>
    api.get<Record<string, unknown>>(endpoints.auctions.summary(streamId), { signal }),

  /** Bids go over REST; the resulting price comes back to everyone on the socket. */
  placeBid: (auctionItemId: string, bidAmount: number) =>
    api.post<AuctionItem>(endpoints.auctions.placeBid, { auctionItemId, bidAmount }),

  /**
   * The server picks the slice (2–4 prizes) and tells the whole room on
   * `spin-wheel:result`. With `buyerId`, the prize is written onto that
   * buyer's order from this show, or onto their winning lot until it is paid.
   */
  spin: (streamId: string, body: { items: string[]; buyerId?: string }) =>
    api.post<SpinResult>(endpoints.auctions.spinWheel(streamId), body),

  /**
   * Lists a brand-new item straight into a running show, without leaving it.
   * The server creates the listing, adds it to the show and tells viewers.
   */
  addLiveItem: (
    streamId: string,
    body: { title: string; startingBid: number; buyNowPrice: number; category: string; condition: string; images?: string[]; isGiveaway?: boolean; shippingWeight?: number; packageType?: string },
  ) => api.post<Product>(endpoints.auctions.addLiveItem(streamId), body),

  /** Shipping for this item to the signed-in buyer; null when it is not known yet. */
  lotShipping: (productId: string, signal?: AbortSignal) =>
    api.get<{ amount: number | null }>(endpoints.auctions.lotShipping(productId), { signal }),

  /** The giveaway open in this show, or null. */
  giveaway: (streamId: string, signal?: AbortSignal) =>
    api.get<LiveGiveaway | null>(`${endpoints.auctions.giveaway(streamId)}/current`, { signal }),

  /** Opens a giveaway. Viewers join until the time runs out, then the server draws one. */
  startGiveaway: (streamId: string, body: { productId: string; durationSeconds: number }) =>
    api.post<LiveGiveaway>(`${endpoints.auctions.giveaway(streamId)}/start`, body),

  joinGiveaway: (streamId: string, giveawayId: string) =>
    api.post<LiveGiveaway>(`${endpoints.auctions.giveaway(streamId)}/${giveawayId}/join`, {}),

  drawGiveaway: (streamId: string, giveawayId: string) =>
    api.post<unknown>(`${endpoints.auctions.giveaway(streamId)}/${giveawayId}/draw`, {}),

  cancelGiveaway: (streamId: string, giveawayId: string) =>
    api.post<unknown>(`${endpoints.auctions.giveaway(streamId)}/${giveawayId}/cancel`, {}),
};

export interface LiveGiveaway {
  giveawayId: string;
  streamId: string;
  title: string;
  image?: string;
  endsAt: string;
  /** The server's clock when this was sent; browsers' clocks can be off. */
  serverNow: string;
  entries: number;
  entered: boolean;
}

export interface SpinResult {
  streamId: string;
  items: string[];
  winningIndex: number;
  winningItem: string;
  orderId?: string;
  buyerId?: string;
}

export type TradePayoutState = {
  ready: boolean;
  started: boolean;
  waitingAmount: number;
  waitingTrades: number;
  tradeCashIn: number;
};

export const trades = {
  /** Whether this trader can be paid, and the cash this trade brings them. */
  payoutState: (tradeId: string, signal?: AbortSignal) =>
    api.get<TradePayoutState>(`${endpoints.trades.payoutMe}${query({ tradeId })}`, { signal }),
  /** Stripe's form for the trader's bank details. */
  payoutSetupLink: () => api.post<{ url: string }>(endpoints.trades.payoutSetupLink, {}),

  /**
   * Offers sent and received. The API returns one side per call
   * (`type=received` by default), so both are read and merged; with only the
   * default, "From you" on /trades/offers was always empty.
   */
  async offers(signal?: AbortSignal): Promise<TradeOffer[]> {
    const [received, sent] = await Promise.all(
      (["received", "sent"] as const).map((type) =>
        api.get<unknown>(`${endpoints.trades.offers}${query({ type })}`, { signal }).then(toArray<TradeOffer>),
      ),
    );
    const seen = new Set<string>();
    return [...received, ...sent]
      .filter((offer) => (offer?._id && !seen.has(offer._id) ? (seen.add(offer._id), true) : false))
      .sort((a, b) => Date.parse(String(b.createdAt ?? 0)) - Date.parse(String(a.createdAt ?? 0)));
  },

  propose: (body: {
    receiverId: string;
    receiverProductId: string;
    senderProductId?: string;
    cashSupplement?: number;
  }) =>
    api.post<TradeOffer>(endpoints.trades.offer, body),

  accept: (offerId: string) =>
    api.post<TradeOffer>(endpoints.trades.accept(offerId)),

  decline: (offerId: string) =>
    api.post<TradeOffer>(endpoints.trades.decline(offerId)),

  settlement: (offerId: string, signal?: AbortSignal) =>
    api.get<{ amountDue?: number; payerId?: string; status?: string }>(
      endpoints.trades.settlement(offerId),
      { signal },
    ),

  detail: (id: string, signal?: AbortSignal) =>
    api.get<TradeDetailData>(endpoints.trades.detail(id), { signal }),

  /**
   * Starts paying this trader's side. Returns a card payment, or (when this
   * side is already paid) a note that the other trader still owes, or the trade.
   * A 409 means the trader has no shipping address yet.
   */
  payMySide: (id: string) =>
    api.post<Partial<TradePaymentIntent> & { awaitingCounterparty?: boolean; stage?: string }>(endpoints.trades.complete(id), {}),

  /** A label that cost more than quoted, or return shipping; `nothingDue` when paid up. */
  payExtra: (id: string) =>
    api.post<Partial<TradePaymentIntent> & { nothingDue?: boolean }>(endpoints.trades.extraCharge(id), {}),

  votesFeed: (signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.trades.votesFeed, { signal })
      .then(toArray<TradeVote>),

  /** `option` names the side that won, not a fairness score. */
  castVote: (id: string, option: VoteOption) =>
    api.post<TradeVoteResult>(endpoints.trades.castVote(id), { option }),
};

export const orders = {
  mine: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.orders.forUser, { signal }).then(toArray<Order>),

  get: (id: string, signal?: AbortSignal) =>
    api.get<Order>(endpoints.orders.byId(id), { signal }),

  /** The seller's side: what has sold and still needs shipping. */
  sold: (signal?: AbortSignal) =>
    api
      .get<unknown>(`${endpoints.orders.forUser}${query({ role: "seller" })}`, { signal })
      .then(toArray<Order>),

  /** Sales with earnings after the AREIS fee, as the app's Sold items shows them. */
  sales: (
    params: { period?: "7d" | "30d" | "all"; status?: string; page?: number; limit?: number },
    signal?: AbortSignal,
  ) =>
    api.get<SellerHistory>(
      `${endpoints.orders.history}${query({ role: "seller", period: params.period ?? "all", status: params.status, page: params.page ?? 1, limit: params.limit ?? 50 })}`,
      { signal },
    ),

  /** Buys the carrier label; omit the service for the cheapest. */
  buyLabel: (orderId: string, service?: string) =>
    api.post<Order>(endpoints.shipping.label(orderId), service ? { service } : {}),

  /** The buyer adds the delivery address to an order that has none yet (a giveaway or win). */
  setAddress: (orderId: string, address: ShipFromAddress) =>
    api.patch<Order>(endpoints.shipping.orderAddress(orderId), { ...address }),

  /** Voids an unused label so the postage is refunded. */
  voidLabel: (orderId: string) => api.post<Order>(endpoints.shipping.voidLabel(orderId), {}),

  /** The buyer's one allowed checkpoint: they have the parcel. */
  confirmDelivery: (orderId: string) =>
    api.patch<Order>(endpoints.orders.journey(orderId), {
      status: "Delivered",
      description: "Package received and confirmed by buyer",
      location: "Delivered to buyer",
      deliveryStatus: "delivered",
    }),

  /** Adds a tracking checkpoint, optionally moving the delivery status on. */
  addJourney: (
    orderId: string,
    body: { status: string; description: string; location?: string; deliveryStatus?: "shipped" | "delivered" },
  ) => api.patch<Order>(endpoints.orders.journey(orderId), body),
};

/** After a show: what to pack, grouped by buyer. Only ended shows are listed. */
export const showShipping = {
  shows: (signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.auctions.shippingShows, { signal })
      .then(toArray<{ _id: string; title: string; endedAt?: string }>),

  forShow: (streamId: string, signal?: AbortSignal) =>
    api.get<ShowShipments>(endpoints.auctions.showShipments(streamId), { signal }),
};

/** Auction wins still waiting on payment, and paying for one on this site. */
export const wins = {
  unpaid: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.auctions.unpaidWins, { signal }).then(toArray<UnpaidWin>),

  /** A PaymentIntent on the seller's account for the winning bid; reused on retry. */
  intent: (paymentId: string, shippingAddress: WinShippingAddress) =>
    api.post<{
      clientSecret: string;
      paymentIntentId: string;
      stripeAccountId: string;
      publishableKey?: string;
      /** Bid plus shipping. */
      amount: number;
      itemAmount?: number;
      shippingAmount?: number;
    }>(endpoints.auctions.winIntent(paymentId), { shippingAddress }),

  /** Turns a succeeded intent into the order. Safe to repeat; the webhook is the backup. */
  confirm: (paymentId: string) =>
    api.post<{ status: "paid" | "pending" }>(endpoints.auctions.winConfirm(paymentId), {}),
};

export const shipping = {
  presets: (signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.shipping.presets, { signal })
      .then(toArray<{ id: string; name: string; description?: string; lengthIn: number; widthIn: number; heightIn: number }>),

  shipFrom: (signal?: AbortSignal) =>
    api.get<ShipFromAddress | null>(endpoints.shipping.shipFrom, { signal }),

  setShipFrom: (address: ShipFromAddress) =>
    api.patch<ShipFromAddress>(endpoints.shipping.shipFrom, { ...address }),

  /** Live carrier rates for one listing to the buyer's address, cheapest first. */
  rates: (
    productId: string,
    toAddress: { name?: string; street1: string; city: string; state: string; zip: string; country?: string },
    signal?: AbortSignal,
  ) =>
    api.post<{ rates?: ShippingRate[] }>(endpoints.shipping.rates, { productId, toAddress: { country: "US", ...toAddress } }, { signal }),
};

export const payments = {
  checkoutSession: (body: Record<string, unknown>) =>
    api.post<{ url?: string; sessionId?: string; clientSecret?: string; publishableKey?: string }>(
      endpoints.payment.createCheckoutSession,
      body,
    ),

  paymentIntent: (body: Record<string, unknown>) =>
    api.post<{ clientSecret: string; paymentIntentId?: string; publishableKey?: string }>(
      endpoints.payment.createPaymentIntent,
      body,
    ),

  methods: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.payment.methods, { signal }).then(toArray<SavedCard>),

  /** A SetupIntent for saving a card without charging it. */
  setupIntent: () => api.post<{ clientSecret: string }>(endpoints.payment.createSetupIntent, {}),

  setDefault: (id: string) => api.patch<unknown>(endpoints.payment.setDefaultMethod(id), {}),

  removeMethod: (id: string) => api.delete<unknown>(endpoints.payment.deleteMethod(id)),
};

export const users = {
  profile: (signal?: AbortSignal) =>
    api.get<User>(endpoints.user.profile, { signal }),

  byId: (id: string, signal?: AbortSignal) =>
    api.get<User>(endpoints.user.byId(id), { signal }),

  updateProfile: (body: Record<string, unknown> | FormData) =>
    api.patch<User>(endpoints.user.profile, body as Record<string, unknown>),

  /** Partner / promo code; the server checks it against its partners. */
  applyPromoCode: (promoCode: string) =>
    api.patch<{ promoCode: string; partnerName?: string }>(endpoints.user.applyPromoCode, { promoCode }),

  blocked: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.user.blockedList, { signal }).then(toArray<UserSummary>),

  block: (userId: string) => api.post<unknown>(endpoints.user.block(userId), {}),

  unblock: (userId: string) => api.post<unknown>(endpoints.user.unblock(userId), {}),

  /**
   * Reports a person or a live show to the AREIS team (`POST /support`), the
   * same report the app files from a profile, a chat or a live room.
   */
  report: (body: {
    contentType: "user" | "stream";
    reason: ReportReason;
    message: string;
    reportedUser?: string;
    reportedStream?: string;
  }) => api.post<unknown>(endpoints.support, body),

  /** The API takes the role in lower case: "buyer" or "seller". */
  switchRole: (role: "BUYER" | "SELLER") =>
    api.patch<User>(endpoints.user.switchRole, { role: role.toLowerCase() }),

  follow: (id: string) =>
    api.post<{ followed: boolean }>(endpoints.follow.toggle(id)),

  followStatus: (id: string, signal?: AbortSignal) =>
    api.get<{ following: boolean; followersCount?: number }>(endpoints.follow.status(id), { signal }),

  /**
   * Who follows this account, or whom it follows, a page at a time. A
   * follower whose account was deleted populates as null, so those drop out.
   */
  followList: (
    userId: string,
    kind: "followers" | "following",
    page = 1,
    signal?: AbortSignal,
  ) =>
    api
      .withMeta<(UserSummary | null)[]>(`${endpoints.follow[kind](userId)}${query({ page, limit: 30 })}`, { signal })
      .then((payload) => {
        const result = toPage<UserSummary | null>(payload, page);
        return { ...result, items: result.items.filter((u): u is UserSummary => Boolean(u?._id)) };
      }),

  followTotal: (userId: string, kind: "followers" | "following", signal?: AbortSignal) =>
    api
      .withMeta<unknown[]>(`${endpoints.follow[kind](userId)}${query({ limit: 1 })}`, { signal })
      .then((payload) => toPage<unknown>(payload).total),

  reviews: (userId: string, signal?: AbortSignal) =>
    api
      .get<unknown>(`${endpoints.reviews.forProvider(userId)}${query({ limit: 50 })}`, { signal })
      .then((payload) => toArray<ServerReview>(payload).map(toReview)),
};

/** The review model as the server stores it: `reviewer` and `review`, not `reviewerId` and `comment`. */
interface ServerReview {
  _id: string;
  reviewer?: Review["reviewerId"];
  reviewee?: Review["reviewerId"];
  rating: number;
  review?: string;
  orderId?: string;
  createdAt?: string;
}

const toReview = (r: ServerReview): Review => ({
  _id: r._id,
  reviewerId: r.reviewer,
  rating: r.rating,
  comment: r.review,
  createdAt: r.createdAt,
});

export const reviews = {
  /** Reviews left on one order or trade, by either side. */
  forReference: (orderOrTradeId: string, signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.reviews.forReference(orderOrTradeId), { signal })
      .then((payload) => toArray<ServerReview>(payload)),

  /** Allowed once per order, after it is delivered. */
  create: (body: { orderId?: string; tradeOfferId?: string; reviewee: string; rating: number; review: string }) =>
    api.post<unknown>(endpoints.reviews.create, body),
};

/** Refund requests go to AREIS for review; nothing is reversed until approved. */
export const refunds = {
  mine: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.refunds.mine, { signal }).then(toArray<RefundRequest>),

  request: (body: { orderId: string; reason: RefundReason; details?: string }) =>
    api.post<RefundRequest>(endpoints.refunds.request, body),

  /** Requests buyers have made on this seller's sales. */
  forSeller: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.refunds.forSeller, { signal }).then(toArray<RefundRequest>),

  /** Card chargebacks raised against this seller's sales. */
  disputes: (signal?: AbortSignal) =>
    api.get<unknown>("/refunds/seller-disputes", { signal }).then(toArray<DisputeRecord>),
};

/** Listings the user saved for later. */
export const saved = {
  /** Adds the listing if it is not saved, removes it if it is. */
  toggle: (productId: string) =>
    api.post<{ status: "added" | "removed" }>(endpoints.favourites.toggle, { favouriteType: "product", product: productId }),

  list: async (signal?: AbortSignal): Promise<Product[]> => {
    const payload = await api.get<unknown>(
      `${endpoints.favourites.mine}${query({ favouriteType: "product", limit: 100 })}`,
      { signal },
    );
    const rows = toArray<{ product?: Product | null }>(payload);
    return rows.map((row) => row.product).filter((p): p is Product => Boolean(p && typeof p === "object"));
  },
};

export const notifications = {
  mine: (signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.notifications.mine, { signal })
      .then(toArray<AppNotification>),

  markRead: (id: string) => api.patch<unknown>(`/notifications/${id}/read`),

  /** Hides it from the list for good, as swiping it away in the app does. (Only admins can hard-delete.) */
  archive: (id: string) => api.patch<unknown>(`/notifications/${id}/archive`),
};

export const chats = {
  list: (signal?: AbortSignal) =>
    api.get<unknown>(endpoints.chat, { signal }).then(toArray<Chat>),

  messages: (chatId: string, signal?: AbortSignal) =>
    api
      .get<unknown>(`${endpoints.message}/${chatId}`, { signal })
      .then(toArray<Message>),

  /**
   * The server reads `chatId` from the body and works out the receiver from
   * the chat's participants, so neither is a query parameter.
   */
  send: (chatId: string, body: { text?: string; images?: string[] }) =>
    api.post<Message>(endpoints.message, { chatId, ...body }),

  /** Opening a chat marks its messages seen server-side. */
  markRead: (chatId: string) => api.patch<unknown>(`${endpoints.chat}/${chatId}/read`),
};

/** `GET /seller/application`: where this account is in becoming a seller. */
export interface SellerOnboarding {
  hasApplied?: boolean;
  status?: "not_started" | "stripe_pending" | "pending_approval" | "approved" | "rejected" | string;
  applicationComplete?: boolean;
  stripeOnboardingComplete?: boolean;
  stripePayoutReady?: boolean;
  adminApproved?: boolean;
  /** Both gates open: the seller may list and go live. */
  canSell?: boolean;
  rejectionReason?: string;
  outstandingRequirements?: string[];
  reason?: string;
}

export const seller = {
  application: (signal?: AbortSignal) =>
    api.get<SellerOnboarding>(endpoints.seller.application, { signal }),

  apply: (body: Record<string, unknown>) =>
    api.post<unknown>(endpoints.seller.apply, body),

  onboardingLink: () =>
    api.post<{ url: string }>(endpoints.seller.stripeOnboardingLink),

  dashboardLink: () => api.get<{ url: string }>(endpoints.seller.stripeDashboardLink),

  earnings: (signal?: AbortSignal) =>
    api.get<{
      availableBalance?: number;
      pendingBalance?: number;
      lifetimeEarnings?: number;
    }>(endpoints.seller.earnings, { signal }),
};

export interface GiveawayConfig {
  title?: string;
  prizeTitle?: string;
  description?: string;
  prizeImage?: string;
  bannerUrl?: string;
  image?: string;
  drawDate?: string;
  isActive?: boolean;
}

export interface GiveawayStatus {
  hasEntered?: boolean;
  isEntered?: boolean;
  entered?: boolean;
  enteredAt?: string;
  config?: GiveawayConfig;
  giveaway?: GiveawayConfig;
}

export const giveaway = {
  config: (signal?: AbortSignal) =>
    api.get<GiveawayConfig>(endpoints.giveaway.config, { signal }),

  myStatus: (signal?: AbortSignal) =>
    api.get<GiveawayStatus>(endpoints.giveaway.myStatus, { signal }),

  enter: () => api.post<GiveawayStatus>(endpoints.giveaway.enter),

  winners: (signal?: AbortSignal) =>
    api
      .get<unknown>(endpoints.giveaway.winners, { signal })
      .then(toArray<{ _id?: string; name?: string; prize?: string; wonAt?: string }>),
};

export const uploads = {
  /**
   * Sends one image and gets back the URL to store on the record.
   *
   * Multipart rather than the presigned-URL route: the server falls back to
   * local disk when S3 is unreachable, and that fallback only exists on this
   * endpoint.
   */
  async image(file: File): Promise<string> {
    const form = new FormData();
    form.append("image", file);
    const result = await api.post<{ url?: string }>(endpoints.upload.image, form);
    if (!result?.url) throw new Error("The image did not upload. Try again.");
    return result.url;
  },
};

/** Terms, privacy and seller documents, written in the admin dashboard as HTML. */
export const legal = {
  get: (type: LegalDocType, signal?: AbortSignal) =>
    api.get<{ content?: string; updatedAt?: string } | null>(endpoints.public.doc(type), { signal, anonymous: true }),
};

export type ReportReason = "harassment" | "spam" | "fraud" | "other";

/** Partner promo codes, checked before signup like the app does. */
export const partners = {
  validate: (code: string, signal?: AbortSignal) =>
    api.get<{ valid: boolean; promoCode?: string; partnerName?: string }>(
      endpoints.partner.validateCode(code.trim()),
      { signal, anonymous: true },
    ),
};
