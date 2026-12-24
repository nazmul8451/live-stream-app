import '../../../../data/services/win_payment_service.dart';
import 'dart:convert';
import 'dart:async';
import 'package:agora_rtc_engine/agora_rtc_engine.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/shipping_service.dart';
import '../../../../data/services/socket_service.dart';
import '../../../../data/services/live_stream_service_bridge.dart';
import '../../../../core/app_route.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../profile/controller/profile_controller.dart';
import '../../home/controller/home_controller.dart';
import '../../spin_wheel/controller/spin_wheel_controller.dart';
import '../screen/post_show_summary_screen.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';
import '../../../../data/services/stripe_config.dart';
import 'package:live_stream_app/global/helper/stripe_account_scope.dart';

class FloatingHeart {
  final double id;
  final double scale;
  final double angle;
  final Color color;
  FloatingHeart({
    required this.id,
    required this.scale,
    required this.angle,
    required this.color,
  });
}

class FloatingEmoji {
  final double id;
  final String emoji;
  final double scale;
  final double angle;
  FloatingEmoji({
    required this.id,
    required this.emoji,
    required this.scale,
    required this.angle,
  });
}

/// Agora App ID. Falls back to the built-in id when `.env` could not be
/// loaded (it is missing from Android builds), so joining a stream never
/// depends on that file. The backend also sends the App ID with each token.
String get agoraAppId =>
    (dotenv.isInitialized ? dotenv.env['AGORA_APP_ID'] : null) ?? "040148b3e0a14154bc4eb74663dabf5f";

class AgoraLiveController extends GetxController with WidgetsBindingObserver {
  final ApiClient _apiClient = Get.find<ApiClient>();

  RtcEngine? engine;

  // Host info
  final RxString streamId = "".obs;
  final RxString channelName = "".obs;
  final RxString streamTitle = "".obs;
  final RxString streamDescription = "".obs;
  final RxString sellerId = "".obs;
  final RxBool isFollowingHost = false.obs;
  final RxBool isFollowBusy = false.obs;

  /// Loads whether the signed-in viewer already follows this stream's host.
  Future<void> loadFollowStatus() async {
    final hostId = sellerId.value;
    final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (hostId.isEmpty || hostId == me) return;
    try {
      final res = await Get.find<ApiClient>().getData("/follow/$hostId/status");
      if (res.statusCode == 200) {
        final d = jsonDecode(res.body)['data'];
        if (d is Map) isFollowingHost.value = d['following'] == true;
      }
    } catch (_) {}
  }

  /// Follow / unfollow the host. Optimistic, reverts if the server says no.
  Future<void> toggleFollowHost() async {
    final hostId = sellerId.value;
    if (hostId.isEmpty || isFollowBusy.value) return;
    if (hostId == SharePrefsHelper.getString(SharePrefsHelper.userIdKey)) return;
    final before = isFollowingHost.value;
    isFollowingHost.value = !before;
    isFollowBusy.value = true;
    try {
      final res = await Get.find<ApiClient>().postData("/follow/$hostId", {
        if (streamId.value.isNotEmpty) 'streamId': streamId.value,
      });
      if (res.statusCode == 200 || res.statusCode == 201) {
        final d = jsonDecode(res.body)['data'];
        if (d is Map && d['followed'] != null) isFollowingHost.value = d['followed'] == true;
      } else {
        isFollowingHost.value = before;
        String msg = "Please try again in a moment.";
        try { msg = (jsonDecode(res.body)['message'] ?? msg).toString(); } catch (_) {}
        showAppSnackbar("Couldn't update follow", msg, backgroundColor: Colors.orange);
      }
    } catch (_) {
      isFollowingHost.value = before;
      showAppSnackbar("Couldn't update follow", "Please check your internet connection and try again.", backgroundColor: Colors.orange);
    } finally {
      isFollowBusy.value = false;
    }
  }
  final RxString viewersCount = "1".obs;
  /// Signed-in people who have joined this show at least once.
  final RxInt totalJoined = 0.obs;

  // Analytics & Performance metrics
  final Rx<DateTime?> streamStartTime = Rx<DateTime?>(null);
  final RxInt totalBidsCount = 0.obs;
  final RxDouble totalSalesRevenue = 0.0.obs;
  final RxInt totalItemsSold = 0.obs;

  // Audio mute & network status for viewer
  final RxBool isAudioMuted = false.obs;
  final RxBool isNetworkWeak = false.obs;
  int _weakReports = 0;
  int _goodReports = 0;
  /// The video link dropped and is being restored.
  final RxBool isVideoReconnecting = false.obs;
  /// Bids, chat and timers have been cut off for a few seconds.
  final RxBool isRealtimeOffline = false.obs;
  Worker? _socketWorker;
  Timer? _offlineTimer;
  bool _rejoiningChannel = false;

  // Auction / product
  final RxString auctionItemId = "".obs;
  final RxString currentProductId = "".obs;
  final RxString currentProductTitle = "".obs;
  final RxString currentProductImage = "".obs;
  final RxString currentProductCategory = "".obs;
  final RxBool currentProductIsGiveaway = false.obs;
  final RxDouble currentBidPrice = 0.0.obs;
  final RxDouble bidIncrement = 1.0.obs;
  final RxInt bidTimer = 60.obs;
  final RxBool auctionActive = false.obs;
  
  final RxString lastBidderId = "".obs;
  final RxString lastBidderName = "".obs;
  final RxBool isCalculatingResult = false.obs;
  final RxBool showWinnerOverlay = false.obs;
  final RxBool timerExtendedNotification = false.obs;
  final RxDouble reservePrice = 0.0.obs;
  final RxBool isUnsold = false.obs;
  final RxString winningCheckoutUrl = "".obs;
  /// Server id of the win's payment, for paying in-app (PaymentSheet).
  final RxString winningPaymentId = "".obs;
  /// True once the server has confirmed this viewer won (auction-won event).
  /// Until then the viewer sees "confirming", never a payment prompt.
  final RxBool winConfirmed = false.obs;
  /// What was charged to the winner's saved card (bid + shipping); 0 if they still have to pay.
  final RxDouble winAutoPaidTotal = 0.0.obs;
  /// The server never confirmed the win (e.g. the host can't take payments).
  final RxBool winConfirmFailed = false.obs;
  Timer? _winConfirmTimer;
  /// Set when the host adds an item to the show, so the host screen can offer
  /// "Start auction" for it straight away instead of leaving them guessing.
  final Rxn<Map<String, dynamic>> itemReadyToAuction = Rxn<Map<String, dynamic>>();
  final RxBool isPlacingBid = false.obs;
  // Sudden Death & Auto Extend feature flags
  final RxBool isSuddenDeath = false.obs;
  final RxBool isAutoExtend = true.obs;
  // Outbid tracking
  final RxBool isOutbid = false.obs;
  final RxDouble myLastBidAmount = 0.0.obs;
  final RxDouble outbidAmount = 0.0.obs;
  final RxBool isMyBidHighest = false.obs;
  Timer? _countdownTimer;
  /// When the running lot closes, on this phone's clock.
  DateTime? _auctionDeadline;
  DateTime? _lastServerClockSync;
  /// True while a countdown is running. An item can be on screen without one,
  /// and then no time is shown instead of a frozen 01:00.
  final RxBool hasAuctionClock = false.obs;

  // Live Sales Tracking (Update 4)
  final RxList<dynamic> streamSalesList = <dynamic>[].obs;
  final RxDouble streamTotalRevenue = 0.0.obs;
  final RxInt streamPaidOrdersCount = 0.obs;
  final RxBool isLoadingSales = false.obs;

  // Spin Wheel Realtime Result (Update 3)
  final RxString spinWheelWinningPrize = "".obs;
  final RxInt spinWheelWinningIndex = (-1).obs;
  // Viewer-side spin replay
  final RxBool showViewerSpin = false.obs;
  final RxList<String> viewerSpinItems = <String>[].obs;
  final RxBool viewerSpinIsMe = false.obs;

  String _getSenderUsername() {
    try {
      if (Get.isRegistered<ProfileController>()) {
        final p = Get.find<ProfileController>();
        final uName = p.username.value.trim();
        if (uName.isNotEmpty && uName != "@username" && uName != "user" && uName != "@user") {
          return uName.startsWith('@') ? uName : '@$uName';
        }
        final fName = p.name.value.trim();
        if (fName.isNotEmpty && fName != "User Name" && fName != "User") {
          return fName.startsWith('@') ? fName : '@$fName';
        }
      }
    } catch (_) {}

    if (activeStreamData.isNotEmpty) {
      final curator = activeStreamData['curator']?.toString().trim();
      if (curator != null && curator.isNotEmpty) {
        return curator.startsWith('@') ? curator : '@$curator';
      }
      final seller = activeStreamData['sellerId'] ?? activeStreamData['seller'] ?? activeStreamData['host'];
      if (seller is Map) {
        final sName = (seller['fullName'] ?? seller['name'] ?? seller['username'] ?? '').toString().trim();
        if (sName.isNotEmpty) {
          return sName.startsWith('@') ? sName : '@$sName';
        }
      }
    }

    final prefName = SharePrefsHelper.getString('fullName');
    if (prefName.isNotEmpty && prefName != "User") {
      return prefName.startsWith('@') ? prefName : '@$prefName';
    }

    final prefUser = SharePrefsHelper.getString('userName');
    if (prefUser.isNotEmpty && prefUser != "User") {
      return prefUser.startsWith('@') ? prefUser : '@$prefUser';
    }

    return "@user";
  }

  // Stream state
  final RxBool isLive = false.obs;
  final RxBool isMinimized = false.obs;
  final RxBool isEnding = false.obs;

  /// Bumped when the host ends the show (or AREIS closes it) so an open
  /// viewer screen closes itself, whatever sheet or snackbar is on top.
  final RxInt viewerExitSignal = 0.obs;
  Map<String, dynamic> activeStreamData = {};
  final RxBool isLoading = false.obs;
  final RxBool isCameraOn = true.obs;
  final RxBool isMicOn = true.obs;
  final RxBool isLocalVideoReady = false.obs;
  final RxBool isHost = false.obs;

  // Same system line arriving from REST + socket within a few seconds is shown once.
  String _lastSystemMsg = '';
  DateTime _lastSystemMsgAt = DateTime.fromMillisecondsSinceEpoch(0);
  void _addSystemMessageOnce(String msg) {
    final now = DateTime.now();
    if (msg == _lastSystemMsg && now.difference(_lastSystemMsgAt).inSeconds < 5) return;
    _lastSystemMsg = msg;
    _lastSystemMsgAt = now;
    chatMessages.add({
      "user": "System",
      "msg": msg,
      "role": "system",
      "isJoin": "false",
      "userAvatar": "",
    });
  }

  /// A bare 24-char ObjectId is meaningless to users; hide it.
  String _readableCategory(String c) =>
      RegExp(r'^[0-9a-fA-F]{24}$').hasMatch(c.trim()) ? '' : c;
  final RxBool isInPiP = false.obs;

  void minimizeStream() {
    if (isLive.value) {
      isMinimized.value = true;
      if (Get.currentRoute != "/main") {
        Get.until((route) => Get.currentRoute == "/main");
      }
    }
  }

  Future<void> ensureHostCameraActive() async {
    isHost.value = true;
    isMinimized.value = false;
    isCameraOn.value = true;

    if (engine != null) {
      try {
        await engine!.setClientRole(role: ClientRoleType.clientRoleBroadcaster);
        await engine!.enableVideo();
        await engine!.enableLocalVideo(true);
        await engine!.muteLocalVideoStream(false);
        await engine!.startPreview();
        isLocalVideoReady.value = true;
        debugPrint("📹 [AgoraLiveController] Host camera preview ensured and ready.");
      } catch (e) {
        debugPrint("⚠️ Host camera preview error: $e");
      }
    } else {
      String ch = channelName.value;
      if (ch.isEmpty && activeStreamData.isNotEmpty) {
        ch = (activeStreamData['agoraChannelName'] ?? activeStreamData['channelName'] ?? activeStreamData['channel'] ?? '').toString();
        channelName.value = ch;
      }
      if (ch.isNotEmpty) {
        await _initAgora(isHost: true, channel: ch);
      }
    }
  }

  void resumeStream() {
    if (isLive.value) {
      isMinimized.value = false;
      if (isHost.value) {
        ensureHostCameraActive();
        Get.toNamed(AppRoute.hostLive);
      } else {
        Get.toNamed(AppRoute.viewerLive, arguments: activeStreamData);
      }
    }
  }
  // Viewer state
  final RxInt remoteUid = (-1).obs;
  final RxBool remoteJoined = false.obs;

  // Bid
  final RxString customBid = "".obs;
  final RxBool isLiked = false.obs;

  // Giveaway / Spin-Wheel Winner System
  final RxBool showGiveawayWinnerOverlay = false.obs;
  final RxString giveawayWinnerName = "".obs;
  final RxString giveawayPrizeName = "".obs;
  final RxDouble giveawayDegreeIndex = 0.0.obs;

  // Timed giveaway: the host starts it, viewers join, the server draws.
  final RxMap<String, dynamic> giveaway = <String, dynamic>{}.obs;
  final RxInt giveawayEntries = 0.obs;
  final RxInt giveawaySecondsLeft = 0.obs;
  final RxBool giveawayEntered = false.obs;
  final RxBool giveawayBusy = false.obs;
  Timer? _giveawayTimer;

  /// USPS price to this viewer for the item on screen. Null when unknown.
  final Rxn<double> lotShipping = Rxn<double>();

  // Tipping System (Feature 5)
  final RxBool showTipBanner = false.obs;
  final RxMap<String, dynamic> latestTip = <String, dynamic>{}.obs;
  final RxDouble totalTipsReceived = 0.0.obs;
  final RxInt tipCountReceived = 0.obs;
  final RxBool isSendingTip = false.obs;
  final RxList<Map<String, dynamic>> savedCards = <Map<String, dynamic>>[].obs;
  final RxString selectedPaymentMethodId = "".obs;
  final RxBool isLoadingCards = false.obs;
  Timer? _tipBannerTimer;

  String get hostDisplayName {
    final seller = activeStreamData['sellerId'] ?? activeStreamData['seller'] ?? activeStreamData['host'];
    if (seller is Map) {
      final name = (seller['fullName'] ?? seller['name'] ?? seller['username'] ?? '').toString().trim();
      if (name.isNotEmpty) return name;
    }
    return "the host";
  }

  // Stream Inventory & Bookmarks
  final RxList<Map<String, dynamic>> streamInventoryItems = <Map<String, dynamic>>[].obs;
  final RxBool isInventoryLoading = false.obs;
  final RxBool isBookmarked = false.obs;

  // Live streams list (for Discover)
  final RxList<Map<String, dynamic>> liveStreamsList = <Map<String, dynamic>>[].obs;
  final RxBool loadingStreams = false.obs;

  // Messages / chat
  final RxList<Map<String, String>> chatMessages = <Map<String, String>>[].obs;

  // Dynamic data stream parameters
  int? _dataStreamId;
  final RxInt likeCount = 0.obs;
  final RxList<FloatingHeart> floatingHearts = <FloatingHeart>[].obs;
  final RxList<FloatingEmoji> floatingEmojis = <FloatingEmoji>[].obs;

  void toggleViewerAudio() {
    isAudioMuted.toggle();
    if (engine != null && !isHost.value) {
      engine!.muteAllRemoteAudioStreams(isAudioMuted.value);
    }
  }

  void triggerFloatingHeart() {
    final double id = DateTime.now().microsecondsSinceEpoch.toDouble();
    final colors = [
      const Color(0xFFFF528E),
      const Color(0xFFFF52C5),
      const Color(0xFFFF8B52),
      const Color(0xFFFF5252),
      Colors.redAccent,
    ];
    final randomColor = colors[id.toInt() % colors.length];
    final randomAngle = (id.toInt() % 40 - 20) * (3.14159 / 180);
    final randomScale = 0.8 + (id.toInt() % 5) * 0.1;
    
    final heart = FloatingHeart(
      id: id,
      scale: randomScale,
      angle: randomAngle,
      color: randomColor,
    );
    
    floatingHearts.add(heart);
    Future.delayed(const Duration(milliseconds: 1500), () {
      floatingHearts.removeWhere((h) => h.id == id);
    });
  }

  void triggerFloatingEmoji(String emojiStr) {
    final double id = DateTime.now().microsecondsSinceEpoch.toDouble();
    final randomAngle = (id.toInt() % 40 - 20) * (3.14159 / 180);
    final randomScale = 1.0 + (id.toInt() % 4) * 0.15;
    
    final item = FloatingEmoji(
      id: id,
      emoji: emojiStr,
      scale: randomScale,
      angle: randomAngle,
    );
    
    floatingEmojis.add(item);
    Future.delayed(const Duration(milliseconds: 1600), () {
      floatingEmojis.removeWhere((h) => h.id == id);
    });
  }

