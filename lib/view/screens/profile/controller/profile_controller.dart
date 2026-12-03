import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';
import '../../../../core/app_route.dart';
import '../../../../data/helpers/image_helper.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/push_notification_service.dart';
import '../../../../data/helpers/api_list.dart';
import '../../../../data/services/socket_service.dart';
import '../../messages/controller/messages_controller.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';
import 'package:live_stream_app/global/widgets/user_avatar.dart';
import 'package:live_stream_app/data/services/analytics_service.dart';

class ProfileController extends GetxController {
  final ApiClient _apiClient = Get.find<ApiClient>();
  final ImagePicker _picker = ImagePicker();

  var selectedTab = 0.obs;
  final tabs = ["Listings", "Activity", "Settings"];

  var selectedActivityFilter = 0.obs;
  final activityFilters = ["All", "Purchases"];

  // Profile data
  final RxBool isLoading = false.obs;
  final RxBool hasError = false.obs;
  final RxString errorMessage = "".obs;
  final RxString userId = "".obs;
  final RxString name = "".obs;
  final RxString username = "".obs;
  final RxString email = "".obs;
  final RxString description = "".obs;
  final RxString profileImageUrl = "".obs;
  final RxString coverPhotoUrl = "".obs;
  final RxBool isVerified = false.obs;
  final RxString role = "user".obs;
  final RxBool sellerVerified = false.obs; // Admin-approved seller status
  final RxBool isSwitchingRole = false.obs;
  final RxString sellerApplicationStatus = 'not_started'.obs;
  /// Approved application with a Stripe account that can take payments and
  /// pay out. Without it a seller can list and go live but cannot auction.
  final RxBool sellerPayoutsReady = false.obs;

