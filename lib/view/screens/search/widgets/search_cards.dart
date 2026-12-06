import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../core/app_route.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/saved_items_service.dart';
import '../../../../data/services/search_history_service.dart';
import '../../../../global/helper/auth_guard.dart';
import '../../../../global/widgets/custom_network_image.dart';
import '../../../../global/widgets/user_avatar.dart';
import '../../home/controller/home_controller.dart';
import '../../live_stream/controller/agora_live_controller.dart';
import '../../main/controller/main_controller.dart';
import '../../profile/screen/profile_screen.dart';

// Colours shared by the search screens (the app's dark theme).
const kSearchAccent = Color(0xFF8B9BFF);
const kSearchCard = Color(0xFF13131D);
const kSearchField = Color(0xFF161622);
const kSearchPill = Color(0xFF1E1E2C);
const kSearchLive = Color(0xFFE5484D);
const kSearchInk = Color(0xFF0F0B1E);

BoxDecoration searchCardDecoration({double radius = 16}) => BoxDecoration(
      color: kSearchCard,
      borderRadius: BorderRadius.circular(radius.r),
      border: Border.all(color: Colors.white.withValues(alpha: 0.06)),
    );

String searchImg(dynamic raw) => UserAvatar.sanitizeUrl(raw?.toString());

String sellerName(dynamic seller) {
  if (seller is! Map) return '';
  final n = (seller['fullName'] ?? seller['name'] ?? '').toString().trim();
  if (n.isNotEmpty) return n;
  final u = (seller['username'] ?? '').toString();
  return u.isEmpty ? '' : '@$u';
}

String compactCount(num n) {
  if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(n >= 10000000 ? 0 : 1)}M';
  if (n >= 1000) return '${(n / 1000).toStringAsFixed(n >= 10000 ? 0 : 1)}K';
  return n.toInt().toString();
}

String money(dynamic v) {
  final n = v is num ? v : num.tryParse('$v') ?? 0;
  return n == n.roundToDouble() ? '\$${n.toInt()}' : '\$${n.toStringAsFixed(2)}';
}

String _myId() {
  if (Get.isRegistered<HomeController>()) {
    final id = Get.find<HomeController>().myUserId.value;
    if (id.isNotEmpty) return id;
  }
  return SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
}

// ------------------------------------------------------------- navigation

void openSearchProduct(Map<String, dynamic> product) {
  final id = (product['_id'] ?? '').toString();
  if (id.isEmpty) return;
  // Two keys make the detail screen fetch the full product.
  Get.toNamed(AppRoute.tradeDetails, arguments: {'_id': id, 'id': id});
}

void openSearchSeller(Map<String, dynamic> seller) {
  final id = (seller['_id'] ?? seller['id'] ?? '').toString();
  if (id.isEmpty) return;
  SearchHistoryService.to.addUser(seller);
  if (id == _myId()) {
    if (Get.isRegistered<MainController>()) {
      Get.back();
      Get.find<MainController>().changeIndex(3);
    } else {
      Get.to(() => const ProfileScreen());
    }
    return;
  }
  Get.toNamed(AppRoute.traderProfile, arguments: {
    'id': id,
    '_id': id,
    'name': sellerName(seller).replaceFirst('@', ''),
    'username': seller['username'] ?? '',
    'avatar': searchImg(seller['profile']),
  });
}

/// Live → the existing live room (or back to it if already watching).
/// Upcoming → the host's profile, where the show is listed.
void openSearchShow(Map<String, dynamic> show) {
  final id = (show['_id'] ?? '').toString();
  final isLive = show['isLive'] == true || show['status'] == 'live';
  if (!isLive) {
    final seller = show['sellerId'];
    if (seller is Map) openSearchSeller(Map<String, dynamic>.from(seller));
    return;
  }
  AuthGuard.check(
    title: 'Sign in to Watch Stream',
    message: 'Guest mode is browse-only. Sign in or create an account to watch live streams.',
    onAuthorized: () {
      final agora = Get.isRegistered<AgoraLiveController>() ? Get.find<AgoraLiveController>() : null;
      if (agora != null && agora.isLive.value && agora.streamId.value == id) {
        agora.resumeStream();
        return;
      }
      Get.toNamed(AppRoute.viewerLive, arguments: Map<String, dynamic>.from(show));
    },
  );
}

void openSearchCategory(Map<String, dynamic> category) {
  final id = (category['_id'] ?? '').toString();
  if (id.isEmpty) return;
  Get.toNamed(AppRoute.searchCategory,
      arguments: {'id': id, 'name': (category['name'] ?? '').toString()},
      preventDuplicates: false);
}

// ---------------------------------------------------------------- product

class SearchProductTile extends StatelessWidget {
  final Map<String, dynamic> product;
  const SearchProductTile({super.key, required this.product});

