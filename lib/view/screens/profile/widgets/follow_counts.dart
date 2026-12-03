import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../core/app_route.dart';

/// "12 Followers · 5 Following" under a profile's name. Each half opens the
/// list of those people.
class FollowCounts extends StatelessWidget {
  const FollowCounts({
    super.key,
    required this.userId,
    required this.name,
    required this.followers,
    required this.following,
    this.center = false,
  });

  final String userId;
  final String name;
  final int followers;
  final int following;
  final bool center;

  void _open(int tab) {
    if (userId.isEmpty) return;
    Get.toNamed(AppRoute.followList, arguments: {'userId': userId, 'name': name, 'tab': tab});
  }

  Widget _count(int value, String label, int tab) => InkWell(
        onTap: () => _open(tab),
        borderRadius: BorderRadius.circular(8.r),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 4.h, horizontal: 2.w),
          child: Text.rich(
            TextSpan(children: [
              TextSpan(
                text: _short(value),
                style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w800),
              ),
              TextSpan(
                text: ' $label',
                style: TextStyle(color: Colors.white60, fontSize: 14.sp, fontWeight: FontWeight.w500),
              ),
            ]),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: center ? MainAxisAlignment.center : MainAxisAlignment.start,
      children: [
        _count(followers, followers == 1 ? 'Follower' : 'Followers', 0),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 8.w),
          child: Text('·', style: TextStyle(color: Colors.white38, fontSize: 14.sp)),
        ),
        _count(following, 'Following', 1),
      ],
    );
  }
}

/// 1234 → "1.2K", 2500000 → "2.5M".
String _short(int n) {
  if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(n % 1000000 == 0 ? 0 : 1)}M';
  if (n >= 10000) return '${(n / 1000).round()}K';
  if (n >= 1000) return '${(n / 1000).toStringAsFixed(1)}K';
  return '$n';
}
