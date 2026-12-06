import 'dart:convert';

import 'package:get/get.dart';

import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/refresh_gate.dart';
import '../../../../data/services/saved_items_service.dart';
import '../../main/controller/main_controller.dart';
import '../../purchases/controller/unpaid_wins_controller.dart';
import '../../purchases/model/order_history_model.dart';

/// One trade offer this user sent or received.
class ActivityTrade {
  final String id;
  final String title;
  final String image;
  final String otherName;
  final bool sent;
  final String status; // pending | accepted | completed | declined | ...
  final String? stage;
  final DateTime? date;

  const ActivityTrade({
    required this.id,
    required this.title,
    required this.image,
    required this.otherName,
    required this.sent,
    required this.status,
    required this.stage,
    required this.date,
  });

  bool get needsReply => !sent && status == 'pending';
  bool get needsPayment => stage == 'awaiting_payment';
  bool get isActive => status == 'pending' || status == 'accepted';
}

/// A show this user saved, so they hear when it starts.
class ActivitySavedShow {
  final Map<String, dynamic> raw;
  final String id;
  final String title;
  final String image;
  final String hostName;
  final bool isLive;
  final DateTime? scheduledAt;

  const ActivitySavedShow({
    required this.raw,
    required this.id,
    required this.title,
    required this.image,
    required this.hostName,
    required this.isLive,
    required this.scheduledAt,
  });
}

/// Everything the user has done in one place: purchases, auction wins, trade
/// offers, sales (sellers only) and saved shows. The tab badge counts what is
/// waiting on them.
class ActivityController extends GetxController {
  final ApiClient _api = Get.find<ApiClient>();

  static const tabs = ['purchases', 'bids', 'offers', 'sales', 'saved'];

  final RxString tab = 'purchases'.obs;
  final RxString filter = 'all'.obs;

  final RxBool isLoading = false.obs;
  final RxBool hasLoaded = false.obs;
  final RxnString error = RxnString();

  final purchases = <OrderHistoryRow>[].obs;
  final sales = <OrderHistoryRow>[].obs;
  final trades = <ActivityTrade>[].obs;
  final saved = <ActivitySavedShow>[].obs;

  late final UnpaidWinsController unpaid = Get.isRegistered<UnpaidWinsController>()
      ? Get.find<UnpaidWinsController>()
      : Get.put(UnpaidWinsController(), permanent: true);

  bool get signedIn =>
      !SharePrefsHelper.isGuest && SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isNotEmpty;

  /// Sellers see a Sales tab; buyers never have sales.
  bool get showSales => sales.isNotEmpty;

  @override
  void onInit() {
    super.onInit();
    ever(unpaid.wins, (_) => _updateBadge());
    load();
  }

  void setTab(String value) {
    if (tab.value == value) return;
    tab.value = value;
    filter.value = 'all';
  }

  void setFilter(String value) => filter.value = value;

  /// Tab taps reuse what was loaded in the last minute, unless something
  /// was bought, offered or changed since. Pull to refresh always loads.
  final RefreshGate _gate = RefreshGate(const Duration(seconds: 60));
  String _loadedFor = '';

  Future<void> loadIfStale() {
    final who = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (!_gate.isStale && who == _loadedFor) return Future.value();
    return load();
  }

  Future<void> load() async {
    if (!signedIn) {
      _gate.reset();
      purchases.clear();
      sales.clear();
      trades.clear();
      saved.clear();
      _updateBadge();
      return;
    }
    if (!hasLoaded.value) isLoading.value = true;
    error.value = null;
    try {
      final results = await Future.wait([
        _history('buyer'),
        _history('seller'),
        _trades(),
        _savedShows(),
        unpaid.load().then((_) => null).catchError((_) => null),
        SavedItemsService.to.load(force: true).then((_) => null).catchError((_) => null),
      ]);
      final bought = results[0] as List<OrderHistoryRow>?;
      final sold = results[1] as List<OrderHistoryRow>?;
      final offers = results[2] as List<ActivityTrade>?;
      final shows = results[3] as List<ActivitySavedShow>?;
      if (bought != null) purchases.assignAll(bought.where((r) => !r.isTrade));
      if (sold != null) sales.assignAll(sold.where((r) => !r.isTrade));
      if (offers != null) trades.assignAll(offers);
      if (shows != null) saved.assignAll(shows);
      if (bought == null && offers == null) {
        error.value = 'Could not load your activity. Pull down to try again.';
      } else {
        _gate.markLoaded();
        _loadedFor = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      }
      if (tab.value == 'sales' && !showSales) tab.value = 'purchases';
    } finally {
      isLoading.value = false;
      hasLoaded.value = true;
      _updateBadge();
    }
  }

