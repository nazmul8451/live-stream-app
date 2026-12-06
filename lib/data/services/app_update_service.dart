import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import '../../core/app_version.dart';
import '../helpers/shared_prefe.dart';
import 'api_url.dart';

/// Tells people when a newer AREIS is in the store.
///
/// * The newest version comes from the App Store's public lookup (iOS) and
///   from `GET /public/app-version` on our API (both platforms; the only
///   source on Android, which has no public lookup).
/// * Newer version available → a dialog with "Update" and "Later". "Later"
///   is remembered for that version, so each version asks once.
/// * Installed version below the API's `minVersion` → a dialog that cannot be
///   closed, for a build that must not be used any more.
///
/// Every failure (no network, store not reachable) is silent: the app just
/// carries on.
class AppUpdateService {
  AppUpdateService._();
  static final AppUpdateService instance = AppUpdateService._();

  static const String _iosAppId = '6807249678';
  static const String _bundleId = 'com.culturecards.app';
  static const String _skippedKey = 'appUpdateSkippedVersion';

  /// Debug builds only: pretend the store has this version, to see the dialog.
  /// `flutter run --dart-define=UPDATE_TEST_LATEST=9.9.9`
  /// (`UPDATE_TEST_MIN` does the same for the forced dialog.)
  static const String _testLatest = String.fromEnvironment('UPDATE_TEST_LATEST');
  static const String _testMin = String.fromEnvironment('UPDATE_TEST_MIN');

  bool _checked = false;
  bool _dialogOpen = false;

  bool get _supported => !kIsWeb && (Platform.isIOS || Platform.isAndroid);

  /// Runs once per app start, a few seconds in, so it never slows the launch.
  void checkSoon() {
    if (_checked || !_supported) return;
    _checked = true;
    Timer(const Duration(seconds: 3), () {
      check().catchError((e) => debugPrint('⚠️ [AppUpdate] $e'));
    });
  }

  Future<void> check() async {
    final results = await Future.wait([
      _fetchApiVersions(),
      Platform.isIOS ? _fetchAppStoreVersion() : Future.value(''),
    ]);
    final api = results[0] as Map<String, String>;
    final storeVersion = results[1] as String;

    var latest = _max(api['latest'] ?? '', storeVersion);
    var min = api['min'] ?? '';
    if (kDebugMode && _testLatest.isNotEmpty) latest = _testLatest;
    if (kDebugMode && _testMin.isNotEmpty) min = _testMin;

    debugPrint('🆕 [AppUpdate] installed $kAppVersion, latest "$latest", min "$min"');

    if (min.isNotEmpty && compareVersions(kAppVersion, min) < 0) {
      await _showDialog(latest.isNotEmpty ? latest : min, forced: true);
      return;
    }
    if (latest.isEmpty || compareVersions(kAppVersion, latest) >= 0) return;
    if (SharePrefsHelper.getString(_skippedKey) == latest) return;
    await _showDialog(latest, forced: false);
  }

  /// `{latest, min}` for this platform from our API; empty on any failure.
  Future<Map<String, String>> _fetchApiVersions() async {
    try {
      final res = await http
          .get(Uri.parse('${ApiUrl.baseUrl}/public/app-version'))
          .timeout(const Duration(seconds: 6));
      if (res.statusCode != 200) return {};
      final data = (jsonDecode(res.body) as Map)['data'];
      final p = data is Map ? data[Platform.isIOS ? 'ios' : 'android'] : null;
      if (p is! Map) return {};
      return {
        'latest': (p['latestVersion'] ?? '').toString().trim(),
        'min': (p['minVersion'] ?? '').toString().trim(),
      };
    } catch (e) {
      debugPrint('⚠️ [AppUpdate] api: $e');
      return {};
    }
  }

