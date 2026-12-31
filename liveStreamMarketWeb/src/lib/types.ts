/**
 * The shapes the API hands back.
 *
 * Written against the backend's own interfaces (`backend/src/app/modules/*`)
 * and against live responses, which matters because Mongoose hands back
 * populated references as objects on some endpoints and bare id strings on
 * others. Every reference field here is typed as `Ref<T>` for that reason, and
 * `refId` / `refObject` below unwrap it rather than each call site guessing.
 */

/** A populated reference, or the id it would have been populated from. */
export type Ref<T> = string | T;

export interface UserSummary {
  _id: string;
  name?: string;
  fullName?: string;
  username?: string;
  email?: string;
  profile?: string;
  coverPhoto?: string;
  isCelebrity?: boolean;
  sellerVerified?: boolean;
  verified?: boolean;
}

export interface User extends UserSummary {
  phone?: string;
  description?: string;
  roles?: string[];
  activeRole?: string;
  status?: string;
  isOnboardingComplete?: boolean;
  isStripeConnected?: boolean;
  address?: {
    city?: string;
    postalCode?: string;
    country?: string;
    permanentAddress?: string;
    presentAddress?: string;
  };
  /** Category names picked in Preferences; the feed leans toward them. */
  interest?: string[];
  /** Partner code applied to this account, if any. */
  promoCode?: string;
  settings?: {
    pushNotification?: boolean;
    emailNotification?: boolean;
    locationService?: boolean;
    profileStatus?: "public" | "private" | string;
  };
  followersCount?: number;
  followingCount?: number;
  rating?: number;
  reviewCount?: number;
  createdAt?: string;
}

export interface Category {
  _id: string;
  name: string;
  description?: string;
  image?: string;
  type?: string;
  isPopular?: boolean;
  isTrending?: boolean;
  isActive?: boolean;
  listingsCount?: number;
}

/**
 * The server's listing states. `active` is for sale; `pending` is mid-order
 * or mid-trade; `unsold` came back from a live show without a buyer.
 */
export type ProductStatus = "active" | "sold" | "unsold" | "pending" | string;

/** How the item ships, as the seller picked it when listing. */
export type PackageType =
  | "plain_envelope"
  | "small_bubble_mailer"
  | "large_bubble_mailer"
  | "small_box"
  | "medium_box"
  | "large_box"
  | "custom"
  | string;