  // ── Counts ────────────────────────────────────────────────────────────────

  int get winsToPay => unpaid.wins.where((w) => !w.confirming).length;
  int get offersToAnswer => trades.where((t) => t.needsReply || t.needsPayment).length;
  int get salesToShip => sales.where((r) => r.status == 'paid').length;

  int countFor(String tabName) {
    switch (tabName) {
      case 'bids':
        return winsToPay;
      case 'offers':
        return offersToAnswer;
      case 'sales':
        return salesToShip;
      default:
        return 0;
    }
  }

  void _updateBadge() {
    if (!Get.isRegistered<MainController>()) return;
    Get.find<MainController>().activityBadgeCount.value = signedIn ? winsToPay + offersToAnswer : 0;
  }

  // ── Filtered lists ────────────────────────────────────────────────────────

  static const orderFilters = {
    'all': 'All',
    'progress': 'In progress',
    'completed': 'Completed',
    'refunds': 'Refunds',
  };

  static const saleFilters = {
    'all': 'All',
    'to_ship': 'To ship',
    'shipped': 'Shipped',
    'completed': 'Delivered',
    'refunds': 'Refunds',
  };

  static const savedFilters = {
    'all': 'All',
    'items': 'Items',
    'shows': 'Shows',
  };

  /// Listings saved with the heart, shared with the product page.
  SavedItemsService get savedItems => SavedItemsService.to;

  static const offerFilters = {
    'all': 'All',
    'needs_you': 'Needs you',
    'active': 'Active',
    'closed': 'Closed',
  };

  List<OrderHistoryRow> _filterOrders(Iterable<OrderHistoryRow> rows) {
    switch (filter.value) {
      case 'progress':
        return rows.where((r) => r.status == 'paid' || r.status == 'shipped').toList();
      case 'to_ship':
        return rows.where((r) => r.status == 'paid').toList();
      case 'shipped':
        return rows.where((r) => r.status == 'shipped').toList();
      case 'completed':
        return rows.where((r) => r.status == 'delivered').toList();
      case 'refunds':
        return rows.where((r) => r.status == 'refunded').toList();
      default:
        return rows.toList();
    }
  }

  List<OrderHistoryRow> get shownPurchases => _filterOrders(purchases);
  List<OrderHistoryRow> get shownSales => _filterOrders(sales);
  List<OrderHistoryRow> get wonAuctions => purchases.where((r) => r.kind == 'auction_win').toList();

