import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'api_url.dart';
import 'offline_cache.dart';
import 'refresh_gate.dart';
import 'socket_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../core/app_route.dart';

import '../helpers/shared_prefe.dart';
import '../../global/controllers/safety_controller.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';

class ApiClient {
  final String baseUrl = ApiUrl.baseUrl;

  /// One client for the whole app, so connections are kept alive and reused.
  /// A new connection per request costs a DNS lookup and a TLS handshake
  /// (often 200-600 ms on mobile) before any data moves.
  static final http.Client _http = http.Client();

  /// GETs already on their way, by URL and token. A second identical GET
  /// waits for the first instead of hitting the server again.
  static final Map<String, Future<http.Response>> _inflight = {};

  /// Answers from the last few seconds, so going into a screen and back
  /// (or two screens asking for the same list) does not ask the server
  /// again. Any write by this app, or a pushed message/notification,
  /// makes them stale at once. Live, chat and notification reads are
  /// never reused: they must always be current.
  static final Map<String, _Recent> _recent = {};
  static const Duration _recentFor = Duration(seconds: 20);
  static const List<String> _alwaysAsk = [
    '/auctions',
    '/chat',
    '/message',
    '/notifications',
    '/tip/stream',
    '/giveaway',
    '/seller/application',
    '/users/profile',
  ];

  /// Every successful write tells list screens that server data changed.
  void _noteWrite(String uri, http.Response r) {
    if (r.statusCode >= 200 && r.statusCode < 300 && !uri.startsWith('/auth/')) {
      RefreshGate.markDataChanged();
    }
  }

  bool isPublicAuthRoute(String uri) {
    return uri.contains('/auth/login') ||
        uri.contains('/auth/signup') ||
        uri.contains('/auth/verify-account') ||
        uri.contains('/auth/forget-password') ||
        uri.contains('/auth/resend-otp');
  }