  @override
  Widget build(BuildContext context) {
    final images = product['images'];
    final img = searchImg(images is List && images.isNotEmpty ? images.first : '');
    final buyNow = (product['buyNowPrice'] as num?) ?? 0;
    final price = product['price'] ?? (buyNow > 0 ? buyNow : product['estValue']);
    final seller = product['sellerId'];
    final category = product['category'];
    return GestureDetector(
      onTap: () => openSearchProduct(product),
      child: Container(
        decoration: searchCardDecoration(radius: 15),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 1,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  img.isEmpty
                      ? Container(
                          color: kSearchPill,
                          child: Icon(Icons.image_outlined, color: Colors.white24, size: 32.sp),
                        )
                      : CustomNetworkImage(imageUrl: img, fit: BoxFit.cover),
                  if ((product['condition'] ?? '').toString().isNotEmpty)
                    Positioned(
                      top: 8.h,
                      left: 8.w,
                      child: _Pill(text: product['condition'].toString()),
                    ),
                  Positioned(
                    top: 6.h,
                    right: 6.w,
                    child: _SaveProductButton(product: product),
                  ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(10.w, 9.h, 10.w, 10.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (product['title'] ?? '').toString(),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white, fontSize: 13.sp, fontWeight: FontWeight.w600, height: 1.25),
                  ),
                  SizedBox(height: 6.h),
                  Row(
                    children: [
                      Text(
                        money(price),
                        style: TextStyle(
                          color: buyNow > 0 ? const Color(0xFF4ADE80) : Colors.white,
                          fontSize: 15.sp,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      SizedBox(width: 6.w),
                      Flexible(
                        child: Text(
                          buyNow > 0 ? 'Buy now' : 'Est. value',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: Colors.white38, fontSize: 11.sp),
                        ),
                      ),
                    ],
                  ),
                  if (category is Map && (category['name'] ?? '').toString().isNotEmpty) ...[
                    SizedBox(height: 4.h),
                    Text(
                      category['name'].toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white38, fontSize: 11.sp),
                    ),
                  ],
                  if (seller is Map) ...[
                    SizedBox(height: 7.h),
                    Row(
                      children: [
                        UserAvatar(imageUrl: searchImg(seller['profile']), radius: 9.r, iconSize: 10.sp),
                        SizedBox(width: 6.w),
                        Expanded(
                          child: Text(
                            (seller['username'] ?? '').toString().isNotEmpty
                                ? '@${seller['username']}'
                                : sellerName(seller),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: Colors.white54, fontSize: 11.sp),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SaveProductButton extends StatelessWidget {
  final Map<String, dynamic> product;
  const _SaveProductButton({required this.product});

  @override
  Widget build(BuildContext context) {
    final saved = SavedItemsService.to;
    final id = SavedItemsService.idOf(product);
    return GestureDetector(
      onTap: () => AuthGuard.check(
        title: 'Sign in to save items',
        message: 'Create an account or sign in to save listings and find them later.',
        onAuthorized: () => saved.toggle(product),
      ),
      child: Container(
        width: 30.r,
        height: 30.r,
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.45), shape: BoxShape.circle),
        child: Obx(() {
          final on = saved.isSaved(id);
          return Icon(
            on ? Icons.favorite_rounded : Icons.favorite_border_rounded,
            color: on ? kSearchLive : Colors.white,
            size: 16.sp,
          );
        }),
      ),
    );
  }
}

// ------------------------------------------------------------------- show

class SearchShowCard extends StatelessWidget {
  final Map<String, dynamic> show;
  final double? width;
  const SearchShowCard({super.key, required this.show, this.width});

  String _startsLabel() {
    final raw = show['scheduledStartTime'];
    final at = raw == null ? null : DateTime.tryParse(raw.toString())?.toLocal();
    if (at == null) return 'Upcoming';
    final diff = at.difference(DateTime.now());
    if (diff.isNegative) return 'Starting soon';
    if (diff.inMinutes < 60) return 'Starts in ${diff.inMinutes.clamp(1, 59)}m';
    if (diff.inHours < 24) return 'Starts in ${diff.inHours}h';
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = at.hour % 12 == 0 ? 12 : at.hour % 12;
    return '${m[at.month - 1]} ${at.day}, $h:${at.minute.toString().padLeft(2, '0')} ${at.hour < 12 ? 'AM' : 'PM'}';
  }

  @override
  Widget build(BuildContext context) {
    final isLive = show['isLive'] == true || show['status'] == 'live';
    final seller = show['sellerId'];
    final cover = searchImg(show['coverImage']);
    final viewers = (show['viewersCount'] as num?) ?? 0;
    final category = (show['categoryName'] ?? '').toString();
    final items = (show['itemCount'] as num?)?.toInt() ?? 0;
    final id = (show['_id'] ?? '').toString();

    return GestureDetector(
      onTap: () => openSearchShow(show),
      child: Container(
        width: width,
        decoration: searchCardDecoration(radius: 16),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 4 / 5,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  cover.isEmpty
                      ? Container(
                          decoration: const BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                              colors: [Color(0xFF2E1A47), Color(0xFF0A1435)],
                            ),
                          ),
                          child: Icon(Icons.videocam_rounded, color: Colors.white24, size: 36.sp),
                        )
                      : CustomNetworkImage(imageUrl: cover, fit: BoxFit.cover),
                  Positioned(
                    top: 8.h,
                    left: 8.w,
                    child: isLive
                        ? Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              _Pill(text: '● LIVE', color: kSearchLive),
                              SizedBox(width: 5.w),
                              _Pill(
                                text: compactCount(viewers),
                                icon: Icons.remove_red_eye_rounded,
                              ),
                            ],
                          )
                        : _Pill(text: _startsLabel()),
                  ),
                  if (!isLive && Get.isRegistered<HomeController>())
                    Positioned(
                      top: 4.h,
                      right: 4.w,
                      child: _SaveShowButton(streamId: id),
                    ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(10.w, 9.h, 10.w, 10.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      UserAvatar(
                        imageUrl: searchImg(seller is Map ? seller['profile'] : ''),
                        radius: 9.r,
                        iconSize: 10.sp,
                      ),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text(
                          sellerName(seller),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: Colors.white70, fontSize: 11.sp, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 6.h),
                  Text(
                    (show['title'] ?? '').toString(),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white, fontSize: 13.sp, fontWeight: FontWeight.w700, height: 1.25),
                  ),
                  if (category.isNotEmpty || items > 0) ...[
                    SizedBox(height: 4.h),
                    Text(
                      [if (category.isNotEmpty) category, if (items > 0) '$items item${items == 1 ? '' : 's'}']
                          .join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white38, fontSize: 11.sp),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SaveShowButton extends StatelessWidget {
  final String streamId;
  const _SaveShowButton({required this.streamId});

  @override
  Widget build(BuildContext context) {
    final home = Get.find<HomeController>();
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => AuthGuard.check(
        title: 'Sign in to save shows',
        message: 'Sign in to save shows and get a reminder before they start.',
        onAuthorized: () => home.toggleBookmarkShow(streamId),
      ),
      child: Container(
        width: 30.r,
        height: 30.r,
        margin: EdgeInsets.all(4.r),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.45), shape: BoxShape.circle),
        child: Obx(() {
          final saved = home.savedShows.any((s) => (s['_id'] ?? s['id'] ?? '').toString() == streamId);
          return Icon(
            saved ? Icons.bookmark_rounded : Icons.bookmark_border_rounded,
            color: kSearchAccent,
            size: 16.sp,
          );
        }),
      ),
    );
  }
}

// ----------------------------------------------------------------- seller

class SearchSellerRow extends StatefulWidget {
  final Map<String, dynamic> seller;
  const SearchSellerRow({super.key, required this.seller});

  @override
  State<SearchSellerRow> createState() => _SearchSellerRowState();
}

class _SearchSellerRowState extends State<SearchSellerRow> {
  late bool following = widget.seller['isFollowing'] == true;
  late int followers = (widget.seller['followersCount'] as num?)?.toInt() ?? 0;
  bool busy = false;

  Future<void> _toggleFollow() async {
    final id = (widget.seller['_id'] ?? '').toString();
    if (busy || id.isEmpty) return;
    setState(() {
      busy = true;
      following = !following;
      followers += following ? 1 : -1;
    });
    try {
      final res = await Get.find<ApiClient>().postData('/follow/$id', {});
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body)['data'];
        final f = data is Map ? data['followed'] : null;
        if (f is bool && f != following && mounted) {
          setState(() {
            following = f;
            followers += f ? 1 : -1;
          });
        }
      } else {
        throw Exception('HTTP ${res.statusCode}');
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          following = !following;
          followers += following ? 1 : -1;
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.seller;
    final isLive = s['isLive'] == true;
    final username = (s['username'] ?? '').toString();
    final isMe = s['isMe'] == true || (s['_id'] ?? '').toString() == _myId();
    return InkWell(
      onTap: () => openSearchSeller(s),
      borderRadius: BorderRadius.circular(14.r),
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 8.h),
        child: Row(
          children: [
            Container(
              padding: EdgeInsets.all(2.r),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: isLive ? kSearchLive : Colors.transparent, width: 2),
              ),
              child: UserAvatar(imageUrl: searchImg(s['profile']), radius: 22.r),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          sellerName(s),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w700),
                        ),
                      ),
                      if (s['sellerVerified'] == true) ...[
                        SizedBox(width: 4.w),
                        Icon(Icons.verified_rounded, color: kSearchAccent, size: 14.sp),
                      ],
                      if (isLive) ...[
                        SizedBox(width: 6.w),
                        GestureDetector(
                          onTap: () {
                            final live = s['liveStream'];
                            if (live is Map) {
                              openSearchShow({
                                ...Map<String, dynamic>.from(live),
                                'status': 'live',
                                'isLive': true,
                                'sellerId': s,
                              });
                            }
                          },
                          child: _Pill(text: 'LIVE', color: kSearchLive),
                        ),
                      ],
                    ],
                  ),
                  SizedBox(height: 3.h),
                  Text(
                    [
                      if (username.isNotEmpty) '@$username',
                      '${compactCount(followers)} follower${followers == 1 ? '' : 's'}',
                    ].join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white54, fontSize: 12.sp),
                  ),
                ],
              ),
            ),
            if (!isMe) ...[
              SizedBox(width: 10.w),
              SizedBox(
                height: 34.h,
                child: following
                    ? OutlinedButton(
                        onPressed: busy ? null : _toggleFollow,
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.white,
                          side: BorderSide(color: Colors.white.withValues(alpha: 0.2)),
                          padding: EdgeInsets.symmetric(horizontal: 14.w),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                        ),
                        child: Text('Following', style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
                      )
                    : ElevatedButton(
                        onPressed: busy
                            ? null
                            : () => AuthGuard.check(
                                  title: 'Sign in to follow',
                                  message: 'Sign in to follow sellers and hear when they go live.',
                                  onAuthorized: _toggleFollow,
                                ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kSearchAccent,
                          foregroundColor: kSearchInk,
                          padding: EdgeInsets.symmetric(horizontal: 16.w),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                          elevation: 0,
                        ),
                        child: Text('Follow', style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w800)),
                      ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// --------------------------------------------------------------- category

class SearchCategoryTile extends StatelessWidget {
  final Map<String, dynamic> category;
  const SearchCategoryTile({super.key, required this.category});

  @override
  Widget build(BuildContext context) {
    final img = searchImg(category['image']);
    final count = (category['productCount'] as num?)?.toInt();
    final parent = (category['parentName'] ?? '').toString();
    return InkWell(
      onTap: () => openSearchCategory(category),
      borderRadius: BorderRadius.circular(14.r),
      child: Container(
        padding: EdgeInsets.all(10.r),
        decoration: searchCardDecoration(radius: 14),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10.r),
              child: SizedBox(
                width: 44.r,
                height: 44.r,
                child: img.isEmpty
                    ? Container(
                        color: kSearchAccent.withValues(alpha: 0.14),
                        child: Icon(Icons.category_rounded, color: kSearchAccent, size: 20.sp),
                      )
                    : CustomNetworkImage(imageUrl: img, fit: BoxFit.cover),
              ),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (category['name'] ?? '').toString(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w700),
                  ),
                  if (parent.isNotEmpty || count != null) ...[
                    SizedBox(height: 3.h),
                    Text(
                      [
                        if (parent.isNotEmpty) parent,
                        if (count != null) '$count listing${count == 1 ? '' : 's'}',
                      ].join(' · '),
                      style: TextStyle(color: Colors.white54, fontSize: 12.sp),
                    ),
                  ],
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: Colors.white38, size: 20.sp),
          ],
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ bits

class _Pill extends StatelessWidget {
  final String text;
  final Color? color;
  final IconData? icon;
  const _Pill({required this.text, this.color, this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: color ?? Colors.black.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(6.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, color: Colors.white, size: 10.sp),
            SizedBox(width: 3.w),
          ],
          Text(
            text,
            style: TextStyle(color: Colors.white, fontSize: 10.sp, fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}

/// Grey placeholder blocks while results load.
class SearchSkeletonGrid extends StatelessWidget {
  final int count;
  final double aspect;
  const SearchSkeletonGrid({super.key, this.count = 6, this.aspect = 0.62});

  @override
  Widget build(BuildContext context) {
    return GridView.builder(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 24.h),
      physics: const NeverScrollableScrollPhysics(),
      shrinkWrap: true,
      itemCount: count,
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12.h,
        crossAxisSpacing: 12.w,
        childAspectRatio: aspect,
      ),
      itemBuilder: (_, __) => const _Shimmer(),
    );
  }
}

class _Shimmer extends StatefulWidget {
  const _Shimmer();
  @override
  State<_Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<_Shimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (_, __) => Container(
        decoration: BoxDecoration(
          color: Color.lerp(const Color(0xFF16161F), const Color(0xFF1F1F2B), _c.value),
          borderRadius: BorderRadius.circular(15.r),
        ),
      ),
    );
  }
}
