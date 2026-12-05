import 'dart:convert';

import 'package:get/get.dart';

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
    if (_loaded && !force) return;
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
      _loaded = true;
    } catch (e) {
      Get.log('[SavedItems] load failed: $e');
    } finally {
      isLoading.value = false;
    }
  }

  /// Saves or un-saves a listing. Shows the change at once and puts it back
  /// if the server refuses. Returns whether it is saved afterwards.
  Future<bool> toggle(Map<String, dynamic> product) async {
    final id = idOf(product);
    if (id.isEmpty) return false;
    final wasSaved = ids.contains(id);
    if (wasSaved) {
      ids.remove(id);
      items.removeWhere((p) => idOf(p) == id);
    } else {
      ids.add(id);
      items.insert(0, product);
    }
    try {
      final res = await Get.find<ApiClient>().postData('${ApiUrl.favourite}/toggle', {
        'favouriteType': 'product',
        'product': id,
      });
      if (res.statusCode != 200 && res.statusCode != 201) throw Exception('status ${res.statusCode}');
      final status = jsonDecode(res.body)['data']?['status'];
      final saved = status == null ? !wasSaved : status == 'added';
      if (saved != !wasSaved) await load(force: true);
      return saved;
    } catch (e) {
      Get.log('[SavedItems] toggle failed: $e');
      // Put it back the way it was.
      if (wasSaved) {
        ids.add(id);
        items.insert(0, product);
      } else {
        ids.remove(id);
        items.removeWhere((p) => idOf(p) == id);
      }
      return wasSaved;
    }
  }
}
