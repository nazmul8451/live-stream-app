import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../../data/helpers/api_list.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/saved_items_service.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/search_history_service.dart';
import '../../../../data/services/socket_service.dart';

/// Result tabs on the search page, in order.
enum SearchTab { top, products, shows, sellers, categories }

extension SearchTabX on SearchTab {
  String get label => const ['Top', 'Products', 'Shows', 'Sellers', 'Categories'][index];
  String get apiType => name;
}

/// Filters for one tab. Empty means "no filter".
class SearchFilters {
  String? categoryId;
  String? categoryName;
  double? minPrice;
  double? maxPrice;
  String sort; // relevance | newest | price_asc | price_desc | viewers | soonest | followers
  String showStatus; // all | live | upcoming

  SearchFilters({
    this.categoryId,
    this.categoryName,
    this.minPrice,
    this.maxPrice,
    this.sort = 'relevance',
    this.showStatus = 'all',
  });

  SearchFilters copy() => SearchFilters(
        categoryId: categoryId,
        categoryName: categoryName,
        minPrice: minPrice,
        maxPrice: maxPrice,
        sort: sort,
        showStatus: showStatus,
      );

  /// How many filters differ from the defaults (shown on the filter button).
  int activeCount({String? fixedCategory}) {
    var n = 0;
    if (categoryId != null && categoryId != fixedCategory) n++;
    if (minPrice != null || maxPrice != null) n++;
    if (sort != 'relevance') n++;
    if (showStatus != 'all') n++;
    return n;
  }

  Map<String, String> toQuery() => {
        if (categoryId != null) 'category': categoryId!,
        if (minPrice != null) 'minPrice': minPrice!.toStringAsFixed(0),
        if (maxPrice != null) 'maxPrice': maxPrice!.toStringAsFixed(0),
        if (sort != 'relevance') 'sort': sort,
        if (showStatus != 'all') 'showStatus': showStatus,
      };
}

/// One paged result list.
class TabResults {
  final RxList<Map<String, dynamic>> items = <Map<String, dynamic>>[].obs;
  final RxBool loading = false.obs;
  final RxBool loadingMore = false.obs;
  final RxnString error = RxnString();
  final RxInt total = 0.obs;
  int page = 0;
  int totalPage = 1;
  String? loadedKey;
  bool get hasMore => page < totalPage;
}

/// Drives the search page and the category page.
///
/// * Typing waits 350 ms before asking for suggestions; an older answer that
///   arrives after a newer request is dropped.
/// * Submitting shows tabbed results; each tab loads on first view and pages
///   in 20 at a time.
/// * Answers are cached for a minute, so switching tabs or going back to a
///   query does not hit the network again.
/// * Live viewer counts follow the `live-viewer-count` socket event, and the
///   show lists reload when a show starts or ends (`live-streams-changed`).
class SearchPageController extends GetxController {
  SearchPageController({this.fixedCategoryId, this.fixedCategoryName});

  /// Set on the category page: every tab is limited to this category.
  final String? fixedCategoryId;
  final String? fixedCategoryName;
  bool get isCategoryPage => fixedCategoryId != null;

  final TextEditingController textController = TextEditingController();
  final FocusNode focusNode = FocusNode();
  final history = SearchHistoryService.to;

  final RxString text = ''.obs;
  final RxnString submitted = RxnString();
  final Rx<SearchTab> tab = SearchTab.top.obs;

  // Suggestions while typing
  final Rxn<Map<String, dynamic>> suggestions = Rxn<Map<String, dynamic>>();
  final RxBool suggestLoading = false.obs;
  Timer? _debounce;
  int _suggestSeq = 0;

  // Landing page
  final RxList<String> trendingSearches = <String>[].obs;
  final RxList<Map<String, dynamic>> trendingCategories = <Map<String, dynamic>>[].obs;
  final RxList<Map<String, dynamic>> allCategories = <Map<String, dynamic>>[].obs;
  final RxBool landingLoading = false.obs;

  // Results
  final Rxn<Map<String, dynamic>> top = Rxn<Map<String, dynamic>>();
  final RxBool topLoading = false.obs;
  final RxnString topError = RxnString();
  String? _topKey;
  int _topSeq = 0;
  final Map<SearchTab, TabResults> results = {
    for (final t in SearchTab.values) t: TabResults(),
  };
  final Map<SearchTab, int> _seq = {for (final t in SearchTab.values) t: 0};
  late final Map<SearchTab, Rx<SearchFilters>> filters = {
    for (final t in SearchTab.values)
      t: SearchFilters(
        categoryId: fixedCategoryId,
        categoryName: fixedCategoryName,
      ).obs,
  };

  final Map<String, ({DateTime at, dynamic body})> _cache = {};
  Timer? _liveRefresh;

  ApiClient get _api => Get.find<ApiClient>();

