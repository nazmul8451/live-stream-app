import 'dart:convert';

import 'package:get/get.dart';

import '../helpers/shared_prefe.dart';

/// What the search page remembers on this phone: the last searches and the
/// seller profiles opened most recently. Kept locally (SharedPreferences),
/// never sent to the server.
class SearchHistoryService extends GetxService {
  static SearchHistoryService get to => Get.isRegistered<SearchHistoryService>()
      ? Get.find<SearchHistoryService>()
      : Get.put(SearchHistoryService(), permanent: true);

  static const _searchesKey = 'searchRecentQueries';
  static const _usersKey = 'searchRecentUsers';
  static const _maxSearches = 12;
  static const _maxUsers = 12;

  final RxList<String> searches = <String>[].obs;
  final RxList<Map<String, dynamic>> users = <Map<String, dynamic>>[].obs;

  @override
  void onInit() {
    super.onInit();
    searches.assignAll(_readList(_searchesKey).whereType<String>());
    users.assignAll(_readList(_usersKey)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e)));
  }

  List<dynamic> _readList(String key) {
    try {
      final raw = SharePrefsHelper.getString(key);
      if (raw.isEmpty) return [];
      final v = jsonDecode(raw);
      return v is List ? v : [];
    } catch (_) {
      return [];
    }
  }

  void addSearch(String query) {
    final q = query.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (q.isEmpty) return;
    searches.removeWhere((s) => s.toLowerCase() == q.toLowerCase());
    searches.insert(0, q);
    if (searches.length > _maxSearches) searches.removeRange(_maxSearches, searches.length);
    SharePrefsHelper.setString(_searchesKey, jsonEncode(searches.toList()));
  }

  void removeSearch(String query) {
    searches.remove(query);
    SharePrefsHelper.setString(_searchesKey, jsonEncode(searches.toList()));
  }

  void clearSearches() {
    searches.clear();
    SharePrefsHelper.remove(_searchesKey);
  }

  /// Remember a profile the user opened. [user] needs `_id`; name, username
  /// and profile (photo) are shown on the search page.
  void addUser(Map<String, dynamic> user) {
    final id = (user['_id'] ?? user['id'] ?? '').toString();
    if (id.isEmpty) return;
    final entry = {
      '_id': id,
      'name': (user['fullName'] ?? user['name'] ?? '').toString(),
      'username': (user['username'] ?? '').toString(),
      'profile': (user['profile'] ?? user['avatar'] ?? user['image'] ?? '').toString(),
    };
    if (entry['name']!.isEmpty && entry['username']!.isEmpty) return;
    users.removeWhere((u) => u['_id'] == id);
    users.insert(0, entry);
    if (users.length > _maxUsers) users.removeRange(_maxUsers, users.length);
    SharePrefsHelper.setString(_usersKey, jsonEncode(users.toList()));
  }

  void clearUsers() {
    users.clear();
    SharePrefsHelper.remove(_usersKey);
  }
}