  Future<void> fetchProductReservePrice(String productId) async {
    if (productId.isEmpty) return;
    try {
      final res = await _apiClient.getData("${ApiUrl.products}/$productId");
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final data = body['data'] ?? body['product'] ?? body;
        if (data is Map) {
          reservePrice.value = double.tryParse(data['reservePrice']?.toString() ?? '0') ?? 0.0;
          final cat = data['category'];
          if (cat is Map) {
            currentProductCategory.value = cat['name']?.toString() ?? cat['title']?.toString() ?? "";
          } else if (cat != null) {
            currentProductCategory.value = _readableCategory(cat.toString());
          }
          if (currentProductCategory.value.isEmpty) {
            currentProductCategory.value = data['categoryName']?.toString() ?? "Rare Collectibles";
          }
          debugPrint("💰 [AgoraLive] Fetched reservePrice for product $productId: ${reservePrice.value}, category: ${currentProductCategory.value}");
        }
      }
    } catch (e) {
      debugPrint("❌ [AgoraLive] Error fetching product reserve price: $e");
    }
  }

  @override
  void onInit() {
    super.onInit();
    fetchLiveStreams();
    WidgetsBinding.instance.addObserver(this);
    LiveStreamServiceBridge.initialize((pipState) {
      isInPiP.value = pipState;
      debugPrint("📱 [AgoraLiveController] PiP state changed: $pipState");
      // Back from PiP: make sure the host keeps publishing video.
      if (!pipState && isHost.value && isCameraOn.value) {
        engine?.muteLocalVideoStream(false);
      }
    });
    // One live session at a time: PiP on Home only while it is active.
    ever<bool>(isLive, (live) => LiveStreamServiceBridge.setAutoPiP(live));
    ever<String>(currentProductId, _loadLotShipping);
    // A new lot starts clean: the last win must not count for this one.
    ever<String>(auctionItemId, (_) {
      winConfirmed.value = false;
      winAutoPaidTotal.value = 0.0;
      winningPaymentId.value = '';
      winningCheckoutUrl.value = '';
    });
  }
  // ─────────────────────────────────────────────
  //  FETCH LIVE STREAMS (Discover page)
  // ─────────────────────────────────────────────
  Future<void> fetchLiveStreams() async {
    loadingStreams.value = true;
    try {
      final res = await _apiClient.getData("${ApiUrl.liveStreams}?status=live");
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final data = body['data'] ?? body['streams'] ?? body['result'] ?? [];
        if (data is List) {
          liveStreamsList.assignAll(data.where((e) => e['status'] == 'live').map((e) => Map<String, dynamic>.from(e)).toList());
        }
      }
    } catch (e) {
      debugPrint("fetchLiveStreams error: $e");
    } finally {
      loadingStreams.value = false;
    }
  }

  // ─── SOCKET LISTENERS ─────────────────────────
  String _joinedSocketStreamId = '';

  void _setupSocket() {
    // Called from several code paths; join each stream room only once,
    // otherwise listeners stack up and the viewer count is inflated.
    if (streamId.value.isEmpty || _joinedSocketStreamId == streamId.value) return;
    if (_joinedSocketStreamId.isNotEmpty) _cleanupSocket();
    _joinedSocketStreamId = streamId.value;
    try {
      final socketService = Get.find<SocketService>();
      _socketWorker ??= ever<bool>(socketService.isConnected, _onSocketConnection);
      socketService.initSocket();
      socketService.joinChat(streamId.value);
      
      final currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      socketService.emitEvent('join-stream', {
        "streamId": streamId.value,
        "userId": currentUserId,
      });

      socketService.on('viewer-count-update', _handleViewerCountUpdate);
      socketService.on('new-auction-item', _handleAuctionItemStartedEvent);
      socketService.on('new_auction_item', _handleAuctionItemStartedEvent);
      socketService.on('auction-item-started', _handleAuctionItemStartedEvent);
      socketService.on('auction_item_started', _handleAuctionItemStartedEvent);
      socketService.on('new-bid', _handleNewBidEvent);
      socketService.on('new_bid', _handleNewBidEvent);
      socketService.on('place-bid', _handleNewBidEvent);
      socketService.on('place_bid', _handleNewBidEvent);
      socketService.on('bid-updated', _handleNewBidEvent);
      socketService.on('bid_updated', _handleNewBidEvent);
      socketService.on('bid-error', _handleBidErrorEvent);
      socketService.on('auction-won', _handleAuctionWonEvent);
      socketService.on('auction-payment-received', _handleAuctionPaymentReceivedEvent);
      socketService.on('new-reaction', _handleNewReactionEvent);
      socketService.on('stream-like-state', _handleLikeStateEvent);
      socketService.on('stream-inventory-item-added', _handleStreamInventoryAddedEvent);
      socketService.on('live:inventory:updated', _handleStreamInventoryAddedEvent);
      socketService.on('spin-wheel:result', _handleSpinWheelResultEvent);
      socketService.on('spin-prize-attached', _handleSpinPrizeAttachedEvent);
      socketService.on('spin-result', _handleSpinResultEvent);
      socketService.on('spin_result', _handleSpinResultEvent);
      socketService.on('giveaway-winner', _handleGiveawayWinnerEvent);
      socketService.on('giveaway-started', _handleGiveawayStartedEvent);
      socketService.on('giveaway-entries', _handleGiveawayEntriesEvent);
      socketService.on('giveaway-ended', _handleGiveawayEndedEvent);
      socketService.on('giveaway-won', _handleGiveawayWonEvent);
      socketService.on('stream-tip', _handleStreamTipEvent);
      socketService.on('messageReceived', _handleSocketMessage);
      socketService.on('newMessage', _handleSocketMessage);
      socketService.on('new message', _handleSocketMessage);
      socketService.on('new-chat-message', _handleStreamChatEvent);
      socketService.on('chat-history', _handleChatHistoryEvent);
      socketService.on('chat-message-liked', _handleChatLikedEvent);
      socketService.on('stream-chat-error', _handleStreamChatError);
      socketService.on('message received', _handleSocketMessage);
      socketService.on('stream-ended', _handleStreamEndedEvent);
      socketService.on('stream_ended', _handleStreamEndedEvent);
      
      debugPrint("🔌 [AgoraLiveSocket] Joined stream room: ${streamId.value}");
      fetchCurrentGiveaway();
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] Setup error: $e");
    }
  }

  /// The server forgets which show a phone is in when its connection drops, so
  /// every new connection has to join again. Without this a viewer stops
  /// getting bids, and the server ends a host's show after 90 seconds.
  void _onSocketConnection(bool connected) {
    _offlineTimer?.cancel();
    final sId = _joinedSocketStreamId;
    if (sId.isEmpty) return;
    if (!connected) {
      // Short drops are normal; only mention ones people would notice.
      _offlineTimer = Timer(const Duration(seconds: 3), () => isRealtimeOffline.value = true);
      return;
    }
    isRealtimeOffline.value = false;
    Get.find<SocketService>().emitEvent('join-stream', {
      "streamId": sId,
      "userId": SharePrefsHelper.getString(SharePrefsHelper.userIdKey),
    });
    resyncLiveRoom();
  }

  /// Loads what may have been missed while disconnected: the running lot with
  /// its price and time, and any open giveaway.
  Future<void> resyncLiveRoom() async {
    if (streamId.value.isEmpty || !isLive.value) return;
    await Future.wait([fetchActiveAuctionItemForStream(), fetchCurrentGiveaway()]);
  }

  void _handleAuctionItemStartedEvent(dynamic data) {
    if (data == null) return;
    try {
      Map<String, dynamic> itemMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);
      final serverNow = itemMap['serverNow'];
      if (itemMap.containsKey('auctionItem') && itemMap['auctionItem'] is Map) {
        itemMap = Map<String, dynamic>.from(itemMap['auctionItem']);
      } else if (itemMap.containsKey('data') && itemMap['data'] is Map) {
        itemMap = Map<String, dynamic>.from(itemMap['data']);
      }

      final String sId = itemMap['streamId']?.toString() ?? '';
      if (sId.isNotEmpty && streamId.value.isNotEmpty && sId != streamId.value) {
        return;
      }

      final String aId = itemMap['auctionItemId']?.toString() ?? itemMap['_id']?.toString() ?? itemMap['id']?.toString() ?? '';
      if (aId.isNotEmpty) {
        auctionItemId.value = aId;
      }

      final double startingOrCurrent = double.tryParse(
        itemMap['currentBid']?.toString() ?? itemMap['startingBid']?.toString() ?? '0'
      ) ?? 0.0;
      if (startingOrCurrent > 0 || currentBidPrice.value == 0) {
        currentBidPrice.value = startingOrCurrent;
      }

      final double inc = double.tryParse(itemMap['bidIncrement']?.toString() ?? '1') ?? 1.0;
      bidIncrement.value = inc;

      final prod = itemMap['product'] ?? itemMap['productId'];
      if (prod is Map) {
        currentProductId.value = (prod['_id'] ?? prod['id'] ?? '').toString();
        currentProductTitle.value = (prod['title'] ?? prod['name'] ?? 'Product').toString();
        final imgs = prod['images'];
        if (imgs is List && imgs.isNotEmpty) {
          currentProductImage.value = imgs[0].toString();
        } else if (prod['image'] != null) {
          currentProductImage.value = prod['image'].toString();
        }
      } else if (prod != null && prod.toString().isNotEmpty) {
        currentProductId.value = prod.toString();
      }

      lastBidderId.value = "";
      lastBidderName.value = "";
      showWinnerOverlay.value = false;
      auctionActive.value = true;
      isSuddenDeath.value = itemMap['suddenDeath'] == true;
      isAutoExtend.value = itemMap['autoExtend'] != false;
      isOutbid.value = false;
      myLastBidAmount.value = 0.0;
      isMyBidHighest.value = false;
      outbidAmount.value = 0.0;

      final endsAtStr = itemMap['endsAt']?.toString();
      final lotSeconds = int.tryParse(itemMap['timerDuration']?.toString() ?? '') ?? 0;
      int remainingSeconds = _secondsLeft(itemMap, serverNow: serverNow) ?? 0;
      // The lot has only just started, so a value outside its own length means
      // this phone's clock is wrong.
      if (remainingSeconds <= 0 || (lotSeconds > 0 && remainingSeconds > lotSeconds)) {
        remainingSeconds = lotSeconds > 0 ? lotSeconds : 60;
      }

      startCountdown(remainingSeconds);

      _addSystemMessageOnce("📢 Starting a new auction for ${currentProductTitle.value.isNotEmpty ? currentProductTitle.value : 'item'}!");

      debugPrint("🔥 [AgoraLiveSocket] auction-item-started: item=$aId, price=\$$startingOrCurrent, endsAt=$endsAtStr");
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] auction-item-started error: $e");
    }
  }

  void _handleViewerCountUpdate(dynamic data) {
    if (data is Map) {
      final String sId = data['streamId']?.toString() ?? '';
      if (sId.isEmpty || sId == streamId.value) {
        final count = data['viewersCount'] ?? data['count'];
        if (count != null) {
          viewersCount.value = count.toString();
        }
        final joined = data['totalJoined'];
        if (joined != null) {
          totalJoined.value = int.tryParse(joined.toString()) ?? totalJoined.value;
        }
      }
    }
  }

  void _handleNewBidEvent(dynamic data) {
    if (data == null) return;
    try {
      Map<String, dynamic> bMap = (data is String) ? Map<String, dynamic>.from(jsonDecode(data)) : Map<String, dynamic>.from(data as Map);
      final serverNow = bMap['serverNow'];
      if (bMap.containsKey('data') && bMap['data'] is Map) {
        bMap = Map<String, dynamic>.from(bMap['data']);
      }
      
      final String sId = bMap['streamId']?.toString() ?? '';
      final String aId = bMap['auctionItemId']?.toString() ?? '';
      final bool matchesStream = sId.isEmpty || sId == streamId.value || aId.isEmpty || aId == auctionItemId.value;

      if (matchesStream) {
        final double bidAmt = double.tryParse(bMap['currentBid']?.toString() ?? bMap['bidAmount']?.toString() ?? bMap['amount']?.toString() ?? bMap['startingBid']?.toString() ?? '0') ?? 0.0;
        final highestObj = bMap['highestBidder'] ?? bMap['bidder'];
        final String hId = (highestObj is Map) 
            ? (highestObj['_id'] ?? highestObj['id'] ?? '').toString() 
            : (bMap['highestBidderId']?.toString() ?? bMap['bidderId']?.toString() ?? '');
        final String hName = (highestObj is Map) 
            ? (highestObj['fullName'] ?? highestObj['username'] ?? highestObj['name'] ?? 'User').toString() 
            : (bMap['highestBidderName']?.toString() ?? bMap['bidderName']?.toString() ?? bMap['bidder']?.toString() ?? 'User');

        if (bidAmt > 0) {
          if (hId.isNotEmpty) lastBidderId.value = hId;
          if (hName.isNotEmpty) lastBidderName.value = hName.replaceAll('@', '');
          
          if (bidAmt > currentBidPrice.value || currentBidPrice.value == 0) {
            currentBidPrice.value = bidAmt;
            debugPrint("🔥 [RealtimeBid] Updated currentBidPrice to \$${currentBidPrice.value} by $hName");
          }

          // Check if current user was outbid
          final String myUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
          final bool isMe = (hId.isNotEmpty && hId == myUserId);

          if (isMe) {
            isMyBidHighest.value = true;
            isOutbid.value = false;
          } else if (myLastBidAmount.value > 0 && bidAmt > myLastBidAmount.value) {
            // Another user placed a higher bid!
            isMyBidHighest.value = false;
            isOutbid.value = true;
            outbidAmount.value = bidAmt;

            // Trigger Light Vibration (Haptic Feedback)
            try {
              HapticFeedback.heavyImpact();
              Future.delayed(const Duration(milliseconds: 150), () {
                HapticFeedback.mediumImpact();
              });
            } catch (e) {
              debugPrint("Haptic error: $e");
            }
          }

          final secondsLeft = _secondsLeft(bMap, serverNow: serverNow);
          final hasServerClock = secondsLeft != null && (serverNow ?? bMap['serverNow']) != null;
          if (secondsLeft != null && secondsLeft > 0) {
            if (hasServerClock) {
              _syncAuctionClock(secondsLeft);
            } else if (secondsLeft > bidTimer.value) {
              _setAuctionDeadline(secondsLeft);
            }
          }

          if (isSuddenDeath.value && bidTimer.value <= 5) {
            bidTimer.value = 0;
            _handleAuctionTimeout();
          } else if (!hasServerClock && isAutoExtend.value && bidTimer.value <= 10) {
            extendTimerLocal();
          }

          final String msg = "🔨 Placed bid: \$${bidAmt.toStringAsFixed(0)}";
          final String displayUser = hName.startsWith('@') ? hName : '@$hName';
          final String avatar = (highestObj is Map) ? (highestObj['avatar'] ?? '') : '';

          final existingIndex = chatMessages.indexWhere(
            (m) => m['isBid']?.toString() == 'true' && 
                   (m['msg'] == msg || (m['msg'] != null && m['msg'].toString().contains('\$${bidAmt.toStringAsFixed(0)}')))
          );

          if (existingIndex != -1) {
            chatMessages[existingIndex] = {
              "user": displayUser,
              "msg": msg,
              "isBid": "true",
              "userAvatar": avatar.isNotEmpty ? avatar : (chatMessages[existingIndex]['userAvatar'] ?? ''),
            };
          } else {
            chatMessages.add({
              "user": displayUser,
              "msg": msg,
              "isBid": "true",
              "userAvatar": avatar,
            });
          }
        }
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] new-bid parse error: $e");
    }
  }

  void _handleBidErrorEvent(dynamic data) {
    if (data is Map) {
      final msg = data['message']?.toString() ?? 'Bid operation failed.';
      showAppSnackbar("Bid Error", msg, snackPosition: SnackPosition.BOTTOM, backgroundColor: Colors.redAccent, colorText: Colors.white);
    }
  }

  void _handleAuctionWonEvent(dynamic data) {
    if (data is Map) {
      // The server only sends this to the real winner, after it created the
      // checkout (or charged a saved card).
      final wonId = data['auctionItemId']?.toString() ?? '';
      if (wonId.isNotEmpty && auctionItemId.value.isNotEmpty && wonId != auctionItemId.value) {
        // The next lot is already on screen, so don't mark that one as won.
        showAppSnackbar(
          "You won ${data['productTitle'] ?? 'the last item'}! 🏆",
          data['isAutoPaid'] == true
              ? "Your saved card was charged. The order is in Purchases."
              : "Open Purchases to pay for it.",
          backgroundColor: const Color(0xFF22C55E),
          colorText: Colors.white,
          duration: const Duration(seconds: 6),
          snackPosition: SnackPosition.TOP,
        );
        return;
      }
      _winConfirmTimer?.cancel();
      winConfirmed.value = true;
      winConfirmFailed.value = false;
      final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      if (me.isNotEmpty) lastBidderId.value = me;
      final rawUrl = data['checkoutUrl']?.toString() ?? '';
      if (rawUrl.isNotEmpty) {
        winningCheckoutUrl.value = rawUrl;
      }
      winningPaymentId.value = data['paymentId']?.toString() ?? '';
      winAutoPaidTotal.value = data['isAutoPaid'] == true
          ? (double.tryParse((data['totalAmount'] ?? data['winningBid'])?.toString() ?? '') ?? 0.0)
          : 0.0;
      final winningBid = double.tryParse(data['winningBid']?.toString() ?? '0') ?? currentBidPrice.value;
      if (winningBid > 0) currentBidPrice.value = winningBid;
      showWinnerOverlay.value = true;
    }
  }

  void _handleAuctionPaymentReceivedEvent(dynamic data) {
    if (data is Map && isHost.value) {
      final msg = data['message']?.toString() ?? 'Auction payment received!';
      totalSalesRevenue.value += currentBidPrice.value;
      totalItemsSold.value++;
      fetchStreamSales();
      showAppSnackbar(
        "Payment Confirmed! 💰",
        "$msg\nPlease check orders to ship the item.",
        backgroundColor: const Color(0xFF22C55E),
        colorText: Colors.white,
        duration: const Duration(seconds: 8),
        snackPosition: SnackPosition.TOP,
      );
    }
  }

  // ─── STREAM SALES (Update 4) ──────────────────────────────────────────
  Future<void> fetchStreamSales() async {
    final sId = streamId.value.isNotEmpty ? streamId.value : (activeStreamData['_id'] ?? activeStreamData['id'] ?? '').toString();
    if (sId.isEmpty) return;
    try {
      isLoadingSales.value = true;
      final res = await _apiClient.getData(ApiUrl.streamSales(sId));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final resBody = jsonDecode(res.body);
        final data = resBody['data'] ?? resBody;
        if (data is Map) {
          final orders = data['orders'];
          if (orders is List) {
            streamSalesList.assignAll(orders);
          }
          if (data['totalRevenue'] is num) {
            streamTotalRevenue.value = (data['totalRevenue'] as num).toDouble();
          }
          if (data['paidOrders'] is num) {
            streamPaidOrdersCount.value = (data['paidOrders'] as num).toInt();
          }
        }
      }
    } catch (e) {
      debugPrint("⚠️ [fetchStreamSales] error: $e");
    } finally {
      isLoadingSales.value = false;
    }
  }

  // ─── SPIN WHEEL (Update 3: Server Authoritative Spin) ─────────────────
  Future<Map<String, dynamic>?> spinWheelOnServer(List<String> items, {String? orderId, String? buyerId}) async {
    final sId = streamId.value.isNotEmpty ? streamId.value : (activeStreamData['_id'] ?? activeStreamData['id'] ?? '').toString();
    if (sId.isEmpty) return null;
    try {
      final payload = {
        "items": items,
        if (orderId != null && orderId.isNotEmpty) "orderId": orderId,
        if (buyerId != null && buyerId.isNotEmpty) "buyerId": buyerId,
      };
      final res = await _apiClient.postData(ApiUrl.streamSpinWheel(sId), payload);
      if (res.statusCode == 200 || res.statusCode == 201) {
        final resBody = jsonDecode(res.body);
        final data = resBody['data'] ?? resBody;
        if (data is Map) {
          final resMap = Map<String, dynamic>.from(data);
          spinWheelWinningPrize.value = resMap['winningItem']?.toString() ?? '';
          spinWheelWinningIndex.value = (resMap['winningIndex'] as num?)?.toInt() ?? -1;
          fetchStreamSales();
          return resMap;
        }
      } else {
        final err = jsonDecode(res.body)['message'] ?? 'Failed to spin wheel';
        showAppSnackbar("Spin Wheel Error", err.toString(), backgroundColor: Colors.redAccent, colorText: Colors.white);
      }
    } catch (e) {
      debugPrint("⚠️ [spinWheelOnServer] error: $e");
    }
    return null;
  }

  void _handleSpinWheelResultEvent(dynamic data) {
    if (data == null) return;
    try {
      final Map<String, dynamic> resMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);
      final prize = resMap['winningItem']?.toString() ?? '';
      final winnerId = resMap['buyerId']?.toString() ?? '';
      spinWheelWinningPrize.value = prize;
      final currentUid = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final items = (resMap['items'] is List)
          ? (resMap['items'] as List).map((e) => e.toString()).toList()
          : <String>[];
      final idx = (resMap['winningIndex'] as num?)?.toInt() ?? -1;
      // Viewers watch the wheel spin and land on the server result.
      if (!isHost.value && items.length >= 2 && idx >= 0 && idx < items.length) {
        viewerSpinItems.assignAll(items);
        spinWheelWinningIndex.value = idx;
        viewerSpinIsMe.value = winnerId.isNotEmpty && winnerId == currentUid;
        showViewerSpin.value = true;
      } else if (prize.isNotEmpty && !isHost.value) {
        final isMe = winnerId.isNotEmpty && winnerId == currentUid;
        showAppSnackbar(
          isMe ? "🎉 YOU WON A PRIZE!" : "🎁 Spin Wheel Winner!",
          isMe ? "You won $prize on the spin wheel!" : "Prize awarded: $prize",
          backgroundColor: const Color(0xFFA855F7),
          colorText: Colors.white,
          duration: const Duration(seconds: 6),
        );
      }
      fetchStreamSales();
    } catch (e) {
      debugPrint("❌ [_handleSpinWheelResultEvent] error: $e");
    }
  }

  void _handleSpinResultEvent(dynamic data) {
    if (data == null) return;
    try {
      final Map<String, dynamic> resMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);

      final winnerObj = resMap['winner'];
      final String winnerName = (winnerObj is Map)
          ? (winnerObj['name'] ?? winnerObj['fullName'] ?? 'Lucky Winner').toString()
          : (resMap['winnerName'] ?? 'Lucky Winner').toString();
      final String prize = resMap['prizeName']?.toString() ?? 'Giveaway Prize';
      final double degree = double.tryParse(resMap['degreeIndex']?.toString() ?? '0') ?? 0.0;

      giveawayWinnerName.value = winnerName;
      giveawayPrizeName.value = prize;
      giveawayDegreeIndex.value = degree;
      showGiveawayWinnerOverlay.value = true;

      // Also trigger SpinWheelController if active in memory
      if (Get.isRegistered<SpinWheelController>()) {
        Get.find<SpinWheelController>().spinToDegree(degree, prizeName: prize);
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] _handleSpinResultEvent error: $e");
    }
  }

  // ─── TIMED GIVEAWAY ───────────────────────────────────────────────────

  Map<String, dynamic>? _eventMap(dynamic data) {
    try {
      final raw = data is String ? jsonDecode(data) : data;
      return raw is Map ? Map<String, dynamic>.from(raw) : null;
    } catch (_) {
      return null;
    }
  }

  void _showGiveaway(Map<String, dynamic> g) {
    final sId = g['streamId']?.toString() ?? '';
    if (sId.isNotEmpty && sId != streamId.value) return;
    final left = _secondsLeft(g) ?? 0;
    if (left <= 0) return _clearGiveaway();

    giveawayEntries.value = int.tryParse(g['entries']?.toString() ?? '') ?? 0;
    giveawayEntered.value = g['entered'] == true;
    giveawaySecondsLeft.value = left;
    giveaway.assignAll(g);

    final deadline = DateTime.now().add(Duration(seconds: left));
    _giveawayTimer?.cancel();
    _giveawayTimer = Timer.periodic(const Duration(milliseconds: 500), (timer) {
      final ms = deadline.difference(DateTime.now()).inMilliseconds;
      giveawaySecondsLeft.value = ms > 0 ? (ms / 1000).ceil() : 0;
      // The server announces the result right after 00:00. If that message
      // is missed, don't leave a dead card on screen.
      if (ms < -15000) _clearGiveaway();
    });
  }

  void _clearGiveaway() {
    _giveawayTimer?.cancel();
    _giveawayTimer = null;
    giveaway.clear();
    giveawayEntries.value = 0;
    giveawaySecondsLeft.value = 0;
    giveawayEntered.value = false;
    giveawayBusy.value = false;
  }

  void _handleGiveawayStartedEvent(dynamic data) {
    final g = _eventMap(data);
    if (g == null || g['giveawayId'] == giveaway['giveawayId']) return;
    _showGiveaway(g);
  }

  void _handleGiveawayEntriesEvent(dynamic data) {
    final g = _eventMap(data);
    if (g == null || g['giveawayId'] != giveaway['giveawayId']) return;
    final entries = int.tryParse(g['entries']?.toString() ?? '') ?? 0;
    if (entries > giveawayEntries.value) giveawayEntries.value = entries;
  }

  void _handleGiveawayEndedEvent(dynamic data) {
    final g = _eventMap(data);
    if (g == null || g['giveawayId'] != giveaway['giveawayId']) return;
    _clearGiveaway();
    _showLiveToast(
      "Giveaway ended",
      g['reason'] == 'no_entries' ? "Nobody joined this one." : "The host cancelled this giveaway.",
    );
  }

  void _handleGiveawayWinnerEvent(dynamic data) {
    _clearGiveaway();
    _handleSpinResultEvent(data);
  }

  /// Sent only to the winner.
  void _handleGiveawayWonEvent(dynamic data) {
    final g = _eventMap(data);
    if (g == null) return;
    showAppSnackbar(
      "You won the giveaway! 🎁",
      g['needsAddress'] == true
          ? "Open Purchases and add your delivery address so the seller can ship it."
          : "It's free and ships to your saved address.",
      backgroundColor: const Color(0xFF22C55E),
      colorText: Colors.white,
      duration: const Duration(seconds: 8),
      snackPosition: SnackPosition.TOP,
    );
  }

  /// Shows a giveaway that was already open when this person came in.
  Future<void> fetchCurrentGiveaway() async {
    final sId = streamId.value;
    if (sId.isEmpty) return;
    try {
      final res = await _apiClient.getData("${ApiUrl.streamGiveaway(sId)}/current");
      if (res.statusCode != 200 || sId != streamId.value) return;
      final data = jsonDecode(res.body)['data'];
      if (data is Map) _showGiveaway(Map<String, dynamic>.from(data));
    } catch (e) {
      debugPrint("⚠️ [AgoraLiveController] fetchCurrentGiveaway error: $e");
    }
  }

  Future<Map<String, dynamic>?> _postGiveaway(String action, Map<String, dynamic> body, String failTitle) async {
    if (streamId.value.isEmpty || giveawayBusy.value) return null;
    giveawayBusy.value = true;
    try {
      final res = await _apiClient.postData("${ApiUrl.streamGiveaway(streamId.value)}/$action", body);
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body)['data'];
        return data is Map ? Map<String, dynamic>.from(data) : <String, dynamic>{};
      }
      _showLiveToast(failTitle, _serverMessage(res.body, "Please try again."), isError: true);
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] giveaway $action error: $e");
      _showLiveToast(failTitle, "Network problem — please try again.", isError: true);
    } finally {
      giveawayBusy.value = false;
    }
    return null;
  }

  /// Host: opens a giveaway for [seconds]. Viewers can join until it ends.
  Future<bool> startGiveaway({required String productId, required int seconds}) async {
    final g = await _postGiveaway('start', {"productId": productId, "durationSeconds": seconds}, "Giveaway not started");
    if (g == null) return false;
    if (g['giveawayId'] != giveaway['giveawayId']) _showGiveaway(g);
    return true;
  }

  Future<void> joinGiveaway() async {
    final id = giveaway['giveawayId']?.toString() ?? '';
    if (id.isEmpty || giveawayEntered.value) return;
    final g = await _postGiveaway('$id/join', {}, "Couldn't join");
    if (g == null || giveaway['giveawayId'] != id) return;
    giveawayEntered.value = true;
    final entries = int.tryParse(g['entries']?.toString() ?? '') ?? 0;
    if (entries > giveawayEntries.value) giveawayEntries.value = entries;
  }

  /// Host: picks the winner now. The result comes back on the socket.
  Future<void> drawGiveawayNow() async {
    final id = giveaway['giveawayId']?.toString() ?? '';
    if (id.isNotEmpty) await _postGiveaway('$id/draw', {}, "Couldn't draw a winner");
  }

  Future<void> cancelGiveaway() async {
    final id = giveaway['giveawayId']?.toString() ?? '';
    if (id.isEmpty) return;
    final g = await _postGiveaway('$id/cancel', {}, "Couldn't cancel");
    if (g != null) _clearGiveaway();
  }

  // ─── SHIPPING PRICE ON THE LOT ────────────────────────────────────────

  Future<void> _loadLotShipping(String productId) async {
    lotShipping.value = null;
    if (productId.isEmpty || isHost.value || SharePrefsHelper.isGuest) return;
    if (SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isEmpty) return;
    try {
      final res = await _apiClient.getData(ApiUrl.lotShipping(productId));
      if (res.statusCode != 200 || currentProductId.value != productId) return;
      final amount = jsonDecode(res.body)['data']?['amount'];
      if (amount is num) lotShipping.value = amount.toDouble();
    } catch (e) {
      debugPrint("⚠️ [AgoraLiveController] lot shipping error: $e");
    }
  }

  /// "+ $4.47 shipping", or "+ shipping" until the price is known.
  String get lotShippingLabel {
    if (currentProductIsGiveaway.value) return 'Free';
    final amount = lotShipping.value;
    return amount == null ? '+ shipping' : '+ \$${amount.toStringAsFixed(2)} shipping';
  }

  void _handleStreamInventoryAddedEvent(dynamic data) {
    if (data == null) return;
    try {
      final Map<String, dynamic> resMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);
      if (resMap['product'] != null) {
        final prod = Map<String, dynamic>.from(resMap['product'] as Map);
        // Keep the giveaway flag so the viewer's inventory shows the 🎁 badge
        prod['isGiveaway'] = resMap['isGiveaway'] == true || prod['isGiveaway'] == true;
        final pid = (prod['_id'] ?? prod['id'] ?? '').toString();
        if (pid.isNotEmpty && !streamInventoryItems.any((e) => (e['_id'] ?? e['id']).toString() == pid)) {
          streamInventoryItems.add(prod);
          if (!isHost.value) {
            _showLiveToast(
              prod['isGiveaway'] == true ? "New giveaway item 🎁" : "New item in this show 📦",
              (prod['title'] ?? 'A new item').toString(),
            );
          }
        }

        // If no product is currently pinned, auto-switch active live card to newly added item (Issue 12)
        if (currentProductId.value.isEmpty || resMap['pin'] == true) {
          currentProductId.value = pid;
          currentProductTitle.value = (prod['title'] ?? prod['name'] ?? '').toString();
          final imgs = prod['images'];
          if (imgs is List && imgs.isNotEmpty) {
            currentProductImage.value = imgs[0]?.toString() ?? '';
          } else if (prod['image'] != null) {
            currentProductImage.value = prod['image'].toString();
          }
          final cat = prod['category'];
          currentProductCategory.value = (cat is Map) ? (cat['name'] ?? cat['title'] ?? '').toString() : (cat?.toString() ?? '');
          currentProductIsGiveaway.value = prod['isGiveaway'] == true;
          final sBid = prod['startingBid'] ?? prod['buyNowPrice'] ?? prod['currentBid'] ?? 0;
          currentBidPrice.value = double.tryParse(sBid.toString()) ?? 0.0;
          auctionActive.value = true;
        }
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] _handleStreamInventoryAddedEvent error: $e");
    }
  }

  void _handleSpinPrizeAttachedEvent(dynamic data) {
    if (data == null) return;
    try {
      final Map<String, dynamic> resMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);
      final itemName = resMap['itemName']?.toString() ?? 'Prize';
      showAppSnackbar(
        "Wheel Prize Awarded! 🎁",
        "$itemName was awarded and attached to winner's order!",
        backgroundColor: const Color(0xFF10B981),
        colorText: Colors.white,
        snackPosition: SnackPosition.TOP,
      );
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] _handleSpinPrizeAttachedEvent error: $e");
    }
  }

  void broadcastJoin() {
    String usernameStr = "Viewer";
    String avatarUrl = "";
    try {
      final profileCtrl = Get.find<ProfileController>();
      usernameStr = profileCtrl.name.value;
      avatarUrl = profileCtrl.profileImageUrl.value;
    } catch (_) {}

    try {
      final socketService = Get.find<SocketService>();
      socketService.emitEvent('new message', {
        "chat": streamId.value,
        "chatId": streamId.value,
        "content": "$usernameStr joined this stream",
        "text": "$usernameStr joined this stream",
        "message": "$usernameStr joined this stream",
        "sender": {
          "_id": SharePrefsHelper.getString(SharePrefsHelper.userIdKey),
          "fullName": usernameStr,
          "name": usernameStr,
          "avatar": avatarUrl,
        },
        "senderId": SharePrefsHelper.getString(SharePrefsHelper.userIdKey),
        "userAvatar": avatarUrl,
        "isJoinEvent": true,
        "isLiveStream": true,
      });
    } catch (_) {}

    // Broadcast join via Data Stream (Agora fallback)
    if (engine != null && _dataStreamId != null) {
      try {
        final payload = jsonEncode({
          "type": "join",
          "username": usernameStr,
          "avatar": avatarUrl,
        });
        final bytes = utf8.encode(payload);
        engine!.sendStreamMessage(
          streamId: _dataStreamId!,
          data: Uint8List.fromList(bytes),
          length: bytes.length,
        );
        debugPrint("✅ Broadcasted join via Agora: $payload");
      } catch (_) {}
    }
  }

  void _cleanupSocket() {
    final leavingId = _joinedSocketStreamId.isNotEmpty ? _joinedSocketStreamId : streamId.value;
    _joinedSocketStreamId = '';
    _offlineTimer?.cancel();
    isRealtimeOffline.value = false;
    isVideoReconnecting.value = false;
    try {
      final socketService = Get.find<SocketService>();
      final currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      if (leavingId.isNotEmpty) {
        socketService.emitEvent('leave-stream', {
          "streamId": leavingId,
          "userId": currentUserId,
        });
        socketService.leaveChat(leavingId);
      }
      for (final e in const ['new_bid', 'place-bid', 'place_bid', 'bid-updated', 'bid_updated']) {
        socketService.off(e, _handleNewBidEvent);
      }
      socketService.off('viewer-count-update', _handleViewerCountUpdate);
      socketService.off('new-auction-item', _handleAuctionItemStartedEvent);
      socketService.off('new_auction_item', _handleAuctionItemStartedEvent);
      socketService.off('auction-item-started', _handleAuctionItemStartedEvent);
      socketService.off('auction_item_started', _handleAuctionItemStartedEvent);
      socketService.off('new-bid', _handleNewBidEvent);
      socketService.off('bid-error', _handleBidErrorEvent);
      socketService.off('auction-won', _handleAuctionWonEvent);
      socketService.off('auction-payment-received', _handleAuctionPaymentReceivedEvent);
      socketService.off('new-reaction', _handleNewReactionEvent);
      socketService.off('stream-like-state', _handleLikeStateEvent);
      socketService.off('stream-inventory-item-added', _handleStreamInventoryAddedEvent);
      socketService.off('live:inventory:updated', _handleStreamInventoryAddedEvent);
      socketService.off('spin-wheel:result', _handleSpinWheelResultEvent);
      socketService.off('spin-prize-attached', _handleSpinPrizeAttachedEvent);
      socketService.off('spin-result', _handleSpinResultEvent);
      socketService.off('spin_result', _handleSpinResultEvent);
      socketService.off('giveaway-winner', _handleGiveawayWinnerEvent);
      socketService.off('giveaway-started', _handleGiveawayStartedEvent);
      socketService.off('giveaway-entries', _handleGiveawayEntriesEvent);
      socketService.off('giveaway-ended', _handleGiveawayEndedEvent);
      socketService.off('giveaway-won', _handleGiveawayWonEvent);
      socketService.off('stream-tip', _handleStreamTipEvent);
      socketService.off('messageReceived', _handleSocketMessage);
      socketService.off('newMessage', _handleSocketMessage);
      socketService.off('new message', _handleSocketMessage);
      socketService.off('new-chat-message', _handleStreamChatEvent);
      socketService.off('chat-history', _handleChatHistoryEvent);
      socketService.off('chat-message-liked', _handleChatLikedEvent);
      socketService.off('stream-chat-error', _handleStreamChatError);
      socketService.off('message received', _handleSocketMessage);
      socketService.off('stream-ended', _handleStreamEndedEvent);
      socketService.off('stream_ended', _handleStreamEndedEvent);
      debugPrint("🔌 [AgoraLiveSocket] Left stream room: ${streamId.value}");
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] Cleanup error: $e");
    }
  }

  // ─── STREAM REACTION (Feature 3) ──────────────────────────────────────────
  void sendStreamReaction({String reactionType = 'heart'}) => sendLike();

  void _handleNewReactionEvent(dynamic data) {
    if (data == null) return;
    try {
      Map<String, dynamic> rMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);
      if (rMap.containsKey('data') && rMap['data'] is Map) {
        rMap = Map<String, dynamic>.from(rMap['data']);
      }

      final incomingCount = rMap['likesCount'] ?? rMap['likeCount'];
      if (incomingCount != null) {
        final parsed = int.tryParse(incomingCount.toString());
        if (parsed != null && parsed > likeCount.value) {
          likeCount.value = parsed;
        }
      }

      final reactionType = rMap['reactionType']?.toString() ?? 'heart';
      final myId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final fromMe = myId.isNotEmpty && rMap['fromUserId']?.toString() == myId;
      if (reactionType == 'heart') {
        if (!fromMe) {
          final n = (int.tryParse('${rMap['count'] ?? 1}') ?? 1).clamp(1, 5);
          for (var i = 0; i < n; i++) {
            Future.delayed(Duration(milliseconds: 120 * i), triggerFloatingHeart);
          }
        }
      } else {
        triggerFloatingEmoji(reactionType);
      }
      debugPrint("❤️ [AgoraLiveSocket] New reaction received: $reactionType, count: ${likeCount.value}");
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] new-reaction parse error: $e");
    }
  }

  void _handleStreamEndedEvent(dynamic data) {
    final removedSeller = data is Map && data['reason'] == 'seller_access_removed';
    final endedId = data is Map ? (data['streamId']?.toString() ?? '') : '';
    if (endedId.isNotEmpty && endedId != streamId.value) return;
    // The host's phone was away too long, or an admin ended the show. Stop
    // sending video to an empty room.
    final endedForHost = isHost.value && isLive.value && !isEnding.value;
    if (removedSeller && data['streamId']?.toString() != streamId.value) {
      return;
    }
    showAppSnackbar(
      "Stream Ended",
      removedSeller
          ? "This live stream has been closed by AREIS."
          : (endedForHost ? "Your show was ended. Start a new one to go live again." : "The host has ended this live stream."),
      snackPosition: SnackPosition.BOTTOM,
      backgroundColor: Colors.black87,
      colorText: Colors.white,
      duration: const Duration(seconds: 4),
    );
    if (!isHost.value || removedSeller || endedForHost) {
      final wasViewer = !isHost.value;
      if (wasViewer) viewerExitSignal.value++;
      // The viewer screen closes itself on the signal above.
      leaveStream(navigate: !wasViewer);
    }
  }

  void _handleSocketMessage(dynamic data) {
    if (data == null) return;
    try {
      Map<String, dynamic> msgMap;
      if (data is String) {
        msgMap = Map<String, dynamic>.from(jsonDecode(data));
      } else if (data is Map) {
        msgMap = Map<String, dynamic>.from(data);
      } else {
        return;
      }

      final content = msgMap['content'] ?? msgMap['text'] ?? msgMap['message'] ?? "";
      final senderObj = msgMap['sender'];

      String senderName = "";
      String senderAvatar = "";
      String senderId = "";

      if (senderObj is Map) {
        senderId = (senderObj['_id'] ?? senderObj['id'] ?? msgMap['senderId'] ?? '').toString();
        senderName = (senderObj['name'] ?? senderObj['fullName'] ?? senderObj['username'] ?? msgMap['senderName'] ?? msgMap['username'] ?? msgMap['user'] ?? 'User').toString();
        senderAvatar = (senderObj['avatar'] ?? senderObj['userAvatar'] ?? msgMap['userAvatar'] ?? msgMap['avatar'] ?? '').toString();
      } else if (senderObj is String && senderObj.isNotEmpty) {
        senderId = senderObj;
        senderName = (msgMap['senderName'] ?? msgMap['username'] ?? msgMap['user'] ?? msgMap['name'] ?? msgMap['fullName'] ?? 'User').toString();
        senderAvatar = (msgMap['userAvatar'] ?? msgMap['avatar'] ?? '').toString();
      } else {
        senderId = (msgMap['senderId'] ?? '').toString();
        senderName = (msgMap['senderName'] ?? msgMap['username'] ?? msgMap['user'] ?? msgMap['name'] ?? msgMap['fullName'] ?? 'User').toString();
        senderAvatar = (msgMap['userAvatar'] ?? msgMap['avatar'] ?? '').toString();
      }

      if (senderName.isEmpty || senderName == "User" || senderName == "user") {
        final fallbackName = msgMap['senderName'] ?? msgMap['username'] ?? msgMap['user'] ?? msgMap['name'] ?? msgMap['fullName'];
        if (fallbackName != null && fallbackName.toString().isNotEmpty) {
          senderName = fallbackName.toString();
        }
      }

      // Filter: only process messages for our active stream room
      final String incomingChat = (msgMap['chat'] is Map)
          ? (msgMap['chat']['_id'] ?? msgMap['chat']['id'] ?? '').toString()
          : (msgMap['chat'] ?? msgMap['chatId'] ?? msgMap['streamId'] ?? '').toString();
      if (incomingChat.isNotEmpty && streamId.value.isNotEmpty && incomingChat != streamId.value && !streamId.value.contains(incomingChat) && !incomingChat.contains(streamId.value)) return;

      // Skip empty messages
      if (content.toString().trim().isEmpty) return;

      // Skip own message echo (already added locally)
      final String currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      if (senderId.isNotEmpty && senderId == currentUserId) return;

      // Handle Extend Timer event
      if (msgMap['isExtendTimer'] == true) {
        extendTimerLocal();
      }

      // Handle New Auction starting event
      if (msgMap['isNewAuction'] == true) {
        auctionItemId.value = msgMap['auctionItemId']?.toString() ?? '';
        final pId = msgMap['productId']?.toString() ?? '';
        currentProductId.value = pId;
        currentProductTitle.value = msgMap['productTitle']?.toString() ?? 'Product';
        currentProductImage.value = msgMap['productImage']?.toString() ?? '';
        currentBidPrice.value = double.tryParse(msgMap['startingBid']?.toString() ?? '0') ?? 0.0;
        lastBidderId.value = "";
        lastBidderName.value = "";
        showWinnerOverlay.value = false;
        auctionActive.value = true;
        isSuddenDeath.value = msgMap['suddenDeath'] == true;
        isAutoExtend.value = msgMap['autoExtend'] != false;
        
        if (pId.isNotEmpty) {
          fetchProductReservePrice(pId);
        }
        
        final duration = int.tryParse(msgMap['timerDuration']?.toString() ?? '60') ?? 60;
        startCountdown(duration);
        
        _addSystemMessageOnce("📢 Starting a new auction for ${currentProductTitle.value}!");
        return;
      }

      // Handle Like event
      final isLike = msgMap['isLike'] == true || content.toString().contains('❤️');
      if (isLike) {
        triggerFloatingHeart(); // Spawn floating heart
        debugPrint("❤️ Dynamic Like heart trigger received via socket");
        return;
      }

      // Handle Hype Reaction event
      final isHype = msgMap['isHypeReaction'] == true || msgMap['type'] == 'hype_reaction';
      if (isHype) {
        final emojiStr = msgMap['reactionEmoji']?.toString() ?? msgMap['content']?.toString() ?? '🔥';
        triggerFloatingEmoji(emojiStr);
        return;
      }

      final isCustomOffer = msgMap['isCustomOffer'] == true || content.toString().contains('🤝 Sent Custom Offer');
      final offerAmount = double.tryParse(msgMap['offerAmount']?.toString() ?? '0') ?? 0.0;
      if (isCustomOffer) {
        chatMessages.add({
          "user": senderName.toString().startsWith('@') ? senderName.toString() : '@$senderName',
          "msg": offerAmount > 0 ? "🤝 Sent Custom Offer: \$${offerAmount.toStringAsFixed(0)}" : content.toString(),
          "role": msgMap['role']?.toString() ?? 'viewer',
          "isCustomOffer": "true",
          "offerAmount": offerAmount.toStringAsFixed(0),
          "userAvatar": senderAvatar.toString(),
        });
        return;
      }

      final isJoin = msgMap['isJoinEvent'] == true || content.toString().contains('joined this stream');
      final isBid = msgMap['isBid'] == true || content.toString().contains('🔨 Placed bid:');
      final bidAmount = double.tryParse(msgMap['bidAmount']?.toString() ?? '0') ?? 0.0;
      final role = msgMap['role'] ?? (isJoin ? 'system' : 'viewer');

      if (isBid && bidAmount > 0) {
        lastBidderId.value = senderId;
        lastBidderName.value = senderName.replaceAll('@', '');
        if (bidAmount > currentBidPrice.value) {
          currentBidPrice.value = bidAmount;
        }
      }

      chatMessages.add({
        "user": senderName.toString().startsWith('@') ? senderName.toString() : '@$senderName',
        "msg": isJoin ? "joined this stream" : content.toString(),
        "role": role.toString(),
        "isBid": isBid ? "true" : "false",
        "userAvatar": senderAvatar.toString(),
        "isJoin": isJoin ? "true" : "false",
      });
      debugPrint("📩 [AgoraLiveSocket] Received: $content from $senderName");
    } catch (e) {
      debugPrint("❌ [AgoraLiveSocket] Parse error: $e");
    }
  }

  /// Seconds until the lot in [item] closes, or null when it has no end time.
  /// Uses the server's own clock when it sends one, because phone clocks can
  /// be off by several seconds.
  int? _secondsLeft(Map item, {dynamic serverNow}) {
    final endsAt = _parseTime(item['endsAt']);
    if (endsAt == null) return null;
    final now = _parseTime(serverNow ?? item['serverNow']) ?? DateTime.now();
    return (endsAt.difference(now).inMilliseconds / 1000).ceil();
  }

  DateTime? _parseTime(dynamic value) {
    if (value == null) return null;
    if (value is num) return DateTime.fromMillisecondsSinceEpoch(value.toInt());
    return DateTime.tryParse(value.toString());
  }

  void _setAuctionDeadline(int seconds) {
    _auctionDeadline = DateTime.now().add(Duration(seconds: seconds));
    bidTimer.value = seconds;
  }

  /// Moves the running countdown to the time the server gave with a bid.
  void _syncAuctionClock(int seconds) {
    _lastServerClockSync = DateTime.now();
    if (!auctionActive.value) return;
    if (!hasAuctionClock.value) {
      startCountdown(seconds);
      return;
    }
    final extended = seconds > bidTimer.value + 2;
    _setAuctionDeadline(seconds);
    if (extended) _showTimerExtended();
  }

  void _showTimerExtended() {
    timerExtendedNotification.value = true;
    Future.delayed(const Duration(seconds: 2), () {
      timerExtendedNotification.value = false;
    });
  }

  void startCountdown(int duration) {
    _countdownTimer?.cancel();
    _setAuctionDeadline(duration);
    hasAuctionClock.value = true;
    showWinnerOverlay.value = false;
    isCalculatingResult.value = false;
    isUnsold.value = false;
    
    // Measured against the deadline, so the time is still right after the app
    // was in the background.
    _countdownTimer = Timer.periodic(const Duration(milliseconds: 250), (timer) {
      final deadline = _auctionDeadline;
      if (!auctionActive.value || deadline == null) {
        timer.cancel();
        hasAuctionClock.value = false;
        return;
      }
      final left = (deadline.difference(DateTime.now()).inMilliseconds / 1000).ceil();
      bidTimer.value = left > 0 ? left : 0;
      // One second of grace at 00:00, so a bid sent in the last moment can
      // still arrive and extend the lot.
      if (left <= -1) {
        timer.cancel();
        _handleAuctionTimeout();
      }
    });
  }

  void extendTimerLocal() {
    if (!hasAuctionClock.value) return;
    // The server has just sent the real end time: don't add to it.
    final synced = _lastServerClockSync;
    if (synced != null && DateTime.now().difference(synced).inSeconds < 3) return;
    _setAuctionDeadline((bidTimer.value + 10).clamp(0, 20).toInt());
    _showTimerExtended();
    chatMessages.add({
      "user": "System",
      "msg": "🔥 Bid received in last 10s! Extended by 10s.",
      "role": "system",
      "isJoin": "false",
      "userAvatar": "",
    });
  }

  Future<void> _handleAuctionTimeout() async {
    isCalculatingResult.value = true;
    auctionActive.value = false; // Disable bidding
    hasAuctionClock.value = false;
    
    await Future.delayed(const Duration(milliseconds: 2500));
    
    isCalculatingResult.value = false;
    
    final finalPrice = currentBidPrice.value;
    final hasBidder = lastBidderId.value.isNotEmpty;
    
    if (hasBidder && reservePrice.value > 0 && finalPrice < reservePrice.value) {
      isUnsold.value = true;
    } else {
      isUnsold.value = false;
    }
    
    // The local timer can only say who bid last. Whether that person really
    // won (and can pay) is the server's call, confirmed by "auction-won".
    final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (!isHost.value && hasBidder && lastBidderId.value == me && !winConfirmed.value) {
      winConfirmFailed.value = false;
      _winConfirmTimer?.cancel();
      // The server closes an auction itself up to ~15s after the timer (if
      // the host's app didn't), then makes the checkout: give it time.
      _winConfirmTimer = Timer(const Duration(seconds: 45), () {
        if (!winConfirmed.value) winConfirmFailed.value = true;
      });
    }
    showWinnerOverlay.value = true;
    debugPrint("🏆 Auction Ended. Winner: ${lastBidderName.value} ($currentBidPrice) | Unsold: ${isUnsold.value} (Reserve: ${reservePrice.value})");

    if (isHost.value && auctionItemId.value.isNotEmpty) {
      try {
        final res = await _apiClient.postData("/auctions/item/${auctionItemId.value}/complete", {});
        if (res.statusCode == 200 || res.statusCode == 201) {
          final b = jsonDecode(res.body);
          final url = b['data']?['checkoutUrl'] ?? b['checkoutUrl'] ?? '';
          if (url.toString().isNotEmpty) {
            winningCheckoutUrl.value = url.toString();
          }
          debugPrint("✅ Auction item completed automatically via timeout. Checkout URL: ${winningCheckoutUrl.value}");
        } else if (!isUnsold.value && lastBidderName.value.isNotEmpty) {
          // A sale that the server refused to check out (e.g. the host's
          // Stripe account can't take payments yet) must not fail silently:
          // the winner would never get a checkout link.
          String msg = "The winner's checkout could not be created.";
          try {
            final b = jsonDecode(res.body);
            msg = (b['message'] ?? msg).toString();
          } catch (_) {}
          showAppSnackbar(
            "Checkout not created",
            msg,
            backgroundColor: const Color(0xFF2A0A10),
            colorText: Colors.white,
            duration: const Duration(seconds: 6),
          );
        }
      } catch (e) {
        debugPrint("❌ Error completing auction item on timeout: $e");
      }
    }
  }

  // ─────────────────────────────────────────────
  //  START STREAM (Host)
  // ─────────────────────────────────────────────
  Future<bool> startStream({
    required String title,
    required String description,
    required String productId,
    required double startingBid,
    double bidIncrement = 1.0,
    required int timerDuration,
    String productTitle = "",
    String productImage = "",
    String coverImage = "",
    List<String>? inventoryIds,
  }) async {
    isLoading.value = true;
    isEnding.value = false;
    try {
      String sellerIdVal = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      if (sellerIdVal.isEmpty && Get.isRegistered<ProfileController>()) {
        sellerIdVal = Get.find<ProfileController>().userId.value;
      }
      final channel = "stream_${sellerIdVal.isNotEmpty ? sellerIdVal : 'user'}_${DateTime.now().millisecondsSinceEpoch}";

      currentProductTitle.value = productTitle;
      currentProductImage.value = productImage;
      sellerId.value = sellerIdVal;
      if (productId.isNotEmpty) {
        await fetchProductReservePrice(productId);
      }
      this.bidIncrement.value = bidIncrement;

      // Init analytics
      streamStartTime.value = DateTime.now();
      totalBidsCount.value = 0;
      totalSalesRevenue.value = 0.0;
      totalItemsSold.value = 0;

      // Use the selected cover or inventory image when available.
      String resolvedCover = coverImage.trim();
      if (resolvedCover.isEmpty) {
        resolvedCover = productImage.trim();
      }

      // 1) Create stream on backend per Postman schema
      final streamPayload = {
        "title": title,
        "description": description.isNotEmpty ? description : "Live Auction Stream",
        if (sellerIdVal.isNotEmpty) "sellerId": sellerIdVal,
        "agoraChannelName": channel,
        "coverImage": resolvedCover,
        if (inventoryIds != null && inventoryIds.isNotEmpty) "inventoryIds": inventoryIds,
      };

      debugPrint("🚀 [AgoraLiveController] Calling startStream with payload: $streamPayload");
      var streamRes = await _apiClient.postData(ApiUrl.startStream, streamPayload);

      // Fallback: If initial call failed, retry with minimal schema per final_streaming_plan.txt (preserving coverImage)
      if (streamRes.statusCode != 200 && streamRes.statusCode != 201) {
        debugPrint("🔄 [AgoraLiveController] Retrying startStream with minimal schema: {title: $title, agoraChannelName: $channel, coverImage: $resolvedCover}");
        final minimalPayload = {
          "title": title,
          "agoraChannelName": channel,
          "coverImage": resolvedCover,
        };
        final retryRes = await _apiClient.postData(ApiUrl.startStream, minimalPayload);
        if (retryRes.statusCode == 200 || retryRes.statusCode == 201) {
          streamRes = retryRes;
        }
      }

      // A 403 means AREIS approval or Stripe verification is missing; the
      // message below says which. Switching role can't fix that.

      if (streamRes.statusCode != 200 && streamRes.statusCode != 201) {
        String errMsg = "Failed to create stream (${streamRes.statusCode})";
        try {
          final errBody = jsonDecode(streamRes.body);
          errMsg = errBody['message'] ?? errMsg;
        } catch (_) {}

        debugPrint("❌ [AgoraLiveController] startStream error (${streamRes.statusCode}): ${streamRes.body}");

        if (streamRes.statusCode == 403 || errMsg.toLowerCase().contains("permission") || errMsg.toLowerCase().contains("seller")) {
          // The backend says exactly what is missing (AREIS review pending,
          // Stripe still needs a bank account, ...). Switching role cannot fix
          // any of that, so send the seller to their onboarding status.
          showAppSnackbar(
            "Seller Activation Required 🔒",
            errMsg,
            backgroundColor: const Color(0xFF2A0A10),
            colorText: Colors.white,
            snackPosition: SnackPosition.TOP,
            duration: const Duration(seconds: 6),
            mainButton: TextButton(
              onPressed: () => Get.toNamed(AppRoute.sellerOnboardingStatus),
              child: const Text("VIEW STATUS", style: TextStyle(color: Color(0xFF8B9BFF), fontWeight: FontWeight.bold)),
            ),
          );
        } else {
          showAppSnackbar("Error", errMsg,
              backgroundColor: Colors.red.withValues(alpha: 0.85),
              colorText: Colors.white,
              snackPosition: SnackPosition.BOTTOM);
        }
        return false;
      }

      final streamBody = jsonDecode(streamRes.body);
      debugPrint('📦 [AgoraLiveController] startStream response: ' + streamRes.body);
      final sid = streamBody['data']?['_id'] ?? 
                  streamBody['data']?['id'] ?? 
                  streamBody['result']?['_id'] ?? 
                  streamBody['result']?['id'] ?? 
                  streamBody['stream']?['_id'] ?? 
                  streamBody['stream']?['id'] ?? 
                  streamBody['_id'] ?? 
                  streamBody['id'] ?? 
                  '';
      debugPrint('🔑 [AgoraLiveController] Parsed streamId: ' + sid);
      _resetPerStreamState();
      streamId.value = sid;
      channelName.value = channel;
      streamTitle.value = title;
      streamDescription.value = description;

      // Step 3 of streaming architecture: Activate stream status to 'live' on backend
      if (sid.isNotEmpty) {
        try {
          final patchRes = await _apiClient.patchData("${ApiUrl.startStream}/$sid/status", {
            "status": "live",
          });
          debugPrint("📡 [AgoraLiveController] Stream status patched to 'live': ${patchRes.statusCode} | ${patchRes.body}");
        } catch (e) {
          debugPrint("⚠️ [AgoraLiveController] Status patch error: $e");
        }
      }

      // Initialize Socket for Host
      _setupSocket();

      // 2) Add auction item to the stream
      if (productId.isNotEmpty && sid.isNotEmpty) {
        final itemRes = await _apiClient.postData(ApiUrl.addAuctionItem, {
          "streamId": sid,
          "productId": productId,
          "startingBid": startingBid,
          "bidIncrement": bidIncrement,
          "timerDuration": timerDuration,
        });
        if (itemRes.statusCode == 200 || itemRes.statusCode == 201) {
          final itemBody = jsonDecode(itemRes.body);
          final rawId = itemBody['data']?['_id'] ?? itemBody['data']?['id'] ?? itemBody['_id'] ?? itemBody['id'];
          auctionItemId.value = (rawId is Map) ? (rawId[r'$oid'] ?? rawId['_id'] ?? '').toString() : rawId?.toString() ?? '';
          currentBidPrice.value = startingBid;
          lastBidderId.value = "";
          lastBidderName.value = "";
          showWinnerOverlay.value = false;
          auctionActive.value = true;
          startCountdown(timerDuration);
        }
      }
      isHost.value = true;
      final agoraOk = await _initAgora(isHost: true, channel: channel);
      debugPrint(agoraOk ? "✅ Agora ready" : "⚠️ Agora failed — stream will run in backend-only mode");
      isLive.value = true;
      return true;
    } catch (e) {
      showAppSnackbar("Error", "Stream error: $e", snackPosition: SnackPosition.BOTTOM);
      return false;
    } finally {
      isLoading.value = false;
    }
  }

  // ─────────────────────────────────────────────
  //  JOIN AS VIEWER
  // ─────────────────────────────────────────────
  Future<void> joinAsViewer(Map<String, dynamic> streamData) async {
    isLoading.value = true;
    try {
      final currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final initialSeller = streamData['sellerId'] ?? streamData['seller'] ?? streamData['hostId'] ?? streamData['user'] ?? streamData['host'];
      String hostSellerId = '';
      if (initialSeller is Map) {
        hostSellerId = (initialSeller['_id'] ?? initialSeller['id'] ?? '').toString();
      } else if (initialSeller != null) {
        hostSellerId = initialSeller.toString();
      }

      // Check if current logged-in user is the HOST/Seller of this stream
      if (hostSellerId.isNotEmpty && currentUserId.isNotEmpty && hostSellerId == currentUserId) {
        debugPrint("👑 [joinAsViewer] Detected current user is the HOST! Switching to Host mode.");
        isHost.value = true;
        if (isLive.value) {
          resumeStream();
          return;
        }
        activeStreamData = streamData;
        final sid = (streamData['_id'] ?? streamData['id'] ?? streamData['streamId'] ?? '').toString();
        final channel = (streamData['agoraChannelName'] ?? streamData['channelName'] ?? streamData['channel'] ?? '').toString();
        streamId.value = sid;
        channelName.value = channel;
        streamTitle.value = streamData['title']?.toString() ?? "My Live Stream";
        sellerId.value = hostSellerId;
        loadFollowStatus();
        _setupSocket();
        if (channel.isNotEmpty) {
          await _initAgora(isHost: true, channel: channel);
        }
        isLive.value = true;
        Get.offNamed(AppRoute.hostLive);
        return;
      }

      activeStreamData = streamData;
      final sid = (streamData['_id'] ?? streamData['id'] ?? streamData['streamId'] ?? '').toString();
      isHost.value = false;
      if (streamId.value != sid) _resetPerStreamState();
      streamId.value = sid;
      streamTitle.value = streamData['title']?.toString() ?? "Live Stream";
      // Late joiners must see items the host already added
      fetchStreamInventory();

      // Start the video straight away; the rest of the room loads meanwhile.
      final knownChannel = streamData['agoraChannelName']?.toString() ?? '';
      final Future<bool>? earlyVideo =
          knownChannel.isNotEmpty ? _initAgora(isHost: false, channel: knownChannel) : null;
      if (knownChannel.isNotEmpty) channelName.value = knownChannel;

      // Fetch fresh stream to get fully-populated auctionItems
      Map<String, dynamic> activeStream = streamData;
      try {
        final lRes = await _apiClient.getData("${ApiUrl.liveStreams}?status=live");
        if (lRes.statusCode == 200) {
          final b = jsonDecode(lRes.body);
          final list = b['data'] ?? b['streams'] ?? b['result'] ?? [];
          if (list is List) {
            final found = list.firstWhere((e) => e['_id']?.toString() == sid, orElse: () => null);
            if (found != null) activeStream = Map<String, dynamic>.from(found);
          }
        }
      } catch (e) {
        debugPrint("Stream fetch error: $e");
      }

      final channel = activeStream['agoraChannelName']?.toString() ?? streamData['agoraChannelName']?.toString() ?? "";
      channelName.value = channel;

      final seller = activeStream['sellerId'];
      sellerId.value = seller is Map ? (seller['_id'] ?? seller['id'] ?? '').toString() : (seller?.toString() ?? '');
      loadFollowStatus();
      final vData = activeStream['viewersCount'] ?? activeStream['viewerCount'] ?? activeStream['viewers'];
      if (vData is List) {
        viewersCount.value = vData.length.toString();
      } else if (vData != null && vData.toString().isNotEmpty) {
        viewersCount.value = vData.toString();
      } else {
        viewersCount.value = "1";
      }

      final incomingLikes = activeStream['likes'];
      if (incomingLikes is List) {
        likeCount.value = incomingLikes.length;
      } else if (incomingLikes is num) {
        likeCount.value = incomingLikes.toInt();
      } else {
        final lc = activeStream['likeCount'] ?? activeStream['likesCount'];
        likeCount.value = (lc is num) ? lc.toInt() : (int.tryParse(lc?.toString() ?? '0') ?? 0);
      }

      _setupSocket();

      // Extract & set product details for viewers
      _extractAndSetProductInfo(activeStream, streamData);
      if (auctionItemId.value.isEmpty) {
        await fetchActiveAuctionItemForStream(sid);
      }

      await (earlyVideo ?? _initAgora(isHost: false, channel: channel));
      isLive.value = true;
      broadcastJoin();
    } catch (e, st) {
      debugPrint("❌ [joinAsViewer] failed: $e\n$st");
      showAppSnackbar("Error", "Failed to join stream: $e", snackPosition: SnackPosition.BOTTOM);
    } finally {
      isLoading.value = false;
    }
  }

  void _extractAndSetProductInfo(Map<String, dynamic> activeStream, Map<String, dynamic> fallbackStreamData) {
    try {
      // Direct auctionItemId check
      final directId = activeStream['auctionItemId'] ?? fallbackStreamData['auctionItemId'] ??
                       activeStream['activeAuctionItem'] ?? fallbackStreamData['activeAuctionItem'] ??
                       activeStream['auctionItem'] ?? fallbackStreamData['auctionItem'];
      if (directId != null && directId.toString().isNotEmpty) {
        if (directId is Map) {
          final rawId = directId['_id'] ?? directId['id'];
          if (rawId != null) auctionItemId.value = rawId.toString();
        } else {
          auctionItemId.value = directId.toString();
        }
      }

      final items = activeStream['auctionItems'] ?? fallbackStreamData['auctionItems'];
      if (items is List && items.isNotEmpty) {
        final rawItem = items[0];
        if (rawItem is Map) {
          final item = Map<String, dynamic>.from(rawItem);
          final rawId = item['_id'] ?? item['id'] ?? item['auctionItemId'];
          final parsedId = (rawId is Map) ? (rawId[r'$oid'] ?? rawId['_id'] ?? '').toString() : rawId?.toString() ?? '';
          if (parsedId.isNotEmpty) auctionItemId.value = parsedId;

          final prod = item['productId'] ?? item['product'];
          if (prod is Map) {
            currentProductId.value = prod['_id']?.toString() ?? prod['id']?.toString() ?? "";
            currentProductTitle.value = prod['title']?.toString() ?? prod['name']?.toString() ?? "Product";
            final images = prod['images'];
            if (images is List && images.isNotEmpty) {
              currentProductImage.value = images[0]?.toString() ?? "";
            } else if (prod['image'] != null) {
              currentProductImage.value = prod['image'].toString();
            }
            if (prod['category'] != null) {
              final cat = prod['category'];
              currentProductCategory.value = (cat is Map) ? (cat['name'] ?? cat['title'] ?? '').toString() : _readableCategory(cat.toString());
            }
          } else if (prod != null) {
            currentProductId.value = prod.toString();
          }

          final sBid = double.tryParse(item['currentBid']?.toString() ?? item['startingBid']?.toString() ?? "0") ?? 0.0;
          if (sBid > 0 || currentBidPrice.value == 0) {
            currentBidPrice.value = sBid;
          }
          bidIncrement.value = double.tryParse(item['bidIncrement']?.toString() ?? "1") ?? 1.0;
          lastBidderId.value = item['highestBidder']?.toString() ?? "";
          auctionActive.value = true;
          // Joining part-way through: show the time that is left, not the
          // lot's full length.
          final secondsLeft = _secondsLeft(item);
          final duration = secondsLeft ?? int.tryParse(item['timerDuration']?.toString() ?? "60") ?? 60;
          if (duration > 0) startCountdown(duration);
          debugPrint("Auction Item parsed: ID=${auctionItemId.value} title=${currentProductTitle.value} price=${currentBidPrice.value}");
          return;
        } else if (rawItem != null) {
          auctionItemId.value = rawItem.toString();
          auctionActive.value = true;
        }
      }

      // Direct product object in stream
      final prodObj = activeStream['productId'] ?? activeStream['product'] ?? fallbackStreamData['productId'] ?? fallbackStreamData['product'];
      if (prodObj is Map) {
        final pMap = Map<String, dynamic>.from(prodObj);
        currentProductId.value = pMap['_id']?.toString() ?? pMap['id']?.toString() ?? "";
        currentProductTitle.value = pMap['title']?.toString() ?? pMap['name']?.toString() ?? "Product";
        final images = pMap['images'];
        if (images is List && images.isNotEmpty) {
          currentProductImage.value = images[0]?.toString() ?? "";
        } else if (pMap['image'] != null) {
          currentProductImage.value = pMap['image'].toString();
        }
        if (pMap['category'] != null) {
          final cat = pMap['category'];
          currentProductCategory.value = (cat is Map) ? (cat['name'] ?? cat['title'] ?? '').toString() : _readableCategory(cat.toString());
        }
        auctionActive.value = true;
      }

      // Check product titles & images directly (never fall back to stream show title/cover)
      if (currentProductTitle.value.isEmpty) {
        final titleStr = activeStream['productTitle'] ?? fallbackStreamData['productTitle'];
        if (titleStr != null && titleStr.toString().isNotEmpty) {
          currentProductTitle.value = titleStr.toString();
          auctionActive.value = true;
        }
      }

      if (currentProductImage.value.isEmpty && currentProductTitle.value.isNotEmpty) {
        final imgStr = activeStream['productImage'] ?? fallbackStreamData['productImage'];
        if (imgStr != null && imgStr.toString().isNotEmpty) {
          currentProductImage.value = imgStr.toString();
        }
      }

      final sBid = activeStream['startingBid'] ?? activeStream['currentBid'] ?? fallbackStreamData['startingBid'] ?? fallbackStreamData['currentBid'];
      if (sBid != null) {
        final parsed = double.tryParse(sBid.toString()) ?? 0.0;
        if (parsed > 0 && currentBidPrice.value == 0) {
          currentBidPrice.value = parsed;
        }
      }

      if (currentProductTitle.value.isNotEmpty) {
        auctionActive.value = true;
      }
    } catch (e) {
      debugPrint("Error extracting product info: $e");
    }
  }

  Future<bool> fetchActiveAuctionItemForStream([String? targetStreamId]) async {
    final sId = (targetStreamId != null && targetStreamId.isNotEmpty) ? targetStreamId : streamId.value;
    if (sId.isEmpty) return false;
    try {
      final res = await _apiClient.getData("/auctions/stream/$sId/items");
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final list = body['data'] ?? body['items'] ?? body['result'] ?? body;
        if (list is List && list.isNotEmpty) {
          final activeItem = list.firstWhere(
            (e) => (e is Map) && (e['status'] == 'active' || e['status'] == 'live'),
            orElse: () => null,
          );
          if (sId != streamId.value && streamId.value.isNotEmpty) return false;
          if (activeItem == null) {
            // Every lot is closed: don't offer bids on the last one.
            auctionActive.value = false;
            hasAuctionClock.value = false;
            return false;
          }
          if (activeItem is Map) {
            final itemMap = Map<String, dynamic>.from(activeItem);
            final rawId = itemMap['_id'] ?? itemMap['id'] ?? itemMap['auctionItemId'];
            if (rawId != null) {
              auctionItemId.value = (rawId is Map) ? (rawId[r'$oid'] ?? rawId['_id'] ?? '').toString() : rawId.toString();
            }

            final cBid = double.tryParse(itemMap['currentBid']?.toString() ?? itemMap['startingBid']?.toString() ?? '0') ?? 0.0;
            if (cBid > 0 || currentBidPrice.value == 0) {
              currentBidPrice.value = cBid;
            }

            final inc = double.tryParse(itemMap['bidIncrement']?.toString() ?? '1') ?? 1.0;
            bidIncrement.value = inc;

            final leader = itemMap['highestBidderId'];
            final leaderId = (leader is Map ? leader['_id'] : leader)?.toString() ?? '';
            if (leaderId != lastBidderId.value) {
              lastBidderId.value = leaderId;
              lastBidderName.value = (leader is Map ? (leader['fullName'] ?? leader['name']) : null)?.toString() ?? '';
              final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
              isMyBidHighest.value = leaderId.isNotEmpty && leaderId == me;
              if (myLastBidAmount.value > 0 && !isMyBidHighest.value) {
                isOutbid.value = true;
                outbidAmount.value = cBid;
              }
            }

            final prod = itemMap['productId'] ?? itemMap['product'];
            if (prod is Map) {
              currentProductId.value = (prod['_id'] ?? prod['id'] ?? '').toString();
              currentProductTitle.value = (prod['title'] ?? prod['name'] ?? 'Product').toString();
              final imgs = prod['images'];
              if (imgs is List && imgs.isNotEmpty) {
                currentProductImage.value = imgs[0].toString();
              } else if (prod['image'] != null) {
                currentProductImage.value = prod['image'].toString();
              }
            }

            final secondsLeft = _secondsLeft(itemMap, serverNow: body is Map ? body['serverNow'] : null);
            auctionActive.value = true;
            if (secondsLeft != null && secondsLeft > 0) startCountdown(secondsLeft);

            isSuddenDeath.value = itemMap['suddenDeath'] == true;
            isAutoExtend.value = itemMap['autoExtend'] != false;
            debugPrint("✅ [AgoraLive] Fetched active auction item via /auctions/stream/$sId/items: ${auctionItemId.value}");
            return true;
          }
        }
      }
    } catch (e) {
      debugPrint("❌ [AgoraLive] fetchActiveAuctionItemForStream error: $e");
    }
    return false;
  }

  // FAST 1-TAP $1 BID (Fixed $1 increment without custom typing)
  Future<void> placeFastBid() async {
    final nextAmount = currentBidPrice.value > 0
        ? (currentBidPrice.value + 1.0)
        : 1.0;
    await placeBid(nextAmount);
  }

  // PLACE BID
  Future<void> placeBid(double amount, {bool isQuickBid = false}) async {
    if (isPlacingBid.value) return;
    isPlacingBid.value = true;
    try {
      // Fallback: If auctionItemId not yet loaded, fetch from /auctions/stream/:streamId/items
      if (auctionItemId.value.isEmpty && streamId.value.isNotEmpty) {
        await fetchActiveAuctionItemForStream();
      }

      if (auctionItemId.value.isEmpty) {
        showAppSnackbar(
          "Bid Failed",
          "No active auction item. Please wait for the host to start the auction.",
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: Colors.redAccent.withValues(alpha: 0.85),
          colorText: Colors.white,
        );
        return;
      }

      // If quick bid (e.g. swipe to bid) and someone sniped just ahead, auto-bump to current highest + increment
      if (isQuickBid && amount <= currentBidPrice.value) {
        amount = currentBidPrice.value > 0 ? (currentBidPrice.value + bidIncrement.value) : bidIncrement.value;
      }

      // Same rule as the server: the first bid can match the starting price;
      // after that any amount at least one increment higher is fine.
      final step = bidIncrement.value > 0 ? bidIncrement.value : 1.0;
      final hasBids = lastBidderName.value.isNotEmpty;
      final minimum = hasBids ? currentBidPrice.value + step : (currentBidPrice.value > 0 ? currentBidPrice.value : step);
      if (amount < minimum) {
        showAppSnackbar(
          "Bid too low",
          "Your bid must be at least \$${minimum.toStringAsFixed(minimum % 1 == 0 ? 0 : 2)}.",
          snackPosition: SnackPosition.BOTTOM,
        );
        return;
      }

      final bidderId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final res = await _apiClient.postData(ApiUrl.placeBid, {"auctionItemId": auctionItemId.value, "bidAmount": amount});
      if (res.statusCode == 200 || res.statusCode == 201) {
        currentBidPrice.value = amount;
        myLastBidAmount.value = amount;
        isMyBidHighest.value = true;
        isOutbid.value = false;
        final String usernameStr = _getSenderUsername();
        String avatarUrl = "";
        try { avatarUrl = Get.find<ProfileController>().profileImageUrl.value; } catch (_) {}
        lastBidderId.value = bidderId;
        lastBidderName.value = usernameStr.replaceAll("@", "");
        final msgText = "🔨 Placed bid: \$${amount.toStringAsFixed(0)}";
        
        final hasExisting = chatMessages.any((m) =>
          m['isBid']?.toString() == 'true' &&
          (m['msg'] == msgText || (m['msg'] != null && m['msg'].toString().contains('\$${amount.toStringAsFixed(0)}')))
        );
        if (!hasExisting) {
          chatMessages.add({
            "user": usernameStr,
            "msg": msgText,
            "isBid": "true",
            "userAvatar": avatarUrl,
          });
        }

        if (Get.isBottomSheetOpen == true) Get.back();
        showAppSnackbar("Bid Placed!", "Your bid of \$${amount.toStringAsFixed(0)} is live!", snackPosition: SnackPosition.BOTTOM);
        
        bool extended = false;
        if (isSuddenDeath.value && bidTimer.value <= 5) {
          bidTimer.value = 0;
          _handleAuctionTimeout();
        } else if (isAutoExtend.value && bidTimer.value <= 10) {
          extended = true;
          extendTimerLocal();
        }
        
        if (engine != null && _dataStreamId != null) {
          try { final payload = jsonEncode({"type": "bid", "username": usernameStr, "avatar": avatarUrl, "amount": amount, "senderId": bidderId, "extendTimer": extended}); await engine!.sendStreamMessage(streamId: _dataStreamId!, data: Uint8List.fromList(utf8.encode(payload)), length: payload.length); } catch (e) { debugPrint("Stream bid failed: $e"); }
        }
      } else {
        String errMsg = "Server error (${res.statusCode})";
        try {
          final errBody = jsonDecode(res.body);
          errMsg = errBody['message'] ?? errBody['errorMessages']?[0]?['message'] ?? errMsg;
        } catch (_) {}
        showAppSnackbar(
          "Bid Failed",
          errMsg,
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: Colors.redAccent.withValues(alpha: 0.85),
          colorText: Colors.white,
        );
      }
    } catch (e) {
      debugPrint("Bid error: $e");
      showAppSnackbar("Error", "Could not place bid: $e", snackPosition: SnackPosition.BOTTOM);
    } finally {
      isPlacingBid.value = false;
    }
  }

  // SEND CUSTOM OFFER
  Future<void> sendCustomOffer({required double offerPrice, String message = ""}) async {
    if (currentProductId.value.isEmpty && sellerId.value.isEmpty) {
      showAppSnackbar("Offer Failed", "No active item or seller info for offer.", snackPosition: SnackPosition.BOTTOM);
      return;
    }
    
    final bidderId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    String usernameStr = "@buyer";
    String avatarUrl = "";
    try {
      final p = Get.find<ProfileController>();
      usernameStr = p.username.value.isNotEmpty ? p.username.value : "@${p.name.value.replaceAll(' ', '').toLowerCase()}";
      avatarUrl = p.profileImageUrl.value;
    } catch (_) {}

    final msgText = "🤝 Sent Custom Offer: \$${offerPrice.toStringAsFixed(0)}";
    chatMessages.add({
      "user": usernameStr.startsWith("@") ? usernameStr : "@$usernameStr",
      "msg": msgText,
      "isCustomOffer": "true",
      "offerAmount": offerPrice.toStringAsFixed(0),
      "userAvatar": avatarUrl,
      "role": "viewer",
    });

    try {
      await _apiClient.postData(ApiUrl.tradeOffers, {
        "productId": currentProductId.value,
        "receiverId": sellerId.value,
        "offerAmount": offerPrice,
        "note": message,
      });
    } catch (e) {
      debugPrint("⚠️ Trade offer API exception: $e");
    }

    try {
      final s = Get.find<SocketService>();
      s.emitEvent("new message", {
        "chat": streamId.value,
        "chatId": streamId.value,
        "content": msgText,
        "sender": {"_id": bidderId, "fullName": usernameStr, "avatar": avatarUrl},
        "senderId": bidderId,
        "role": "viewer",
        "isCustomOffer": true,
        "offerAmount": offerPrice,
        "isLiveStream": true,
      });
    } catch (e) {
      debugPrint("Socket offer broadcast failed: $e");
    }

    if (engine != null && _dataStreamId != null) {
      try {
        final payload = jsonEncode({
          "type": "custom_offer",
          "username": usernameStr,
          "avatar": avatarUrl,
          "amount": offerPrice,
          "senderId": bidderId,
          "message": message,
        });
        await engine!.sendStreamMessage(
          streamId: _dataStreamId!,
          data: Uint8List.fromList(utf8.encode(payload)),
          length: payload.length,
        );
      } catch (e) {
        debugPrint("Stream offer failed: $e");
      }
    }

    if (Get.isBottomSheetOpen == true) Get.back();
    showAppSnackbar(
      "Custom Offer Sent! 🤝",
      "Your offer of \$${offerPrice.toStringAsFixed(0)} has been sent to the host!",
      snackPosition: SnackPosition.BOTTOM,
      backgroundColor: const Color(0xFFBD8BFF),
      colorText: Colors.white,
    );
  }

  // ACCEPT CUSTOM OFFER (Host)
  Future<void> acceptCustomOffer(Map<String, String> m) async {
    final buyerName = m['user'] ?? 'Buyer';
    final offerAmt = double.tryParse(m['offerAmount'] ?? '0') ?? 0.0;
    
    totalSalesRevenue.value += offerAmt;
    totalItemsSold.value++;

    final msgText = "🎉 Host ACCEPTED custom offer of \$${offerAmt.toStringAsFixed(0)} from $buyerName!";
    chatMessages.add({
      "user": "System",
      "msg": msgText,
      "role": "system",
      "userAvatar": "",
    });

    try {
      final s = Get.find<SocketService>();
      s.emitEvent('new message', {
        "chat": streamId.value,
        "chatId": streamId.value,
        "content": msgText,
        "sender": {"_id": SharePrefsHelper.getString(SharePrefsHelper.userIdKey), "fullName": "Host"},
        "isLiveStream": true,
      });
    } catch (_) {}

    showAppSnackbar(
      "Offer Accepted! 🎉",
      "You accepted the offer of \$${offerAmt.toStringAsFixed(0)} from $buyerName",
      backgroundColor: const Color(0xFF22C55E),
      colorText: Colors.white,
      snackPosition: SnackPosition.BOTTOM,
    );
  }

  // DECLINE CUSTOM OFFER (Host)
  Future<void> declineCustomOffer(Map<String, String> m) async {
    final buyerName = m['user'] ?? 'Buyer';
    final msgText = "❌ Host declined custom offer from $buyerName.";

    chatMessages.add({
      "user": "System",
      "msg": msgText,
      "role": "system",
      "userAvatar": "",
    });

    try {
      final s = Get.find<SocketService>();
      s.emitEvent('new message', {
        "chat": streamId.value,
        "chatId": streamId.value,
        "content": msgText,
        "sender": {"_id": SharePrefsHelper.getString(SharePrefsHelper.userIdKey), "fullName": "Host"},
        "isLiveStream": true,
      });
    } catch (_) {}

    showAppSnackbar(
      "Offer Declined",
      "You declined the offer from $buyerName",
      backgroundColor: Colors.redAccent,
      colorText: Colors.white,
      snackPosition: SnackPosition.BOTTOM,
    );
  }

  void _handleIncomingStreamMessage(Map<String, dynamic> payload) {
    final type = payload['type'];
    final avatar = payload['avatar'] ?? '';
    
    if (type == 'comment') {
      final username = payload['username'] ?? '';
      final msg = payload['message'] ?? '';
      final role = payload['role'] ?? 'viewer';
      
      // Skip if already added locally
      final senderName = username.toString().startsWith('@') ? username : '@$username';
      if (chatMessages.any((m) => m['user'] == senderName && m['msg'] == msg)) return;

      chatMessages.add({
        "user": senderName,
        "msg": msg,
        "role": role,
        "userAvatar": avatar,
      });
    } else if (type == 'custom_offer') {
      final username = payload['username'] ?? '';
      final amount = double.tryParse(payload['amount']?.toString() ?? '0') ?? 0.0;
      final msgText = "🤝 Sent Custom Offer: \$${amount.toStringAsFixed(0)}";
      final senderName = username.toString().startsWith('@') ? username : '@$username';
      if (chatMessages.any((m) => m['user'] == senderName && m['msg'] == msgText)) return;

      chatMessages.add({
        "user": senderName,
        "msg": msgText,
        "isCustomOffer": "true",
        "offerAmount": amount.toStringAsFixed(0),
        "userAvatar": avatar,
      });
    } else if (type == 'bid') {
      final username = payload['username'] ?? '';
      final amount = double.tryParse(payload['amount']?.toString() ?? '0') ?? 0.0;
      final sid = payload['senderId']?.toString() ?? '';
      final isExtended = payload['extendTimer'] == true;
      
      lastBidderId.value = sid;
      lastBidderName.value = username.replaceAll('@', '');

      if (amount > currentBidPrice.value) {
        currentBidPrice.value = amount;
      }
      if (isSuddenDeath.value && bidTimer.value <= 5) {
        bidTimer.value = 0;
        _handleAuctionTimeout();
      } else if (isExtended || (isAutoExtend.value && bidTimer.value <= 10)) {
        extendTimerLocal();
      }

      final msg = "🔨 Placed bid: \$${amount.toStringAsFixed(0)}";
      final senderName = username.toString().startsWith('@') ? username : '@$username';
      if (chatMessages.any((m) => m['user'] == senderName && m['msg'] == msg)) return;

      chatMessages.add({
        "user": senderName,
        "msg": msg,
        "isBid": "true",
        "userAvatar": avatar,
      });
    } else if (type == 'like') {
      triggerFloatingHeart(); // Trigger float heart animation!
    } else if (type == 'join') {
      final username = payload['username'] ?? 'Viewer';
      chatMessages.add({
        "user": username.toString(),
        "msg": "joined this stream",
        "role": "system",
        "userAvatar": avatar,
        "isJoin": "true",
      });
    } else if (type == 'extend_timer') {
      extendTimerLocal();
    } else if (type == 'new_auction') {
      auctionItemId.value = payload['auctionItemId']?.toString() ?? '';
      final pId = payload['productId']?.toString() ?? '';
      currentProductId.value = pId;
      currentProductTitle.value = payload['productTitle']?.toString() ?? 'Product';
      currentProductImage.value = payload['productImage']?.toString() ?? '';
      currentBidPrice.value = double.tryParse(payload['startingBid']?.toString() ?? '0') ?? 0.0;
      lastBidderId.value = "";
      lastBidderName.value = "";
      showWinnerOverlay.value = false;
      auctionActive.value = true;
      isSuddenDeath.value = payload['suddenDeath'] == true;
      isAutoExtend.value = payload['autoExtend'] != false;
      
      if (pId.isNotEmpty) {
        fetchProductReservePrice(pId);
      }
      
      final duration = int.tryParse(payload['timerDuration']?.toString() ?? '60') ?? 60;
      startCountdown(duration);

      _addSystemMessageOnce("📢 Starting a new auction for ${currentProductTitle.value}!");
    }
  }

  void toggleCamera() {
    if (engine != null) {
      isCameraOn.value = !isCameraOn.value;
      engine!.enableLocalVideo(isCameraOn.value);
    }
  }

  void toggleMic() {
    if (engine != null) {
      isMicOn.value = !isMicOn.value;
      engine!.enableLocalAudio(isMicOn.value);
    }
  }

  void switchCamera() {
    if (engine != null) {
      engine!.switchCamera();
    }
  }

  // ─────────────────────────────────────────────
  //  AGORA INIT
  // ─────────────────────────────────────────────
  Future<Map<String, dynamic>?> _fetchVideoToken({required bool isHost, required String channel}) async {
    try {
      final role = isHost ? "publisher" : "subscriber";
      final res = await _apiClient.getData("${ApiUrl.agoraToken}?channelName=$channel&uid=0&role=$role");
      if (res.statusCode != 200 && res.statusCode != 201) {
        debugPrint("⚠️ Failed to fetch video token: ${res.statusCode}");
        return null;
      }
      final data = jsonDecode(res.body)['data'];
      return data is Map ? Map<String, dynamic>.from(data) : null;
    } catch (e) {
      debugPrint("⚠️ Video token error: $e");
      return null;
    }
  }

  ChannelMediaOptions _channelOptions(bool isHost) => ChannelMediaOptions(
        clientRoleType: isHost ? ClientRoleType.clientRoleBroadcaster : ClientRoleType.clientRoleAudience,
        channelProfile: ChannelProfileType.channelProfileLiveBroadcasting,
        publishCameraTrack: isHost,
        publishMicrophoneTrack: isHost,
        autoSubscribeAudio: true,
        autoSubscribeVideo: true,
        audienceLatencyLevel: AudienceLatencyLevelType.audienceLatencyLevelUltraLowLatency,
      );

  /// Tokens last two hours. A fresh one keeps a longer show from going dark.
  Future<void> _renewVideoToken({required bool isHost, required String channel}) async {
    final current = engine;
    final data = await _fetchVideoToken(isHost: isHost, channel: channel);
    final token = data?['token']?.toString() ?? '';
    if (token.isEmpty || current == null || engine != current) return;
    try {
      await current.renewToken(token);
    } catch (e) {
      debugPrint("⚠️ renewToken error: $e");
    }
  }

  /// Leaves and joins again with a fresh token, retrying until it works or
  /// the person leaves the show.
  Future<void> _rejoinVideo({required bool isHost, required String channel}) async {
    if (_rejoiningChannel) return;
    _rejoiningChannel = true;
    isVideoReconnecting.value = true;
    final current = engine;
    try {
      await Future.delayed(const Duration(seconds: 1));
      for (var attempt = 1; engine != null && engine == current; attempt++) {
        final data = await _fetchVideoToken(isHost: isHost, channel: channel);
        final token = data?['token']?.toString() ?? '';
        if (engine != current || current == null) return;
        if (token.isNotEmpty) {
          try {
            await current.leaveChannel().catchError((_) => null);
            await current.joinChannel(token: token, channelId: channel, uid: 0, options: _channelOptions(isHost));
            return;
          } catch (e) {
            debugPrint("⚠️ Video rejoin attempt $attempt failed: $e");
          }
        }
        await Future.delayed(Duration(seconds: attempt < 5 ? attempt * 2 : 10));
      }
    } finally {
      _rejoiningChannel = false;
    }
  }

  /// Quality is reported about every two seconds and jumps around, so the
  /// warning needs three bad reports in a row and clears after two good ones.
  void _onOwnNetworkQuality(QualityType quality) {
    final bad = quality == QualityType.qualityBad ||
        quality == QualityType.qualityVbad ||
        quality == QualityType.qualityDown;
    _weakReports = bad ? _weakReports + 1 : 0;
    _goodReports = bad ? 0 : _goodReports + 1;
    if (_weakReports >= 3) isNetworkWeak.value = true;
    if (_goodReports >= 2) isNetworkWeak.value = false;
  }

  Future<bool> _initAgora({required bool isHost, required String channel}) async {
    String token = "";
    String dynamicAppId = agoraAppId; // Fallback to current appId if backend fails
    int userUid = 0;
    try {
      // 0) Fetch dynamic token from backend
      final data = await _fetchVideoToken(isHost: isHost, channel: channel);
      if (data != null) {
        token = data['token']?.toString() ?? "";
        dynamicAppId = data['appId']?.toString() ?? agoraAppId;
        userUid = (data['uid'] as num?)?.toInt() ?? 0;
      }
      isVideoReconnecting.value = false;
      isNetworkWeak.value = false;
      _weakReports = 0;
      _goodReports = 0;

      // 1) Request permissions (only if Host)
      if (isHost) {
        final camStatus = await Permission.camera.request();
        final micStatus = await Permission.microphone.request();
        debugPrint("📷 Camera: $camStatus | 🎤 Mic: $micStatus");
      }

      // 2) Create engine
      if (engine != null) {
        try {
          await engine!.stopPreview().catchError((_) => null);
          await engine!.leaveChannel().catchError((_) => null);
          await engine!.release().catchError((_) => null);
        } catch (_) {}
        engine = null;
      }
      engine = createAgoraRtcEngine();
      await engine!.initialize(RtcEngineContext(
        appId: dynamicAppId,
        channelProfile: ChannelProfileType.channelProfileLiveBroadcasting,
      ));
      debugPrint("✅ Agora Engine initialized with LiveBroadcasting profile");

      // 3) Event handlers
      engine!.registerEventHandler(RtcEngineEventHandler(
        onConnectionStateChanged: (connection, state, reason) {
          debugPrint("🌐 [AgoraLiveController] Connection state: $state, reason: $reason");
          if (state == ConnectionStateType.connectionStateConnected) {
            isVideoReconnecting.value = false;
          } else if (state == ConnectionStateType.connectionStateReconnecting) {
            isVideoReconnecting.value = true;
          } else if (state == ConnectionStateType.connectionStateFailed) {
            _rejoinVideo(isHost: isHost, channel: channel);
          }
        },
        onTokenPrivilegeWillExpire: (connection, oldToken) {
          _renewVideoToken(isHost: isHost, channel: channel);
        },
        onRequestToken: (connection) {
          _rejoinVideo(isHost: isHost, channel: channel);
        },
        onJoinChannelSuccess: (connection, elapsed) async {
          debugPrint("✅ Joined channel: ${connection.channelId}");
          isLocalVideoReady.value = true;
          isVideoReconnecting.value = false;
          // Only broadcasters may send on a data stream.
          if (!isHost) return;
          try {
            _dataStreamId = await engine?.createDataStream(
              const DataStreamConfig(syncWithAudio: false, ordered: true),
            );
            debugPrint("✅ Agora Data Stream created with ID: $_dataStreamId");
          } catch (e) {
            debugPrint("❌ Failed to create Agora Data Stream: $e");
          }
        },
        onStreamMessage: (connection, remoteUid, streamId, data, length, sentTs) {
          try {
            final payloadStr = utf8.decode(data);
            final payload = jsonDecode(payloadStr);
            debugPrint("📩 Received Data Stream message: $payload");
            _handleIncomingStreamMessage(payload);
          } catch (e) {
            debugPrint("❌ Error decoding stream message: $e");
          }
        },
        onUserJoined: (connection, uid, elapsed) {
          debugPrint("👤 Remote user joined: $uid");
          remoteUid.value = uid;
          remoteJoined.value = true;
        },
        onRemoteVideoStateChanged: (connection, uid, state, reason, elapsed) {
          debugPrint("📹 Remote video state changed for $uid: state=$state, reason=$reason");
          if (state == RemoteVideoState.remoteVideoStateDecoding || state == RemoteVideoState.remoteVideoStateStarting) {
            remoteUid.value = uid;
            remoteJoined.value = true;
          } else if (state == RemoteVideoState.remoteVideoStateStopped || state == RemoteVideoState.remoteVideoStateFailed) {
            if (uid == remoteUid.value) {
              remoteJoined.value = false;
            }
          }
        },
        onUserOffline: (connection, uid, reason) {
          debugPrint("👤 Remote user left: $uid");
          if (uid == remoteUid.value) {
            remoteUid.value = -1;
            remoteJoined.value = false;
          }
        },
        onError: (err, msg) {
          debugPrint("❌ Agora Error: $err - $msg");
          if (err.toString().contains("InvalidToken") || err.toString().contains("110")) {
            showAppSnackbar(
              "Agora Token Required",
              "Dynamic token authorization failed. Please contact support or check backend config.",
              backgroundColor: const Color(0xFFFF6B35),
              colorText: Colors.white,
              duration: const Duration(seconds: 10),
              snackPosition: SnackPosition.TOP,
            );
          }
        },
        onNetworkQuality: (connection, uid, txQuality, rxQuality) {
          // uid 0 is this phone. Others' reports used to flip the warning.
          if (uid == 0) _onOwnNetworkQuality(isHost ? txQuality : rxQuality);
        },
      ));

      // 4) Setup channel profile (guarded against -8 ERR_INVALID_STATE)
      try {
        await engine!.setChannelProfile(ChannelProfileType.channelProfileLiveBroadcasting);
      } catch (e) {
        debugPrint("⚠️ setChannelProfile (already configured in initialize context): $e");
      }

      if (isHost) {
        try {
          await engine!.setClientRole(role: ClientRoleType.clientRoleBroadcaster);
        } catch (e) {
          debugPrint("⚠️ setClientRole error: $e");
        }
        try {
          await engine!.setVideoEncoderConfiguration(
            const VideoEncoderConfiguration(
              dimensions: VideoDimensions(width: 720, height: 1280),
              frameRate: 30,
              bitrate: 1800,
              orientationMode: OrientationMode.orientationModeFixedPortrait,
              mirrorMode: VideoMirrorModeType.videoMirrorModeDisabled,
              // On a weak upload, give up a little sharpness and a little
              // motion rather than letting the picture stutter.
              degradationPreference: DegradationPreference.maintainBalanced,
            ),
          );
          // A second, light copy of the video for viewers on weak networks.
          await engine!.enableDualStreamMode(
            enabled: true,
            streamConfig: const SimulcastStreamConfig(
              dimensions: VideoDimensions(width: 360, height: 640),
              kBitrate: 400,
              framerate: 15,
            ),
          );
        } catch (e) {
          debugPrint("⚠️ Encoder config warning: $e");
        }
        try {
          await engine!.setCameraCapturerConfiguration(
            const CameraCapturerConfiguration(
              cameraDirection: CameraDirection.cameraFront,
            ),
          );
        } catch (_) {}
        try {
          await engine!.enableVideo();
          await engine!.enableLocalVideo(true);
          await engine!.startPreview();
          isLocalVideoReady.value = true; // Show camera immediately after preview starts
          debugPrint("📹 [AgoraLiveController] Local camera preview started and ready");
        } catch (e) {
          debugPrint("⚠️ Camera start preview warning: $e");
        }
      } else {
        try {
          await engine!.setClientRole(
            role: ClientRoleType.clientRoleAudience,
            options: const ClientRoleOptions(
              audienceLatencyLevel: AudienceLatencyLevelType.audienceLatencyLevelUltraLowLatency,
            ),
          );
          await engine!.enableVideo();
          // Drop to the light copy instead of freezing, and go back by itself.
          await engine!.setRemoteSubscribeFallbackOption(StreamFallbackOptions.streamFallbackOptionVideoStreamLow);
        } catch (e) {
          debugPrint("⚠️ Viewer enable video warning: $e");
        }
      }

      // 5) Join channel
      await engine!.joinChannel(
        token: token,
        channelId: channel,
        uid: userUid,
        options: _channelOptions(isHost),
      );
      debugPrint("✅ Agora channel joined: $channel");
      return true;
    } on AgoraRtcException catch (e) {
      debugPrint("⚠️ AgoraRtcException on joinChannel (${e.code}): ${e.message}");
      if (e.code == -2) {
        try {
          await engine?.joinChannel(
            token: token,
            channelId: channel,
            uid: 0,
            options: ChannelMediaOptions(
              clientRoleType: isHost ? ClientRoleType.clientRoleBroadcaster : ClientRoleType.clientRoleAudience,
              channelProfile: ChannelProfileType.channelProfileLiveBroadcasting,
              autoSubscribeAudio: true,
              autoSubscribeVideo: true,
            ),
          );
          return true;
        } catch (_) {}
      }
      return false;
    } catch (e) {
      debugPrint("❌ Agora init failed: $e");
      if (!isLocalVideoReady.value) {
        engine = null;
      }
      // Show user-friendly error
      if (e.toString().contains('MissingPluginException') ||
          e.toString().contains('No implementation found')) {
        showAppSnackbar(
          "Agora Setup Required",
          "Camera plugin not ready. Please do a full app reinstall (flutter clean → flutter run).",
          backgroundColor: const Color(0xFFFF6B35),
          colorText: Colors.white,
          snackPosition: SnackPosition.TOP,
          duration: const Duration(seconds: 5),
        );
      } else {
        showAppSnackbar(
          "Stream Error",
          "Could not start camera: ${e.toString().substring(0, e.toString().length.clamp(0, 100))}",
          backgroundColor: Colors.red.withValues(alpha: 0.85),
          colorText: Colors.white,
          snackPosition: SnackPosition.TOP,
          duration: const Duration(seconds: 4),
        );
      }
      return false;
    }
  }

  /// Why the last "start auction" attempt failed, in words the host can act on.
  final RxString lastAuctionError = ''.obs;
  /// The last refusal was "set up payouts first": the host gets a button that
  /// takes them to the right setup screen instead of just a sentence.
  final RxBool lastAuctionErrorNeedsPayouts = false.obs;

  /// Opens wherever this seller finishes Stripe payouts. Sellers with an
  /// application go to its status screen (it has "Continue Stripe setup");
  /// older sellers approved before applications existed start the
  /// application, which hands them straight to Stripe.
  Future<void> openPayoutSetup() async {
    var hasApplication = false;
    try {
      final res = await _apiClient.getData('${ApiUrl.sellerApplication}?refresh=false');
      if (res.statusCode == 200) {
        final b = jsonDecode(res.body);
        final d = b is Map ? b['data'] : null;
        final status = d is Map ? (d['status'] ?? '').toString() : '';
        hasApplication = d is Map && status.isNotEmpty && status != 'none' && status != 'not_started';
      }
    } catch (_) {}
    Get.toNamed(hasApplication ? AppRoute.sellerOnboardingStatus : AppRoute.sellerApplication);
  }

  /// The backend explains refusals ("This item is already being auctioned.",
  /// "sold out", "only the host can..."). Show that instead of a bare code.
  String _apiErrorMessage(dynamic res, String fallback) {
    try {
      final b = jsonDecode(res.body);
      final m = b is Map ? (b['message'] ?? b['error']) : null;
      if (m is String && m.trim().isNotEmpty) return m.trim();
    } catch (_) {}
    return fallback;
  }

  /// Whether shipping can be priced for this item. Lists may leave the weight
  /// out, so the item itself is checked before the host is asked for one.
  Future<bool> itemHasWeight(Map<String, dynamic> prod) async {
    double weightOf(dynamic v) => double.tryParse(v?.toString() ?? '') ?? 0;
    if (weightOf(prod['shippingWeight']) > 0) return true;
    final id = (prod['_id'] ?? prod['id'] ?? '').toString();
    try {
      final res = await _apiClient.getData("${ApiUrl.products}/$id");
      if (res.statusCode != 200) return true; // Can't tell: don't hold up the show.
      final body = jsonDecode(res.body);
      final data = body is Map ? (body['data'] ?? body) : null;
      return data is! Map || weightOf(data['shippingWeight']) > 0;
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] itemHasWeight error: $e");
      return true;
    }
  }

  Future<bool> resetAndStartNewAuction({
    required String productId,
    required double startingBid,
    double? shippingWeightLbs,
    String? packageType,
    double bidIncrement = 1.0,
    required int timerDuration,
    String productTitle = "",
    String productImage = "",
    bool suddenDeath = false,
    bool autoExtend = true,
  }) async {
    isLoading.value = true;
    lastAuctionError.value = '';
    lastAuctionErrorNeedsPayouts.value = false;
    try {
      if (productId.isNotEmpty && streamId.value.isNotEmpty) {
        this.bidIncrement.value = bidIncrement;
        isSuddenDeath.value = suddenDeath;
        isAutoExtend.value = autoExtend;
        final itemRes = await _apiClient.postData(ApiUrl.addAuctionItem, {
          "streamId": streamId.value,
          "productId": productId,
          "startingBid": startingBid,
          "bidIncrement": bidIncrement,
          "timerDuration": timerDuration,
          "suddenDeath": suddenDeath,
          "autoExtend": autoExtend,
          if (shippingWeightLbs != null) "shippingWeight": shippingWeightLbs,
          if (shippingWeightLbs != null && packageType != null) "packageType": packageType,
        });
        if (itemRes.statusCode == 200 || itemRes.statusCode == 201) {
          final itemBody = jsonDecode(itemRes.body);
          auctionItemId.value = itemBody['data']?['_id'] ?? itemBody['_id'] ?? itemBody['data']?['id'] ?? itemBody['id'] ?? "";
          currentProductTitle.value = productTitle;
          currentProductImage.value = productImage;
          currentBidPrice.value = startingBid;
          // Optional extra: never let it undo an auction the server created.
          try {
            await fetchProductReservePrice(productId);
          } catch (e) {
            debugPrint("⚠️ fetchProductReservePrice failed (ignored): $e");
          }
          lastBidderId.value = "";
          lastBidderName.value = "";
          showWinnerOverlay.value = false;
          auctionActive.value = true;

          // Broadcast new auction via socket
          try {
            final socketService = Get.find<SocketService>();
            socketService.emitEvent('new message', {
              "chat": streamId.value,
              "chatId": streamId.value,
              "content": "📢 Starting a new auction for $productTitle!",
              "sender": {
                "_id": SharePrefsHelper.getString(SharePrefsHelper.userIdKey),
                "fullName": "System",
              },
              "isNewAuction": true,
              "productId": productId,
              "productTitle": productTitle,
              "productImage": productImage,
              "startingBid": startingBid,
              "timerDuration": timerDuration,
              "auctionItemId": auctionItemId.value,
              "isLiveStream": true,
              "suddenDeath": suddenDeath,
              "autoExtend": autoExtend,
            });
          } catch (_) {}

          // Broadcast new auction via Agora
          if (engine != null && _dataStreamId != null) {
            try {
              final payload = jsonEncode({
                "type": "new_auction",
                "auctionItemId": auctionItemId.value,
                "productId": productId,
                "productTitle": productTitle,
                "productImage": productImage,
                "startingBid": startingBid,
                "timerDuration": timerDuration,
                "suddenDeath": suddenDeath,
                "autoExtend": autoExtend,
              });
              final bytes = utf8.encode(payload);
              await engine!.sendStreamMessage(
                streamId: _dataStreamId!,
                data: Uint8List.fromList(bytes),
                length: bytes.length,
              );
            } catch (_) {}
          }

          startCountdown(timerDuration);
          return true;
        }
        lastAuctionError.value = _apiErrorMessage(
          itemRes,
          'The server could not start the auction (error ${itemRes.statusCode}).',
        );
        lastAuctionErrorNeedsPayouts.value =
            itemRes.statusCode == 409 && lastAuctionError.value.toLowerCase().contains('payout');
        debugPrint("❌ [startAuction] ${itemRes.statusCode}: ${itemRes.body}");
      } else {
        lastAuctionError.value = 'No show is running, or no product was chosen.';
      }
      return false;
    } catch (e, st) {
      lastAuctionError.value = 'Something went wrong while starting the auction. Check your connection and try again.';
      debugPrint("❌ Failed to start new auction: $e\n$st");
      return false;
    } finally {
      isLoading.value = false;
    }
  }

  // ─── 1-CLICK QUICK-START ACTIVE AUCTION (Feature 5) ───
  Future<bool> quickStartAuctionItem({
    required String productId,
    required double startingBid,
    int timerDuration = 60,
    int bidIncrement = 1,
    String productTitle = "",
    String productImage = "",
  }) async {
    if (streamId.value.isEmpty || productId.isEmpty) return false;
    isLoading.value = true;
    try {
      final payload = {
        "streamId": streamId.value,
        "productId": productId,
        "startingBid": startingBid,
        "timerDuration": timerDuration,
        "bidIncrement": bidIncrement,
      };
      final res = await _apiClient.postData(ApiUrl.quickStartAuction, payload);
      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        final itemData = body['data'] is Map ? body['data'] : body;
        auctionItemId.value = (itemData['_id'] ?? itemData['id'] ?? "").toString();
        currentProductTitle.value = productTitle;
        currentProductImage.value = productImage;
        currentBidPrice.value = startingBid;
        this.bidIncrement.value = bidIncrement.toDouble();
        auctionActive.value = true;
        showWinnerOverlay.value = false;
        lastBidderId.value = "";
        lastBidderName.value = "";
        startCountdown(timerDuration);

        // Notify room via socket
        try {
          final s = Get.find<SocketService>();
          s.emitEvent('trigger-quick-auction', {
            "streamId": streamId.value,
            "auctionItemId": auctionItemId.value,
            "productId": productId,
            "productTitle": productTitle,
            "productImage": productImage,
            "startingBid": startingBid,
            "timerDuration": timerDuration,
          });
        } catch (_) {}

        showAppSnackbar(
          "Auction Started! 🚀",
          "1-Click Auction live for $productTitle",
          backgroundColor: const Color(0xFF22C55E),
          colorText: Colors.white,
          snackPosition: SnackPosition.TOP,
        );
        return true;
      } else {
        showAppSnackbar("Could not start the auction", _apiErrorMessage(res, "The server refused (error ${res.statusCode})."), snackPosition: SnackPosition.BOTTOM);
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] quickStartAuctionItem error: $e");
    } finally {
      isLoading.value = false;
    }
    return false;
  }

  // ─── LIVE STREAM INVENTORY (Feature 5) ───
  Future<void> fetchStreamInventory() async {
    if (streamId.value.isEmpty) return;
    isInventoryLoading.value = true;
    try {
      final res = await _apiClient.getData(ApiUrl.streamInventory(streamId.value));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final raw = body['data'];
        if (raw is List) {
          streamInventoryItems.assignAll(raw.map((e) => Map<String, dynamic>.from(e as Map)).toList());
        }
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] fetchStreamInventory error: $e");
    } finally {
      isInventoryLoading.value = false;
    }
  }

  Future<bool> updateStreamInventory(List<String> inventoryIds) async {
    if (streamId.value.isEmpty) return false;
    try {
      final res = await _apiClient.patchData(ApiUrl.streamInventory(streamId.value), {
        "inventoryIds": inventoryIds,
      });
      if (res.statusCode == 200) {
        fetchStreamInventory();
        showAppSnackbar("Inventory Updated", "Stream inventory synced successfully.", backgroundColor: const Color(0xFF161622), colorText: Colors.white);
        return true;
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] updateStreamInventory error: $e");
    }
    return false;
  }

  // ─── GIVEAWAY / SPIN-WHEEL SYSTEM (Feature 2) ───
  Future<void> drawGiveawayWinner({String? prizeName}) async {
    if (streamId.value.isEmpty) return;
    if (prizeName != null && prizeName.isNotEmpty) {
      giveawayPrizeName.value = prizeName;
    }
    try {
      // 1. Trigger via Socket
      try {
        final s = Get.find<SocketService>();
        s.emitEvent('trigger-spin', {
          "streamId": streamId.value,
          "sellerId": SharePrefsHelper.getString(SharePrefsHelper.userIdKey),
          "prizeName": giveawayPrizeName.value,
        });
      } catch (_) {}

      // 2. Call Giveaway Winner API
      final res = await _apiClient.postData(ApiUrl.drawGiveawayWinner, {
        "streamId": streamId.value,
      });
      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        final wData = body['data'] is Map ? body['data'] : body;
        final name = wData['name'] ?? wData['winnerName'] ?? "Lucky Participant";
        giveawayWinnerName.value = name.toString();
        showGiveawayWinnerOverlay.value = true;
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] drawGiveawayWinner error: $e");
    }
  }

  /// Saves the weight on the product itself when the add-item response shows
  /// that the server did not keep it. Labels are priced from the product.
  Future<void> _ensureItemWeight(Map<String, dynamic> prod, String productId, double weightLbs, String packageType) async {
    final saved = double.tryParse(prod['shippingWeight']?.toString() ?? '') ?? 0;
    if ((saved - weightLbs).abs() < 0.001 && prod['packageType']?.toString() == packageType) return;
    try {
      final res = await _apiClient.patchData("${ApiUrl.products}/$productId", {
        "shippingWeight": weightLbs,
        "packageType": packageType,
      });
      if (res.statusCode == 200) return;
      debugPrint("❌ [AgoraLiveController] item weight not saved (${res.statusCode}): ${res.body}");
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] item weight error: $e");
    }
    _showLiveToast("Weight not saved", "The item was added, but its shipping weight was not.", isError: true);
  }

  // ─── LIVE STREAM ADD ITEM WITHOUT ENDING STREAM (Task 10) ───
  Future<bool> addLiveStreamItem({
    required String title,
    double price = 0.0,
    String category = 'Other',
    String condition = 'Near Mint',
    bool isGiveaway = false,
    String? image,
    double shippingWeightLbs = 0.0,
    String packageType = kDefaultPackage,
    int giveawaySeconds = 120,
  }) async {
    if (streamId.value.isEmpty || title.trim().isEmpty) return false;
    try {
      final payload = {
        "title": title.trim(),
        "buyNowPrice": price,
        "startingBid": price,
        "category": category,
        "condition": condition,
        "isGiveaway": isGiveaway,
        if (shippingWeightLbs > 0) "shippingWeight": shippingWeightLbs,
        if (shippingWeightLbs > 0) "packageType": packageType,
        if (image != null && image.isNotEmpty) "images": [image],
      };
      final res = await _apiClient.postData(ApiUrl.addStreamInventory(streamId.value), payload);
      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        final prod = body['data'] is Map ? Map<String, dynamic>.from(body['data']) : null;
        if (prod != null) {
          final pid = (prod['_id'] ?? prod['id'] ?? '').toString();
          if (pid.isNotEmpty && !streamInventoryItems.any((e) => (e['_id'] ?? e['id']).toString() == pid)) {
            streamInventoryItems.add({...prod, 'isGiveaway': isGiveaway});
          }
          if (pid.isNotEmpty && shippingWeightLbs > 0) {
            await _ensureItemWeight(prod, pid, shippingWeightLbs, packageType);
          }
        }
        if (isGiveaway) {
          await startGiveaway(
            productId: (prod?['_id'] ?? prod?['id'] ?? '').toString(),
            seconds: giveawaySeconds,
          );
        }
        if (isGiveaway || prod == null) {
          _showLiveToast(
            isGiveaway ? "Giveaway item added 🎁" : "Item added 📦",
            "'${title.trim()}' is now visible to your viewers.",
          );
        } else {
          // The host screen shows "Item added" with a Start auction button.
          itemReadyToAuction.value = {...prod, 'title': prod['title'] ?? title.trim()};
        }
        return true;
      }
      _showLiveToast("Couldn't add item", _serverMessage(res.body, "Please check the details and try again."), isError: true);
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] addLiveStreamItem error: $e");
      _showLiveToast("Couldn't add item", "Network problem — please try again.", isError: true);
    }
    return false;
  }

  /// Adds an item from the seller's inventory to the running show
  /// (no new listing needed — client spec). Can designate as giveaway.
  Future<bool> addExistingItemToStream(Map<String, dynamic> item, {bool isGiveaway = false}) async {
    final pid = (item['_id'] ?? item['id'] ?? '').toString();
    if (streamId.value.isEmpty || pid.isEmpty) return false;
    try {
      final res = await _apiClient.postData(
        ApiUrl.addStreamInventory(streamId.value),
        {"productId": pid, "isGiveaway": isGiveaway},
      );
      if (res.statusCode == 200 || res.statusCode == 201) {
        final existingIndex = streamInventoryItems.indexWhere((e) => (e['_id'] ?? e['id']).toString() == pid);
        final updatedMap = Map<String, dynamic>.from(item)..['isGiveaway'] = isGiveaway;
        if (existingIndex >= 0) {
          streamInventoryItems[existingIndex] = updatedMap;
        } else {
          streamInventoryItems.add(updatedMap);
        }
        if (isGiveaway) {
          _showLiveToast(
            "Giveaway Spot Added 🎁",
            "'${item['title'] ?? 'Item'}' is now in the Giveaway section.",
          );
        } else {
          // The host screen shows "Added to show" with a Start auction button.
          itemReadyToAuction.value = updatedMap;
        }
        return true;
      }
      _showLiveToast("Couldn't add item", _serverMessage(res.body, "Please try again."), isError: true);
    } catch (_) {
      _showLiveToast("Couldn't add item", "Network problem — please try again.", isError: true);
    }
    return false;
  }

  /// Designates multiple items from inventory as giveaway spots or show items
  Future<int> designateInventoryItems(List<Map<String, dynamic>> items, {bool isGiveaway = true}) async {
    int count = 0;
    for (final item in items) {
      final ok = await addExistingItemToStream(item, isGiveaway: isGiveaway);
      if (ok) count++;
    }
    return count;
  }

  /// Toggle or remove giveaway designation on an item in the show
  Future<void> toggleGiveawaySpot(Map<String, dynamic> item) async {
    final pid = (item['_id'] ?? item['id'] ?? '').toString();
    final idx = streamInventoryItems.indexWhere((e) => (e['_id'] ?? e['id']).toString() == pid);
    if (idx >= 0) {
      final current = streamInventoryItems[idx]['isGiveaway'] == true;
      final target = !current;
      await addExistingItemToStream(item, isGiveaway: target);
    }
  }

  /// Extracts a human-readable message from an API error body.
  String _serverMessage(String body, String fallback) {
    try {
      final j = jsonDecode(body);
      final msg = (j is Map ? (j['message'] ?? j['error']) : null)?.toString() ?? '';
      if (msg.isNotEmpty && msg.length < 160 && !msg.contains('Error:')) return msg;
    } catch (_) {}
    return fallback;
  }

  /// Consistent, short in-stream toast (doesn't cover the host's controls).
  void _showLiveToast(String title, String message, {bool isError = false}) {
    if (Get.isSnackbarOpen) Get.closeCurrentSnackbar();
    showAppSnackbar(
      title,
      message,
      snackPosition: SnackPosition.TOP,
      backgroundColor: isError ? const Color(0xFFE11D48) : const Color(0xFF10B981),
      colorText: Colors.white,
      margin: const EdgeInsets.all(12),
      borderRadius: 14,
      duration: Duration(seconds: isError ? 4 : 2),
      icon: Icon(isError ? Icons.error_outline_rounded : Icons.check_circle_outline_rounded, color: Colors.white),
    );
  }

  // ─── ATTACH SPIN WHEEL PRIZE TO ORDER (Task 11) ───
  Future<bool> attachSpinWheelPrizeToOrder({
    required String itemName,
    String? buyerId,
    String? auctionItemId,
  }) async {
    if (streamId.value.isEmpty || itemName.trim().isEmpty) return false;
    try {
      final targetBuyerId = (buyerId != null && buyerId.isNotEmpty) ? buyerId : lastBidderId.value;
      final targetAuctionItemId = (auctionItemId != null && auctionItemId.isNotEmpty)
          ? auctionItemId
          : this.auctionItemId.value;

      // 1. Socket emit for real-time room banner
      try {
        final s = Get.find<SocketService>();
        s.emitEvent('attach-spin-prize', {
          "streamId": streamId.value,
          "itemName": itemName.trim(),
          "buyerId": targetBuyerId,
          "auctionItemId": targetAuctionItemId,
        });
      } catch (_) {}

      // 2. Call backend API
      final res = await _apiClient.postData(ApiUrl.attachSpinWheelPrize(streamId.value), {
        "itemName": itemName.trim(),
        "buyerId": targetBuyerId,
        "auctionItemId": targetAuctionItemId,
      });

      showAppSnackbar(
        "Prize Attached! 🎁",
        "'$itemName' attached to buyer's order!",
        backgroundColor: const Color(0xFF10B981),
        colorText: Colors.white,
        snackPosition: SnackPosition.TOP,
      );
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] attachSpinWheelPrizeToOrder error: $e");
      return false;
    }
  }

  // ─── BOOKMARK & SCHEDULED SHOW ACTIONS (Feature 3 & 4) ───
  Future<bool> toggleBookmark(String targetStreamId) async {
    final sId = targetStreamId.isNotEmpty ? targetStreamId : streamId.value;
    if (sId.isEmpty) return false;
    try {
      final res = await _apiClient.postData(ApiUrl.bookmarkStream(sId), {});
      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        final bookmarked = body['data']?['isBookmarked'] ?? !isBookmarked.value;
        isBookmarked.value = bookmarked == true;
        showAppSnackbar(
          isBookmarked.value ? "Show Bookmarked! 🔔" : "Bookmark Removed",
          isBookmarked.value ? "We'll remind you 15 minutes before showtime!" : "Reminder cancelled.",
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: const Color(0xFF161622),
          colorText: Colors.white,
        );
        return true;
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] toggleBookmark error: $e");
    }
    return false;
  }

  Future<bool> startScheduledStream(String sId, {Map<String, dynamic>? showData}) async {
    if (sId.isEmpty) return false;
    isLoading.value = true;
    try {
      final res = await _apiClient.postData(ApiUrl.startScheduledStream(sId), {});
      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        final streamData = body['data'] is Map ? body['data'] : (showData ?? {});
        final chName = (streamData['agoraChannelName'] ?? streamData['channelName'] ?? "stream_$sId").toString();
        streamId.value = sId;
        channelName.value = chName;
        streamTitle.value = (streamData['title'] ?? "Live Show").toString();
        isLive.value = true;
        _setupSocket();

        showAppSnackbar("Show Started! 🚀", "Your scheduled stream is now live!", backgroundColor: const Color(0xFF22C55E), colorText: Colors.white);
        Get.toNamed(AppRoute.hostLive);
        return true;
      } else {
        showAppSnackbar("Error", "Could not start show (${res.statusCode})", snackPosition: SnackPosition.BOTTOM);
      }
    } catch (e) {
      debugPrint("❌ [AgoraLiveController] startScheduledStream error: $e");
    } finally {
      isLoading.value = false;
    }
    return false;
  }

  // ─────────────────────────────────────────────
  //  END STREAM
  // ─────────────────────────────────────────────
  // ─────────────────────────────────────────────
  //  LEAVE STREAM (Viewer)
  // ─────────────────────────────────────────────
  Future<void> leaveStream({bool navigate = true}) async {
    isEnding.value = true;
    isLive.value = false;
    isMinimized.value = false;
    isHost.value = false;
    isLocalVideoReady.value = false;
    remoteJoined.value = false;
    remoteUid.value = -1;
    auctionActive.value = false;
    streamId.value = "";
    channelName.value = "";
    auctionItemId.value = "";
    currentProductId.value = "";
    currentProductTitle.value = "";
    currentProductImage.value = "";

    LiveStreamServiceBridge.stopLiveService();
    _countdownTimer?.cancel();
    hasAuctionClock.value = false;
    _clearGiveaway();
    _cleanupSocket();

    // Release engine asynchronously
    final activeEngine = engine;
    engine = null;
    if (activeEngine != null) {
      Future.microtask(() async {
        try {
          await activeEngine.stopPreview().catchError((_) => null);
          await activeEngine.leaveChannel().catchError((_) => null);
          await activeEngine.release().catchError((_) => null);
        } catch (e) {
          debugPrint("⚠️ Background engine release info: $e");
        }
      });
    }

    try {
      if (Get.isRegistered<HomeController>()) {
        Get.find<HomeController>().fetchLiveStreams();
      }
    } catch (_) {}

    // Gracefully navigate back to previous screen or /main
    if (navigate && (Get.currentRoute == AppRoute.viewerLive || Get.currentRoute == '/viewer_live')) {
      if (Navigator.canPop(Get.context!)) {
        Get.back();
      } else {
        Get.offNamed(AppRoute.main);
      }
    }
  }

  // ─────────────────────────────────────────────
  //  END STREAM (Host)
  // ─────────────────────────────────────────────
  Future<void> endStream() async {
    final wasHost = isHost.value;
    
    // If not host, this is a viewer exiting — delegate to leaveStream() to prevent calling host-only APIs!
    if (!wasHost) {
      await leaveStream();
      return;
    }

    isEnding.value = true;
    isLive.value = false;
    isMinimized.value = false;

    String activeStreamId = streamId.value;
    if (activeStreamId.isEmpty) {
      activeStreamId = (activeStreamData['_id'] ?? activeStreamData['id'] ?? activeStreamData['streamId'] ?? '').toString();
    }
    final activeAuctionItemId = auctionItemId.value;

    // 1. Instantly reset stream state variables & stop local timers
    isHost.value = false;
    isLive.value = false;
    isMinimized.value = false;
    isLocalVideoReady.value = false;
    remoteJoined.value = false;
    remoteUid.value = -1;
    auctionActive.value = false;
    streamId.value = "";
    channelName.value = "";
    auctionItemId.value = "";
    currentProductId.value = "";
    currentProductTitle.value = "";
    currentProductImage.value = "";

    LiveStreamServiceBridge.stopLiveService();
    _countdownTimer?.cancel();
    hasAuctionClock.value = false;
    _clearGiveaway();
    _cleanupSocket();

    // 2. Remove ended stream from local memory list & refresh HomeController
    liveStreamsList.removeWhere((s) => (s['_id'] ?? s['id']) == activeStreamId);
    try {
      if (Get.isRegistered<HomeController>()) {
        Get.find<HomeController>().fetchLiveStreams();
      }
    } catch (_) {}

    // 3. Release engine asynchronously in background
    final activeEngine = engine;
    engine = null;
    if (activeEngine != null) {
      Future.microtask(() async {
        try {
          await activeEngine.stopPreview().catchError((_) => null);
          await activeEngine.leaveChannel().catchError((_) => null);
          await activeEngine.release().catchError((_) => null);
        } catch (e) {
          debugPrint("⚠️ Background engine release info: $e");
        }
      });
    }

    // 4. Fire backend status update & socket event in background without blocking UI exit
    if (activeStreamId.isNotEmpty) {
      Future.microtask(() async {
        try {
          if (Get.isRegistered<SocketService>()) {
            Get.find<SocketService>().emitEvent('end-stream', {
              "streamId": activeStreamId,
              "sellerId": sellerId.value,
            });
          }
          final futures = <Future>[];
          if (activeAuctionItemId.isNotEmpty) {
            futures.add(_apiClient.postData("/auctions/item/$activeAuctionItemId/complete", {}));
          }
          futures.add(_apiClient.patchData("${ApiUrl.startStream}/$activeStreamId/status", {'status': 'ended'}));
          await Future.wait(futures);
          debugPrint("✅ Stream status updated to ended on backend DB for $activeStreamId");
        } catch (e) {
          debugPrint("⚠️ Backend endStream status update info: $e");
        }
      });
    }

    // 5. UPDATE 6: Navigate host to PostShowSummaryScreen (metrics, shipping labels, next show) or audience to main
    if (wasHost && activeStreamId.isNotEmpty) {
      try {
        final summaryRes = await _apiClient.getData(ApiUrl.streamSummary(activeStreamId));
        if (summaryRes.statusCode == 200 || summaryRes.statusCode == 201) {
          final resBody = jsonDecode(summaryRes.body);
          final summaryData = resBody['data'] ?? resBody;
          Get.off(() => PostShowSummaryScreen(
            summaryData: Map<String, dynamic>.from(summaryData is Map ? summaryData : {}),
            streamId: activeStreamId,
          ));
          return;
        }
      } catch (e) {
        debugPrint("⚠️ Summary fetch error: $e");
      }
    }

    if (!Get.isRegistered<HomeController>()) {
      Get.put(HomeController());
    }
    Get.offAllNamed('/main');
  }

  Future<bool> _initAndPresentStripePaymentSheet(Map<dynamic, dynamic> data) async {
    try {
      final clientSecret = data['clientSecret']?.toString() ?? '';
      final ephemeralKey = data['ephemeralKey']?.toString() ?? '';
      final customerId = data['customer']?.toString() ?? '';

      final pubKey = data['publishableKey'] ?? data['stripePublishableKey'] ?? data['pk'];
      if (pubKey != null && pubKey.toString().isNotEmpty) {
        Stripe.publishableKey = pubKey.toString();
      } else {
        Stripe.publishableKey = StripeConfig.publishableKey;
      }
      await Stripe.instance.applySettings();

      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          paymentIntentClientSecret: clientSecret,
          customerEphemeralKeySecret: ephemeralKey.isNotEmpty ? ephemeralKey : null,
          customerId: customerId.isNotEmpty ? customerId : null,
          merchantDisplayName: 'AREIS LLC',
          style: ThemeMode.dark,
          appearance: const PaymentSheetAppearance(
            colors: PaymentSheetAppearanceColors(
              primary: Color(0xFF8B9BFF),
              background: Color(0xFF161622),
              componentBackground: Color(0xFF1E1E2C),
              componentText: Colors.white,
              primaryText: Colors.white,
              secondaryText: Colors.white70,
            ),
          ),
        ),
      );

      await Stripe.instance.presentPaymentSheet();
      return true;
    } catch (e) {
      debugPrint("⚠️ [flutter_stripe] PaymentSheet error/cancel: $e");
      return false;
    }
  }

  Future<bool> openStripeUrl(String url) async {
    if (url.isEmpty) return false;
    final uri = Uri.parse(url);
    bool launched = false;
    try {
      launched = await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
    } catch (_) {}
    if (!launched) {
      try {
        launched = await launchUrl(uri, mode: LaunchMode.inAppWebView);
      } catch (_) {}
    }
    if (!launched) {
      try {
        launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      } catch (_) {}
    }
    return launched;
  }

  /// Pays for the win inside the app (address + Stripe PaymentSheet).
  /// Returns true once paid.
  Future<bool> payWinInApp(double amount) async {
    var id = winningPaymentId.value;
    if (id.isEmpty && auctionItemId.value.isNotEmpty) {
      // Older server message without the id: look the win up.
      try {
        final res = await _apiClient.getData('/auctions/wins/unpaid');
        final list = jsonDecode(res.body)['data'];
        if (list is List) {
          for (final w in list) {
            if (w is Map && w['auctionItemId']?.toString() == auctionItemId.value) {
              id = (w['paymentId'] ?? '').toString();
            }
          }
        }
      } catch (_) {}
    }
    if (id.isEmpty) return false;
    winningPaymentId.value = id;
    return WinPaymentService.pay(
      paymentId: id,
      amount: amount,
      productTitle: currentProductTitle.value.isNotEmpty ? currentProductTitle.value : 'Auction item',
    );
  }

  /// Opens the server-made Stripe Checkout page for the auction the viewer won.
  ///
  /// The order itself is created by the server's Stripe webhook once the
  /// payment really succeeds (it ships to the buyer's saved delivery address
  /// and tells the seller). So the app must not record an order or tell the
  /// seller "paid" here: opening the page is not a payment.
  ///
  /// Returns true when the checkout page was opened.
  Future<bool> checkoutAuctionOrder({required double subtotal}) async {
    final url = winningCheckoutUrl.value;
    if (url.isEmpty || !url.startsWith('http')) {
      debugPrint("⚠️ [checkoutAuctionOrder] No checkout link for this win yet.");
      showAppSnackbar(
        "Payment link not ready",
        "Open Purchases to pay for this win.",
        backgroundColor: Colors.orange,
        colorText: Colors.white,
        snackPosition: SnackPosition.BOTTOM,
      );
      return false;
    }
    debugPrint("💳 [checkoutAuctionOrder] Opening checkout: $url");
    final opened = await openStripeUrl(url);
    if (!opened) {
      showAppSnackbar(
        "Couldn't open checkout",
        "Please try again, or pay from Purchases.",
        backgroundColor: Colors.redAccent,
        colorText: Colors.white,
        snackPosition: SnackPosition.BOTTOM,
      );
    }
    return opened;
  }

  Future<void> sendChatMessage(String msg, {required String role}) async {
    if (msg.trim().isEmpty) return;
    final cleanMsg = msg.trim();

    String usernameStr = _getSenderUsername();
    String avatarUrl = "";
    try {
      avatarUrl = Get.find<ProfileController>().profileImageUrl.value;
    } catch (_) {}

    final userFormatted = usernameStr.startsWith('@') ? usernameStr : '@$usernameStr';

    // Optimistic local bubble; the server echo fills in messageId.
    final clientId = "${DateTime.now().microsecondsSinceEpoch}";
    chatMessages.add({
      "user": userFormatted,
      "msg": cleanMsg,
      "role": role,
      "userAvatar": avatarUrl,
      "clientId": clientId,
      "likes": "0",
      "likedByMe": "false",
    });

    try {
      final socketService = Get.find<SocketService>();
      if (!await socketService.ensureConnected()) {
        _markChatFailed(clientId);
        showAppSnackbar("Message not sent", "You're offline. Check your connection and try again.", backgroundColor: Colors.orange);
        return;
      }
      // After a reconnect make sure we are (re)joined to this stream's room.
      socketService.emitEvent('join-stream', {"streamId": streamId.value});
      socketService.emitEvent('stream-chat', {
        "streamId": streamId.value,
        "message": cleanMsg,
        "clientId": clientId,
      });
    } catch (e) {
      debugPrint("❌ Failed to send comment: $e");
      _markChatFailed(clientId);
    }
  }

  void _markChatFailed(String clientId) {
    final i = chatMessages.indexWhere((m) => m['clientId'] == clientId);
    if (i >= 0) {
      chatMessages.removeAt(i);
    }
  }

  void _handleStreamChatEvent(dynamic data) {
    if (data is! Map) return;
    try {
      final d = Map<String, dynamic>.from(data);
      if ((d['streamId'] ?? '').toString() != streamId.value) return;
      final messageId = (d['messageId'] ?? '').toString();
      final clientId = (d['clientId'] ?? '').toString();
      final user = d['user'] is Map ? Map<String, dynamic>.from(d['user']) : <String, dynamic>{};
      final senderId = (user['_id'] ?? '').toString();
      final myId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);

      // Our own message: attach the server id to the optimistic bubble.
      if (clientId.isNotEmpty) {
        final i = chatMessages.indexWhere((m) => m['clientId'] == clientId);
        if (i >= 0) {
          final m = Map<String, String>.from(chatMessages[i]);
          m['messageId'] = messageId;
          chatMessages[i] = m;
          return;
        }
      }
      if (messageId.isNotEmpty && chatMessages.any((m) => m['messageId'] == messageId)) return;

      final name = (user['name'] ?? 'User').toString();
      final isFromHost = senderId.isNotEmpty && senderId == sellerId.value;
      chatMessages.add({
        "user": name.startsWith('@') ? name : '@$name',
        "msg": (d['message'] ?? '').toString(),
        "role": isFromHost ? "host" : (senderId == myId ? (isHost.value ? "host" : "viewer") : "viewer"),
        "userAvatar": (user['image'] ?? '').toString(),
        "messageId": messageId,
        "likes": (d['likes'] ?? 0).toString(),
        "likedByMe": "false",
      });
      if (chatMessages.length > 200) chatMessages.removeRange(0, chatMessages.length - 200);
    } catch (e) {
      debugPrint("❌ [_handleStreamChatEvent] $e");
    }
  }

  /// Recent comments sent when we join, so newcomers can read the conversation.
  /// Placed before anything already on screen, skipping ones we already have.
  void _handleChatHistoryEvent(dynamic data) {
    if (data is! Map) return;
    try {
      if ((data['streamId'] ?? '').toString() != streamId.value) return;
      final list = data['messages'];
      if (list is! List) return;
      final myId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final have = chatMessages.map((m) => m['messageId'] ?? '').where((id) => id.isNotEmpty).toSet();
      final history = <Map<String, String>>[];
      for (final raw in list) {
        if (raw is! Map) continue;
        final d = Map<String, dynamic>.from(raw);
        final messageId = (d['messageId'] ?? '').toString();
        if (messageId.isEmpty || have.contains(messageId)) continue;
        final user = d['user'] is Map ? Map<String, dynamic>.from(d['user']) : <String, dynamic>{};
        final senderId = (user['_id'] ?? '').toString();
        final name = (user['name'] ?? 'User').toString();
        final isFromHost = senderId.isNotEmpty && senderId == sellerId.value;
        history.add({
          "user": name.startsWith('@') ? name : '@$name',
          "msg": (d['message'] ?? '').toString(),
          "role": isFromHost ? "host" : (senderId == myId && isHost.value ? "host" : "viewer"),
          "userAvatar": (user['image'] ?? '').toString(),
          "messageId": messageId,
          "likes": (d['likes'] ?? 0).toString(),
          "likedByMe": d['likedByMe'] == true ? "true" : "false",
        });
      }
      if (history.isNotEmpty) chatMessages.insertAll(0, history);
    } catch (e) {
      debugPrint("❌ [_handleChatHistoryEvent] $e");
    }
  }

  void _handleChatLikedEvent(dynamic data) {
    if (data is! Map) return;
    final messageId = (data['messageId'] ?? '').toString();
    final i = chatMessages.indexWhere((m) => m['messageId'] == messageId);
    if (i < 0) return;
    final m = Map<String, String>.from(chatMessages[i]);
    m['likes'] = (data['likes'] ?? 0).toString();
    if ((data['userId'] ?? '').toString() == SharePrefsHelper.getString(SharePrefsHelper.userIdKey)) {
      m['likedByMe'] = data['liked'] == true ? "true" : "false";
    }
    chatMessages[i] = m;
  }

  void _handleStreamChatError(dynamic data) {
    final clientId = data is Map ? (data['clientId'] ?? '').toString() : '';
    if (clientId.isNotEmpty) _markChatFailed(clientId);
    final msg = data is Map ? (data['message'] ?? '').toString() : '';
    showAppSnackbar("Message not sent", msg.isNotEmpty ? msg : "Please try again.", backgroundColor: Colors.orange);
  }

  /// Like / unlike a comment. Optimistic, then the server broadcasts the real count.
  void toggleCommentLike(int index) {
    if (index < 0 || index >= chatMessages.length) return;
    final m = Map<String, String>.from(chatMessages[index]);
    final messageId = m['messageId'] ?? '';
    if (messageId.isEmpty) return;
    final liked = m['likedByMe'] == 'true';
    final likes = int.tryParse(m['likes'] ?? '0') ?? 0;
    m['likedByMe'] = liked ? 'false' : 'true';
    m['likes'] = (liked ? (likes - 1).clamp(0, 1 << 30) : likes + 1).toString();
    chatMessages[index] = m;
    try {
      Get.find<SocketService>().emitEvent('stream-chat-like', {
        "streamId": streamId.value,
        "messageId": messageId,
      });
    } catch (_) {}
  }

  // One like per user per show. Later taps still float a heart locally but
  // don't change the count; the server enforces this too.
  void sendLike() {
    triggerFloatingHeart();
    if (isLiked.value || streamId.value.isEmpty) return;
    isLiked.value = true;
    likeCount.value++;
    try {
      if (Get.isRegistered<SocketService>()) {
        Get.find<SocketService>().emitEvent('stream-reaction', {
          'streamId': streamId.value,
          'reactionType': 'heart',
        });
      }
    } catch (e) {
      debugPrint("❌ Failed to emit stream-reaction: $e");
    }
  }

  void _handleLikeStateEvent(dynamic data) {
    if (data is! Map) return;
    if (data['streamId']?.toString() != streamId.value) return;
    if (data['liked'] == true) isLiked.value = true;
    final lc = int.tryParse('${data['likesCount'] ?? ''}');
    if (lc != null) likeCount.value = lc;
  }

  /// Clears everything that belongs to a single show so nothing leaks into
  /// the next stream (controller is a permanent singleton).
  void _resetPerStreamState() {
    // A new show must not inherit the last show's auction or "you won" screen.
    _winConfirmTimer?.cancel();
    showWinnerOverlay.value = false;
    isCalculatingResult.value = false;
    isUnsold.value = false;
    lastBidderId.value = '';
    lastBidderName.value = '';
    winningCheckoutUrl.value = '';
    winningPaymentId.value = '';
    winConfirmed.value = false;
    winAutoPaidTotal.value = 0.0;
    winConfirmFailed.value = false;
    auctionActive.value = false;
    _countdownTimer?.cancel();
    _auctionDeadline = null;
    _lastServerClockSync = null;
    hasAuctionClock.value = false;
    auctionItemId.value = '';
    currentBidPrice.value = 0.0;
    isFollowingHost.value = false;
    isLiked.value = false;
    likeCount.value = 0;
    // A new show starts with its own conversation (its history is sent on join).
    chatMessages.clear();
    streamInventoryItems.clear();
    currentProductIsGiveaway.value = false;
    giveawayPrizeName.value = '';
    _clearGiveaway();
    lotShipping.value = null;
    showTipBanner.value = false;
    totalTipsReceived.value = 0.0;
    tipCountReceived.value = 0;
  }

  // ─── TIPPING SYSTEM (Feature 5) ──────────────────────────────────────────

  void _handleStreamTipEvent(dynamic data) {
    if (data == null) return;
    try {
      final tipMap = (data is String)
          ? Map<String, dynamic>.from(jsonDecode(data))
          : Map<String, dynamic>.from(data as Map);

      triggerTipCelebration(tipMap);

      final sender = (tipMap['sender'] is Map) ? tipMap['sender'] as Map : {};
      final senderName = sender['name']?.toString() ?? tipMap['senderName']?.toString() ?? 'A Supporter';
      final amount = double.tryParse(tipMap['amount']?.toString() ?? '0') ?? 0.0;
      final msg = tipMap['message']?.toString() ?? '';

      final chatLine = '💛 Tipped \$${amount.toStringAsFixed(2)}!${msg.isNotEmpty ? ' "$msg"' : ''}';
      chatMessages.add({
        "user": senderName,
        "message": chatLine,
        "isTip": "true",
      });

      // Fire celebratory floating hearts
      for (int i = 0; i < 6; i++) {
        Future.delayed(Duration(milliseconds: i * 150), () {
          triggerFloatingHeart();
        });
      }
    } catch (e) {
      debugPrint("❌ [_handleStreamTipEvent] error: $e");
    }
  }

  void triggerTipCelebration(Map<String, dynamic> tipData) {
    latestTip.assignAll(tipData);
    final amount = double.tryParse(tipData['amount']?.toString() ?? '0') ?? 0.0;
    totalTipsReceived.value += amount;
    tipCountReceived.value += 1;
    showTipBanner.value = true;
    _tipBannerTimer?.cancel();
    _tipBannerTimer = Timer(const Duration(seconds: 6), () {
      showTipBanner.value = false;
    });
  }

  Future<void> loadSavedCards() async {
    isLoadingCards.value = true;
    try {
      final res = await _apiClient.getData(ApiUrl.paymentMethods);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final rawData = body['data'];
        List<Map<String, dynamic>> list = [];
        if (rawData is List) {
          list = rawData.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        } else if (rawData is Map && rawData['methods'] is List) {
          list = (rawData['methods'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        }
        savedCards.assignAll(list);
        if (list.isNotEmpty && selectedPaymentMethodId.value.isEmpty) {
          final def = list.firstWhere((c) => c['isDefault'] == true, orElse: () => list.first);
          selectedPaymentMethodId.value = def['id']?.toString() ?? "";
        }
      }
    } catch (_) {} finally {
      isLoadingCards.value = false;
    }
  }

  Future<bool> sendTip({
    required double amount,
    String? message,
    String? paymentMethodId,
  }) async {
    if (amount < 1.0) {
      showAppSnackbar("Invalid Amount", "Minimum tip amount is \$1.00", snackPosition: SnackPosition.BOTTOM);
      return false;
    }
    isSendingTip.value = true;
    try {
      final payload = {
        "streamId": streamId.value,
        "amount": amount,
        if (paymentMethodId != null && paymentMethodId.isNotEmpty)
          "paymentMethodId": paymentMethodId,
        if (message != null && message.trim().isNotEmpty)
          "message": message.trim(),
      };

      final response = await _apiClient.postData(ApiUrl.createTipIntent, payload);
      if (response.statusCode == 200 || response.statusCode == 201) {
        final body = jsonDecode(response.body);
        final data = body['data'] is Map ? body['data'] : body;

        // 1. Saved Card 1-Tap Success
        if (data['status'] == 'succeeded') {
          showAppSnackbar(
            "Tip Sent! 🎉",
            "You tipped \$${amount.toStringAsFixed(2)} — 100% goes to the host! Thank you for your support.",
            backgroundColor: const Color(0xFF22C55E),
            colorText: Colors.white,
            snackPosition: SnackPosition.BOTTOM,
            duration: const Duration(seconds: 4),
          );
          return true;
        }

        // 2. Stripe PaymentSheet
        if (data['clientSecret'] != null) {
          final clientSecret = data['clientSecret'].toString();
          final ephemeralKey = data['ephemeralKey']?.toString();
          final customerId = data['customerId']?.toString();
          final serverKey = data['publishableKey']?.toString() ?? '';
          final pubKey = serverKey.isNotEmpty ? serverKey : StripeConfig.publishableKey;

          Stripe.publishableKey = pubKey;
          await Stripe.instance.applySettings();
          // Tips are direct charges on the host's connected account.
          await StripeAccountScope.apply(data['stripeAccountId']?.toString());

          await Stripe.instance.initPaymentSheet(
            paymentSheetParameters: SetupPaymentSheetParameters(
              paymentIntentClientSecret: clientSecret,
              customerEphemeralKeySecret: ephemeralKey,
              customerId: customerId,
              merchantDisplayName: 'AREIS Tip',
              style: ThemeMode.dark,
              appearance: const PaymentSheetAppearance(
                colors: PaymentSheetAppearanceColors(
                  primary: Color(0xFF8B9BFF),
                  background: Color(0xFF161622),
                  componentBackground: Color(0xFF1E1E2C),
                  componentText: Colors.white,
                  primaryText: Colors.white,
                  secondaryText: Colors.white70,
                ),
              ),
            ),
          );

          await Stripe.instance.presentPaymentSheet();

          final confirmPayload = {
            "streamId": streamId.value,
            "paymentIntentId": (data['paymentIntentId'] ?? clientSecret.split('_secret_').first).toString(),
            "amount": amount,
            if (message != null && message.trim().isNotEmpty)
              "message": message.trim(),
          };
          await _apiClient.postData(ApiUrl.confirmTip, confirmPayload);

          showAppSnackbar(
            "Tip Sent! 🎉",
            "You tipped \$${amount.toStringAsFixed(2)} — 100% goes to the host! Thank you for your support.",
            backgroundColor: const Color(0xFF22C55E),
            colorText: Colors.white,
            snackPosition: SnackPosition.BOTTOM,
            duration: const Duration(seconds: 4),
          );
          return true;
        }
      } else {
        final body = jsonDecode(response.body);
        showAppSnackbar("Tip Failed", body['message'] ?? "Could not process tip", snackPosition: SnackPosition.BOTTOM);
      }
    } on StripeException catch (e) {
      if (e.error.code != FailureCode.Canceled) {
        showAppSnackbar("Payment Error", e.error.localizedMessage ?? "Stripe payment failed", snackPosition: SnackPosition.BOTTOM);
      }
    } catch (e) {
      debugPrint("❌ [sendTip] error: $e");
      showAppSnackbar("Tip Failed", "Payment could not be completed. Please try again.", snackPosition: SnackPosition.BOTTOM);
    } finally {
      await StripeAccountScope.clear();
      isSendingTip.value = false;
    }
    return false;
  }

  @override
  void onClose() {
    try {
      WidgetsBinding.instance.removeObserver(this);
    } catch (_) {}
    
    try {
      LiveStreamServiceBridge.stopLiveService();
    } catch (_) {}

    _countdownTimer?.cancel();
    _giveawayTimer?.cancel();
    _socketWorker?.dispose();
    _cleanupSocket();

    try {
      engine?.leaveChannel();
      engine?.release();
      engine = null;
    } catch (e) {
      debugPrint("⚠️ Agora engine release error: $e");
    }

    super.onClose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    super.didChangeAppLifecycleState(state);

    // Phones cut the connection in the background: reconnect right away on
    // return and catch up, instead of waiting for the next retry.
    if (state == AppLifecycleState.resumed && isLive.value && _joinedSocketStreamId.isNotEmpty) {
      final socketService = Get.find<SocketService>();
      if (socketService.isConnected.value) {
        resyncLiveRoom();
      } else {
        socketService.ensureConnected();
      }
    }
    
    // Only care if active host stream
    if (!isLive.value || !isHost.value) return;

    if (state == AppLifecycleState.paused) {
      debugPrint("📱 Host app paused - starting foreground service...");
      LiveStreamServiceBridge.startLiveService();
      // PiP state arrives a moment after `paused`; only stop sending video if
      // the app really went to the background (not into PiP).
      Future.delayed(const Duration(milliseconds: 600), () {
        if (!isInPiP.value && isLive.value && isHost.value) {
          engine?.muteLocalVideoStream(true);
        }
      });
    } else if (state == AppLifecycleState.resumed) {
      debugPrint("📱 Host app resumed - stopping foreground service...");
      LiveStreamServiceBridge.stopLiveService();
      // Restore video preview if camera is on
      if (isCameraOn.value) {
        engine?.muteLocalVideoStream(false);
      }
    }
  }
}
