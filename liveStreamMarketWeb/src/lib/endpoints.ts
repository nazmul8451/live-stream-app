/**
 * Every endpoint the platform talks to, mirroring `lib/data/services/api_url.dart`
 * in the Flutter app so the two clients cannot drift apart silently.
 *
 * Paths are relative to `NEXT_PUBLIC_API_URL` (default `https://api.areisco.com/api/v1`).
 */
export const endpoints = {
  auth: {
    login: "/auth/login",
    signUp: "/auth/signup",
    verifyAccount: "/auth/verify-account",
    forgotPassword: "/auth/forget-password",
    resetPassword: "/auth/reset-password",
    resendOtp: "/auth/resend-otp",
    refreshToken: "/auth/refresh-token",
    deleteAccount: "/auth/delete-account",
  },

  user: {
    profile: "/users/profile",
    users: "/users",
    switchRole: "/users/switch-role",
    blockedList: "/users/blocked-list",
    applyPromoCode: "/users/promo-code",
    block: (userId: string) => `/users/block/${userId}`,
    unblock: (userId: string) => `/users/unblock/${userId}`,
    // The public route: `/users/:id` needs a login, so guests got a 401 on
    // every profile and on the seller card of every product.
    byId: (userId: string) => `/users/public/${userId}`,
  },

  seller: {
    apply: "/seller/apply",
    application: "/seller/application",
    stripeOnboardingLink: "/seller/stripe/onboarding-link",
    stripeDashboardLink: "/seller/stripe/dashboard-link",
    earnings: "/seller/earnings",
  },

  refunds: {
    request: "/refunds/request",
    mine: "/refunds/my-requests",
    forSeller: "/refunds/seller-requests",
  },

  products: {
    list: "/products",
    mine: "/products/my",
    byId: (id: string) => `/products/${id}`,
    share: (id: string) => `/products/${id}/share`,
  },

  categories: {
    list: "/category",
    all: "/category?limit=100&type=category",
    popular: "/category/popular-categories",
  },

  orders: {
    list: "/orders",
    forUser: "/orders/user",
    journey: (id: string) => `/orders/journey/${id}`,
    history: "/orders/history",
    byId: (id: string) => `/orders/${id}`,
  },

  shipping: {
    presets: "/shipping/presets",
    rates: "/shipping/rates",
    shipFrom: "/shipping/ship-from",
    label: (orderId: string) => `/shipping/orders/${orderId}/label`,
    voidLabel: (orderId: string) => `/shipping/orders/${orderId}/label/void`,
    orderAddress: (orderId: string) => `/shipping/orders/${orderId}/address`,
  },

  trades: {
    offers: "/trades/offers",
    offer: "/trades/offer",
    accept: (id: string) => `/trades/accept/${id}`,
    decline: (id: string) => `/trades/decline/${id}`,
    votesFeed: "/trades/votes/feed",
    castVote: (id: string) => `/trades/votes/${id}/cast`,
    settlement: (offerId: string) => `/trades/settlement/${offerId}`,
    detail: (id: string) => `/trades/${id}`,
    /** Pays this trader's side: trade fee, packing, shipping and any cash. */
    complete: (id: string) => `/trades/complete/${id}`,
    /** Pays a label that cost more than quoted, or return shipping. */
    extraCharge: (id: string) => `/trades/${id}/extra-charge`,
  },

  payment: {
    createPaymentIntent: "/payment/create-payment-intent",
    createCheckoutSession: "/payment/create-checkout-session",
    createSetupIntent: "/payment/create-setup-intent",
    methods: "/payment/methods",
    setDefaultMethod: (id: string) => `/payment/methods/${id}/default`,
    deleteMethod: (id: string) => `/payment/methods/${id}`,
  },

  auctions: {
    streams: "/auctions/streams",
    stream: "/auctions/stream",
    savedShows: "/auctions/saved-shows",
    token: "/auctions/token",
    placeBid: "/auctions/bid",
    addItem: "/auctions/item",
    quickStart: "/auctions/item/quick-start",
    bookmark: (streamId: string) => `/auctions/stream/${streamId}/bookmark`,
    inventory: (streamId: string) => `/auctions/stream/${streamId}/inventory`,
    items: (streamId: string) => `/auctions/stream/${streamId}/items`,
    status: (streamId: string) => `/auctions/stream/${streamId}/status`,
    sales: (streamId: string) => `/auctions/stream/${streamId}/sales`,
    summary: (streamId: string) => `/auctions/stream/${streamId}/summary`,
    startScheduled: (streamId: string) => `/auctions/stream/start-scheduled/${streamId}`,
    completeItem: (itemId: string) => `/auctions/item/${itemId}/complete`,
    addLiveItem: (streamId: string) => `/auctions/stream/${streamId}/inventory/add`,
    spinWheel: (streamId: string) => `/auctions/stream/${streamId}/spin-wheel`,
    giveawayItem: (streamId: string) => `/auctions/stream/${streamId}/giveaway-item`,
    unpaidWins: "/auctions/wins/unpaid",
    shippingShows: "/auctions/shipping/shows",
    showShipments: (streamId: string) => `/auctions/shipping/shows/${streamId}`,
    winIntent: (paymentId: string) => `/auctions/wins/${paymentId}/intent`,
    winConfirm: (paymentId: string) => `/auctions/wins/${paymentId}/confirm`,
  },

  liveStream: {
    forUser: (userId: string) => `/live-stream/user/${userId}`,
  },

  chat: "/chat",
  message: "/message",
  review: "/review",
  reviews: {
    create: "/review",
    forProvider: (userId: string) => `/review/provider/${userId}`,
    forReference: (orderOrTradeId: string) => `/review/${orderOrTradeId}/reference`,
  },
  favourite: "/favourite",
  favourites: {
    toggle: "/favourite/toggle",
    mine: "/favourite/my-favourites",
  },

  follow: {
    toggle: (id: string) => `/follow/${id}`,
    status: (id: string) => `/follow/${id}/status`,
    followers: (id: string) => `/follow/${id}/followers`,
    following: (id: string) => `/follow/${id}/following`,
  },

  notifications: {
    mine: "/notifications/my",
  },

  giveaway: {
    config: "/giveaway/config",
    myStatus: "/giveaway/my-status",
    enter: "/giveaway/enter",
    winners: "/giveaway/winners",
  },

  tip: {
    createIntent: "/tip/create-intent",
    confirm: "/tip/confirm",
    forStream: (streamId: string) => `/tip/stream/${streamId}`,
    mine: "/tip/my-tips",
  },

  partner: {
    validateCode: (code: string) =>
      `/partner/validate-code?code=${encodeURIComponent(code)}`,
  },

  support: "/support",
  upload: { presign: "/upload/presign", image: "/upload/image" },

  public: {
    safetyDisclaimer: "/public/safety-disclaimer",
    doc: (type: LegalDocType) => `/public/${type}`,
  },
} as const;

export type LegalDocType =
  | "privacy-policy"
  | "terms-and-condition"
  | "seller-policy"
  | "marketplace-rules";

/** Server-rendered legal pages, which live outside `/api/v1`. */
export const legalPageUrls: Record<LegalDocType, string> = {
  "privacy-policy": "/privacy-policy",
  "terms-and-condition": "/terms-and-conditions",
  "seller-policy": "/seller-policy",
  "marketplace-rules": "/marketplace-rules",
};

/** The web's own pages for each document (content from `GET /public/:type`). */
export const legalPaths: Record<LegalDocType, string> = {
  "terms-and-condition": "/legal/terms",
  "privacy-policy": "/legal/privacy",
  "marketplace-rules": "/legal/marketplace-rules",
  "seller-policy": "/legal/seller-policy",
};