export interface Product {
  _id: string;
  sellerId: Ref<UserSummary>;
  title: string;
  description?: string;
  images?: string[];
  /** A short clip of the item, played in the gallery after the photos. */
  video?: string;
  category?: Ref<Category>;
  condition?: string;
  estValue?: number;
  buyNowPrice?: number;
  /** Set on items listed during a live show. */
  startingBid?: number;
  status?: ProductStatus;
  stock?: number;
  isFeatured?: boolean;
  isGiveaway?: boolean;
  /** Set on trade listings: what the owner wants back for it. */
  lookingFor?: string;
  targetCategory?: string;
  minValue?: number;
  maxValue?: number;
  allowTrade?: boolean;
  /** Swap only: there is no buy-now price to pay. */
  isTradeOnly?: boolean;
  allowOffers?: boolean;
  minOfferAmount?: number;
  /** Pounds. */
  shippingWeight?: number;
  packageType?: PackageType;
  /** Inches; set when packageType is "custom". */
  packageDimensions?: { lengthIn: number; widthIn: number; heightIn: number };
  shareCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type StreamStatus = "live" | "scheduled" | "upcoming" | "ended" | string;

export interface LiveStream {
  _id: string;
  sellerId: Ref<UserSummary>;
  title: string;
  description?: string;
  coverImage?: string;
  status: StreamStatus;
  agoraChannelName?: string;
  scheduledStartTime?: string;
  startedAt?: string;
  endedAt?: string;
  isCelebrity?: boolean;
  viewersCount?: number;
  likesCount?: number;
  inventoryIds?: Ref<Product>[];
  pinnedProductId?: Ref<Product> | null;
  createdAt?: string;
}

/** An item queued inside a live show, with its auction state. */
export interface AuctionItem {
  _id: string;
  streamId?: string;
  productId?: Ref<Product>;
  title?: string;
  image?: string;
  startingBid?: number;
  currentBid?: number;
  highestBidderId?: Ref<UserSummary> | null;
  bidCount?: number;
  bidIncrement?: number;
  timerDuration?: number;
  durationSeconds?: number;
  endsAt?: string;
  /** The server's clock when this was sent. */
  serverNow?: string;
  status?: "queued" | "active" | "sold" | "unsold" | string;
}

export type TradeStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "completed"
  | "expired"
  | string;

export interface TradeOffer {
  _id: string;
  senderId: Ref<UserSummary>;
  receiverId: Ref<UserSummary>;
  senderProductId?: Ref<Product>;
  receiverProductId: Ref<Product>;
  /** Positive: the sender adds cash. Negative: the receiver does. */
  cashSupplement: number;
  escrowStatus?: "pending" | "held" | "released" | "refunded" | string;
  status: TradeStatus;
  expiresAt?: string;
  createdAt?: string;
}

export type TradeStage =
  | "awaiting_payment"
  | "awaiting_shipment"
  | "in_authentication"
  | "shipping_back"
  | "completed"
  | "cancelled";

/** One label on a trade: you → AREIS (inbound), AREIS → you (outbound), or a return. */
export interface TradeShipment {
  leg: "inbound" | "outbound" | "return";
  party: "sender" | "receiver";
  carrier?: string;
  service?: string;
  trackingCode?: string;
  labelUrl?: string;
  status: "quoted" | "purchased" | "in_transit" | "delivered" | "voided";
  deliveredAt?: string;
}

/** This trader's side of the money, as `GET /trades/:id` reports it. */
export interface TradeParty {
  role: "sender" | "receiver";
  feeNet?: number;
  cashNet?: number;
  materialFee?: number;
  inboundLabel?: number;
  outboundLabel?: number;
  totalAmount?: number;
  processingFee?: number;
  refundedAmount?: number;
  /** A label difference or return shipping still to pay. */
  extraDue?: number;
  extraReason?: "label_difference" | "return_shipping";
  status: "pending" | "paid" | string;
}

/** `GET /trades/:id`: one trade from this trader's side. */
export interface TradeDetailData {
  _id: string;
  tradeCode?: string;
  senderId: Ref<UserSummary>;
  receiverId: Ref<UserSummary>;
  senderProductIds?: Product[];
  receiverProductIds?: Product[];
  cashSupplement: number;
  status: TradeStatus;
  stage?: TradeStage;
  senderItemStatus?: string;
  receiverItemStatus?: string;
  myRole: "sender" | "receiver" | null;
  shipments?: TradeShipment[];
  settlement?: { status: string; parties: TradeParty[] } | null;
  paymentDueAt?: string;
  shipBy?: string;
  acceptedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt?: string;
}

/** A trade payment ready for the card form, with what it covers. */
export interface TradePaymentIntent {
  clientSecret: string;
  paymentIntentId?: string;
  publishableKey?: string;
  feeAmount?: number;
  cashAmount?: number;
  materialFee?: number;
  shippingAmount?: number;
  totalAmount: number;
}

/** One side of a completed trade that the community is scoring. */
export interface TradeVoteItem {
  name: string;
  /** The server sends this as a string; it is display copy, not arithmetic. */
  value: string;
  image: string;
  traderName: string;
}

export type VoteOption = "A" | "B";

/**
 * A completed trade put to the community: which side got the better end.
 *
 * Not a fairness rating — the vote picks a winner between two items, which is
 * why everything here comes in pairs.
 */
export interface TradeVote {
  _id: string;
  tradeId?: string;
  category?: string;
  /** Preformatted by the server, e.g. "2 days ago". */
  timeAgo?: string;
  itemA: TradeVoteItem;
  itemB: TradeVoteItem;
  votesA: number;
  votesB: number;
  totalVotes: number;
  percentageA: number;
  percentageB: number;
  hasVoted: boolean;
  votedOption: VoteOption | null;
  completedAt?: string;
}

/** What `POST /trades/votes/:id/cast` hands back. */
export interface TradeVoteResult {
  tradeVoteId?: string;
  votesA: number;
  votesB: number;
  totalVotes: number;
  percentageA: number;
  percentageB: number;
  hasVoted: boolean;
  votedOption: VoteOption;
}

export type DeliveryStatus =
  | "pending"
  | "shipped"
  | "delivered"
  | "cancelled"
  | string;

export interface Order {
  _id: string;
  buyerId: Ref<UserSummary>;
  sellerId: Ref<UserSummary>;
  productId: Ref<Product>;
  streamId?: string;
  tradeOfferId?: string;
  isGiveaway?: boolean;
  purchaseType: "auction_win" | "buy_now" | "trade_swap" | string;
  amountDetails: {
    itemSubtotal: number;
    shipping: number;
    taxes: number;
    processingFee: number;
    charityContribution: number;
    totalPaid: number;
  };
  /** "separate_transfers": AREIS charged the buyer and pays the seller later. */
  chargeModel?: "direct" | "separate_transfers";
  paymentStatus: "pending" | "paid" | "failed" | "refunded" | string;
  deliveryStatus: DeliveryStatus;
  shippingAddress?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  trackingDetails?: {
    carrier?: string;
    trackingNumber?: string;
    estimatedDelivery?: string;
    journeyUpdates?: Array<{
      status: string;
      description: string;
      location?: string;
      timestamp: string;
    }>;
  };
  shippingLabelUrl?: string;
  /** USPS service the buyer paid for, e.g. "GroundAdvantage". */
  shippingService?: string;
  shippingWeight?: number;
  shipByDate?: string;
  cancelReason?: string;
  /** Set when this order ships in the same box as an earlier one. */
  bundledWithOrderId?: string;
  /** The carrier label behind shippingLabelUrl, once the seller buys one. */
  shipment?: {
    provider?: "mock" | "easypost" | "shippo" | string;
    shipmentId?: string;
    carrier?: string;
    service?: string;
    labelCost?: number;
    /** Bought with a test key (or the mock provider): printable, but not real postage. */
    test?: boolean;
    trackingStatus?: string;
    purchasedAt?: string;
    refundedAt?: string;
  };
  createdAt?: string;
}

/** One line of `GET /orders/history`: a sale or a purchase, money already worked out. */
export interface HistoryRow {
  id: string;
  kind: "buy_now" | "auction_win" | "giveaway" | "trade_cash" | string;
  orderId?: string;
  tradeOfferId?: string;
  title: string;
  image: string;
  date: string;
  counterparty: { id: string; name: string; image: string };
  status: "paid" | "shipped" | "delivered" | "refunded" | string;
  itemPrice: number;
  shipping: number;
  taxes: number;
  totalPaid: number;
  /** Seller rows: the AREIS fee, and what the seller keeps. */
  ariesFee?: number;
  net?: number;
  /** Seller rows of sales AREIS charged: the rest of the split and the payout. */
  shippingHeld?: number;
  stripeFee?: number;
  refundedAmount?: number;
  transferStatus?: "held" | "pending" | "transferred" | "reversed" | "failed";
  shipByDate?: string;
}

export interface SellerHistory {
  summary: {
    totalEarned?: number;
    thisMonth?: number;
    periodEarned?: number;
    inProgress?: number;
    completed?: number;
    heldByAreis?: number;
    transferred?: number;
    salesCount?: number;
  };
  rows: HistoryRow[];
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

/** Where a seller's packages leave from; labels are bought against it. */
export interface ShipFromAddress {
  name: string;
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zip: string;
  country?: string;
  phone?: string;
}

/** One carrier option from `POST /shipping/rates`. */
export interface ShippingRate {
  id: string;
  carrier: string;
  /** e.g. "GroundAdvantage"; sent back with the order as shippingService. */
  service: string;
  /** Dollars. */
  amount: number;
  currency?: string;
  deliveryDays?: number | null;
}

/**
 * An auction the buyer won but has not paid for yet: they had no saved card
 * when the lot closed. The server checks each one with Stripe while listing,
 * so a paid one turns into an order and an expired one (24 h) drops off.
 */
export interface UnpaidWin {
  paymentId: string;
  auctionItemId: string;
  productId: string;
  productTitle: string;
  productImage: string;
  amount: number;
  sellerId: string;
  sellerName: string;
  winnerId?: string;
  winnerName?: string;
  /** Stripe Checkout link, kept as a fallback to paying on this site. */
  checkoutUrl: string;
  expiresAt: string | null;
  /** Stripe has the money; the order is still being created. */
  confirming: boolean;
  wonAt: string;
}

/** One box to pack after a show: everything one buyer paid for, under one label. */
export interface ShowShipment {
  /** No order in this box has a real delivery address yet; the buyer must add one first. */
  needsAddress?: boolean;
  /** The order that carries the label; the rest ship bundled with it. */
  orderId: string;
  buyerName: string;
  labelUrl?: string;
  trackingNumber?: string;
  deliveryStatus?: string;
  total: number;
  items: Array<{ id: string; title: string; description?: string; soldPrice: number }>;
}

export interface ShowShipments {
  show: { _id: string; title: string; endedAt?: string };
  shipments: ShowShipment[];
  /** Winners who still have to pay; their items join `shipments` once they do. */
  awaitingPayment: UnpaidWin[];
}

export interface WinShippingAddress {
  fullName: string;
  phone?: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface SavedCard {
  id: string;
  brand?: string;
  last4?: string;
  expMonth?: number;
  expYear?: number;
  isDefault?: boolean;
}

export interface AppNotification {
  _id: string;
  title: string;
  content?: string;
  type?: string;
  isRead?: boolean;
  actionUrl?: string;
  actionText?: string;
  /** Ids the notification is about: orderId, chatId, tradeId, streamId… */
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface Chat {
  _id: string;
  /** Already filtered server-side to exclude you. */
  participants?: UserSummary[];
  /**
   * The newest message, as the chat list projects it — an object, not a
   * string. Rendering it directly would print "[object Object]".
   */
  lastMessage?: {
    _id?: string;
    text?: string;
    image?: string;
    createdAt?: string;
    seen?: boolean;
    sender?: UserSummary;
  };
  unreadCount?: number;
}

/** One line of a conversation list, flattened for display. */
export function chatPreview(chat: Chat): { text: string; at?: string } {
  const last = chat.lastMessage;
  if (!last) return { text: "No messages yet" };
  if (last.text?.trim()) return { text: last.text.trim(), at: last.createdAt };
  if (last.image) return { text: "Sent a photo", at: last.createdAt };
  return { text: "No messages yet", at: last.createdAt };
}

export type MessageType = "text" | "order_update" | "trade_proposal" | string;

export interface Message {
  _id: string;
  chatId?: string;
  /**
   * The API calls this `sender` and leaves it as a bare id; some payloads
   * (and the socket) have used `senderId` instead. Read it with
   * `messageSenderId` rather than either field directly — picking the wrong
   * one silently puts every message on the same side of the thread.
   */
  sender?: Ref<UserSummary>;
  senderId?: Ref<UserSummary>;
  text?: string;
  image?: string;
  file?: string;
  seen?: boolean;
  /** The other person's device has it (they were online). */
  delivered?: boolean;
  messageType?: MessageType;
  /** Carried by the order and trade-proposal message types. */
  metadata?: {
    orderId?: string;
    tradeOfferId?: Ref<TradeOffer>;
    statusLabel?: string;
    trackingNumber?: string;
    eta?: string;
  };
  createdAt?: string;
}

/** Whoever sent a message, whichever field this payload used for them. */
export function messageSenderId(message: Message | undefined): string {
  if (!message) return "";
  return refId(message.sender) || refId(message.senderId);
}

export type RefundReason =
  | "item_not_received"
  | "not_as_described"
  | "damaged"
  | "wrong_item"
  | "other";

/** A buyer's refund request. AREIS decides; only an approval moves money. */
export interface RefundRequest {
  _id: string;
  orderId: Ref<{ _id: string }>;
  reason: RefundReason;
  details?: string;
  requestedAmount: number;
  status: "pending" | "approved" | "rejected" | "failed";
  refundedAmount?: number;
  /** Why AREIS said no, or why Stripe refused. */
  decisionNote?: string;
  /** On the seller's list: who asked, and the order's amounts. */
  buyerId?: Ref<UserSummary>;
  reviewedAt?: string;
  createdAt?: string;
}

/** A card chargeback on one of the seller's sales, mirrored from Stripe. */
export interface DisputeRecord {
  _id: string;
  orderId?: string;
  amount: number;
  currency?: string;
  reason?: string;
  /** Stripe's status: needs_response, under_review, won, lost… */
  status: string;
  evidenceDueBy?: string;
  closedAt?: string;
  createdAt?: string;
}

export interface Review {
  _id: string;
  reviewerId?: Ref<UserSummary>;
  rating: number;
  comment?: string;
  createdAt?: string;
}

/** Pull the id out of a reference the API may or may not have populated. */
export function refId<T extends { _id: string }>(ref: Ref<T> | undefined): string {
  if (!ref) return "";
  return typeof ref === "string" ? ref : (ref._id ?? "");
}

/** Pull the object out of a reference, or `undefined` if it is just an id. */
export function refObject<T extends { _id: string }>(
  ref: Ref<T> | undefined,
): T | undefined {
  return ref && typeof ref !== "string" ? ref : undefined;
}

/** The name to show for a user, whichever of the two name fields is filled. */
export function displayName(user: UserSummary | undefined): string {
  if (!user) return "Unknown";
  return user.fullName?.trim() || user.name?.trim() || user.username?.trim() || "Unknown";
}

const ADDRESS_PLACEHOLDER = /^(n\/a|pending\b.*|0+)$/i;

/**
 * True when an order's delivery address is real enough for a label. A giveaway
 * or auction win without a saved address starts with "N/A" (or older "Pending")
 * fields; the backend refuses a label for those, using the same rule.
 */
export function hasDeliveryAddress(address?: Order["shippingAddress"]): boolean {
  return (["street", "city", "state", "postalCode"] as const).every((key) => {
    const value = String(address?.[key] ?? "").trim();
    return value.length > 0 && !ADDRESS_PLACEHOLDER.test(value);
  });
}