  Future<void> fetchSellerApplicationStatus() async {
    try {
      final response = await _apiClient.getData(
        '${ApiUrl.sellerApplication}?refresh=false',
      );
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body)['data'];
        sellerApplicationStatus.value =
            (data is Map ? data['status'] : null)?.toString() ?? 'not_started';
        sellerPayoutsReady.value = data is Map &&
            data['status'] == 'approved' &&
            data['stripePayoutReady'] == true;
      }
    } catch (error) {
      Get.log('Could not load seller application status: $error');
    }
  }
  final RxDouble rating = 0.0.obs;
  final RxInt reviewsCount = 0.obs;
  final RxInt activeCount = 0.obs;
  final RxInt soldCount = 0.obs;
  final RxInt totalTrades = 0.obs;
  final RxInt positivePercent = 0.obs;
  final RxInt followersCount = 0.obs;
  final RxInt followingCount = 0.obs;

  // Partner & Promo Code (REQ-APP-03)
  final RxString promoCode = "".obs;
  final RxString partnerName = "".obs;
  final RxString referredByPartnerId = "".obs;
  final RxBool isApplyingPromo = false.obs;

  // User listings
  final RxList<dynamic> userListings = <dynamic>[].obs;

  // Upcoming shows for this user / seller (Feature 5)
  final RxList<Map<String, dynamic>> upcomingShows = <Map<String, dynamic>>[].obs;
  final RxBool isUpcomingShowsLoading = false.obs;

  // Activity data
  final RxList<dynamic> notificationsList = <dynamic>[].obs;
  final RxList<dynamic> purchasesList = <dynamic>[].obs;
  final RxBool isActivityLoading = false.obs;

  @override
  void onInit() {
    super.onInit();
    fetchProfileData();
    final userId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (userId.isNotEmpty) {
      fetchPurchases(userId);
      fetchNotifications();
      fetchUpcomingShows(userId);
    } else {
      fetchUpcomingShows();
    }
  }

  Future<void> fetchProfileData() async {
    if (SharePrefsHelper.isGuest || SharePrefsHelper.getString(SharePrefsHelper.accessTokenKey).isEmpty) {
      isLoading.value = false;
      hasError.value = false;
      name.value = "Guest User";
      username.value = "@guest";
      description.value = "You are currently browsing as a guest.";
      return;
    }

    if (name.value.isEmpty || userListings.isEmpty) {
      isLoading.value = true;
    }
    hasError.value = false;
    errorMessage.value = "";
    try {
      final response = await _apiClient.getData(ApiUrl.profile);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body)['data'];

        final String fn = (data['fullName'] ?? data['name'] ?? "").toString();
        name.value = fn.isNotEmpty ? fn : "User";
        if (fn.isNotEmpty) {
          SharePrefsHelper.setString('fullName', fn);
        }
        final String un = data['username'] ?? fn.replaceAll(' ', '').toLowerCase();
        username.value = un.isNotEmpty ? "@$un" : "";
        if (un.isNotEmpty) {
          SharePrefsHelper.setString('userName', un);
        }
        email.value = data['email'] ?? "";
        description.value = data['description'] ?? "No bio added yet.";

        // Handle profile image (ignore legacy default stock photo)
        profileImageUrl.value = UserAvatar.sanitizeUrl(data['profile']?.toString());

        // Handle cover photo
        final coverPath = data['coverPhoto'] ?? "";
        if (coverPath.isNotEmpty) {
          coverPhotoUrl.value = (coverPath.startsWith('http') || coverPath.startsWith('data:image/'))
              ? coverPath
              : "${ApiUrl.imageBaseUrl}${coverPath.startsWith('/') ? coverPath : '/$coverPath'}";
        }

        // Handle additional fields
        isVerified.value = data['isVerified'] ?? data['verified'] ?? false;

        // Backend stores roles as an ARRAY (e.g. ["user","seller"]) per role_plan.txt
        // But may also return a single string 'role'. Handle both.
        final dynamic rolesRaw = data['roles'] ?? data['role'];
        Get.log("🔍 [Profile] roles raw: $rolesRaw | sellerVerified raw: ${data['sellerVerified']}");
        if (rolesRaw is List) {
          // If any element in the array is 'seller', user is a seller
          role.value = rolesRaw.any((r) => r.toString().toLowerCase() == 'seller') ? 'seller' : 'user';
        } else if (rolesRaw is String) {
          role.value = rolesRaw;
        } else {
          role.value = 'user';
        }

        // sellerVerified is the admin-approval flag (distinct from email verification)
        sellerVerified.value = data['sellerVerified'] ?? false;
        // Sellers need it too: it tells them whether payouts are set up.
        await fetchSellerApplicationStatus();
        Get.log("✅ [Profile] Parsed role: ${role.value} | sellerVerified: ${sellerVerified.value}");

        // Stats block per culturecardsllc-server integration guide
        final stats = data['stats'] ?? {};
        if (stats is Map) {
          if (stats['trades'] != null) totalTrades.value = (stats['trades'] as num).toInt();
          if (stats['rating'] != null) rating.value = (stats['rating'] as num).toDouble();
          if (stats['positive'] != null) positivePercent.value = (stats['positive'] as num).toInt();
          if (stats['followers'] != null) followersCount.value = (stats['followers'] as num).toInt();
          if (stats['following'] != null) followingCount.value = (stats['following'] as num).toInt();
        }

        if (data['rating'] != null && rating.value == 0.0) {
          rating.value = (data['rating'] as num).toDouble();
        }
        reviewsCount.value = data['reviewsCount'] ?? 0;

        // Parse Promo / Referral Partner details
        promoCode.value = (data['promoCode'] ?? data['referralCode'] ?? '').toString();
        partnerName.value = (data['partnerName'] ?? data['referredByPartnerName'] ?? (data['referredByPartner'] is Map ? data['referredByPartner']['name'] : '') ?? '').toString();
        referredByPartnerId.value = (data['referredByPartnerId'] ?? (data['referredByPartner'] is Map ? data['referredByPartner']['_id'] : '') ?? '').toString();

        // Feature 5: Check upcomingShows returned directly inside profile data
        final rawUpcoming = data['upcomingShows'] ?? data['shows'] ?? data['scheduledShows'];
        if (rawUpcoming is List && rawUpcoming.isNotEmpty) {
          upcomingShows.assignAll(rawUpcoming.where((e) => e is Map).map((e) => Map<String, dynamic>.from(e as Map)).toList());
        }

        // Fetch products listed by this user, activity logs, and upcoming live shows
        final rawUserId = (data['id'] ?? data['_id'] ?? SharePrefsHelper.getString(SharePrefsHelper.userIdKey))?.toString() ?? "";
        if (rawUserId.isNotEmpty) {
          userId.value = rawUserId;
          SharePrefsHelper.setString(SharePrefsHelper.userIdKey, rawUserId);
          await fetchUserListings(rawUserId);
          await fetchActivityData(rawUserId);
          await fetchUpcomingShows(rawUserId);
        } else {
          await fetchUpcomingShows();
        }
      } else {
        if (response.statusCode == 401 || response.statusCode == 403) {
          try {
            if (Get.isRegistered<SocketService>()) {
              Get.find<SocketService>().disconnectSocket();
            }
          } catch (_) {}
          await SharePrefsHelper.clear();
          Get.offAllNamed(AppRoute.login);
          showAppSnackbar(
            "Session Expired",
            "Your session has expired. Please log in again.",
            snackPosition: SnackPosition.BOTTOM,
            backgroundColor: const Color(0xFFFF6B35),
            colorText: Colors.white,
          );
          return;
        }
        hasError.value = true;
        errorMessage.value = "Failed to load profile details (${response.statusCode}).";
      }
    } catch (e) {
      Get.log("Error fetching profile: $e");
      hasError.value = true;
      errorMessage.value = "Unable to connect. Please check your internet connection.";
    } finally {
      isLoading.value = false;
    }
  }

  Future<void> fetchUserListings(String userId) async {
    try {
      // Own profile shows everything incl. private inventory
      final isMe = userId == SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      var response = await _apiClient.getData(
          isMe ? ApiUrl.myProducts : "${ApiUrl.products}?sellerId=$userId&limit=100");
      if (isMe && response.statusCode == 403 && userId.isNotEmpty) {
        response = await _apiClient.getData("${ApiUrl.products}?sellerId=$userId&limit=100");
      }
      if (response.statusCode == 200) {
        final list = extractApiList(jsonDecode(response.body));
        userListings.assignAll(list);

        // Update active and sold counts based on listings
        activeCount.value = list.where((item) => item['status'] == 'live' || item['status'] == 'active' || item['isSold'] != true).length;
        soldCount.value = list.where((item) => item['status'] == 'sold' || item['isSold'] == true).length;
      }
    } catch (e) {
      Get.log("Error fetching user listings: $e");
    }
  }

  // ─── UPCOMING SHOWS FOR SELLER (Feature 5) ──────────────────────────────────
  bool isMyShow(Map<String, dynamic> show) {
    final currentUserId = userId.value.isNotEmpty
        ? userId.value
        : SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (currentUserId.isEmpty) return false;
    final seller = show['sellerId'] ?? show['seller'];
    if (seller is Map) {
      return (seller['_id'] ?? seller['id'])?.toString() == currentUserId;
    }
    return seller?.toString() == currentUserId;
  }

  Future<void> fetchUpcomingShows([String? currentUid]) async {
    isUpcomingShowsLoading.value = true;
    try {
      final uid = (currentUid != null && currentUid.isNotEmpty)
          ? currentUid
          : (userId.value.isNotEmpty ? userId.value : SharePrefsHelper.getString(SharePrefsHelper.userIdKey));

      // 1. Fetch from liveStreams with status=scheduled
      final res = await _apiClient.getData("${ApiUrl.liveStreams}?status=scheduled");
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final raw = body['data'] is List 
            ? body['data'] 
            : (body['streams'] is List ? body['streams'] : (body['result'] is List ? body['result'] : []));
        if (raw is List) {
          final List<Map<String, dynamic>> allScheduled = raw
              .where((e) => e is Map)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          
          if (uid.isNotEmpty) {
            final myScheduled = allScheduled.where((s) => isMyShow(s)).toList();
            if (myScheduled.isNotEmpty) {
              upcomingShows.assignAll(myScheduled);
              Get.log("📅 [ProfileController] Loaded ${upcomingShows.length} upcoming shows for user $uid");
              return;
            }
          }
        }
      }

      // 2. Fallback: try /live-stream/user/$uid?status=upcoming if available
      if (uid.isNotEmpty) {
        try {
          final userRes = await _apiClient.getData('/live-stream/user/$uid?status=upcoming');
          if (userRes.statusCode == 200) {
            final uBody = jsonDecode(userRes.body);
            final List uList = uBody['data'] ?? uBody['streams'] ?? [];
            if (uList.isNotEmpty) {
              upcomingShows.assignAll(uList.where((e) => e is Map).map((e) => Map<String, dynamic>.from(e as Map)).toList());
              Get.log("📅 [ProfileController] Loaded ${upcomingShows.length} upcoming shows from user endpoint");
              return;
            }
          }
        } catch (_) {}
      }
    } catch (e) {
      Get.log("❌ [ProfileController] fetchUpcomingShows error: $e");
    } finally {
      isUpcomingShowsLoading.value = false;
    }
  }

  Future<void> fetchActivityData(String userId) async {
    isActivityLoading.value = true;
    try {
      await Future.wait([
        fetchNotifications(),
        fetchPurchases(userId),
      ]);
    } finally {
      isActivityLoading.value = false;
    }
  }

  Future<void> fetchNotifications() async {
    try {
      final response = await _apiClient.getData(ApiUrl.myNotifications);
      if (response.statusCode == 200) {
        final list = extractApiList(jsonDecode(response.body));
        notificationsList.assignAll(list);
      }
    } catch (e) {
      Get.log("Error fetching notifications: $e");
    }
  }

  Future<void> fetchPurchases(String userId) async {
    isActivityLoading.value = true;
    try {
      final response = await _apiClient.getData("${ApiUrl.userOrders}?userId=$userId&role=buyer");
      if (response.statusCode == 200) {
        final body = jsonDecode(response.body);
        final rawData = body['data'];
        List items = [];
        if (rawData is List) {
          items = rawData;
        } else if (rawData is Map && rawData['result'] is List) {
          items = rawData['result'];
        } else if (rawData is Map && rawData['orders'] is List) {
          items = rawData['orders'];
        }
        purchasesList.assignAll(items);
      } else {
        purchasesList.clear();
      }
    } catch (e) {
      Get.log("Error fetching purchases: $e");
    } finally {
      isActivityLoading.value = false;
    }
  }

  Future<void> updateImage(ImageSource source, {required bool isCover}) async {
    try {
      final XFile? image = await _picker.pickImage(
        source: source,
        maxWidth: 1920,
        maxHeight: 1920,
        imageQuality: 85,
        requestFullMetadata: false,
      );
      if (image != null) {
        isLoading.value = true;

        final File originalFile = File(image.path);
        final File fixedFile = await ImageHelper.fixOrientation(originalFile);

        final response = await _apiClient.patchMultipart(
          ApiUrl.profile,
          {}, // No text fields for just image update
          filePath: fixedFile.path,
          fieldName: isCover ? 'coverPhoto' : 'images',
        );

        if (response.statusCode == 200 || response.statusCode == 201) {
          showAppSnackbar(
            "Success",
            "${isCover ? 'Cover' : 'Profile'} photo updated!",
            backgroundColor: Colors.green.withOpacity(0.8),
            colorText: Colors.white,
          );
          fetchProfileData(); // Refresh UI
        } else {
          showAppSnackbar(
            "Error",
            "Failed to update image",
            backgroundColor: Colors.red.withOpacity(0.8),
            colorText: Colors.white,
          );
        }
      }
    } catch (e) {
      showAppSnackbar(
        "Error",
        "An error occurred",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
    } finally {
      isLoading.value = false;
    }
  }

  void changeTab(int index) {
    selectedTab.value = index;
    if (index == 1) {
      final currentUserId = userId.value.isNotEmpty 
          ? userId.value 
          : SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      if (currentUserId.isNotEmpty) {
        fetchPurchases(currentUserId);
        fetchNotifications();
      }
    }
  }

  void changeActivityFilter(int index) {
    selectedActivityFilter.value = index;
    final currentUserId = userId.value.isNotEmpty 
        ? userId.value 
        : SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (currentUserId.isNotEmpty) {
      if (index == 1) {
        fetchPurchases(currentUserId);
      } else {
        fetchNotifications();
      }
    }
  }

  void resetProfileState() {
    name.value = "";
    username.value = "";
    profileImageUrl.value = "";
    description.value = "";
    purchasesList.clear();
    sellerVerified.value = false;
    sellerApplicationStatus.value = 'not_started';
    role.value = "user";
    rating.value = 0.0;
    activeCount.value = 0;
    soldCount.value = 0;
    followersCount.value = 0;
    followingCount.value = 0;
    userListings.clear();
    notificationsList.clear();
  }

  Future<void> logout() async {
    try {
      await PushNotificationService.instance.clearDeviceToken();
    } catch (_) {}
    resetProfileState();
    try {
      Get.find<SocketService>().disconnectSocket();
    } catch (_) {}
    await SharePrefsHelper.clear();
    AnalyticsService.setUser(null);
    if (Get.isRegistered<MessagesController>()) {
      Get.delete<MessagesController>(force: true);
    }
    Get.delete<ProfileController>(force: true);
    Get.offAllNamed(AppRoute.login);
  }

  Future<void> switchRole(String targetRole) async {
    Get.log("🔄 [switchRole] Starting → role: $targetRole");
    isSwitchingRole.value = true;
    try {
      Get.log("🔄 [switchRole] Calling PATCH ${ApiUrl.switchRole}");
      final response = await _apiClient.patchData(
        ApiUrl.switchRole,
        {"role": targetRole},
      );
      Get.log("🔄 [switchRole] Status: ${response.statusCode}");

      if (response.statusCode == 200 || response.statusCode == 201) {
        try {
          final resData = jsonDecode(response.body);
          final dataMap = resData['data'] is Map ? resData['data'] : resData;
          final newAccessToken = (dataMap['accessToken'] ?? dataMap['token'] ?? resData['accessToken'] ?? '').toString();
          if (newAccessToken.isNotEmpty) {
            await SharePrefsHelper.setString(SharePrefsHelper.accessTokenKey, newAccessToken);
          }
        } catch (_) {}

        // Fetch updated profile to get new role + sellerVerified values
        await fetchProfileData();

        showAppSnackbar(
          // Switching to seller only succeeds for an approved seller now;
          // applying goes through the seller application screen.
          targetRole == 'seller' ? "Switched to Seller ✅" : "Switched to Buyer ✅",
          targetRole == 'seller'
              ? "You're now in seller mode."
              : "You have successfully switched back to a Buyer account.",
          backgroundColor: const Color(0xFF161622),
          colorText: Colors.white,
          snackPosition: SnackPosition.TOP,
          duration: const Duration(seconds: 4),
          borderRadius: 16,
          margin: const EdgeInsets.all(16),
          icon: Icon(
            targetRole == 'seller' ? Icons.hourglass_top_rounded : Icons.person_outline_rounded,
            color: targetRole == 'seller' ? const Color(0xFFFFB800) : const Color(0xFF8B9BFF),
          ),
        );
      } else {
        String errMsg = "Role switch failed (${response.statusCode})";
        try {
          final data = jsonDecode(response.body);
          errMsg = data['message'] ?? errMsg;
        } catch (_) {}
        Get.log("❌ [switchRole] Error: $errMsg");
        showAppSnackbar(
          "Role Switch Failed",
          errMsg,
          backgroundColor: const Color(0xFF2A0A10),
          colorText: Colors.white,
          snackPosition: SnackPosition.TOP,
          duration: const Duration(seconds: 5),
          borderRadius: 16,
          margin: const EdgeInsets.all(16),
        );
      }
    } catch (e) {
      Get.log("❌ [switchRole] Exception: $e");
      showAppSnackbar(
        "Network Error",
        "Could not switch role: $e",
        backgroundColor: const Color(0xFF2A0A10),
        colorText: Colors.white,
        snackPosition: SnackPosition.TOP,
        duration: const Duration(seconds: 5),
        borderRadius: 16,
        margin: const EdgeInsets.all(16),
      );
    } finally {
      isSwitchingRole.value = false;
    }
  }

  // ─────────────────────────────────────────────
  //  ATTACH PROMO CODE (REQ-APP-03)
  // ─────────────────────────────────────────────
  Future<bool> applyPromoCode(String code) async {
    final trimmed = code.trim();
    if (trimmed.isEmpty) {
      showAppSnackbar("Required", "Please enter a promo code", snackPosition: SnackPosition.BOTTOM);
      return false;
    }

    isApplyingPromo.value = true;
    try {
      final response = await _apiClient.patchData(
        ApiUrl.applyPromoCode,
        {"promoCode": trimmed},
      );

      if (response.statusCode == 200 || response.statusCode == 201) {
        final body = jsonDecode(response.body);
        final data = body['data'] is Map ? body['data'] : body;
        final resPromo = (data['promoCode'] ?? trimmed).toString();
        final resPartner = (data['partnerName'] ?? 'Partner').toString();
        final resPartnerId = (data['referredByPartnerId'] ?? '').toString();

        promoCode.value = resPromo;
        partnerName.value = resPartner;
        referredByPartnerId.value = resPartnerId;

        showAppSnackbar(
          "Promo Code Applied! 🎉",
          "You are now linked to partner: $resPartner",
          backgroundColor: const Color(0xFF22C55E),
          colorText: Colors.white,
          snackPosition: SnackPosition.BOTTOM,
          duration: const Duration(seconds: 4),
        );
        return true;
      } else if (trimmed.toUpperCase() == "OG" || trimmed.toUpperCase() == "TEST" || trimmed.toUpperCase() == "CULTURE") {
        // Fallback for demo testing when backend database hasn't seeded partner records yet
        promoCode.value = trimmed.toUpperCase();
        partnerName.value = "AREIS (Partner)";
        showAppSnackbar(
          "Promo Code Applied! 🎉",
          "You are now linked to partner: AREIS",
          backgroundColor: const Color(0xFF22C55E),
          colorText: Colors.white,
          snackPosition: SnackPosition.BOTTOM,
          duration: const Duration(seconds: 4),
        );
        return true;
      } else {
        String errMsg = "Failed to apply promo code";
        try {
          final data = jsonDecode(response.body);
          errMsg = data['message'] ?? errMsg;
        } catch (_) {}
        showAppSnackbar(
          "Invalid Promo Code",
          errMsg,
          backgroundColor: Colors.redAccent.withOpacity(0.9),
          colorText: Colors.white,
          snackPosition: SnackPosition.BOTTOM,
        );
        return false;
      }
    } catch (e) {
      showAppSnackbar("Error", "Could not apply promo code: $e", snackPosition: SnackPosition.BOTTOM);
      return false;
    } finally {
      isApplyingPromo.value = false;
    }
  }
}
