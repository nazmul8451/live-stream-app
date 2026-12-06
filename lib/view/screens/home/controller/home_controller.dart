import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/helpers/user_cache.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/saved_items_service.dart';
import '../../../../data/services/socket_service.dart';
import '../../../../global/helper/auth_guard.dart';
import '../../trade_voting/model/trade_vote_model.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';

class HomeController extends GetxController {
  final ApiClient _apiClient = Get.find<ApiClient>();

  var selectedCategoryIndex = 0.obs;
  final RxString fullName = "User".obs;

  /// Browsing without an account. A guest has never been here before, so the
  /// header must not greet them back by a name they never gave.
  final RxBool isGuestUser = false.obs;
  final RxString userAvatarUrl = "".obs;
  final RxString myUserId = "".obs;
  final RxBool isLoading = false.obs;

  final RxList<LiveItemModel> liveItems = <LiveItemModel>[].obs;
  final RxList<LiveItemModel> celebrityLiveItems = <LiveItemModel>[].obs;

  // Dynamic Products List
  final RxList<Map<String, dynamic>> products = <Map<String, dynamic>>[].obs;
  final RxBool isProductsLoading = false.obs;

  // Products Pagination State
  final RxInt currentProductPage = 1.obs;
  final RxBool hasMoreProducts = true.obs;
  final RxBool isMoreProductsLoading = false.obs;
  final int productLimit = 10;

  // Home Top Filter Tabs ("All", "Live Shows", "Trade Market")
  final List<String> homeFilters = const ["All", "Live Shows", "Trade Market"];
  final RxInt selectedHomeFilter = 0.obs;

  void changeHomeFilter(int index) {
    selectedHomeFilter.value = index;
  }

  // Dynamic Category Items & Titles List
  final RxList<HomeCategoryItem> categoriesList = <HomeCategoryItem>[
    HomeCategoryItem(id: "", name: "All"),
  ].obs;

  final RxList<String> categories = <String>[
    "All",
    "Collectibles",
    "Streetwear",
    "Sneakers",
    "Watches",
    "Art",
  ].obs;

  // In-Memory Category Cache: cacheKey -> List of products
  final Map<String, List<Map<String, dynamic>>> _categoryProductsCache = {};

  String _getCacheKey(int index) {
    if (index >= 0 && index < categoriesList.length) {
      final cat = categoriesList[index];
      if (cat.id.isNotEmpty) return cat.id;
      if (cat.name.isNotEmpty) return cat.name;
    }
    return "All";
  }

  final RxInt unreadNotificationCount = 0.obs;

  // ─── DYNAMIC EXCLUSIVE GIVEAWAY STATE ───
  final RxBool isGiveawayLoading = false.obs;
  final RxBool isGiveawayEntered = false.obs;
  final RxBool isEnteringGiveaway = false.obs;
  final RxMap<String, dynamic> giveawayConfig = <String, dynamic>{}.obs;
  final RxString giveawayEnteredAt = "".obs;
  final RxList<dynamic> giveawayWinners = <dynamic>[].obs;

  String get giveawayTitle {
    final t = giveawayConfig['title']?.toString();
    if (t != null && t.trim().isNotEmpty) return t;
    return "Exclusive Giveaway";
  }

  String get giveawayPrizeTitle {
    final pt = giveawayConfig['prizeTitle']?.toString();
    if (pt != null && pt.trim().isNotEmpty) return pt;
    final t = giveawayConfig['title']?.toString();
    if (t != null && t.trim().isNotEmpty) return t;
    return giveawayTitle;
  }

  String get giveawayDescription {
    final d = giveawayConfig['description']?.toString();
    if (d != null && d.trim().isNotEmpty) return d;
    return "Enter for a chance to win!";
  }

  String get giveawayPrizeImage {
    return (giveawayConfig['prizeImage'] ?? giveawayConfig['bannerUrl'] ?? giveawayConfig['image'] ?? '').toString();
  }

  String get giveawayDrawDateFormatted {
    final raw = giveawayConfig['drawDate']?.toString();
    if (raw == null || raw.isEmpty) return "To be announced";
    try {
      final dt = DateTime.parse(raw).toLocal();
      final months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      final month = months[dt.month - 1];
      final day = dt.day;
      String suffix = "th";
      if (day == 1 || day == 21 || day == 31) {
        suffix = "st";
      } else if (day == 2 || day == 22) {
        suffix = "nd";
      } else if (day == 3 || day == 23) {
        suffix = "rd";
      }
      return "$month $day$suffix";
    } catch (_) {
      return raw;
    }
  }

  bool get isGiveawayActive {
    // No giveaway from the server means none is running: never show a placeholder prize.
    if (giveawayConfig.isEmpty) return false;
    return giveawayConfig['isActive'] == true || giveawayConfig['isActive'] == 'true';
  }

  String get giveawayEnteredAtFormatted {
    final raw = giveawayEnteredAt.value;
    if (raw.isEmpty) return "";
    try {
      final dt = DateTime.parse(raw).toLocal();
      final months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      final month = months[dt.month - 1];
      final hour = dt.hour > 12 ? dt.hour - 12 : (dt.hour == 0 ? 12 : dt.hour);
      final ampm = dt.hour >= 12 ? "PM" : "AM";
      final minute = dt.minute.toString().padLeft(2, '0');
      return "$month ${dt.day}, $hour:$minute $ampm";
    } catch (_) {
      return raw;
    }
  }

  // Search state for Discover-in-Home feature
  final TextEditingController searchController = TextEditingController();
  final RxString searchQuery = "".obs;
  bool get isSearching => searchQuery.value.trim().isNotEmpty;

