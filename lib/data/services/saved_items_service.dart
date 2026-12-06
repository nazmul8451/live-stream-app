import 'dart:convert';

import 'package:get/get.dart';

import '../../global/helper/app_snackbar.dart';
import '../helpers/shared_prefe.dart';
import 'api_client.dart';
import 'api_url.dart';

/// Listings this user saved with the heart. One copy for the whole app, so the
/// product page and the Activity "Saved" tab always agree.
class SavedItemsService extends GetxService {
  static SavedItemsService get to => Get.isRegistered<SavedItemsService>()
      ? Get.find<SavedItemsService>()
      : Get.put(SavedItemsService(), permanent: true);

  final RxList<Map<String, dynamic>> items = <Map<String, dynamic>>[].obs;
  final RxSet<String> ids = <String>{}.obs;
  final RxBool isLoading = false.obs;
  bool _loaded = false;
  String _loadedFor = '';

  bool get _signedIn =>
      !SharePrefsHelper.isGuest && SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isNotEmpty;

  bool isSaved(String productId) => ids.contains(productId);

  static String idOf(Map product) => (product['_id'] ?? product['id'] ?? '').toString();

  /// Loads once; pass [force] to refresh (pull to refresh, tab opened).
  Future<void> load({bool force = false}) async {
    if (!_signedIn) {
      items.clear();
      ids.clear();
      return;
    }
    final me = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
    if (_loaded && !force && _loadedFor == me) return;
    if (items.isEmpty) isLoading.value = true;
    try {
      final res = await Get.find<ApiClient>()
          .getData('${ApiUrl.favourite}/my-favourites?favouriteType=product&limit=100');
      if (res.statusCode != 200) return;
      final data = jsonDecode(res.body)['data'];
      final rows = data is Map && data['data'] is List ? data['data'] as List : (data is List ? data : const []);
      final products = rows
          .whereType<Map>()
          .map((row) => row['product'])
          .whereType<Map>()
          .map((p) => Map<String, dynamic>.from(p))
          .toList();
      items.assignAll(products);
      ids
        ..clear()
        ..addAll(products.map(idOf).where((id) => id.isNotEmpty));
      // Keep taps that are still on their way to the server.
      _wanted.forEach((id, want) => want ? ids.add(id) : ids.remove(id));
      _loaded = true;
      _loadedFor = me;
    } catch (e) {
      Get.log('[SavedItems] load failed: $e');
    } finally {
      isLoading.value = false;
    }
  }

  /// What the user last asked for, per listing, while a request is out.
  final Map<String, bool> _wanted = {};
  final Set<String> _sending = {};

  /// Saves or un-saves a listing. The heart changes at once; the server is
  /// told in the background. Taps in quick succession are merged: only the
  /// last choice is sent, and it is put back only if the server refuses.
  /// Returns whether it is saved afterwards (as shown).
  Future<bool> toggle(Map<String, dynamic> product) async {
    final id = idOf(product);
    if (id.isEmpty) return false;
    final want = !ids.contains(id);
    _show(id, product, want);
    _wanted[id] = want;
    if (!_sending.contains(id)) _sync(id, product);
    return want;
  }

  void _show(String id, Map<String, dynamic> product, bool saved) {
    if (saved) {
      ids.add(id);
      if (!items.any((p) => idOf(p) == id)) items.insert(0, product);
    } else {
      ids.remove(id);
      items.removeWhere((p) => idOf(p) == id);
    }
  }

  /// Sends toggles until the server matches what the user last chose.
  Future<void> _sync(String id, Map<String, dynamic> product) async {
    _sending.add(id);
    // The server only toggles, so it starts from the opposite of the first wish.
    bool serverSaved = !(_wanted[id] ?? true);
    try {
      for (var tries = 0; tries < 4 && _wanted[id] != serverSaved; tries++) {
        final res = await Get.find<ApiClient>().postData('${ApiUrl.favourite}/toggle', {
          'favouriteType': 'product',
          'product': id,
        });
        if (res.statusCode != 200 && res.statusCode != 201) throw Exception('status ${res.statusCode}');
        final status = jsonDecode(res.body)['data']?['status'];
        serverSaved = status == null ? !serverSaved : status == 'added';
      }
      if (_wanted[id] != serverSaved) _show(id, product, serverSaved);
    } catch (e) {
      Get.log('[SavedItems] toggle failed: $e');
      // Show what the server really has.
      _show(id, product, serverSaved);
      showAppSnackbar("Couldn't save", 'Check your connection and try again.');
    } finally {
      _sending.remove(id);
      _wanted.remove(id);
    }
  }
}