  List<ActivityTrade> get shownTrades {
    switch (filter.value) {
      case 'needs_you':
        return trades.where((t) => t.needsReply || t.needsPayment).toList();
      case 'active':
        return trades.where((t) => t.isActive).toList();
      case 'closed':
        return trades.where((t) => !t.isActive).toList();
      default:
        return trades.toList();
    }
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  Future<List<OrderHistoryRow>?> _history(String role) async {
    try {
      final res = await _api.getData('/orders/history?role=$role&period=all&page=1&limit=50');
      if (res.statusCode != 200) return role == 'seller' ? const [] : null;
      final data = jsonDecode(res.body)['data'];
      if (data is! Map) return const [];
      return (data['rows'] as List? ?? [])
          .whereType<Map>()
          .map((e) => OrderHistoryRow.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (e) {
      Get.log('[Activity] $role history failed: $e');
      return role == 'seller' ? const [] : null;
    }
  }

  static String _media(dynamic path) {
    final p = path?.toString() ?? '';
    if (p.isEmpty || p.startsWith('http') || p.startsWith('data:image/')) return p;
    return "${ApiUrl.imageBaseUrl}${p.startsWith('/') ? p : '/$p'}";
  }

  static String _imageOf(dynamic product) {
    if (product is! Map) return '';
    final images = product['images'];
    if (images is List && images.isNotEmpty) return _media(images.first);
    return _media(product['image'] ?? product['thumbnail'] ?? product['coverImage']);
  }

  static String _nameOf(dynamic user) {
    if (user is! Map) return 'Trader';
    final name = (user['fullName'] ?? user['name'] ?? user['username'] ?? '').toString().replaceAll('@', '').trim();
    return name.isEmpty ? 'Trader' : name;
  }

  static List _listFrom(dynamic body) {
    if (body is! Map) return const [];
    final data = body['data'];
    if (data is List) return data;
    if (data is Map) {
      for (final key in ['data', 'offers', 'trades', 'result']) {
        if (data[key] is List) return data[key];
      }
    }
    return const [];
  }

  Future<List<ActivityTrade>?> _trades() async {
    try {
      final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      final responses = await Future.wait([
        _api.getData('${ApiUrl.tradeOffers}?type=received'),
        _api.getData('${ApiUrl.tradeOffers}?type=sent'),
      ]);
      final byId = <String, Map>{};
      for (var i = 0; i < responses.length; i++) {
        final res = responses[i];
        if (res.statusCode != 200) continue;
        for (final item in _listFrom(jsonDecode(res.body))) {
          if (item is! Map) continue;
          final id = (item['_id'] ?? item['id'] ?? '').toString();
          if (id.isEmpty) continue;
          byId[id] = {...item, '__sent': i == 1};
        }
      }
      final list = byId.entries.map((entry) {
        final item = entry.value;
        final senderId = item['senderId'];
        final senderIdStr = (senderId is Map ? (senderId['_id'] ?? senderId['id']) : senderId)?.toString() ?? '';
        final sent = me.isNotEmpty ? senderIdStr == me : item['__sent'] == true;
        final other = sent ? item['receiverId'] : item['senderId'];
        final theirs = sent ? item['receiverProductId'] : item['senderProductId'];
        final mine = sent ? item['senderProductId'] : item['receiverProductId'];
        String titleOf(dynamic p, String fallback) =>
            p is Map ? (p['title'] ?? p['name'] ?? fallback).toString() : fallback;
        final cash = (item['cashSupplement'] as num?)?.toDouble() ?? 0;
        final wanted = titleOf(theirs, 'their item');
        final given = titleOf(mine, cash > 0 ? '\$${cash.toStringAsFixed(0)} cash' : 'your item');
        return ActivityTrade(
          id: entry.key,
          title: sent ? '$given for $wanted' : '$wanted for $given',
          image: _imageOf(theirs).isNotEmpty ? _imageOf(theirs) : _imageOf(mine),
          otherName: _nameOf(other),
          sent: sent,
          status: (item['status'] ?? 'pending').toString().toLowerCase(),
          stage: item['stage']?.toString(),
          date: DateTime.tryParse((item['updatedAt'] ?? item['createdAt'] ?? '').toString())?.toLocal(),
        );
      }).toList()
        ..sort((a, b) => (b.date ?? DateTime(0)).compareTo(a.date ?? DateTime(0)));
      return list;
    } catch (e) {
      Get.log('[Activity] trades failed: $e');
      return null;
    }
  }

  Future<List<ActivitySavedShow>?> _savedShows() async {
    try {
      final res = await _api.getData(ApiUrl.savedShows);
      if (res.statusCode != 200) return null;
      final raw = jsonDecode(res.body)['data'];
      if (raw is! List) return const [];
      return raw.whereType<Map>().map((e) {
        final show = Map<String, dynamic>.from(e);
        final host = show['sellerId'];
        return ActivitySavedShow(
          raw: show,
          id: (show['_id'] ?? show['id'] ?? '').toString(),
          title: (show['title'] ?? 'Live show').toString(),
          image: _media(show['coverImage'] ?? show['thumbnail']),
          hostName: _nameOf(host),
          isLive: show['status'] == 'live',
          scheduledAt: DateTime.tryParse((show['scheduledStartTime'] ?? show['scheduledAt'] ?? '').toString())?.toLocal(),
        );
      }).toList();
    } catch (e) {
      Get.log('[Activity] saved shows failed: $e');
      return null;
    }
  }
}