  /// The version live on the App Store; empty on any failure.
  Future<String> _fetchAppStoreVersion() async {
    try {
      // The lookup is cached by Apple's CDN; the timestamp asks for a fresh copy.
      final uri = Uri.parse(
          'https://itunes.apple.com/lookup?bundleId=$_bundleId&t=${DateTime.now().millisecondsSinceEpoch}');
      final res = await http.get(uri).timeout(const Duration(seconds: 6));
      if (res.statusCode != 200) return '';
      final results = (jsonDecode(res.body) as Map)['results'];
      if (results is! List || results.isEmpty) return '';
      return (results.first['version'] ?? '').toString().trim();
    } catch (e) {
      debugPrint('⚠️ [AppUpdate] app store: $e');
      return '';
    }
  }

  Future<void> _openStore() async {
    final Uri primary;
    final Uri fallback;
    if (Platform.isIOS) {
      primary = Uri.parse('itms-apps://apps.apple.com/app/id$_iosAppId');
      fallback = Uri.parse('https://apps.apple.com/app/id$_iosAppId');
    } else {
      primary = Uri.parse('market://details?id=$_bundleId');
      fallback = Uri.parse('https://play.google.com/store/apps/details?id=$_bundleId');
    }
    try {
      if (await launchUrl(primary, mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    await launchUrl(fallback, mode: LaunchMode.externalApplication);
  }

  Future<void> _showDialog(String version, {required bool forced}) async {
    if (_dialogOpen || Get.overlayContext == null) return;
    _dialogOpen = true;
    final store = Platform.isIOS ? 'App Store' : 'Google Play';
    await Get.dialog<void>(
      PopScope(
        canPop: !forced,
        child: AlertDialog(
          backgroundColor: const Color(0xFF171828),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22.r),
            side: BorderSide(color: Colors.white.withValues(alpha: 0.10)),
          ),
          title: Row(
            children: [
              Container(
                width: 34.r,
                height: 34.r,
                decoration: BoxDecoration(
                  color: const Color(0xFF8B9BFF).withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Icon(Icons.system_update_alt_rounded,
                    color: const Color(0xFF8B9BFF), size: 18.sp),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  forced ? 'Update required' : 'New version available',
                  style: TextStyle(
                      color: Colors.white, fontSize: 16.sp, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          content: Text(
            forced
                ? 'This version of AREIS is no longer supported. Update to version $version on the $store to keep using the app.'
                : 'AREIS $version is on the $store with new features and fixes. You have $kAppVersion.',
            style: TextStyle(color: Colors.white70, fontSize: 13.sp, height: 1.4),
          ),
          actionsPadding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 16.h),
          actions: [
            if (!forced)
              TextButton(
                onPressed: () {
                  SharePrefsHelper.setString(_skippedKey, version);
                  Get.back();
                },
                child: Text('Later',
                    style: TextStyle(
                        color: Colors.white54, fontSize: 13.sp, fontWeight: FontWeight.w600)),
              ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF8B9BFF),
                foregroundColor: const Color(0xFF0F0B1E),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                elevation: 0,
              ),
              onPressed: () {
                _openStore();
                // A required update stays on screen until they install it.
                if (!forced) Get.back();
              },
              child: Text('Update',
                  style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w800)),
            ),
          ],
        ),
      ),
      barrierDismissible: !forced,
    );
    _dialogOpen = false;
  }

  static String _max(String a, String b) {
    if (a.isEmpty) return b;
    if (b.isEmpty) return a;
    return compareVersions(a, b) >= 0 ? a : b;
  }

  /// Negative if [a] is older than [b], 0 if equal, positive if newer.
  /// "1.1" equals "1.1.0"; an empty or unreadable part counts as 0.
  static int compareVersions(String a, String b) {
    List<int> parts(String v) =>
        v.split('.').map((p) => int.tryParse(p.trim()) ?? 0).toList();
    final pa = parts(a), pb = parts(b);
    for (var i = 0; i < (pa.length > pb.length ? pa.length : pb.length); i++) {
      final x = i < pa.length ? pa[i] : 0;
      final y = i < pb.length ? pb[i] : 0;
      if (x != y) return x - y;
    }
    return 0;
  }
}