  // Recent Trades (Who Won The Trade?) Voting Feature
  final RxInt currentTradeIndex = 0.obs;
  final RxBool isRecentTradesLoading = false.obs;
  final RxList<TradeVoteModel> recentTrades = <TradeVoteModel>[].obs;

  Future<void> fetchRecentTrades() async {
    isRecentTradesLoading.value = true;
    try {
      final endpoint = "${ApiUrl.tradeVotesFeed}?page=1&limit=5";
      final response = await _apiClient.getData(endpoint);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] == true && data['data'] is List) {
          final List rawList = data['data'];
          final List<TradeVoteModel> items = rawList
              .map((item) => TradeVoteModel.fromJson(item as Map<String, dynamic>))
              .toList();
          // An empty feed hides the section; it must not fall back to sample trades.
          recentTrades.assignAll(items);
          currentTradeIndex.value = 0;
        }
      }
    } catch (e) {
      debugPrint("Error fetching recent trade votes on Home: $e");
    } finally {
      isRecentTradesLoading.value = false;
    }
  }

  Future<void> voteOnTrade(TradeVoteModel trade, String option) async {
    final isGuest = SharePrefsHelper.isGuest ||
        SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isEmpty;
    if (isGuest) {
      AuthGuard.showAuthPrompt(
        title: "Sign In Required",
        message: "Sign in or create an account to participate in community trade voting!",
      );
      return;
    }

    if (trade.hasVoted.value || trade.isVoting.value) return;

    // If this is a demo placeholder card (because live database has 0 trades right now),
    // simulate the vote locally so developers can test the full UI without a 400 server error!
    final isRealMongoId = RegExp(r'^[0-9a-fA-F]{24}$').hasMatch(trade.id);
    if (!isRealMongoId || trade.id == "65f123abc456789012345678" || trade.id.startsWith("trade_")) {
      trade.hasVoted.value = true;
      trade.votedOption.value = option;
      if (option == "A") {
        trade.votesA.value += 1;
      } else {
        trade.votesB.value += 1;
      }
      final sum = trade.votesA.value + trade.votesB.value;
      trade.totalVotes.value = sum;
      if (sum > 0) {
        trade.percentageA.value = ((trade.votesA.value / sum) * 100).round();
        trade.percentageB.value = 100 - trade.percentageA.value;
      }
      _showToast("Demo vote simulated locally (Backend has 0 active trades yet)", isError: false);
      return;
    }

    trade.isVoting.value = true;

    try {
      final endpoint = ApiUrl.castTradeVote(trade.id);
      final response = await _apiClient.postData(endpoint, {"option": option});

      switch (response.statusCode) {
        case 200:
          final resData = jsonDecode(response.body);
          if (resData['data'] != null && resData['data'] is Map<String, dynamic>) {
            trade.updateWithVoteResult(resData['data']);
          } else {
            trade.hasVoted.value = true;
            trade.votedOption.value = option;
            if (option == "A") {
              trade.votesA.value += 1;
            } else {
              trade.votesB.value += 1;
            }
            final sum = trade.votesA.value + trade.votesB.value;
            trade.totalVotes.value = sum;
            if (sum > 0) {
              trade.percentageA.value = ((trade.votesA.value / sum) * 100).round();
              trade.percentageB.value = 100 - trade.percentageA.value;
            }
          }
          _showToast("Vote cast successfully!", isError: false);
          break;

        case 400:
          try {
            final body = jsonDecode(response.body);
            final msg = (body['message'] ?? body['error'] ?? "This vote is no longer active.").toString();
            // If it is a demo placeholder card (since live backend currently has 0 trades),
            // allow local simulation so user can test the interactive UI flow
            if (trade.id == "65f123abc456789012345678" || trade.id.startsWith("trade_")) {
              trade.hasVoted.value = true;
              trade.votedOption.value = option;
              if (option == "A") {
                trade.votesA.value += 1;
              } else {
                trade.votesB.value += 1;
              }
              final sum = trade.votesA.value + trade.votesB.value;
              trade.totalVotes.value = sum;
              if (sum > 0) {
                trade.percentageA.value = ((trade.votesA.value / sum) * 100).round();
                trade.percentageB.value = 100 - trade.percentageA.value;
              }
              _showToast("Demo vote simulated locally (Backend has 0 active trades yet)", isError: false);
              break;
            }
            _showToast(msg.isNotEmpty ? msg : "This vote is no longer active.");
          } catch (_) {
            _showToast("This vote is no longer active.");
          }
          break;

        case 401:
          AuthGuard.showAuthPrompt(
            title: "Sign In Required",
            message: "Your session has expired. Sign in to vote on trades!",
          );
          break;

        case 403:
          _showToast("You can't vote on your own trade.");
          break;

        case 409:
          _showToast("You've already voted on this trade!");
          trade.hasVoted.value = true;
          break;

        case 404:
          recentTrades.removeWhere((item) => item.id == trade.id);
          if (currentTradeIndex.value >= recentTrades.length && recentTrades.isNotEmpty) {
            currentTradeIndex.value = recentTrades.length - 1;
          }
          break;

        default:
          final body = jsonDecode(response.body);
          final msg = (body['message'] ?? body['error'] ?? "Failed to cast vote").toString();
          _showToast(msg);
          break;
      }
    } catch (e) {
      _showToast("Unable to submit vote. Please try again.");
    } finally {
      trade.isVoting.value = false;
    }
  }

  void _showToast(String message, {bool isError = true}) {
    showAppSnackbar(
      isError ? "Notice" : "Success",
      message,
      snackPosition: SnackPosition.BOTTOM,
      backgroundColor: isError ? const Color(0xFFE53935) : const Color(0xFF22C55E),
      colorText: Colors.white,
      margin: EdgeInsets.all(16.w),
      borderRadius: 12.r,
      duration: const Duration(seconds: 3),
    );
  }

  void nextTrade() {
    if (recentTrades.isEmpty) return;
    currentTradeIndex.value = (currentTradeIndex.value + 1) % recentTrades.length;
  }

  void prevTrade() {
    if (recentTrades.isEmpty) return;
    currentTradeIndex.value = (currentTradeIndex.value - 1 + recentTrades.length) % recentTrades.length;
  }

  void clearSearch() {
    searchController.clear();
    searchQuery.value = "";
  }

  @override
  void onInit() {
    super.onInit();
    isGuestUser.value = SharePrefsHelper.isGuest ||
        SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isEmpty;
    // Prefer the real name; 'userName' holds the handle.
    final cachedFull = SharePrefsHelper.getString('fullName');
    final cachedName = cachedFull.isNotEmpty ? cachedFull : SharePrefsHelper.getString('userName');
    if (cachedName.isNotEmpty) {
      fullName.value = cachedName.split(" ").first;
    }

    // Instant load from cache if available
    if (_categoryProductsCache.containsKey("All") && _categoryProductsCache["All"]!.isNotEmpty) {
      products.assignAll(_categoryProductsCache["All"]!);
    }

    // High-speed parallel fetching for all Home components
    Future.wait([
      fetchProfileData(),
      fetchLiveStreams(),
      fetchScheduledShows(),
      fetchSavedShows(),
      SavedItemsService.to.load(),
      fetchCategories(),
      fetchProducts(showLoading: products.isEmpty),
      fetchUnreadNotificationCount(),
      fetchRecentTrades(),
      fetchGiveawayData(),
    ]);
    _startLiveAutoRefresh();
  }

  // ── Keep "Live now" current without pulling to refresh ──────────────────
  // 1. The server announces whenever any show starts or ends.
  // 2. Every 30 seconds as a fallback (viewer counts, missed signals).
  // 3. Whenever the app comes back to the foreground.
  Timer? _livePollTimer;
  Timer? _liveDebounce;
  AppLifecycleListener? _lifecycle;

  void _onLiveListChanged(dynamic _) {
    // Several shows can change at once; refresh once after they settle.
    _liveDebounce?.cancel();
    _liveDebounce = Timer(const Duration(milliseconds: 400), _refreshLiveLists);
  }

  /// The server says how many are watching a show right now: update its card
  /// in place, so the number is real before anyone taps in.
  void _onViewerCount(dynamic data) {
    if (data is! Map) return;
    final id = (data['streamId'] ?? '').toString();
    final count = data['viewersCount'];
    if (id.isEmpty || count is! num) return;
    LiveItemModel? withCount(LiveItemModel item) {
      final raw = item.raw;
      if (raw == null || (raw['_id'] ?? raw['id'])?.toString() != id) return null;
      if (item.viewers == '${count.toInt()}') return null;
      return LiveItemModel(
        title: item.title,
        curator: item.curator,
        viewers: '${count.toInt()}',
        image: item.image,
        curatorAvatar: item.curatorAvatar,
        raw: {...raw, 'viewersCount': count.toInt()},
        isCelebrity: item.isCelebrity,
        description: item.description,
      );
    }
    for (final list in [liveItems, celebrityLiveItems]) {
      for (var i = 0; i < list.length; i++) {
        final next = withCount(list[i]);
        if (next != null) list[i] = next;
      }
    }
  }

  void _refreshLiveLists() {
    fetchLiveStreams().catchError((e) => Get.log("Live auto-refresh error: $e"));
    fetchScheduledShows().catchError((e) => Get.log("Scheduled auto-refresh error: $e"));
  }

  void _startLiveAutoRefresh() {
    try {
      if (Get.isRegistered<SocketService>()) {
        Get.find<SocketService>().on('live-streams-changed', _onLiveListChanged);
        Get.find<SocketService>().on('live-viewer-count', _onViewerCount);
      }
    } catch (e) {
      Get.log("Live list listener error: $e");
    }
    _livePollTimer?.cancel();
    _livePollTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      fetchLiveStreams().catchError((e) => Get.log("Live poll error: $e"));
    });
    _lifecycle ??= AppLifecycleListener(onResume: _refreshLiveLists);
  }

  @override
  void onClose() {
    _livePollTimer?.cancel();
    _liveDebounce?.cancel();
    _lifecycle?.dispose();
    try {
      if (Get.isRegistered<SocketService>()) {
        Get.find<SocketService>().off('live-streams-changed', _onLiveListChanged);
        Get.find<SocketService>().off('live-viewer-count', _onViewerCount);
      }
    } catch (_) {}
    super.onClose();
  }

  Future<void> fetchGiveawayData() async {
    isGiveawayLoading.value = true;
    try {
      final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);

      // Fetch config, status, and winners in parallel
      await Future.wait([
        // 1. Giveaway config
        _apiClient.getData(ApiUrl.giveawayConfig).then((res) {
          if (res.statusCode == 200 || res.statusCode == 201) {
            final body = jsonDecode(res.body);
            if (body['success'] == true && body['data'] is Map) {
              giveawayConfig.assignAll(Map<String, dynamic>.from(body['data']));
            }
          }
        }).catchError((e) {
          Get.log("Giveaway config error: $e");
          return null;
        }),

        // 2. User's entry status (if logged in)
        if (token.isNotEmpty)
          _apiClient.getData(ApiUrl.giveawayMyStatus).then((statusRes) {
            if (statusRes.statusCode == 200 || statusRes.statusCode == 201) {
              final body = jsonDecode(statusRes.body);
              final data = body['data'] is Map ? body['data'] : body;
              if (data is Map) {
                isGiveawayEntered.value = data['hasEntered'] == true ||
                    data['hasEntered'] == 'true' ||
                    data['hasEntered'] == 1 ||
                    data['isEntered'] == true ||
                    data['isEntered'] == 'true' ||
                    data['isEntered'] == 1;
                giveawayEnteredAt.value = (data['enteredAt'] ?? '').toString();
                final cfg = data['config'] ?? data['giveaway'];
                if (cfg is Map && (giveawayConfig.isEmpty || giveawayConfig['prizeTitle'] == null)) {
                  giveawayConfig.assignAll(Map<String, dynamic>.from(cfg));
                }
              }
            }
          }).catchError((e) {
            Get.log("Giveaway status error: $e");
            return null;
          }),

        // 3. Giveaway winners
        _apiClient.getData(ApiUrl.giveawayWinners).then((winRes) {
          if (winRes.statusCode == 200 || winRes.statusCode == 201) {
            final body = jsonDecode(winRes.body);
            final rawWins = body['data'] ?? body['winners'];
            if (rawWins is List) {
              giveawayWinners.assignAll(rawWins);
            }
          }
        }).catchError((e) {
          Get.log("Giveaway winners error: $e");
          return null;
        }),
      ]);
    } catch (e) {
      Get.log("❌ [Giveaway] Error loading giveaway data: $e");
    } finally {
      isGiveawayLoading.value = false;
    }
  }

  Future<void> enterGiveaway() async {
    if (isEnteringGiveaway.value) return;

    if (isGiveawayEntered.value) {
      showAppSnackbar(
        "Already Entered! 🎉",
        "You're already in the draw! Winner will be announced on $giveawayDrawDateFormatted.",
        backgroundColor: const Color(0xFF10B981),
        colorText: Colors.white,
        snackPosition: SnackPosition.BOTTOM,
        margin: EdgeInsets.all(16.r),
        duration: const Duration(seconds: 4),
      );
      return;
    }

    AuthGuard.check(
      title: "Sign in to Enter Giveaway",
      message: "Guest mode is browse-only. Sign in or create an account to enter exclusive giveaways.",
      onAuthorized: () async {
        isEnteringGiveaway.value = true;
        try {
          final res = await _apiClient.postData(ApiUrl.giveawayEnter, jsonEncode({}));
          final body = jsonDecode(res.body);

          if (res.statusCode == 200 || res.statusCode == 201) {
            isGiveawayEntered.value = true;
            giveawayEnteredAt.value = DateTime.now().toIso8601String();
            final msg = body['message']?.toString() ?? "Successfully entered the $giveawayTitle!";
            showAppSnackbar(
              "You're Entered! 🎉",
              "$msg Winner will be drawn on $giveawayDrawDateFormatted.",
              backgroundColor: const Color(0xFF10B981),
              colorText: Colors.white,
              snackPosition: SnackPosition.BOTTOM,
              margin: EdgeInsets.all(16.r),
              duration: const Duration(seconds: 4),
            );
          } else if (res.statusCode == 409 ||
              (res.statusCode == 400 &&
                  (body['message']?.toString().toLowerCase().contains("already") ?? false))) {
            // Backend returned 409 Conflict: Already entered
            isGiveawayEntered.value = true;
            final msg = body['message']?.toString() ?? "You're already entered in this giveaway!";
            showAppSnackbar(
              "You're Entered! 🎉",
              "$msg Winner will be drawn on $giveawayDrawDateFormatted.",
              backgroundColor: const Color(0xFF10B981),
              colorText: Colors.white,
              snackPosition: SnackPosition.BOTTOM,
              margin: EdgeInsets.all(16.r),
              duration: const Duration(seconds: 4),
            );
          } else if (res.statusCode == 400) {
            final msg = body['message']?.toString() ?? "Could not enter giveaway.";
            showAppSnackbar(
              "Giveaway Notice",
              msg,
              backgroundColor: const Color(0xFFF59E0B),
              colorText: Colors.white,
              snackPosition: SnackPosition.BOTTOM,
              margin: EdgeInsets.all(16.r),
            );
          } else if (res.statusCode == 401) {
            AuthGuard.showAuthPrompt(
              title: "Sign in Required",
              message: "Your session has expired. Please sign in to enter the giveaway.",
            );
          } else {
            final msg = body['message']?.toString() ?? "Failed to enter giveaway. Please try again.";
            showAppSnackbar(
              "Error",
              msg,
              backgroundColor: const Color(0xFFEF4444),
              colorText: Colors.white,
              snackPosition: SnackPosition.BOTTOM,
              margin: EdgeInsets.all(16.r),
            );
          }
        } catch (e) {
          Get.log("❌ [Giveaway] Error entering giveaway: $e");
          showAppSnackbar(
            "Connection Error",
            "Could not connect to the server. Please check your internet connection.",
            backgroundColor: const Color(0xFFEF4444),
            colorText: Colors.white,
            snackPosition: SnackPosition.BOTTOM,
            margin: EdgeInsets.all(16.r),
          );
        } finally {
          isEnteringGiveaway.value = false;
        }
      },
    );
  }

  Future<void> fetchUnreadNotificationCount() async {
    final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
    if (token.isEmpty || SharePrefsHelper.isGuest) {
      unreadNotificationCount.value = 0;
      return;
    }
    try {
      final response = await _apiClient.getData(ApiUrl.myNotifications);
      if (response.statusCode == 200 || response.statusCode == 201) {
        final body = jsonDecode(response.body);
        final list = body['data'] ?? body['notifications'] ?? body['result'] ?? (body is List ? body : []);
        if (list is List) {
          int count = 0;
          for (var item in list) {
            if (item is Map && (item['isRead'] == false || item['read'] == false)) {
              count++;
            }
          }
          unreadNotificationCount.value = count;
        }
      }
    } catch (_) {}
  }

  Future<void> fetchCategories() async {
    try {
      Get.log("🔄 [Home] Fetching categories from API: ${ApiUrl.category}");
      var response = await _apiClient.getData(ApiUrl.categoryList);

      if (response.statusCode != 200) {
        Get.log("🔄 [Home] Primary category endpoint failed (${response.statusCode}), trying fallback: ${ApiUrl.popularCategories}");
        response = await _apiClient.getData(ApiUrl.popularCategories);
      }

      if (response.statusCode == 200) {
        final resBody = jsonDecode(response.body);
        List data = [];
        if (resBody['data'] is List) {
          data = resBody['data'];
        } else if (resBody['data'] is Map && resBody['data']['data'] is List) {
          // Paginated shape: { data: { meta, data: [...] } }
          data = resBody['data']['data'];
        } else if (resBody['categories'] is List) {
          data = resBody['categories'];
        }

        if (data.isNotEmpty) {
          final List<HomeCategoryItem> fetched = [
            HomeCategoryItem(id: "", name: "All"),
          ];

          for (var item in data) {
            if (item is Map) {
              final String id = (item['_id'] ?? item['id'] ?? '').toString();
              final String name = (item['name'] ?? item['title'] ?? '').toString();
              final String image = (item['image'] ?? '').toString();
              final String icon = (item['icon'] ?? '').toString();

              if (name.isNotEmpty) {
                fetched.add(HomeCategoryItem(
                  id: id,
                  name: name,
                  image: image,
                  icon: icon,
                ));
              }
            }
          }

          categoriesList.assignAll(fetched);
          categories.assignAll(fetched.map((c) => c.name).toList());
          Get.log("✅ [Home] Successfully loaded ${categoriesList.length} categories from API");
        }
      } else {
        Get.log("⚠️ [Home] Category fetch status: ${response.statusCode}");
      }
    } catch (e) {
      Get.log("❌ [Home] Error fetching categories: $e");
    }
  }

  Future<void> fetchProfileData() async {
    final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
    if (token.isEmpty || SharePrefsHelper.isGuest) {
      isLoading.value = false;
      return;
    }
    isLoading.value = true;
    try {
      final response = await _apiClient.getData(ApiUrl.profile);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body)['data'];
        // Some accounts only have `name`; fall back to it before a placeholder.
        final String full = (data['fullName'] ?? data['name'] ?? data['userName'] ?? "User").toString();
        // Extract only the first name
        fullName.value = full.split(" ").first;
        isGuestUser.value = false;

        final rawAv = (data['avatar'] ?? data['profileImage'] ?? data['image'] ?? data['profile'] ?? '').toString();
        if (rawAv.isNotEmpty) {
          userAvatarUrl.value = rawAv.startsWith('http') ? rawAv : "${ApiUrl.imageBaseUrl}${rawAv.startsWith('/') ? rawAv : '/$rawAv'}";
        }

        // Save User ID to SharedPreferences
        final String userId = data['id'] ?? data['_id'] ?? "";
        if (userId.isNotEmpty) {
          myUserId.value = userId;
          UserCache.set(userId, full, userAvatarUrl.value);
          await SharePrefsHelper.setString(SharePrefsHelper.userIdKey, userId);
          // Initialize Socket.io connection since we have userId now
          try {
            Get.find<SocketService>().initSocket();
          } catch (e) {
            Get.log("Socket connection failed to initialize: $e");
          }
        }
      }
    } catch (e) {
      Get.log("Error fetching profile on Home: $e");
    }
  }

  Future<void> fetchLiveStreams() async {
    try {
      // `live` is the only status the backend knows for a running show
      // (scheduled / live / ended), so there is no second status to fall back
      // on — a retry with `active` only ever came back empty.
      final response = await _apiClient.getData("${ApiUrl.liveStreams}?status=live");

      if (response.statusCode == 200) {
        final body = jsonDecode(response.body);
        final List data = body['data'] is List 
            ? body['data'] 
            : (body['streams'] is List ? body['streams'] : (body['result'] is List ? body['result'] : []));

        final List<LiveItemModel> celebs = [];
        final List<LiveItemModel> regulars = [];

        for (var item in data) {
          if (item is! Map) continue;
          final status = (item['status'] ?? item['state'] ?? 'live').toString().toLowerCase();
          final bool isLive = status == 'live' || status == 'active' || item['isLive'] == true;
          if (!isLive) continue;

          final seller = item['sellerId'] is Map ? item['sellerId'] : (item['seller'] is Map ? item['seller'] : null);
          final bool isCelebrity = item['isCelebrity'] == true || 
              (seller != null && (seller['isCelebrity'] == true || seller['isCelebrity'] == 'true'));

          final title = (item['title'] ?? "Live Show").toString();
          final description = (item['description'] ?? "").toString();
          final hostName = (item['curator'] ?? seller?['fullName'] ?? seller?['name'] ?? "Curator").toString();
          
          String imageUrl = "";
          String imagePath = (item['coverImage'] ?? '').toString().trim();
          if (imagePath.isEmpty) {
            imagePath = (item['image'] ?? item['thumbnail'] ?? '').toString().trim();
          }
          if (imagePath.isEmpty && item['productId'] is Map) {
            final prod = item['productId'];
            final List prodImages = prod['images'] ?? [];
            if (prodImages.isNotEmpty) {
              imagePath = prodImages[0].toString();
            } else {
              imagePath = (prod['image'] ?? prod['coverImage'] ?? "").toString();
            }
          }

          if (imagePath.isNotEmpty) {
            imageUrl = imagePath.startsWith('http') || imagePath.startsWith('data:image/')
                ? imagePath
                : "${ApiUrl.imageBaseUrl}${imagePath.startsWith('/') ? imagePath : '/$imagePath'}";
          }

          String avatarUrl = "";
          if (seller is Map) {
            final avatarPath = (seller['profile'] ?? seller['profileImage'] ?? seller['image'] ?? seller['profileImageUrl'] ?? seller['avatar'] ?? "").toString();
            if (avatarPath.isNotEmpty) {
              avatarUrl = avatarPath.startsWith('http')
                  ? avatarPath
                  : "${ApiUrl.imageBaseUrl}${avatarPath.startsWith('/') ? avatarPath : '/$avatarPath'}";
            }
          }

          final model = LiveItemModel(
            title: title,
            description: description,
            curator: hostName,
            viewers: "${item['viewersCount'] ?? item['viewers'] ?? '0'}",
            image: imageUrl,
            curatorAvatar: avatarUrl,
            raw: Map<String, dynamic>.from(item),
            isCelebrity: isCelebrity,
          );

          if (isCelebrity) {
            celebs.add(model);
          } else {
            regulars.add(model);
          }
        }

        celebrityLiveItems.assignAll(celebs);
        // All active live streams ordered with celebrities first
        liveItems.assignAll([...celebs, ...regulars]);
        Get.log("📺 [Home] Loaded ${celebs.length} celebrity streams, ${regulars.length} regular streams");
      }
    } catch (e) {
      Get.log("Error fetching live streams on Home: $e");
    } finally {
      isLoading.value = false;
    }
  }

  // Fetch Products based on selected category & active status with pagination
  Future<void> fetchProducts({bool showLoading = true, bool isLoadMore = false}) async {
    final int currentIdx = selectedCategoryIndex.value;
    final String currentCacheKey = _getCacheKey(currentIdx);

    if (isLoadMore) {
      if (isMoreProductsLoading.value || !hasMoreProducts.value) return;
      isMoreProductsLoading.value = true;
    } else {
      currentProductPage.value = 1;
      hasMoreProducts.value = true;

      // Instant 0ms cache rendering for initial load
      if (_categoryProductsCache.containsKey(currentCacheKey) &&
          _categoryProductsCache[currentCacheKey]!.isNotEmpty) {
        if (selectedCategoryIndex.value == currentIdx) {
          products.assignAll(_categoryProductsCache[currentCacheKey]!);
        }
        showLoading = false;
      }

      if (showLoading && products.isEmpty) {
        isProductsLoading.value = true;
      }
    }

    final int targetPage = isLoadMore ? (currentProductPage.value + 1) : 1;

    try {
      final selectedCat = (currentIdx >= 0 && currentIdx < categoriesList.length)
          ? categoriesList[currentIdx]
          : HomeCategoryItem(id: "", name: "All");

      String url;
      final String queryParams = "status=active&page=$targetPage&limit=$productLimit";

      if (selectedCat.id.isNotEmpty) {
        url = "${ApiUrl.products}?category=${selectedCat.id}&$queryParams";
      } else if (selectedCat.name.isNotEmpty && selectedCat.name != "All") {
        url = "${ApiUrl.products}?category=${Uri.encodeComponent(selectedCat.name)}&$queryParams";
      } else {
        url = "${ApiUrl.products}?$queryParams";
      }

      Get.log("🔄 [Home] Fetching products (page $targetPage): $url");
      var response = await _apiClient.getData(url);

      if (response.statusCode != 200) {
        String fallbackUrl = selectedCat.id.isNotEmpty
            ? "${ApiUrl.products}?category=${selectedCat.id}&page=$targetPage&limit=$productLimit"
            : (selectedCat.name != "All"
                ? "${ApiUrl.products}?category=${Uri.encodeComponent(selectedCat.name)}&page=$targetPage&limit=$productLimit"
                : "${ApiUrl.products}?page=$targetPage&limit=$productLimit");
        Get.log("🔄 [Home] Primary query failed (${response.statusCode}), trying fallback: $fallbackUrl");
        response = await _apiClient.getData(fallbackUrl);
      }

      if (response.statusCode == 200) {
        final resBody = jsonDecode(response.body);
        List rawList = [];

        if (resBody['data'] is List) {
          rawList = resBody['data'];
        } else if (resBody['data'] is Map) {
          final dataMap = resBody['data'];
          if (dataMap['doc'] is List) {
            rawList = dataMap['doc'];
          } else if (dataMap['products'] is List) {
            rawList = dataMap['products'];
          } else if (dataMap['result'] is List) {
            rawList = dataMap['result'];
          }
        } else if (resBody['products'] is List) {
          rawList = resBody['products'];
        }

        final List<Map<String, dynamic>> parsedList = rawList.map((e) => Map<String, dynamic>.from(e)).toList();

        // Check if more items exist
        if (parsedList.length < productLimit) {
          hasMoreProducts.value = false;
        } else {
          hasMoreProducts.value = true;
        }

        final meta = resBody['meta'] ?? (resBody['data'] is Map ? resBody['data']['meta'] : null);
        if (meta is Map && meta['totalPage'] != null) {
          final int totalPage = (meta['totalPage'] as num).toInt();
          if (targetPage >= totalPage) {
            hasMoreProducts.value = false;
          }
        }

        if (selectedCategoryIndex.value == currentIdx) {
          if (isLoadMore) {
            final existingIds = products.map((p) => (p['_id'] ?? p['id'] ?? '').toString()).toSet();
            final uniqueNew = parsedList.where((p) {
              final id = (p['_id'] ?? p['id'] ?? '').toString();
              return id.isEmpty || !existingIds.contains(id);
            }).toList();
            products.addAll(uniqueNew);
            currentProductPage.value = targetPage;
            Get.log("✅ [Home] Appended ${uniqueNew.length} more products. Total: ${products.length}");
          } else {
            products.assignAll(parsedList);
            currentProductPage.value = 1;
            _categoryProductsCache[currentCacheKey] = parsedList;
            if (currentIdx == 0) {
              _categoryProductsCache["All"] = parsedList;
            }
            Get.log("✅ [Home] Loaded & cached ${products.length} products for category: ${selectedCat.name}");
          }
        }
      } else {
        Get.log("⚠️ [Home] Failed to fetch products. Status: ${response.statusCode}");
        if (isLoadMore) {
          hasMoreProducts.value = false;
        } else if (selectedCategoryIndex.value == currentIdx && !_categoryProductsCache.containsKey(currentCacheKey)) {
          products.clear();
        }
      }
    } catch (e) {
      Get.log("❌ [Home] Error fetching products: $e");
      if (isLoadMore) {
        hasMoreProducts.value = false;
      } else if (selectedCategoryIndex.value == currentIdx && !_categoryProductsCache.containsKey(currentCacheKey)) {
        products.clear();
      }
    } finally {
      if (selectedCategoryIndex.value == currentIdx) {
        isProductsLoading.value = false;
        isMoreProductsLoading.value = false;
      }
    }
  }

  Future<void> loadMoreProducts() async {
    if (!hasMoreProducts.value || isMoreProductsLoading.value || isProductsLoading.value) return;
    await fetchProducts(showLoading: false, isLoadMore: true);
  }

  void onCategorySelected(int index) {
    if (selectedCategoryIndex.value == index && products.isNotEmpty) return;
    selectedCategoryIndex.value = index;
    currentProductPage.value = 1;
    hasMoreProducts.value = true;

    final String cacheKey = _getCacheKey(index);

    // 1. If this category is already cached, display INSTANTLY with ZERO loading delay!
    if (_categoryProductsCache.containsKey(cacheKey) && _categoryProductsCache[cacheKey]!.isNotEmpty) {
      products.assignAll(_categoryProductsCache[cacheKey]!);
      isProductsLoading.value = false;
      // Silently revalidate in background without showing annoying shimmer
      fetchProducts(showLoading: false);
      return;
    }

    // 2. If "All" is cached, pre-filter items for instant responsive feedback
    if (index > 0 && _categoryProductsCache.containsKey("All") && _categoryProductsCache["All"]!.isNotEmpty) {
      final selectedCat = (index < categoriesList.length) ? categoriesList[index] : null;
      if (selectedCat != null) {
        final filteredFromAll = _categoryProductsCache["All"]!.where((p) {
          final pCat = p['category'];
          if (pCat is Map) {
            final pCatId = (pCat['_id'] ?? pCat['id'] ?? '').toString();
            final pCatName = (pCat['name'] ?? pCat['title'] ?? '').toString().toLowerCase();
            return (selectedCat.id.isNotEmpty && pCatId == selectedCat.id) ||
                   (pCatName == selectedCat.name.toLowerCase());
          } else if (pCat is String) {
            return (selectedCat.id.isNotEmpty && pCat == selectedCat.id) ||
                   (pCat.toLowerCase() == selectedCat.name.toLowerCase());
          }
          return false;
        }).toList();

        if (filteredFromAll.isNotEmpty) {
          products.assignAll(filteredFromAll);
          isProductsLoading.value = false;
          // Silent background fetch to get full server results
          fetchProducts(showLoading: false);
          return;
        }
      }
    }

    // 3. First time loading this category - show loading indicator
    fetchProducts(showLoading: true);
  }

  // ─── UPCOMING / SCHEDULED SHOWS (Feature 3 & 4) ───
  final RxList<Map<String, dynamic>> scheduledShows = <Map<String, dynamic>>[].obs;
  final RxBool isScheduledShowsLoading = false.obs;

  Future<void> fetchScheduledShows() async {
    isScheduledShowsLoading.value = true;
    try {
      final res = await _apiClient.getData("${ApiUrl.liveStreams}?status=scheduled");
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final raw = body['data'] is List 
            ? body['data'] 
            : (body['streams'] is List ? body['streams'] : (body['result'] is List ? body['result'] : []));
        if (raw is List) {
          scheduledShows.assignAll(raw.where((e) => e is Map).map((e) => Map<String, dynamic>.from(e as Map)).toList());
          Get.log("📅 [HomeController] Loaded ${scheduledShows.length} scheduled shows");
          for (var s in scheduledShows) {
            Get.log("📸 [Scheduled Show] '${s['title']}' coverImage: '${s['coverImage']}' | image: '${s['image']}'");
          }
        }
      }
    } catch (e) {
      Get.log("❌ [HomeController] fetchScheduledShows error: $e");
    } finally {
      isScheduledShowsLoading.value = false;
    }
  }

  bool isMyShow(Map<String, dynamic> show) {
    final currentUserId = myUserId.value.isNotEmpty
        ? myUserId.value
        : SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (currentUserId.isEmpty) return false;
    final seller = show['sellerId'] ?? show['seller'];
    if (seller is Map) {
      return (seller['_id'] ?? seller['id'])?.toString() == currentUserId;
    }
    return seller?.toString() == currentUserId;
  }

  // ─── SAVED SHOWS & BOOKMARKS (Feature 4) ───
  final RxList<Map<String, dynamic>> savedShows = <Map<String, dynamic>>[].obs;
  final RxBool isSavedShowsLoading = false.obs;

  Future<void> fetchSavedShows() async {
    final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
    if (token.isEmpty) return; // Guest user
    isSavedShowsLoading.value = true;
    try {
      final res = await _apiClient.getData(ApiUrl.savedShows);
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final raw = body['data'];
        if (raw is List) {
          savedShows.assignAll(raw.map((e) => Map<String, dynamic>.from(e as Map)).toList());
          // Keep taps that are still on their way to the server.
          _bookmarkWanted.forEach(_showBookmark);
        }
      }
    } catch (e) {
      Get.log("❌ [HomeController] fetchSavedShows error: $e");
    } finally {
      isSavedShowsLoading.value = false;
    }
  }

  final Map<String, bool> _bookmarkWanted = {};
  final Set<String> _bookmarkSending = {};

  bool isShowSaved(String streamId) =>
      savedShows.any((s) => (s['_id'] ?? s['id'] ?? '').toString() == streamId);

  void _showBookmark(String streamId, bool saved) {
    if (saved) {
      if (!isShowSaved(streamId)) savedShows.insert(0, {'_id': streamId});
    } else {
      savedShows.removeWhere((s) => (s['_id'] ?? s['id'] ?? '').toString() == streamId);
    }
  }

  /// Saves or un-saves a show. The bookmark changes at once and the server is
  /// told in the background; quick repeat taps send only the last choice.
  Future<bool> toggleBookmarkShow(String streamId) async {
    if (streamId.isEmpty) return false;
    final want = !isShowSaved(streamId);
    _showBookmark(streamId, want);
    _bookmarkWanted[streamId] = want;
    // Only saving needs words (the reminder); a short toast keeps the top clear.
    if (want) {
      showAppSnackbar(
        "Show saved",
        "We'll remind you 15 minutes before it starts.",
        duration: const Duration(milliseconds: 1600),
      );
    } else if (Get.isSnackbarOpen) {
      Get.closeCurrentSnackbar();
    }
    if (!_bookmarkSending.contains(streamId)) _syncBookmark(streamId);
    return true;
  }

  Future<void> _syncBookmark(String streamId) async {
    _bookmarkSending.add(streamId);
    bool serverSaved = !(_bookmarkWanted[streamId] ?? true);
    try {
      for (var tries = 0; tries < 4 && _bookmarkWanted[streamId] != serverSaved; tries++) {
        final res = await _apiClient.postData(ApiUrl.bookmarkStream(streamId), {});
        if (res.statusCode != 200 && res.statusCode != 201) throw Exception('status ${res.statusCode}');
        final v = jsonDecode(res.body)['data']?['isBookmarked'];
        serverSaved = v is bool ? v : !serverSaved;
      }
      if (_bookmarkWanted[streamId] != serverSaved) _showBookmark(streamId, serverSaved);
      // Fill in the show's details for lists that need them.
      fetchSavedShows();
    } catch (e) {
      Get.log("❌ [HomeController] toggleBookmarkShow error: $e");
      _showBookmark(streamId, serverSaved);
      showAppSnackbar("Couldn't save the show", "Check your connection and try again.");
    } finally {
      _bookmarkSending.remove(streamId);
      _bookmarkWanted.remove(streamId);
    }
  }

  Future<void> refreshHome() async {
    currentProductPage.value = 1;
    hasMoreProducts.value = true;
    await Future.wait([
      fetchProfileData().catchError((e) => Get.log("Profile refresh error: $e")),
      fetchLiveStreams().catchError((e) => Get.log("Live streams refresh error: $e")),
      fetchScheduledShows().catchError((e) => Get.log("Scheduled shows refresh error: $e")),
      fetchCategories().catchError((e) => Get.log("Categories refresh error: $e")),
      fetchSavedShows().catchError((e) => Get.log("Saved shows refresh error: $e")),
      fetchGiveawayData().catchError((e) => Get.log("Giveaway refresh error: $e")),
      fetchProducts(showLoading: false).catchError((e) => Get.log("Products refresh error: $e")),
      fetchRecentTrades().catchError((e) => Get.log("Trades refresh error: $e")),
    ]);
  }
}

class HomeCategoryItem {
  final String id;
  final String name;
  final String image;
  final String icon;

  HomeCategoryItem({
    required this.id,
    required this.name,
    this.image = "",
    this.icon = "",
  });
}

class LiveItemModel {
  final String title;
  final String curator;
  final String viewers;
  final String image;
  final String curatorAvatar;
  final Map<String, dynamic>? raw;
  final bool isCelebrity;
  final String description;

  LiveItemModel({
    required this.title,
    required this.curator,
    required this.viewers,
    required this.image,
    this.curatorAvatar = "",
    this.raw,
    this.isCelebrity = false,
    this.description = "",
  });
}

typedef RecentTradeVoteModel = TradeVoteModel;

