import 'package:flutter/foundation.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';

class ApiUrl {
  static const _stagingOrigin = String.fromEnvironment('STAGING_API_ORIGIN');
  static const _useStaging = kDebugMode && _stagingOrigin != '';

  static String get baseUrl {
    if (_useStaging) return '$_stagingOrigin/api/v1';
    if (dotenv.isInitialized) {
      return dotenv.env['BASE_URL'] ?? "https://api.areisco.com/api/v1";
    }
    return "https://api.areisco.com/api/v1";
  }

  static String get imageBaseUrl {
    if (_useStaging) return _stagingOrigin;
    if (dotenv.isInitialized) {
      return dotenv.env['IMAGE_BASE_URL'] ?? "https://api.areisco.com";
    }
    return "https://api.areisco.com";
  }


  // Search page: GET /search?q=&type=top|products|shows|sellers|categories
  static const String search = "/search";
  static const String searchTrending = "/search/trending";

  // Auth
  static const String login = "/auth/login";
  static const String signUp = "/auth/signup";
  static const String verifyAccount = "/auth/verify-account";
  static const String forgotPassword = "/auth/forget-password";
  static const String resetPassword = "/auth/reset-password";
  static const String updateProfile = "/users/profile";
  static const String resendOtp = "/auth/resend-otp";
  static const String deleteAccount = "/auth/delete-account";

  // User
  static const String profile = "/users/profile";
  static const String users = "/users";
  static const String switchRole = "/users/switch-role";

  // Seller onboarding (application + Stripe Connect)
  static const String sellerApply = "/seller/apply";
  static const String sellerApplication = "/seller/application";
  static const String sellerStripeOnboardingLink =
      "/seller/stripe/onboarding-link";
  static const String sellerStripeDashboardLink =
      "/seller/stripe/dashboard-link";
  static const String sellerEarnings = "/seller/earnings";

  // Refunds (buyer requests, AREIS decides)
  static const String refundRequest = "/refunds/request";
  static const String myRefundRequests = "/refunds/my-requests";
  static const String sellerRefundRequests = "/refunds/seller-requests";
  static String blockUser(String userId) => "/users/block/$userId";
  static String unblockUser(String userId) => "/users/unblock/$userId";
  static const String blockedList = "/users/blocked-list";
  static const String applyPromoCode = "/users/promo-code";

  // Partner & Promo Code
  static String validatePromoCode(String code) => "/partner/validate-code?code=${Uri.encodeComponent(code)}";

  // Support / Report
  static const String support = "/support";

  // Products
  static const String products = "/products";
  static const String product = "/products";

  // Notifications
  static const String myNotifications = "/notifications/my";

  // Orders
  static const String userOrders = "/orders/user";
  static const String orders = "/orders";
  static const String orderJourney = "/orders/journey";

  // Trades
  static const String tradeOffers = "/trades/offers";
  static const String acceptTrade = "/trades/accept";
  static const String declineTrade = "/trades/decline";
  /// GET $tradeDetail/:id — one trade with this user's labels and tracking.
  static const String tradeDetail = "/trades";
  static const String tradeVotesFeed = "/trades/votes/feed";
  static String castTradeVote(String id) => "/trades/votes/$id/cast";

  // Category
  static const String category = "/category";
  // All top-level categories (API default page size is 10)
  // Logged-in seller's own products incl. private inventory
  static const String myProducts = "/products/my";
  static const String categoryList = "/category?limit=100&type=category";
  static const String popularCategories = "/category/popular-categories";

  // Safety & Compliance Disclaimer
  static const String safetyDisclaimer = "/public/safety-disclaimer";

  // Giveaway / Spin Wheel
  static const String drawGiveawayWinner = "/giveaway/draw-winner";

  // Live Stream Tipping
  static const String createTipIntent = "/tip/create-intent";
  static const String confirmTip = "/tip/confirm";
  static String streamTips(String streamId) => "/tip/stream/$streamId";
  static const String mySellerTips = "/tip/my-tips";

  // Auctions / Live Streams
  static const String liveStreams = "/auctions/streams";
  static const String startStream = "/auctions/stream";
  static String startScheduledStream(String streamId) => "/auctions/stream/start-scheduled/$streamId";
  static String bookmarkStream(String streamId) => "/auctions/stream/$streamId/bookmark";
  static const String savedShows = "/auctions/saved-shows";
  static String streamInventory(String streamId) => "/auctions/stream/$streamId/inventory";
  static String addStreamInventory(String streamId) => "/auctions/stream/$streamId/inventory/add";
  static String attachSpinWheelPrize(String streamId) => "/auctions/stream/$streamId/attach-spin-prize";
  static String streamSpinWheel(String streamId) => "/auctions/stream/$streamId/spin-wheel";
  static String streamSales(String streamId) => "/auctions/stream/$streamId/sales";
  static String streamSummary(String streamId) => "/auctions/stream/$streamId/summary";
  static String runStreamGiveawayItem(String streamId) => "/auctions/stream/$streamId/giveaway-item";
  static String streamGiveaway(String streamId) => "/auctions/stream/$streamId/giveaway";
  static String lotShipping(String productId) => "/auctions/shipping/estimate/$productId";
  static const String quickStartAuction = "/auctions/item/quick-start";
  static const String addAuctionItem = "/auctions/item";
  static const String placeBid = "/auctions/bid";
  static const String agoraToken = "/auctions/token";

  // Chats & Messages
  static const String chat = "/chat";
  static const String message = "/message";

  // Reviews
  static const String review = "/review";

  // Favourites
  static const String favourite = "/favourite";

  // Payments & Checkout
  static const String createPaymentIntent = "/payment/create-payment-intent";
  static const String createCheckoutSession = "/payment/create-checkout-session";
  static const String paymentCheckoutSession = "/payment/create-checkout-session";
  static const String subscriptionCheckoutSession = "/subscription/checkout-session";
  static const String createSetupIntent = "/payment/create-setup-intent";
  static const String paymentMethods = "/payment/methods";

  // Shipping (USPS via Shippo, or the mock provider for testing)
  static const String shippingPresets = "/shipping/presets";
  static const String shipFromAddress = "/shipping/ship-from";
  static const String shippingRates = "/shipping/rates";
  static String orderShippingLabel(String orderId) => "/shipping/orders/$orderId/label";
  static String voidOrderShippingLabel(String orderId) => "/shipping/orders/$orderId/label/void";
  static String setDefaultPaymentMethod(String id) => "/payment/methods/$id/default";
  static String deletePaymentMethod(String id) => "/payment/methods/$id";

  // Legal & Compliance
  static const String termsAndConditionsUrl = "https://api.areisco.com/terms-and-conditions";
  static const String privacyPolicyUrl = "https://api.areisco.com/privacy-policy";
  static const String sellerPolicyUrl = "https://api.areisco.com/seller-policy";
  static const String marketplaceRulesUrl = "https://api.areisco.com/marketplace-rules";

  // Giveaway
  static const String giveawayConfig = "/giveaway/config";
  static const String giveawayMyStatus = "/giveaway/my-status";
  static const String giveawayEnter = "/giveaway/enter";
  static const String giveawayWinners = "/giveaway/winners";

  // Upload Presigned URL
  static const String uploadPresign = "/upload/presign";
}
