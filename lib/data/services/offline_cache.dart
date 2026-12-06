import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

/// Keeps the last good answer of each GET on the phone, per signed-in user,
/// so a screen can still show what the user saw before when there is no
/// internet. Only reads are kept; anything that must be fresh (payments,
/// stream tokens, shipping rates, sign-in) is never stored.
class OfflineCache {
  OfflineCache._();

  static Directory? _dir;
  static Future<Directory?>? _opening;

  /// Bodies larger than this are not worth keeping.
  static const int _maxBytes = 768 * 1024;

  static const List<String> _never = [
    '/auth/',
    '/payment',
    '/subscription',
    '/auctions/token',
    '/shipping/rates',
    '/partner/validate-code',
    '/seller/stripe',
    '/upload',
    '/app-version',
    '/tip/create-intent',
  ];

  static bool canKeep(String uri) => !_never.any(uri.contains);

  static Future<Directory?> _folder() {
    if (_dir != null) return Future.value(_dir);
    return _opening ??= () async {
      try {
        final base = await getApplicationSupportDirectory();
        final d = Directory('${base.path}/offline_api');
        if (!d.existsSync()) d.createSync(recursive: true);
        _dir = d;
      } catch (e) {
        debugPrint('OfflineCache: no folder ($e)');
      }
      _opening = null;
      return _dir;
    }();
  }

  /// 64-bit FNV-1a, as hex: a stable file name for any key.
  static String _name(String key) {
    var h = 0xcbf29ce484222325;
    for (final b in utf8.encode(key)) {
      h ^= b;
      h *= 0x100000001b3; // wraps at 64 bits on the Dart VM
    }
    return h.toUnsigned(64).toRadixString(16);
  }

  /// Saves a successful answer. Never throws, never waits on the caller.
  static void save(String key, List<int> bytes) {
    if (bytes.isEmpty || bytes.length > _maxBytes) return;
    _folder().then((d) async {
      if (d == null) return;
      final f = File('${d.path}/${_name(key)}');
      final tmp = File('${f.path}.tmp');
      await tmp.writeAsBytes(bytes, flush: false);
      await tmp.rename(f.path);
    }).catchError((Object e) {
      debugPrint('OfflineCache: save failed ($e)');
    });
  }

  /// The last saved answer for [key], or null.
  static Future<List<int>?> read(String key) async {
    try {
      final d = await _folder();
      if (d == null) return null;
      final f = File('${d.path}/${_name(key)}');
      if (!f.existsSync()) return null;
      return await f.readAsBytes();
    } catch (_) {
      return null;
    }
  }

  /// Removes everything (sign out).
  static Future<void> clear() async {
    try {
      final d = await _folder();
      if (d != null && d.existsSync()) {
        await d.delete(recursive: true);
        _dir = null;
      }
    } catch (e) {
      debugPrint('OfflineCache: clear failed ($e)');
    }
  }
}