  // Base Headers
  Map<String, String> getHeader({String? uri}) {
    final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
    final bool isPublicAuth = uri != null && isPublicAuthRoute(uri);
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (token.isNotEmpty && !isPublicAuth) 'Authorization': 'Bearer $token',
    };
  }

  // Debug Log Helper for Requests
  void _logRequest(String method, Uri url, Map<String, String> headers, {dynamic body, Map<String, String>? fields, List<String>? filePaths, String? fileFieldName}) {
    if (!kDebugMode) return;
    print('╔═══════════════════════════════════════════════════════════════════════════');
    print('║ 🚀 [API REQUEST] -> ${method.toUpperCase()}');
    print('╠═══════════════════════════════════════════════════════════════════════════');
    print('║ 🔗 URL: $url');
    print('║ 📂 Headers:');
    headers.forEach((key, value) => print('║    • $key: $value'));
    if (body != null) {
      print('║ 📝 Body:');
      try {
        final parsed = body is String ? jsonDecode(body) : body;
        final prettyString = const JsonEncoder.withIndent('  ').convert(parsed);
        for (var line in prettyString.split('\n')) {
          print('║    $line');
        }
      } catch (_) {
        print('║    $body');
      }
    }
    if (fields != null && fields.isNotEmpty) {
      print('║ 📋 Fields:');
      fields.forEach((key, value) => print('║    • $key: $value'));
    }
    if (filePaths != null && filePaths.isNotEmpty) {
      print('║ 📁 Files (Field: $fileFieldName):');
      for (var path in filePaths) {
        print('║    • $path');
      }
    }
    print('╚═══════════════════════════════════════════════════════════════════════════');
  }

  // Debug Log Helper for Responses
  void _logResponse(String method, Uri url, http.Response response, DateTime startTime) {
    if (!kDebugMode) return;
    final duration = DateTime.now().difference(startTime).inMilliseconds;
    final isSuccess = response.statusCode >= 200 && response.statusCode < 300;
    final statusColor = isSuccess ? '✅' : '❌';
    print('╔═══════════════════════════════════════════════════════════════════════════');
    print('║ $statusColor [API RESPONSE] -> ${method.toUpperCase()} | Status: ${response.statusCode} | Time: ${duration}ms');
    print('╠═══════════════════════════════════════════════════════════════════════════');
    print('║ 🔗 URL: $url');
    print('║ 💬 Response Body:');
    try {
      final parsed = jsonDecode(response.body);
      final prettyString = const JsonEncoder.withIndent('  ').convert(parsed);
      for (var line in prettyString.split('\n')) {
        print('║    $line');
      }
    } catch (_) {
      for (var line in response.body.split('\n')) {
        print('║    $line');
      }
    }
    print('╚═══════════════════════════════════════════════════════════════════════════');
  }

  // Debug Log Helper for Errors
  void _logError(String method, Uri url, dynamic error, DateTime startTime) {
    if (!kDebugMode) return;
    final duration = DateTime.now().difference(startTime).inMilliseconds;
    print('╔═══════════════════════════════════════════════════════════════════════════');
    print('║ 💥 [API ERROR] -> ${method.toUpperCase()} | Time: ${duration}ms');
    print('╠═══════════════════════════════════════════════════════════════════════════');
    print('║ 🔗 URL: $url');
    print('║ ⚠️ Error details: $error');
    print('╚═══════════════════════════════════════════════════════════════════════════');
  }

  // POST Request
  Future<http.Response> postData(
    String uri,
    dynamic body, {
    Map<String, String>? headers,
  }) async {
    final url = Uri.parse('$baseUrl$uri');
    final Map<String, String> requestHeaders = headers ?? getHeader(uri: uri);
    final String requestBody = body is Map || body is List
        ? jsonEncode(body)
        : body.toString();

    _logRequest('POST', url, requestHeaders, body: body);

    final startTime = DateTime.now();
    try {
      final response = await _http.post(
        url,
        headers: requestHeaders,
        body: requestBody,
      ).timeout(const Duration(seconds: 15));

      _logResponse('POST', url, response, startTime);
      _noteWrite(uri, response);
      return await _checkAndRefreshToken(uri, response, () => postData(uri, body, headers: headers));
    } catch (e) {
      _logError('POST', url, e, startTime);
      rethrow;
    }
  }

  // POST Multipart Request
  Future<http.Response> postMultipart(
    String uri,
    Map<String, String> fields, {
    List<String>? filePaths,
    String fieldName = 'images',
    Map<String, String>? headers,
  }) async {
    final url = Uri.parse('$baseUrl$uri');
    final Map<String, String> requestHeaders = headers ?? getHeader();
    requestHeaders.remove('Content-Type');

    _logRequest(
      'POST (Multipart)',
      url,
      requestHeaders,
      fields: fields,
      filePaths: filePaths,
      fileFieldName: fieldName,
    );

    final startTime = DateTime.now();
    try {
      final request = http.MultipartRequest('POST', url);
      request.headers.addAll(requestHeaders);

      fields.forEach((key, value) {
        request.fields[key] = value;
      });

      if (filePaths != null) {
        for (String path in filePaths) {
          final mimeType = path.endsWith('.png') ? 'png' : 'jpeg';
          request.files.add(
            await http.MultipartFile.fromPath(
              fieldName,
              path,
              contentType: MediaType('image', mimeType),
            ),
          );
        }
      }

      final streamedResponse = await _http.send(request).timeout(
        const Duration(seconds: 30),
      );
      final response = await http.Response.fromStream(
        streamedResponse,
      ).timeout(const Duration(seconds: 30));

      _logResponse('POST (Multipart)', url, response, startTime);
      _noteWrite(uri, response);
      return await _checkAndRefreshToken(
        uri,
        response,
        () => postMultipart(uri, fields, filePaths: filePaths, fieldName: fieldName, headers: headers),
      );
    } catch (e) {
      _logError('POST (Multipart)', url, e, startTime);
      rethrow;
    }
  }

  // PATCH Request
  Future<http.Response> patchData(
    String uri,
    dynamic body, {
    Map<String, String>? headers,
  }) async {
    final url = Uri.parse('$baseUrl$uri');
    final Map<String, String> requestHeaders = headers ?? getHeader(uri: uri);
    final String requestBody = body is Map || body is List
        ? jsonEncode(body)
        : body.toString();

    _logRequest('PATCH', url, requestHeaders, body: body);

    final startTime = DateTime.now();
    try {
      final response = await _http.patch(
        url,
        headers: requestHeaders,
        body: requestBody,
      ).timeout(const Duration(seconds: 15));

      _logResponse('PATCH', url, response, startTime);
      _noteWrite(uri, response);
      return await _checkAndRefreshToken(uri, response, () => patchData(uri, body, headers: headers));
    } catch (e) {
      _logError('PATCH', url, e, startTime);
      rethrow;
    }
  }

  // PATCH Multipart Request
  Future<http.Response> patchMultipart(
    String uri,
    Map<String, String> fields, {
    String? filePath,
    String fieldName = 'profile',
    Map<String, String>? headers,
  }) async {
    final url = Uri.parse('$baseUrl$uri');
    final Map<String, String> requestHeaders = headers ?? getHeader(uri: uri);
    requestHeaders.remove('Content-Type');

    _logRequest(
      'PATCH (Multipart)',
      url,
      requestHeaders,
      fields: fields,
      filePaths: filePath != null ? [filePath] : null,
      fileFieldName: fieldName,
    );

    final startTime = DateTime.now();
    try {
      final request = http.MultipartRequest('PATCH', url);
      request.headers.addAll(requestHeaders);
      request.fields.addAll(fields);

      if (filePath != null) {
        final mimeType = filePath.endsWith('.png') ? 'png' : 'jpeg';
        request.files.add(
          await http.MultipartFile.fromPath(
            fieldName,
            filePath,
            contentType: MediaType('image', mimeType),
          ),
        );
      }

      final streamedResponse = await _http.send(request).timeout(
        const Duration(seconds: 30),
      );
      final response = await http.Response.fromStream(
        streamedResponse,
      ).timeout(const Duration(seconds: 30));

      _logResponse('PATCH (Multipart)', url, response, startTime);
      _noteWrite(uri, response);
      return await _checkAndRefreshToken(
        uri,
        response,
        () => patchMultipart(uri, fields, filePath: filePath, fieldName: fieldName, headers: headers),
      );
    } catch (e) {
      _logError('PATCH (Multipart)', url, e, startTime);
      rethrow;
    }
  }

  // DELETE Request
  Future<http.Response> deleteData(
    String uri, {
    dynamic body,
    Map<String, String>? headers,
  }) async {
    final url = Uri.parse('$baseUrl$uri');
    final Map<String, String> requestHeaders = headers ?? getHeader(uri: uri);
    final String? requestBody = body != null
        ? (body is Map || body is List ? jsonEncode(body) : body.toString())
        : null;

    _logRequest('DELETE', url, requestHeaders, body: body);

    final startTime = DateTime.now();
    try {
      final request = http.Request('DELETE', url);
      request.headers.addAll(requestHeaders);
      if (requestBody != null) {
        request.body = requestBody;
      }

      final streamedResponse = await _http.send(request).timeout(
        const Duration(seconds: 30),
      );
      final response = await http.Response.fromStream(
        streamedResponse,
      ).timeout(const Duration(seconds: 30));

      _logResponse('DELETE', url, response, startTime);
      _noteWrite(uri, response);
      return await _checkAndRefreshToken(
        uri,
        response,
        () => deleteData(uri, body: body, headers: headers),
      );
    } catch (e) {
      _logError('DELETE', url, e, startTime);
      rethrow;
    }
  }

  // GET Request. Identical GETs that overlap share one server call.
  Future<http.Response> getData(
    String uri, {
    Map<String, String>? headers,
  }) {
    final requestHeaders = headers ?? getHeader(uri: uri);
    final key = '$uri|${requestHeaders['Authorization'] ?? ''}';
    final pending = _inflight[key];
    if (pending != null) return pending;
    final recent = _recent[key];
    if (recent != null) {
      if (recent.version == RefreshGate.dataVersion &&
          DateTime.now().difference(recent.at) < _recentFor) {
        return Future.value(recent.response);
      }
      _recent.remove(key);
    }
    final version = RefreshGate.dataVersion;
    final call = _get(uri, requestHeaders, headers);
    _inflight[key] = call;
    call.then((r) {
      _inflight.remove(key);
      if (r.statusCode == 200 &&
          r.headers['x-offline'] == null &&
          version == RefreshGate.dataVersion &&
          !_alwaysAsk.any(uri.contains)) {
        if (_recent.length > 80) _recent.clear();
        _recent[key] = _Recent(r, DateTime.now(), version);
      }
    }, onError: (Object _) {
      _inflight.remove(key);
    }).ignore();
    return call;
  }

  Future<http.Response> _get(
    String uri,
    Map<String, String> requestHeaders,
    Map<String, String>? headers,
  ) async {
    final url = Uri.parse('$baseUrl$uri');
    _logRequest('GET', url, requestHeaders);

    final startTime = DateTime.now();
    final keep = OfflineCache.canKeep(uri);
    final cacheKey = '${SharePrefsHelper.getString(SharePrefsHelper.userIdKey)}|$uri';
    http.Response response;
    try {
      response = await _http.get(url, headers: requestHeaders).timeout(const Duration(seconds: 12));
    } catch (e) {
      _logError('GET', url, e, startTime);
      // No connection: show the last answer this user got, if there is one.
      final saved = keep ? await OfflineCache.read(cacheKey) : null;
      if (saved == null) rethrow;
      debugPrint('📦 OFFLINE: showing saved answer for $uri');
      return http.Response.bytes(
        saved,
        200,
        headers: const {'content-type': 'application/json; charset=utf-8', 'x-offline': '1'},
      );
    }

    _logResponse('GET', url, response, startTime);
    if (keep && response.statusCode == 200) {
      OfflineCache.save(cacheKey, response.bodyBytes);
    }
    return await _checkAndRefreshToken(uri, response, () => _get(uri, headers ?? getHeader(uri: uri), headers));
  }

  // Interceptor to handle expired tokens, permission errors, and retry requests
  Future<http.Response> _checkAndRefreshToken(
    String uri,
    http.Response response,
    Future<http.Response> Function() retryAction,
  ) async {
    // If public auth route, or in Guest mode, do not trigger forced logout or refresh token logic
    if (isPublicAuthRoute(uri) ||
        SharePrefsHelper.isGuest ||
        SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isEmpty) {
      return response;
    }
    // Check if session/token is expired or account is invalid
    if (response.statusCode >= 400) {
      try {
        final Map<String, dynamic> body = jsonDecode(response.body);
        final String rawMsg = (body['message'] ?? body['error'] ?? body['msg'] ?? "").toString();
        final String lowerMsg = rawMsg.toLowerCase();

        if (lowerMsg.contains("account is deleted") ||
            lowerMsg.contains("account has been deleted") ||
            lowerMsg.contains("user not found") ||
            lowerMsg.contains("user does not exist") ||
            lowerMsg.contains("account is deactivated") ||
            lowerMsg.contains("jwt malformed") ||
            lowerMsg.contains("invalid token") ||
            lowerMsg.contains("invalid signature") ||
            lowerMsg.contains("token is not valid")) {
          // An expired access token is not on this list on purpose: it is
          // renewed with the refresh token below instead of logging out.
          await _logoutUser(message: rawMsg.isNotEmpty ? rawMsg : "Your session has expired. Please log in again.");
          return response;
        }
      } catch (_) {}
    }

    if ((response.statusCode == 401 || (response.statusCode == 403 && (uri.contains("/users/profile") || uri == ApiUrl.profile))) && uri != "/auth/refresh-token") {
      final token = SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey);
      if (token.isEmpty) {
        // Guest user attempting a protected action
        SafetyController.showAuthRequiredDialog();
        return response;
      }

      final success = await _refreshToken();
      if (success) {
        // Token refresh succeeded, retry request with new token
        return await retryAction();
      } else {
        // Refresh failed, log out user and redirect directly to Login
        await _logoutUser(message: "Your session has expired. Please log in again.");
      }
    } else if (response.statusCode == 403) {
      try {
        final Map<String, dynamic> body = jsonDecode(response.body);
        final String message = (body['message'] ?? body['error'] ?? body['msg'] ?? "").toString();
        if (message.toLowerCase().contains("not verified") || 
            message.toLowerCase().contains("admin approval") ||
            message.toLowerCase().contains("seller account")) {
          _showVerificationPendingDialog(message);
        }
      } catch (_) {}
    }
    return response;
  }

  // Several requests can expire at once; they share one refresh call.
  static Future<bool>? _refreshInFlight;

  Future<bool> _refreshToken() {
    return _refreshInFlight ??= _doRefreshToken().whenComplete(() => _refreshInFlight = null);
  }

  // Calls refresh token endpoint to get new access token
  Future<bool> _doRefreshToken() async {
    final rToken = SharePrefsHelper.getString(SharePrefsHelper.refreshTokenKey);
    if (rToken.isEmpty) return false;

    try {
      final url = Uri.parse('$baseUrl/auth/refresh-token');
      final headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      final body = jsonEncode({
        'refreshToken': rToken,
      });

      if (kDebugMode) {
        print("🔄 [API CLIENT] Session expired. Trying to refresh token...");
      }

      final response = await _http.post(url, headers: headers, body: body);
      if (response.statusCode == 200 || response.statusCode == 201) {
        final resBody = jsonDecode(response.body);
        final data = resBody['data'] is Map ? resBody['data'] : resBody;
        final newAccessToken = data['accessToken'] ?? data['token'] ?? resBody['accessToken'] ?? "";
        final newRefreshToken = data['refreshToken'] ?? resBody['refreshToken'] ?? "";

        if (newAccessToken.toString().isNotEmpty) {
          await SharePrefsHelper.setString(SharePrefsHelper.accessTokenKey, newAccessToken.toString());
          if (newRefreshToken.toString().isNotEmpty) {
            await SharePrefsHelper.setString(SharePrefsHelper.refreshTokenKey, newRefreshToken.toString());
          }
          // The socket authenticates in its handshake; give later reconnects
          // the new token without dropping the live connection.
          try {
            if (Get.isRegistered<SocketService>()) {
              Get.find<SocketService>().updateAuthToken(newAccessToken.toString());
            }
          } catch (_) {}
          if (kDebugMode) {
            print("✅ [API CLIENT] Token refresh successful. Saved to SharedPreferences.");
          }
          return true;
        }
      }
      if (kDebugMode) {
        print("❌ [API CLIENT] Token refresh failed: Status ${response.statusCode}");
      }
      return false;
    } catch (e) {
      if (kDebugMode) {
        print("❌ [API CLIENT] Token refresh exception: $e");
      }
      return false;
    }
  }

  // Clear preferences and navigate back to Login
  Future<void> _logoutUser({String? message}) async {
    if (kDebugMode) {
      print("🚨 [API CLIENT] Redirecting to Login screen...");
    }
    try {
      Get.find<SocketService>().disconnectSocket();
    } catch (_) {}
    await SharePrefsHelper.clear();
    Get.offAllNamed(AppRoute.login);
    showAppSnackbar(
      "Session Expired",
      message ?? "Your session has expired. Please log in again.",
      snackPosition: SnackPosition.BOTTOM,
      backgroundColor: const Color(0xFFFF6B35),
      colorText: Colors.white,
      duration: const Duration(seconds: 4),
    );
  }

  void _showVerificationPendingDialog(String message) {
    if (Get.isDialogOpen ?? false) return;
    
    Get.dialog(
      AlertDialog(
        backgroundColor: const Color(0xFF11111A),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24.r)),
        title: Row(
          children: [
            Icon(
              Icons.hourglass_empty_rounded,
              color: const Color(0xFFFFB800),
              size: 24.sp,
            ),
            SizedBox(width: 10.w),
            Text(
              "Verification Pending",
              style: TextStyle(color: Colors.white, fontSize: 18.sp, fontWeight: FontWeight.w900),
            ),
          ],
        ),
        content: Text(
          message.isNotEmpty ? message : "Your seller account is not verified yet. Please wait for admin approval.",
          style: TextStyle(color: Colors.white70, fontSize: 14.sp),
        ),
        actions: [
          TextButton(
            onPressed: () => Get.back(),
            child: Text(
              "Got it",
              style: TextStyle(color: const Color(0xFF8B9BFF), fontWeight: FontWeight.bold, fontSize: 14.sp),
            ),
          ),
        ],
      ),
    );
  }
}

class _Recent {
  _Recent(this.response, this.at, this.version);
  final http.Response response;
  final DateTime at;
  final int version;
}
