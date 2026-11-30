import 'package:firebase_analytics/firebase_analytics.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/widgets.dart';

/// Google Analytics for Firebase.
///
/// With the plugin in the app, Firebase counts daily / weekly / monthly active
/// users, sessions, countries and platforms on its own. The observer below
/// adds which screens people open. No advertising ID is used, so iOS does not
/// need the App Tracking Transparency prompt.
///
/// Collection only reaches the dashboard once Google Analytics is enabled for
/// the Firebase project and the app ships the config files downloaded after
/// that (GoogleService-Info.plist with IS_ANALYTICS_ENABLED = true).
class AnalyticsService {
  AnalyticsService._();

  static FirebaseAnalytics? get _analytics =>
      Firebase.apps.isEmpty ? null : FirebaseAnalytics.instance;

  /// Screen views for GetX named routes. Empty when Firebase failed to start,
  /// so the app still runs.
  static List<NavigatorObserver> get observers {
    final analytics = _analytics;
    if (analytics == null) return const [];
    return [FirebaseAnalyticsObserver(analytics: analytics)];
  }

  /// Ties events to the signed-in account (the ARIES user id, never an email).
  static Future<void> setUser(String? userId) async {
    try {
      await _analytics?.setUserId(id: (userId?.isEmpty ?? true) ? null : userId);
    } catch (e) {
      debugPrint('⚠️ Analytics setUser failed: $e');
    }
  }

  static Future<void> logLogin() async {
    try {
      await _analytics?.logLogin(loginMethod: 'email');
    } catch (e) {
      debugPrint('⚠️ Analytics logLogin failed: $e');
    }
  }

  static Future<void> logSignUp() async {
    try {
      await _analytics?.logSignUp(signUpMethod: 'email');
    } catch (e) {
      debugPrint('⚠️ Analytics logSignUp failed: $e');
    }
  }
}
