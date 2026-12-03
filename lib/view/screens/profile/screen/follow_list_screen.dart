import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../core/app_route.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../global/widgets/custom_background.dart';
import '../../../../global/widgets/user_avatar.dart';

const _accent = Color(0xFF8B9BFF);

/// The people who follow a user, and the people they follow, in two tabs.
class FollowListScreen extends StatefulWidget {
  const FollowListScreen({super.key});

  @override
  State<FollowListScreen> createState() => _FollowListScreenState();
}

class _FollowListScreenState extends State<FollowListScreen> with SingleTickerProviderStateMixin {
  late final String userId;
  late final String name;
  late final TabController _tabs;
  final _lists = [_FollowPage('followers'), _FollowPage('following')];

  @override
  void initState() {
    super.initState();
    final args = Get.arguments is Map ? Get.arguments as Map : const {};
    userId = (args['userId'] ?? '').toString();
    name = (args['name'] ?? '').toString();
    final tab = args['tab'] is int ? args['tab'] as int : 0;
    _tabs = TabController(length: 2, vsync: this, initialIndex: tab.clamp(0, 1));
    for (final l in _lists) {
      l.load(userId, onChange: () => mounted ? setState(() {}) : null);
    }
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return CustomBackground(
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 15.h),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => Get.back(),
                    child: Icon(Icons.arrow_back_ios_new, color: Colors.white, size: 20.sp),
                  ),
                  Expanded(
                    child: Text(
                      name.isNotEmpty ? name : 'Connections',
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white, fontSize: 18.sp, fontWeight: FontWeight.bold),
                    ),
                  ),
                  SizedBox(width: 20.sp),
                ],
              ),
            ),
            TabBar(
              controller: _tabs,
              indicatorColor: _accent,
              labelColor: Colors.white,
              unselectedLabelColor: Colors.white54,
              dividerColor: Colors.white10,
              labelStyle: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w700),
              tabs: [
                Tab(text: _lists[0].total == null
                    ? 'Followers'
                    : '${_lists[0].total} ${_lists[0].total == 1 ? 'Follower' : 'Followers'}'),
                Tab(text: _lists[1].total == null ? 'Following' : '${_lists[1].total} Following'),
              ],
            ),
            Expanded(
              child: TabBarView(
                controller: _tabs,
                children: [
                  _ListView(page: _lists[0], userId: userId, onChange: () => setState(() {}),
                      empty: 'No followers yet.'),
                  _ListView(page: _lists[1], userId: userId, onChange: () => setState(() {}),
                      empty: 'Not following anyone yet.'),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One paged list: `GET /follow/:id/followers` or `/following`.
class _FollowPage {
  _FollowPage(this.kind);
  final String kind;
  final users = <Map<String, dynamic>>[];
  int page = 0;
  int? total;
  bool loading = false;
  bool done = false;
  String? error;

  Future<void> load(String userId, {required VoidCallback onChange, bool reset = false}) async {
    if (userId.isEmpty || loading || (done && !reset)) return;
    if (reset) {
      page = 0;
      done = false;
    }
    loading = true;
    error = null;
    onChange();
    try {
      final res = await Get.find<ApiClient>().getData('/follow/$userId/$kind?page=${page + 1}&limit=30');
      final body = jsonDecode(res.body);
      if (res.statusCode == 200) {
        final list = (body['data'] as List? ?? const [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        if (reset) users.clear();
        users.addAll(list);
        page += 1;
        final meta = body['meta'];
        total = meta is Map && meta['total'] is num ? (meta['total'] as num).toInt() : users.length;
        done = users.length >= (total ?? 0) || list.isEmpty;
      } else {
        error = body['message']?.toString() ?? 'Could not load this list.';
      }
    } catch (_) {
      error = 'Could not load this list. Pull down to try again.';
    } finally {
      loading = false;
      onChange();
    }
  }
}

class _ListView extends StatelessWidget {
  const _ListView({required this.page, required this.userId, required this.onChange, required this.empty});
  final _FollowPage page;
  final String userId;
  final VoidCallback onChange;
  final String empty;

  @override
  Widget build(BuildContext context) {
    if (page.loading && page.users.isEmpty) {
      return const Center(child: CircularProgressIndicator(color: _accent));
    }
    final myId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    return RefreshIndicator(
      color: _accent,
      backgroundColor: const Color(0xFF161622),
      onRefresh: () => page.load(userId, onChange: onChange, reset: true),
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) {
          if (n.metrics.pixels > n.metrics.maxScrollExtent - 300) page.load(userId, onChange: onChange);
          return false;
        },
        child: page.users.isEmpty
            ? ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  SizedBox(height: 120.h),
                  Icon(Icons.group_outlined, color: Colors.white24, size: 48.sp),
                  SizedBox(height: 12.h),
                  Text(page.error ?? empty,
                      textAlign: TextAlign.center, style: TextStyle(color: Colors.white54, fontSize: 14.sp)),
                ],
              )
            : ListView.separated(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.symmetric(vertical: 8.h),
                itemCount: page.users.length + (page.done ? 0 : 1),
                separatorBuilder: (_, __) => Divider(color: Colors.white.withOpacity(0.05), height: 1, indent: 76.w),
                itemBuilder: (_, i) {
                  if (i >= page.users.length) {
                    return Padding(
                      padding: EdgeInsets.all(16.r),
                      child: const Center(child: CircularProgressIndicator(color: _accent, strokeWidth: 2)),
                    );
                  }
                  final u = page.users[i];
                  final id = (u['_id'] ?? '').toString();
                  final display = (u['fullName'] ?? u['name'] ?? '').toString().trim();
                  final username = (u['username'] ?? '').toString().replaceAll('@', '').trim();
                  final isMe = id.isNotEmpty && id == myId;
                  return ListTile(
                    contentPadding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 4.h),
                    leading: UserAvatar(imageUrl: (u['profile'] ?? u['image'])?.toString(), radius: 22.r),
                    title: Text(
                      display.isNotEmpty ? display : (username.isNotEmpty ? username : 'AREIS member'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white, fontSize: 15.sp, fontWeight: FontWeight.w700),
                    ),
                    subtitle: username.isNotEmpty
                        ? Text('@$username', style: TextStyle(color: Colors.white54, fontSize: 13.sp))
                        : null,
                    trailing: isMe
                        ? Text('You', style: TextStyle(color: Colors.white38, fontSize: 13.sp))
                        : Icon(Icons.chevron_right_rounded, color: Colors.white38, size: 22.sp),
                    onTap: id.isEmpty || isMe
                        ? null
                        : () => Get.toNamed(AppRoute.traderProfile, arguments: {'id': id, '_id': id}, preventDuplicates: false),
                  );
                },
              ),
      ),
    );
  }
}
