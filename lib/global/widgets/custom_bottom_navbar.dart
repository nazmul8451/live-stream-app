import 'dart:convert';
import '../helper/seller_gate.dart';
import '../../data/services/api_client.dart';
import '../../data/services/api_url.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:get/get.dart';
import '../../core/app_route.dart';
import '../../view/screens/main/controller/main_controller.dart';
import '../helper/auth_guard.dart';

class CustomBottomNavbar extends StatelessWidget {
  const CustomBottomNavbar({super.key});

  @override
  Widget build(BuildContext context) {
    final controller = Get.find<MainController>();
    final media = MediaQuery.of(context);
    final bottomPadding =
        media.padding.bottom > 0 ? media.padding.bottom : media.viewPadding.bottom;

    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: const Color(0xFF0F0B1E),
        borderRadius: BorderRadius.only(
          topLeft: Radius.circular(28.r),
          topRight: Radius.circular(28.r),
        ),
        border: Border(
          top: BorderSide(
            color: const Color(0xFF261E42),
            width: 1.2.w,
          ),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.7),
            blurRadius: 30.r,
            offset: const Offset(0, -8),
          ),
          BoxShadow(
            color: const Color(0xFF8B9BFF).withValues(alpha: 0.05),
            blurRadius: 20.r,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      padding: EdgeInsets.only(
        top: 10.h,
        bottom: bottomPadding > 0 ? bottomPadding : 10.h,
        left: 8.w,
        right: 8.w,
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // 1. Home
          _navItem(
            controller: controller,
            index: 0,
            iconPath: "assets/icons/Home-navBar.svg",
            label: "Home",
          ),

          // 2. Trade Marketplace
          _navItem(
            controller: controller,
            index: 1,
            iconPath: "assets/icons/Bidswap-navBar.svg",
            label: "Marketplace",
          ),

          // 3. Center Sell Button
          _sellNavItem(context),

          // 4. Activity: purchases, bids, offers, sales, saved shows
          _navItem(
            controller: controller,
            index: 2,
            iconPath: "",
            icon: Icons.receipt_long_outlined,
            selectedIcon: Icons.receipt_long_rounded,
            label: "Activity",
            isActivityTab: true,
          ),

          // 5. Profile
          _navItem(
            controller: controller,
            index: 3,
            iconPath: "assets/icons/Profile-navBar.svg",
            label: "Profile",
            requiresAuth: true,
          ),
        ],
      ),
    );
  }

  /// Standard Navigation Item with Icon on top and label underneath
  Widget _navItem({
    required MainController controller,
    required int index,
    required String iconPath,
    required String label,
    IconData? icon,
    IconData? selectedIcon,
    bool isActivityTab = false,
    bool requiresAuth = false,
  }) {
    return Obx(() {
      final bool isSelected = controller.currentIndex.value == index;
      final int unreadCount = isActivityTab
          ? controller.activityBadgeCount.value
          : (label == "Profile" ? controller.pendingShipCount.value : 0);

      return Expanded(
        child: InkWell(
          onTap: () {
            if (requiresAuth || isActivityTab) {
              final allowed = AuthGuard.check(
                title: isActivityTab ? "Sign in to see your Activity" : "Sign in to view your Profile",
                message: isActivityTab
                    ? "Guest mode is browse-only. Sign in to see your purchases, bids, offers and saved shows."
                    : "Sign in or create an account to view your trade history, manage listings, and update profile settings.",
                onAuthorized: () {
                  controller.changeIndex(index);
                  if (Get.currentRoute != "/main") {
                    Get.until((route) => Get.currentRoute == "/main");
                  }
                },
              );
              if (!allowed) return;
            } else {
              controller.changeIndex(index);
              if (Get.currentRoute != "/main") {
                Get.until((route) => Get.currentRoute == "/main");
              }
            }
          },
          splashColor: Colors.transparent,
          highlightColor: Colors.transparent,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              // Icon Container with optional Badge
              Stack(
                clipBehavior: Clip.none,
                alignment: Alignment.center,
                children: [
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 250),
                    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
                    decoration: BoxDecoration(
                      color: isSelected
                          ? const Color(0xFF8B9BFF).withValues(alpha: 0.15)
                          : Colors.transparent,
                      borderRadius: BorderRadius.circular(16.r),
                    ),
                    child: icon != null
                        ? Icon(
                            isSelected ? (selectedIcon ?? icon) : icon,
                            size: 22.w,
                            color: isSelected ? const Color(0xFF8B9BFF) : Colors.white.withValues(alpha: 0.55),
                          )
                        : SvgPicture.asset(
                            iconPath,
                            width: 21.w,
                            height: 21.w,
                            colorFilter: ColorFilter.mode(
                              isSelected ? const Color(0xFF8B9BFF) : Colors.white.withValues(alpha: 0.55),
                              BlendMode.srcIn,
                            ),
                          ),
                  ),

                  // Unread badge for Messenger
                  if (unreadCount > 0)
                    Positioned(
                      top: 0,
                      right: 4.w,
                      child: Container(
                        padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 1.5.h),
                        constraints: BoxConstraints(minWidth: 16.r, minHeight: 16.r),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFF4B67),
                          borderRadius: BorderRadius.circular(10.r),
                          border: Border.all(
                            color: const Color(0xFF0F0B1E),
                            width: 1.5.w,
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFFFF4B67).withValues(alpha: 0.6),
                              blurRadius: 6.r,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          unreadCount > 99 ? "99+" : "$unreadCount",
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 9.sp,
                            fontWeight: FontWeight.w900,
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                ],
              ),

              SizedBox(height: 3.h),

              // Text Label underneath
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: isSelected ? const Color(0xFF8B9BFF) : Colors.white.withValues(alpha: 0.55),
                  fontSize: 10.5.sp,
                  fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                  letterSpacing: 0.2,
                ),
              ),

              SizedBox(height: 3.h),

              // Tiny Active Dot Indicator
              AnimatedContainer(
                duration: const Duration(milliseconds: 250),
                height: 3.h,
                width: isSelected ? 14.w : 0,
                decoration: BoxDecoration(
                  color: isSelected ? const Color(0xFF8B9BFF) : Colors.transparent,
                  borderRadius: BorderRadius.circular(2.r),
                ),
              ),
            ],
          ),
        ),
      );
    });
  }

  void _showSellOptions() {
    Widget option({
      required IconData icon,
      required Color color,
      required String title,
      required String subtitle,
      required VoidCallback onSelected,
    }) {
      return InkWell(
        borderRadius: BorderRadius.circular(16.r),
        onTap: () {
          Get.back();
          onSelected();
        },
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: const Color(0xFF1A1F35),
            borderRadius: BorderRadius.circular(16.r),
            border: Border.all(color: color.withValues(alpha: 0.35)),
          ),
          child: Row(
            children: [
              Container(
                padding: EdgeInsets.all(10.r),
                decoration: BoxDecoration(color: color.withValues(alpha: 0.15), shape: BoxShape.circle),
                child: Icon(icon, color: color, size: 22.sp),
              ),
              SizedBox(width: 14.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: TextStyle(color: Colors.white, fontSize: 15.sp, fontWeight: FontWeight.w900, letterSpacing: 0.5)),
                    SizedBox(height: 4.h),
                    Text(subtitle, style: TextStyle(color: Colors.white60, fontSize: 12.sp, height: 1.35)),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: Colors.white38, size: 22.sp),
            ],
          ),
        ),
      );
    }

    Get.bottomSheet(
      SafeArea(
        child: SingleChildScrollView(
          child: Container(
            padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 20.h),
            decoration: BoxDecoration(
              color: const Color(0xFF0F1222),
              borderRadius: BorderRadius.vertical(top: Radius.circular(24.r)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40.w,
                    height: 4.h,
                    decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2.r)),
                  ),
                ),
                SizedBox(height: 16.h),
                Text("What would you like to do?", style: TextStyle(color: Colors.white, fontSize: 17.sp, fontWeight: FontWeight.w900)),
                SizedBox(height: 16.h),
                option(
                  icon: Icons.swap_horiz_rounded,
                  color: const Color(0xFF8B9BFF),
                  title: "Trading",
                  subtitle: "List an item specifically for trading with another user.",
                  onSelected: () => Get.toNamed(
                    AppRoute.createTrade,
                    arguments: {'mode': 0},
                  ),
                ),
                SizedBox(height: 12.h),
                option(
                  icon: Icons.inventory_2_rounded,
                  color: const Color(0xFF10B981),
                  title: "Add to Inventory",
                  subtitle: "Upload and save products to your personal inventory for future giveaways and auctions in your live shows.",
                  onSelected: () => SellerGate.check(
                    action: 'add items to your inventory',
                    onAllowed: () => Get.toNamed(
                      AppRoute.createTrade,
                      arguments: {'mode': 1},
                    ),
                  ),
                ),
                SizedBox(height: 12.h),
                option(
                  icon: Icons.storefront_rounded,
                  color: const Color(0xFFF5B86B),
                  title: 'Become a Seller',
                  subtitle: 'Apply to sell and host live shows, or check your application status.',
                  onSelected: _openSellerFlow,
                ),
              ],
            ),
          ),
        ),
      ),
      isScrollControlled: true,
    );
  }

  /// Someone who already applied (including an approved seller whose payouts
  /// still need setting up) goes to their status screen, where "Continue
  /// Stripe setup" lives. Only people who never applied get the blank form;
  /// re-submitting it as an approved seller is refused by the server.
  Future<void> _openSellerFlow() async {
    var hasApplication = false;
    try {
      final res = await Get.find<ApiClient>()
          .getData('${ApiUrl.sellerApplication}?refresh=false');
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final data = body is Map ? body['data'] : null;
        final status = data is Map ? (data['status'] ?? '').toString() : '';
        hasApplication = status.isNotEmpty && status != 'none' && status != 'not_started';
      }
    } catch (_) {}
    Get.toNamed(hasApplication ? AppRoute.sellerOnboardingStatus : AppRoute.sellerApplication);
  }

  /// Center "Sell" Action Button with glowing icon and label underneath
  Widget _sellNavItem(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: () {
          AuthGuard.check(
            title: "Sign in to Sell",
            message: "Guest mode is browse-only. Sign in to add inventory and start trading with others.",
            onAuthorized: _showSellOptions,
          );
        },
        splashColor: Colors.transparent,
        highlightColor: Colors.transparent,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 38.w,
              height: 38.w,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: const LinearGradient(
                  colors: [
                    Color(0xFFA5B4FF),
                    Color(0xFF6E80FF),
                  ],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF8B9BFF).withValues(alpha: 0.45),
                    blurRadius: 12.r,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              alignment: Alignment.center,
              child: Icon(
                Icons.add_rounded,
                color: const Color(0xFF0F0B1E),
                size: 26.sp,
              ),
            ),
            SizedBox(height: 3.h),
            Text(
              "Sell",
              maxLines: 1,
              style: TextStyle(
                color: const Color(0xFF8B9BFF),
                fontSize: 10.5.sp,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.2,
              ),
            ),
            SizedBox(height: 3.h),
            SizedBox(height: 3.h), // Equal spacing for layout symmetry
          ],
        ),
      ),
    );
  }
}
