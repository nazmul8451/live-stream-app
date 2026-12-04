import type { AppNotification } from "./types";

/**
 * Where a notification should take you, mirroring the app's
 * `notification_router.dart` so a tap opens the same thing on both.
 *
 * The type decides first; the stored `actionUrl` is the fallback, and only
 * when it is an in-site path.
 */
export function notificationHref(notification: AppNotification): string | undefined {
  const meta = notification.metadata ?? {};
  const get = (...keys: string[]) => {
    for (const key of keys) {
      const value = meta[key];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (value && typeof value === "object" && "_id" in value) return String((value as { _id: unknown })._id);
    }
    return "";
  };
  const type = (notification.type ?? "").toUpperCase().trim();
  const fallback = notification.actionUrl?.startsWith("/") ? notification.actionUrl : undefined;

  switch (type) {
    case "NEW_MESSAGE": {
      const chatId = get("chatId");
      if (chatId) return `/messages?chat=${encodeURIComponent(chatId)}`;
      const senderId = get("senderId", "participantId");
      return senderId ? `/messages?user=${encodeURIComponent(senderId)}` : "/messages";
    }
    case "NEW_TRADE_OFFER":
    case "TRADE_OFFER":
    case "TRADE_ACCEPTED":
    case "TRADE_DECLINED":
    case "TRADE_UPDATED": {
      const tradeId = get("tradeOfferId", "tradeId", "offerId");
      return tradeId ? `/trades/${tradeId}` : "/trades/offers";
    }
    case "NEW_ORDER":
    case "ORDER_UPDATE":
    case "REFUND_UPDATE":
    case "DISPUTE": {
      const orderId = get("orderId");
      if (orderId) return `/orders/${orderId}`;
      return type === "NEW_ORDER" || type === "DISPUTE" ? "/sell/sold" : "/orders";
    }
    case "AUCTION_WON":
    case "PAYMENT_SUCCESS":
    case "PAYMENT_FAILED":
      return "/orders";
    case "STREAM_LIVE":
    case "OUTBID": {
      const streamId = get("streamId");
      if (streamId) return `/live/${streamId}`;
      const sellerId = get("sellerId");
      return sellerId ? `/u/${sellerId}` : "/live";
    }
    case "SELLER_UPDATE":
      return "/sell";
    case "NEW_FOLLOW": {
      const followerId = get("followerId", "userId");
      return followerId ? `/u/${followerId}` : fallback;
    }
    case "NEW_REVIEW": {
      const reviewerId = get("reviewerId");
      return reviewerId ? `/u/${reviewerId}` : fallback;
    }
    default:
      return fallback;
  }
}