  @override
  void onInit() {
    super.onInit();
    // Hearts show the right state from the first frame.
    SavedItemsService.to.load();
    if (isCategoryPage) {
      submitted.value = '';
      tab.value = SearchTab.products;
    } else {
      _loadLanding();
    }
    _loadCategories();
    _listenLive();
  }

  @override
  void onReady() {
    super.onReady();
    if (isCategoryPage) selectTab(tab.value);
  }

  @override
  void onClose() {
    _debounce?.cancel();
    _liveRefresh?.cancel();
    if (Get.isRegistered<SocketService>()) {
      SocketService.to.off('live-viewer-count', _onViewerCount);
      SocketService.to.off('live-streams-changed', _onStreamsChanged);
    }
    textController.dispose();
    focusNode.dispose();
    super.onClose();
  }

  // ------------------------------------------------------------ networking

  Future<dynamic> _get(String path, {bool useCache = true}) async {
    final hit = _cache[path];
    if (useCache && hit != null && DateTime.now().difference(hit.at).inSeconds < 60) {
      return hit.body;
    }
    final res = await _api.getData(path);
    if (res.statusCode != 200) {
      throw Exception('HTTP ${res.statusCode}');
    }
    final body = jsonDecode(res.body);
    _cache[path] = (at: DateTime.now(), body: body);
    return body;
  }

  String _searchPath(Map<String, String> params) {
    final q = Uri(queryParameters: params).query;
    return '${ApiUrl.search}?$q';
  }

  // ---------------------------------------------------------------- landing

  Future<void> _loadLanding() async {
    landingLoading.value = true;
    try {
      final body = await _get(ApiUrl.searchTrending);
      final data = body is Map ? body['data'] : null;
      if (data is Map) {
        trendingSearches.assignAll(((data['searches'] as List?) ?? [])
            .whereType<Map>()
            .map((e) => (e['term'] ?? '').toString())
            .where((t) => t.isNotEmpty));
        trendingCategories.assignAll(((data['categories'] as List?) ?? [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e)));
      }
    } catch (e) {
      Get.log('⚠️ [Search] trending: $e');
    } finally {
      landingLoading.value = false;
    }
  }

  Future<void> _loadCategories() async {
    try {
      final body = await _get(ApiUrl.categoryList);
      allCategories.assignAll(extractApiList(body));
    } catch (e) {
      Get.log('⚠️ [Search] categories: $e');
    }
  }

  // ----------------------------------------------------------------- typing

  void onChanged(String value) {
    text.value = value;
    if (submitted.value != null && !isCategoryPage) submitted.value = null;
    _debounce?.cancel();
    final q = value.trim();
    if (q.isEmpty) {
      suggestions.value = null;
      suggestLoading.value = false;
      return;
    }
    suggestLoading.value = true;
    _debounce = Timer(const Duration(milliseconds: 350), () => _loadSuggestions(q));
  }

  Future<void> _loadSuggestions(String q) async {
    final seq = ++_suggestSeq;
    try {
      final body = await _get(_searchPath({'q': q, 'type': 'top', 'limit': '4'}));
      if (seq != _suggestSeq || text.value.trim() != q) return; // outdated
      final data = body is Map ? body['data'] : null;
      suggestions.value = data is Map ? Map<String, dynamic>.from(data) : null;
    } catch (e) {
      if (seq == _suggestSeq) suggestions.value = {'error': true};
    } finally {
      if (seq == _suggestSeq) suggestLoading.value = false;
    }
  }

  void clearText() {
    textController.clear();
    onChanged('');
    focusNode.requestFocus();
  }

  // --------------------------------------------------------------- results

  /// Show results for [query] (from the keyboard, a recent search, a
  /// trending term or a suggestion).
  void submit(String query, {SearchTab startTab = SearchTab.top}) {
    final q = query.trim();
    if (q.isEmpty) return;
    _debounce?.cancel();
    suggestLoading.value = false;
    if (textController.text != q) {
      textController.text = q;
      textController.selection = TextSelection.collapsed(offset: q.length);
    }
    text.value = q;
    history.addSearch(q);
    submitted.value = q;
    focusNode.unfocus();
    for (final r in results.values) {
      r.loadedKey = null;
    }
    _topKey = null;
    selectTab(startTab, log: true);
  }

  void selectTab(SearchTab t, {bool log = false}) {
    tab.value = t;
    if (t == SearchTab.top) {
      loadTop(log: log);
    } else {
      loadTab(t);
    }
  }

  String get _q => submitted.value ?? '';

