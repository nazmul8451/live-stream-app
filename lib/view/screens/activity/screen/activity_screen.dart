import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../core/app_route.dart';
import '../../../../global/widgets/custom_background.dart';
import '../../main/controller/main_controller.dart';
import '../../../../data/services/api_url.dart';
import '../../purchases/model/order_history_model.dart';
import '../../purchases/widgets/unpaid_wins_section.dart';
import '../controller/activity_controller.dart';

const _card = Color(0xFF13131D);
const _accent = Color(0xFF8B9BFF);
const _warn = Color(0xFFFFB547);
const _good = Color(0xFF34D399);
const _bad = Color(0xFFFF6B81);
const _muted = Color(0x99FFFFFF);
const _dim = Color(0x61FFFFFF);
const _line = Color(0x14FFFFFF);

/// The Activity tab: Purchases, Bids, Offers, Sales (sellers) and Saved,
/// each with its own status filters.
class ActivityScreen extends StatelessWidget {
  const ActivityScreen({super.key});

  ActivityController get _c => Get.isRegistered<ActivityController>()
      ? Get.find<ActivityController>()
      : Get.put(ActivityController(), permanent: true);

  @override
  Widget build(BuildContext context) {
    final c = _c;
    return CustomBackground(
      safeAreaBottom: false,
      child: Obx(() {
        // Read an observable first, so a guest's view still rebuilds on sign-in.
        c.hasLoaded.value;
        if (!c.signedIn) return _signedOut();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _header(),
            _tabBar(c),
            Expanded(
              child: RefreshIndicator(
                color: _accent,
                backgroundColor: _card,
                onRefresh: c.load,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 130.h),
                  children: _body(c),
                ),
              ),
            ),
          ],
        );
      }),
    );
  }

  // ── Header and tabs ───────────────────────────────────────────────────────

  Widget _header() {
    return Padding(
      padding: EdgeInsets.fromLTRB(20.w, 14.h, 20.w, 6.h),
      child: Text(
        'Activity',
        style: TextStyle(color: Colors.white, fontSize: 28.sp, fontWeight: FontWeight.w800, letterSpacing: -0.4),
      ),
    );
  }

  static const _tabLabels = {
    'purchases': 'Purchases',
    'bids': 'Bids',
    'offers': 'Offers',
    'sales': 'Sales',
    'saved': 'Saved',
  };

  Widget _tabBar(ActivityController c) {
    final tabs = ActivityController.tabs.where((t) => t != 'sales' || c.showSales).toList();
    return Container(
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: _line))),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 12.w),
        child: Row(
          children: tabs.map((t) {
            final selected = c.tab.value == t;
            final count = c.countFor(t);
            return InkWell(
              onTap: () => c.setTab(t),
              splashColor: Colors.transparent,
              highlightColor: Colors.transparent,
              child: Container(
                padding: EdgeInsets.fromLTRB(8.w, 12.h, 8.w, 0),
                margin: EdgeInsets.only(right: 10.w),
                child: Column(
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _tabLabels[t]!,
                          style: TextStyle(
                            color: selected ? Colors.white : _dim,
                            fontSize: 16.sp,
                            fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                          ),
                        ),
                        if (count > 0) ...[
                          SizedBox(width: 6.w),
                          _countBubble(count),
                        ],
                      ],
                    ),
                    SizedBox(height: 10.h),
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      height: 3.h,
                      width: selected ? 40.w : 0,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(2.r),
                      ),
                    ),
                  ],
                ),
              ),
            );
          }).toList(),
        ),
      ),
    );
  }

  Widget _countBubble(int count) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
      constraints: BoxConstraints(minWidth: 18.r),
      decoration: BoxDecoration(color: _bad, borderRadius: BorderRadius.circular(10.r)),
      child: Text(
        count > 99 ? '99+' : '$count',
        textAlign: TextAlign.center,
        style: TextStyle(color: Colors.white, fontSize: 10.sp, fontWeight: FontWeight.w800),
      ),
    );
  }

  Widget _chips(ActivityController c, Map<String, String> options) {
    return SizedBox(
      height: 38.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: options.entries.map((o) {
          final selected = c.filter.value == o.key;
          return Padding(
            padding: EdgeInsets.only(right: 8.w),
            child: GestureDetector(
              onTap: () => c.setFilter(o.key),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: selected ? Colors.white : const Color(0xFF1C1C28),
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Text(
                  o.value,
                  style: TextStyle(
                    color: selected ? const Color(0xFF0F0B1E) : Colors.white.withValues(alpha: 0.85),
                    fontSize: 13.sp,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  // ── Tab bodies ────────────────────────────────────────────────────────────

  List<Widget> _body(ActivityController c) {
    if (c.isLoading.value && !c.hasLoaded.value) {
      return List.generate(5, (_) => _placeholderRow());
    }
    final error = c.error.value;
    switch (c.tab.value) {
      case 'bids':
        return _bids(c);
      case 'offers':
        return _offers(c);
      case 'sales':
        return _sales(c);
      case 'saved':
        return _saved(c);
      default:
        return _purchases(c, error);
    }
  }

  List<Widget> _purchases(ActivityController c, String? error) {
    final rows = c.shownPurchases;
    return [
      _chips(c, ActivityController.orderFilters),
      SizedBox(height: 16.h),
      if (error != null && c.purchases.isEmpty)
        _empty(Icons.wifi_off_rounded, 'Something went wrong', error)
      else if (rows.isEmpty)
        c.purchases.isEmpty
            ? _empty(
                Icons.shopping_bag_outlined,
                'Your purchases will live here',
                'Win an auction or buy something, then check back here for your purchase history.',
                action: 'Browse the marketplace',
                onAction: () => _goTab(1),
              )
            : _empty(Icons.filter_list_rounded, 'Nothing in this view', 'Try another filter.')
      else ...[
        ...rows.map((r) => _orderRow(r, asSeller: false)),
        _seeAll('See full purchase history', AppRoute.purchases),
      ],
    ];
  }

  List<Widget> _bids(ActivityController c) {
    final won = c.wonAuctions;
    final hasDue = c.unpaid.wins.isNotEmpty;
    return [
      UnpaidWinsSection(controller: c.unpaid),
      if (won.isNotEmpty) ...[
        _sectionTitle('Auctions you won'),
        ...won.map((r) => _orderRow(r, asSeller: false)),
      ] else if (!hasDue)
        _empty(
          Icons.gavel_rounded,
          'Your wins will show here',
          'Join a live show and bid. Auctions you win, and any payment due, show up here.',
          action: 'Find a live show',
          onAction: () => _goTab(0),
        ),
    ];
  }

  List<Widget> _offers(ActivityController c) {
    final list = c.shownTrades;
    return [
      _chips(c, ActivityController.offerFilters),
      SizedBox(height: 16.h),
      if (list.isEmpty)
        c.trades.isEmpty
            ? _empty(
                Icons.swap_horiz_rounded,
                'No offers yet',
                'Trade offers you send or receive show up here.',
                action: 'Browse the marketplace',
                onAction: () => _goTab(1),
              )
            : _empty(Icons.filter_list_rounded, 'Nothing in this view', 'Try another filter.')
      else ...[
        ...list.map(_tradeRow),
        _seeAll('Open my trades', AppRoute.myTrades),
      ],
    ];
  }

  List<Widget> _sales(ActivityController c) {
    final rows = c.shownSales;
    return [
      _chips(c, ActivityController.saleFilters),
      SizedBox(height: 16.h),
      if (rows.isEmpty)
        _empty(Icons.filter_list_rounded, 'Nothing in this view', 'Try another filter.')
      else ...[
        ...rows.map((r) => _orderRow(r, asSeller: true)),
        _seeAll('Open sold items', AppRoute.soldItems),
      ],
    ];
  }

  List<Widget> _saved(ActivityController c) {
    final items = c.savedItems.items.toList();
    final shows = c.saved.toList();
    final showItems = c.filter.value != 'shows';
    final showShows = c.filter.value != 'items';
    final out = <Widget>[
      _chips(c, ActivityController.savedFilters),
      SizedBox(height: 16.h),
    ];
    final noItems = !showItems || items.isEmpty;
    final noShows = !showShows || shows.isEmpty;
    if (noItems && noShows) {
      out.add(c.filter.value == 'shows'
          ? _empty(
              Icons.bookmark_border_rounded,
              'No saved shows',
              'Save an upcoming show and we will remind you before it starts.',
              action: 'See upcoming shows',
              onAction: () => Get.toNamed(AppRoute.allShows),
            )
          : _empty(
              Icons.favorite_border_rounded,
              c.filter.value == 'items' ? 'No saved items' : 'Nothing saved yet',
              'Tap the heart on a listing, or save an upcoming show. They all show up here.',
              action: 'Browse the marketplace',
              onAction: () => _goTab(1),
            ));
      return out;
    }
    if (showShows && shows.isNotEmpty) {
      if (showItems) out.add(_sectionTitle('Shows'));
      out.addAll(shows.map(_showRow));
      if (showItems && items.isNotEmpty) out.add(SizedBox(height: 14.h));
    }
    if (showItems && items.isNotEmpty) {
      if (showShows) out.add(_sectionTitle('Items'));
      out.add(GridView.builder(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        itemCount: items.length,
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          mainAxisSpacing: 12.h,
          crossAxisSpacing: 12.w,
          childAspectRatio: 0.74,
        ),
        itemBuilder: (_, i) => _savedItemCard(c, items[i]),
      ));
    }
    return out;
  }

  Widget _savedItemCard(ActivityController c, Map<String, dynamic> p) {
    final images = p['images'];
    final raw = images is List && images.isNotEmpty ? images.first.toString() : (p['image'] ?? '').toString();
    final image = raw.isEmpty || raw.startsWith('http')
        ? raw
        : "${ApiUrl.imageBaseUrl}${raw.startsWith('/') ? raw : '/$raw'}";
    final priceRaw = p['buyNowPrice'] ?? p['price'] ?? p['startingBid'] ?? p['estValue'];
    final price = priceRaw is num ? priceRaw.toDouble() : double.tryParse('${priceRaw ?? ''}');
    final status = (p['status'] ?? '').toString();
    final gone = status == 'sold' || status == 'inactive' || p['stock'] == 0;
    final tradeOnly = p['isTradeOnly'] == true;
    return Material(
      color: _card,
      borderRadius: BorderRadius.circular(16.r),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => Get.toNamed(AppRoute.tradeDetails, arguments: p),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  image.isEmpty
                      ? Container(
                          color: const Color(0xFF1C1C28),
                          child: Icon(Icons.image_outlined, color: _dim, size: 28.sp),
                        )
                      : Image.network(
                          image,
                          fit: BoxFit.cover,
                          color: gone ? Colors.black.withValues(alpha: 0.45) : null,
                          colorBlendMode: gone ? BlendMode.darken : null,
                          errorBuilder: (_, _, _) => Container(color: const Color(0xFF1C1C28)),
                        ),
                  Positioned(
                    top: 8.r,
                    right: 8.r,
                    child: GestureDetector(
                      onTap: () => c.savedItems.toggle(p),
                      child: Container(
                        padding: EdgeInsets.all(6.r),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.55),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(Icons.favorite_rounded, color: const Color(0xFFFF5D7A), size: 18.sp),
                      ),
                    ),
                  ),
                  if (gone)
                    Positioned(
                      left: 8.r,
                      top: 8.r,
                      child: Container(
                        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(8.r),
                        ),
                        child: Text(
                          'Sold',
                          style: TextStyle(color: Colors.white, fontSize: 11.sp, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(10.w, 8.h, 10.w, 10.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (p['title'] ?? 'Item').toString(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white, fontSize: 13.5.sp, fontWeight: FontWeight.w600),
                  ),
                  SizedBox(height: 3.h),
                  Text(
                    tradeOnly
                        ? 'Trade only'
                        : (price != null && price > 0 ? '\$${price.toStringAsFixed(2)}' : 'Make an offer'),
                    style: TextStyle(
                      color: tradeOnly ? _accent : Colors.white,
                      fontSize: 13.sp,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ── Rows ──────────────────────────────────────────────────────────────────

  Widget _orderRow(OrderHistoryRow r, {required bool asSeller}) {
    final (label, color) = _orderStatus(r, asSeller: asSeller);
    final amount = asSeller ? (r.net ?? r.itemPrice) : r.totalPaid;
    final who = r.counterpartyName.isEmpty ? null : (asSeller ? 'To ${r.counterpartyName}' : 'From ${r.counterpartyName}');
    final meta = [r.kindLabel, ?who, if (r.date != null) formatHistoryDate(r.date!)].join(' · ');
    return _rowShell(
      onTap: () => Get.toNamed(AppRoute.trackOrder, arguments: r.toPurchaseModel(asSeller: asSeller)),
      image: r.imageUrl,
      title: r.title,
      meta: meta,
      trailingTop: r.kind == 'giveaway' ? 'Free' : '\$${amount.toStringAsFixed(2)}',
      status: label,
      statusColor: color,
    );
  }

  (String, Color) _orderStatus(OrderHistoryRow r, {required bool asSeller}) {
    switch (r.status) {
      case 'shipped':
        return ('On the way', _accent);
      case 'delivered':
        return ('Delivered', _good);
      case 'refunded':
        return ('Refunded', _dim);
      default:
        return asSeller ? ('Ship now', _warn) : ('Preparing', _muted);
    }
  }

  Widget _tradeRow(ActivityTrade t) {
    final (label, color) = t.needsPayment
        ? ('Pay to continue', _warn)
        : t.needsReply
            ? ('Needs your reply', _warn)
            : switch (t.status) {
                'pending' => ('Waiting for reply', _muted),
                'accepted' => ('In progress', _accent),
                'completed' => ('Completed', _good),
                _ => (t.status.isEmpty ? 'Closed' : '${t.status[0].toUpperCase()}${t.status.substring(1)}', _dim),
              };
    final meta = [
      t.sent ? 'You offered ${t.otherName}' : '${t.otherName} offered you',
      if (t.date != null) formatHistoryDate(t.date!),
    ].join(' · ');
    return _rowShell(
      onTap: () => Get.toNamed(AppRoute.tradeStatus, arguments: {'id': t.id}),
      image: t.image,
      title: t.title,
      meta: meta,
      status: label,
      statusColor: color,
      fallbackIcon: Icons.swap_horiz_rounded,
    );
  }

  Widget _showRow(ActivitySavedShow s) {
    final when = s.isLive
        ? 'Live now'
        : s.scheduledAt != null
            ? '${formatHistoryDate(s.scheduledAt!)} · ${_time(s.scheduledAt!)}'
            : 'Upcoming';
    return _rowShell(
      onTap: () => s.isLive ? Get.toNamed(AppRoute.viewerLive, arguments: s.raw) : Get.toNamed(AppRoute.allShows),
      image: s.image,
      title: s.title,
      meta: 'Hosted by ${s.hostName}',
      status: when,
      statusColor: s.isLive ? _bad : _accent,
      fallbackIcon: Icons.live_tv_rounded,
    );
  }

  String _time(DateTime d) {
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    final m = d.minute.toString().padLeft(2, '0');
    return '$h:$m ${d.hour < 12 ? 'AM' : 'PM'}';
  }

  Widget _rowShell({
    required VoidCallback onTap,
    required String image,
    required String title,
    required String meta,
    String? trailingTop,
    required String status,
    required Color statusColor,
    IconData fallbackIcon = Icons.inventory_2_outlined,
  }) {
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: Material(
        color: _card,
        borderRadius: BorderRadius.circular(16.r),
        child: InkWell(
          borderRadius: BorderRadius.circular(16.r),
          onTap: onTap,
          child: Container(
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16.r),
              border: Border.all(color: _line),
            ),
            child: Row(
              children: [
                _thumb(image, fallbackIcon),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: Colors.white, fontSize: 14.5.sp, fontWeight: FontWeight.w600),
                      ),
                      SizedBox(height: 3.h),
                      Text(
                        meta,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: _dim, fontSize: 12.sp),
                      ),
                      SizedBox(height: 7.h),
                      Row(
                        children: [
                          Container(
                            width: 6.r,
                            height: 6.r,
                            decoration: BoxDecoration(color: statusColor, shape: BoxShape.circle),
                          ),
                          SizedBox(width: 6.w),
                          Flexible(
                            child: Text(
                              status,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: statusColor, fontSize: 12.sp, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                if (trailingTop != null) ...[
                  SizedBox(width: 10.w),
                  Text(
                    trailingTop,
                    style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w700),
                  ),
                ],
                SizedBox(width: 4.w),
                Icon(Icons.chevron_right_rounded, color: _dim, size: 20.sp),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _thumb(String url, IconData fallback) {
    final placeholder = Center(child: Icon(fallback, color: _dim, size: 22.sp));
    return ClipRRect(
      borderRadius: BorderRadius.circular(12.r),
      child: Container(
        width: 58.r,
        height: 58.r,
        color: const Color(0xFF1C1C28),
        child: url.isEmpty
            ? placeholder
            : Image.network(
                url,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => placeholder,
              ),
      ),
    );
  }

  Widget _placeholderRow() {
    return Container(
      height: 82.h,
      margin: EdgeInsets.only(bottom: 10.h),
      decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(16.r)),
    );
  }

  Widget _sectionTitle(String text) {
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h, top: 4.h),
      child: Text(text, style: TextStyle(color: Colors.white, fontSize: 15.sp, fontWeight: FontWeight.w600)),
    );
  }

  Widget _seeAll(String label, String route) {
    return Center(
      child: TextButton(
        onPressed: () => Get.toNamed(route),
        child: Text(label, style: TextStyle(color: _accent, fontSize: 13.sp, fontWeight: FontWeight.w600)),
      ),
    );
  }

  Widget _empty(IconData icon, String title, String body, {String? action, VoidCallback? onAction}) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20.w, 60.h, 20.w, 20.h),
      child: Column(
        children: [
          Container(
            padding: EdgeInsets.all(16.r),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.05), shape: BoxShape.circle),
            child: Icon(icon, color: _muted, size: 28.sp),
          ),
          SizedBox(height: 16.h),
          Text(
            title,
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white, fontSize: 18.sp, fontWeight: FontWeight.w700),
          ),
          SizedBox(height: 8.h),
          Text(
            body,
            textAlign: TextAlign.center,
            style: TextStyle(color: _muted, fontSize: 13.5.sp, height: 1.4),
          ),
          if (action != null && onAction != null) ...[
            SizedBox(height: 20.h),
            OutlinedButton(
              onPressed: onAction,
              style: OutlinedButton.styleFrom(
                foregroundColor: Colors.white,
                side: BorderSide(color: Colors.white.withValues(alpha: 0.25)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 12.h),
              ),
              child: Text(action, style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w600)),
            ),
          ],
        ],
      ),
    );
  }

  Widget _signedOut() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _header(),
        Expanded(
          child: _empty(
            Icons.lock_outline_rounded,
            'Sign in to see your activity',
            'Your purchases, wins, offers and saved shows live here.',
            action: 'Sign in',
            onAction: () => Get.toNamed(AppRoute.login),
          ),
        ),
      ],
    );
  }

  void _goTab(int index) {
    if (Get.isRegistered<MainController>()) Get.find<MainController>().changeIndex(index);
  }
}