  Future<void> loadTop({bool log = false, bool force = false}) async {
    final key = '$_q|${fixedCategoryId ?? ''}';
    if (!force && _topKey == key && top.value != null) return;
    final seq = ++_topSeq;
    topLoading.value = top.value == null || _topKey != key;
    topError.value = null;
    try {
      final body = await _get(
        _searchPath({
          'q': _q,
          'type': 'top',
          'limit': '8',
          if (fixedCategoryId != null) 'category': fixedCategoryId!,
          if (log) 'log': '1',
        }),
        useCache: !force,
      );
      if (seq != _topSeq) return;
      final data = body is Map ? body['data'] : null;
      top.value = data is Map ? Map<String, dynamic>.from(data) : {};
      _topKey = key;
    } catch (e) {
      if (seq == _topSeq) topError.value = 'Could not load results. Check your connection.';
    } finally {
      if (seq == _topSeq) topLoading.value = false;
    }
  }

  String _tabKey(SearchTab t) =>
      '$_q|${jsonEncode(filters[t]!.value.toQuery())}';

  Future<void> loadTab(SearchTab t, {bool force = false}) async {
    final r = results[t]!;
    final key = _tabKey(t);
    if (!force && r.loadedKey == key) return;
    final seq = _seq[t]! + 1;
    _seq[t] = seq;
    r.loading.value = r.items.isEmpty || r.loadedKey != key;
    r.error.value = null;
    try {
      final body = await _get(
        _searchPath({
          'q': _q,
          'type': t.apiType,
          'page': '1',
          'limit': '20',
          ...filters[t]!.value.toQuery(),
        }),
        useCache: !force,
      );
      if (seq != _seq[t]) return;
      r.items.assignAll(extractApiList(body));
      final meta = body is Map ? body['meta'] : null;
      r.page = 1;
      r.totalPage = (meta is Map ? (meta['totalPage'] as num?)?.toInt() : null) ?? 1;
      r.total.value = (meta is Map ? (meta['total'] as num?)?.toInt() : null) ?? r.items.length;
      r.loadedKey = key;
    } catch (e) {
      if (seq == _seq[t]) r.error.value = 'Could not load results. Check your connection.';
    } finally {
      if (seq == _seq[t]) r.loading.value = false;
    }
  }

  Future<void> loadMore(SearchTab t) async {
    final r = results[t]!;
    if (r.loading.value || r.loadingMore.value || !r.hasMore) return;
    final key = r.loadedKey;
    r.loadingMore.value = true;
    try {
      final body = await _get(_searchPath({
        'q': _q,
        'type': t.apiType,
        'page': '${r.page + 1}',
        'limit': '20',
        ...filters[t]!.value.toQuery(),
      }));
      if (key != r.loadedKey) return; // filters changed meanwhile
      final more = extractApiList(body);
      final seen = r.items.map((e) => e['_id']).toSet();
      r.items.addAll(more.where((e) => !seen.contains(e['_id'])));
      r.page += 1;
    } catch (_) {
      // Keep what we have; the user can scroll again to retry.
    } finally {
      r.loadingMore.value = false;
    }
  }

  void applyFilters(SearchTab t, SearchFilters f) {
    filters[t]!.value = f;
    results[t]!.items.clear();
    loadTab(t);
  }

  void clearFilters(SearchTab t) {
    applyFilters(
      t,
      SearchFilters(categoryId: fixedCategoryId, categoryName: fixedCategoryName),
    );
  }

  // ------------------------------------------------------------------ live

  void _listenLive() {
    if (!Get.isRegistered<SocketService>()) return;
    SocketService.to.on('live-viewer-count', _onViewerCount);
    SocketService.to.on('live-streams-changed', _onStreamsChanged);
  }

  void _onViewerCount(dynamic data) {
    if (data is! Map) return;
    final id = (data['streamId'] ?? '').toString();
    final count = data['viewersCount'];
    if (id.isEmpty || count is! num) return;

    void patch(List<Map<String, dynamic>> list) {
      for (var i = 0; i < list.length; i++) {
        if ((list[i]['_id'] ?? '').toString() == id) {
          list[i] = {...list[i], 'viewersCount': count};
        }
      }
    }

    patch(results[SearchTab.shows]!.items);
    final t = top.value;
    if (t != null && t['shows'] is Map && (t['shows']['items'] is List)) {
      final items = (t['shows']['items'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      patch(items);
      top.value = {
        ...t,
        'shows': {...(t['shows'] as Map), 'items': items},
      };
    }
  }

  /// A show started or ended: reload what is on screen so nothing ended is
  /// shown as live.
  void _onStreamsChanged(dynamic _) {
    _liveRefresh?.cancel();
    _liveRefresh = Timer(const Duration(milliseconds: 600), () {
      if (submitted.value == null) return;
      _cache.removeWhere((k, _) => k.contains('type=top') || k.contains('type=shows'));
      if (tab.value == SearchTab.top) loadTop(force: true);
      if (results[SearchTab.shows]!.loadedKey != null) loadTab(SearchTab.shows, force: true);
    });
  }

  Future<void> retry() async {
    _cache.clear();
    if (tab.value == SearchTab.top) {
      await loadTop(force: true);
    } else {
      await loadTab(tab.value, force: true);
    }
  }
}
