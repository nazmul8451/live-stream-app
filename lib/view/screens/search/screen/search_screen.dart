import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../global/widgets/custom_background.dart';
import '../../../../global/widgets/user_avatar.dart';
import '../controller/search_page_controller.dart';
import '../widgets/search_cards.dart';
import '../widgets/search_filter_sheet.dart';

/// Full-screen search: recent and trending searches before typing,
/// suggestions while typing, and tabbed results after submitting.
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  static int _n = 0;
  late final String tag = 'search-${_n++}';
  late final SearchPageController c = Get.put(SearchPageController(), tag: tag);

  @override
  void initState() {
    super.initState();
    final initial = (Get.arguments is Map ? Get.arguments['query'] : null)?.toString() ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (initial.isNotEmpty) {
        c.submit(initial);
      } else {
        c.focusNode.requestFocus();
      }
    });
  }

  @override
  void dispose() {
    Get.delete<SearchPageController>(tag: tag);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return CustomBackground(
      child: SafeArea(
        bottom: false,
        child: Column(
          children: [
            _SearchHeader(c: c),
            Expanded(
              child: Obx(() {
                if (c.submitted.value != null) return SearchResultsView(c: c);
                if (c.text.value.trim().isNotEmpty) return _Suggestions(c: c);
                return _Landing(c: c);
              }),
            ),
          ],
        ),
      ),
    );
  }
}

class _SearchHeader extends StatelessWidget {
  final SearchPageController c;
  const _SearchHeader({required this.c});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(8.w, 8.h, 16.w, 8.h),
      child: Row(
        children: [
          IconButton(
            onPressed: () => Get.back(),
            icon: Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white, size: 20.sp),
            tooltip: 'Back',
          ),
          Expanded(
            child: Container(
              height: 48.h,
              padding: EdgeInsets.only(left: 14.w, right: 6.w),
              decoration: BoxDecoration(
                color: kSearchField,
                borderRadius: BorderRadius.circular(14.r),
                border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
              ),
              child: Row(
                children: [
                  Icon(Icons.search_rounded, color: Colors.white54, size: 20.sp),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: TextField(
                      controller: c.textController,
                      focusNode: c.focusNode,
                      onChanged: c.onChanged,
                      onSubmitted: c.submit,
                      textInputAction: TextInputAction.search,
                      style: TextStyle(color: Colors.white, fontSize: 14.sp),
                      cursorColor: kSearchAccent,
                      decoration: InputDecoration(
                        hintText: 'Search products, shows, sellers...',
                        hintStyle: TextStyle(color: Colors.white38, fontSize: 14.sp),
                        border: InputBorder.none,
                        isDense: true,
                      ),
                    ),
                  ),
                  Obx(() => c.text.value.isEmpty
                      ? const SizedBox.shrink()
                      : IconButton(
                          onPressed: c.clearText,
                          tooltip: 'Clear',
                          icon: Container(
                            padding: EdgeInsets.all(3.r),
                            decoration: const BoxDecoration(color: Colors.white12, shape: BoxShape.circle),
                            child: Icon(Icons.close_rounded, color: Colors.white, size: 14.sp),
                          ),
                        )),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ landing

class _Landing extends StatelessWidget {
  final SearchPageController c;
  const _Landing({required this.c});

  @override
  Widget build(BuildContext context) {
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: EdgeInsets.fromLTRB(16.w, 6.h, 16.w, 40.h),
      children: [
        Obx(() {
          final recent = c.history.searches;
          if (recent.isEmpty) return const SizedBox.shrink();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _SectionTitle(
                'Recent searches',
                action: 'Clear all',
                onAction: c.history.clearSearches,
              ),
              ...recent.take(8).map((q) => _RecentRow(
                    text: q,
                    onTap: () => c.submit(q),
                    onRemove: () => c.history.removeSearch(q),
                  )),
              SizedBox(height: 18.h),
            ],
          );
        }),
        Obx(() {
          final users = c.history.users;
          if (users.isEmpty) return const SizedBox.shrink();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _SectionTitle('Recently viewed', action: 'Clear', onAction: c.history.clearUsers),
              SizedBox(
                height: 92.h,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: users.length,
                  separatorBuilder: (_, __) => SizedBox(width: 14.w),
                  itemBuilder: (_, i) {
                    final u = users[i];
                    final label = (u['username'] ?? '').toString().isNotEmpty
                        ? u['username'].toString()
                        : (u['name'] ?? '').toString();
                    return GestureDetector(
                      onTap: () => openSearchSeller(u),
                      child: SizedBox(
                        width: 64.w,
                        child: Column(
                          children: [
                            UserAvatar(imageUrl: searchImg(u['profile']), radius: 28.r),
                            SizedBox(height: 6.h),
                            Text(
                              label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: Colors.white70, fontSize: 11.sp),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
              SizedBox(height: 14.h),
            ],
          );
        }),
        Obx(() {
          final terms = c.trendingSearches;
          final cats = c.trendingCategories;
          if (terms.isEmpty && cats.isEmpty) return const SizedBox.shrink();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (terms.isNotEmpty) ...[
                const _SectionTitle('Trending searches', icon: Icons.trending_up_rounded),
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: terms
                      .map((t) => _Chip(text: t, icon: Icons.arrow_upward_rounded, iconAngle: math.pi / 4, onTap: () => c.submit(t)))
                      .toList(),
                ),
                SizedBox(height: 22.h),
              ],
              if (cats.isNotEmpty) ...[
                const _SectionTitle('Trending categories', icon: Icons.whatshot_rounded),
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: cats
                      .map((cat) => _Chip(
                            text: (cat['name'] ?? '').toString(),
                            onTap: () => openSearchCategory(cat),
                          ))
                      .toList(),
                ),
                SizedBox(height: 22.h),
              ],
            ],
          );
        }),
        Obx(() {
          final cats = c.allCategories;
          if (cats.isEmpty) return const SizedBox.shrink();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _SectionTitle('Browse categories'),
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: cats.length,
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 10.h,
                  crossAxisSpacing: 10.w,
                  childAspectRatio: 2.6,
                ),
                itemBuilder: (_, i) => _CategoryBlock(category: cats[i]),
              ),
            ],
          );
        }),
      ],
    );
  }
}

class _CategoryBlock extends StatelessWidget {
  final Map<String, dynamic> category;
  const _CategoryBlock({required this.category});

  @override
  Widget build(BuildContext context) {
    final img = searchImg(category['image']);
    return GestureDetector(
      onTap: () => openSearchCategory(category),
      child: Container(
        decoration: searchCardDecoration(radius: 14),
        clipBehavior: Clip.antiAlias,
        child: Row(
          children: [
            SizedBox(width: 12.w),
            Expanded(
              child: Text(
                (category['name'] ?? '').toString(),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: Colors.white, fontSize: 12.5.sp, fontWeight: FontWeight.w700, height: 1.2),
              ),
            ),
            if (img.isNotEmpty)
              SizedBox(
                width: 52.w,
                height: double.infinity,
                child: Image.network(img, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox()),
              )
            else
              Padding(
                padding: EdgeInsets.only(right: 12.w),
                child: Icon(Icons.chevron_right_rounded, color: Colors.white30, size: 18.sp),
              ),
          ],
        ),
      ),
    );
  }
}

// -------------------------------------------------------------- suggestions

class _Suggestions extends StatelessWidget {
  final SearchPageController c;
  const _Suggestions({required this.c});

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final q = c.text.value.trim();
      final s = c.suggestions.value;
      List<Map<String, dynamic>> part(String k, int n) {
        final v = s?[k];
        final items = v is Map ? v['items'] : null;
        return items is List
            ? items.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).take(n).toList()
            : [];
      }

      final cats = part('categories', 3);
      final sellers = part('sellers', 3);
      final shows = part('shows', 2);
      final products = part('products', 4);
      final loading = c.suggestLoading.value;
      final nothing = s != null && s['error'] != true && cats.isEmpty && sellers.isEmpty && shows.isEmpty && products.isEmpty;

      return ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 40.h),
        children: [
          SizedBox(
            height: 2.h,
            child: loading
                ? LinearProgressIndicator(
                    backgroundColor: Colors.transparent,
                    color: kSearchAccent.withValues(alpha: 0.7),
                    minHeight: 2.h,
                  )
                : null,
          ),
          _SuggestRow(
            leading: Icon(Icons.search_rounded, color: kSearchAccent, size: 20.sp),
            title: 'Search for "$q"',
            bold: true,
            onTap: () => c.submit(q),
          ),
          ...cats.map((cat) => _SuggestRow(
                leading: Icon(Icons.category_outlined, color: Colors.white54, size: 20.sp),
                title: (cat['name'] ?? '').toString(),
                subtitle: 'Category',
                onTap: () => openSearchCategory(cat),
              )),
          ...sellers.map((u) => _SuggestRow(
                leading: UserAvatar(imageUrl: searchImg(u['profile']), radius: 14.r),
                title: sellerName(u),
                subtitle: [
                  if ((u['username'] ?? '').toString().isNotEmpty) '@${u['username']}',
                  if (u['isLive'] == true) 'Live now',
                ].join(' · '),
                live: u['isLive'] == true,
                onTap: () => openSearchSeller(u),
              )),
          ...shows.map((sh) => _SuggestRow(
                leading: Icon(
                  sh['isLive'] == true ? Icons.sensors_rounded : Icons.event_outlined,
                  color: sh['isLive'] == true ? kSearchLive : Colors.white54,
                  size: 20.sp,
                ),
                title: (sh['title'] ?? '').toString(),
                subtitle: sh['isLive'] == true
                    ? 'Live · ${compactCount((sh['viewersCount'] as num?) ?? 0)} watching'
                    : 'Upcoming show',
                live: sh['isLive'] == true,
                onTap: () => openSearchShow(sh),
              )),
          ...products.map((p) => _SuggestRow(
                leading: Transform.rotate(
                  angle: -math.pi / 4,
                  child: Icon(Icons.arrow_upward_rounded, color: Colors.white38, size: 18.sp),
                ),
                title: (p['title'] ?? '').toString(),
                onTap: () => openSearchProduct(p),
              )),
          if (nothing)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 24.h),
              child: Text(
                'No quick matches. Press search to look everywhere.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white38, fontSize: 13.sp),
              ),
            ),
          if (s?['error'] == true)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 24.h),
              child: Text(
                'Could not load suggestions. Check your connection.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white38, fontSize: 13.sp),
              ),
            ),
        ],
      );
    });
  }
}

class _SuggestRow extends StatelessWidget {
  final Widget leading;
  final String title;
  final String? subtitle;
  final bool bold;
  final bool live;
  final VoidCallback onTap;
  const _SuggestRow({
    required this.leading,
    required this.title,
    this.subtitle,
    this.bold = false,
    this.live = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 11.h),
        child: Row(
          children: [
            SizedBox(width: 30.w, child: Center(child: leading)),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 14.sp,
                      fontWeight: bold ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                  if ((subtitle ?? '').isNotEmpty) ...[
                    SizedBox(height: 2.h),
                    Text(
                      subtitle!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: live ? kSearchLive : Colors.white38, fontSize: 12.sp),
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

// ------------------------------------------------------------------ results

/// Tabs and their lists. Also used by the category page.
class SearchResultsView extends StatelessWidget {
  final SearchPageController c;
  final List<SearchTab> tabs;
  const SearchResultsView({
    super.key,
    required this.c,
    this.tabs = SearchTab.values,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        SizedBox(
          height: 44.h,
          child: Obx(() {
            final current = c.tab.value;
            final topData = c.top.value;
            return ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              itemCount: tabs.length,
              separatorBuilder: (_, __) => SizedBox(width: 8.w),
              itemBuilder: (_, i) {
                final t = tabs[i];
                final on = t == current;
                int? count;
                if (t != SearchTab.top && topData != null && topData[t.apiType] is Map) {
                  count = (topData[t.apiType]['total'] as num?)?.toInt();
                }
                return Center(
                  child: GestureDetector(
                    onTap: () => c.selectTab(t),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
                      decoration: BoxDecoration(
                        color: on ? Colors.white : kSearchPill,
                        borderRadius: BorderRadius.circular(20.r),
                        border: Border.all(color: Colors.white.withValues(alpha: on ? 0 : 0.06)),
                      ),
                      child: Text(
                        count != null && count > 0 ? '${t.label} $count' : t.label,
                        style: TextStyle(
                          color: on ? kSearchInk : Colors.white70,
                          fontSize: 13.sp,
                          fontWeight: on ? FontWeight.w800 : FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                );
              },
            );
          }),
        ),
        Expanded(
          child: Obx(() {
            final t = c.tab.value;
            return AnimatedSwitcher(
              duration: const Duration(milliseconds: 180),
              child: KeyedSubtree(
                key: ValueKey(t),
                child: t == SearchTab.top ? _TopTab(c: c) : _ListTab(c: c, tab: t),
              ),
            );
          }),
        ),
      ],
    );
  }
}

class _TopTab extends StatelessWidget {
  final SearchPageController c;
  const _TopTab({required this.c});

  List<Map<String, dynamic>> _items(Map? data, String k) {
    final v = data?[k];
    final items = v is Map ? v['items'] : null;
    return items is List ? items.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : [];
  }

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      if (c.topLoading.value) return const SearchSkeletonGrid();
      if (c.topError.value != null) return _ErrorState(message: c.topError.value!, onRetry: c.retry);
      final data = c.top.value;
      final shows = _items(data, 'shows');
      final sellers = _items(data, 'sellers');
      final products = _items(data, 'products');
      final cats = _items(data, 'categories');
      if (shows.isEmpty && sellers.isEmpty && products.isEmpty && cats.isEmpty) {
        return _EmptyState(query: c.submitted.value ?? '');
      }
      return RefreshIndicator(
        color: kSearchAccent,
        onRefresh: c.retry,
        child: ListView(
          padding: EdgeInsets.fromLTRB(0, 10.h, 0, 40.h),
          children: [
            if (cats.isNotEmpty) ...[
              _Header('Categories', onSeeAll: () => c.selectTab(SearchTab.categories)),
              SizedBox(
                height: 64.h,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  itemCount: cats.length,
                  separatorBuilder: (_, __) => SizedBox(width: 10.w),
                  itemBuilder: (_, i) => SizedBox(width: 230.w, child: SearchCategoryTile(category: cats[i])),
                ),
              ),
              SizedBox(height: 20.h),
            ],
            if (shows.isNotEmpty) ...[
              _Header('Shows', onSeeAll: () => c.selectTab(SearchTab.shows)),
              SizedBox(
                height: 300.h,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  itemCount: shows.length,
                  separatorBuilder: (_, __) => SizedBox(width: 12.w),
                  itemBuilder: (_, i) => SearchShowCard(show: shows[i], width: 170.w),
                ),
              ),
              SizedBox(height: 20.h),
            ],
            if (sellers.isNotEmpty) ...[
              _Header('Sellers', onSeeAll: () => c.selectTab(SearchTab.sellers)),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: Column(children: sellers.take(3).map((u) => SearchSellerRow(seller: u)).toList()),
              ),
              SizedBox(height: 14.h),
            ],
            if (products.isNotEmpty) ...[
              _Header('Products', onSeeAll: () => c.selectTab(SearchTab.products)),
              _ProductGrid(items: products.take(6).toList(), shrink: true),
            ],
          ],
        ),
      );
    });
  }
}

class _ListTab extends StatelessWidget {
  final SearchPageController c;
  final SearchTab tab;
  const _ListTab({required this.c, required this.tab});

  @override
  Widget build(BuildContext context) {
    final r = c.results[tab]!;
    return Column(
      children: [
        if (tab != SearchTab.categories) _FilterBar(c: c, tab: tab),
        Expanded(
          child: Obx(() {
            if (r.loading.value) {
              return tab == SearchTab.products || tab == SearchTab.shows
                  ? SearchSkeletonGrid(aspect: tab == SearchTab.shows ? 0.55 : 0.62)
                  : const SearchSkeletonGrid(count: 6, aspect: 3.4);
            }
            if (r.error.value != null) return _ErrorState(message: r.error.value!, onRetry: c.retry);
            if (r.items.isEmpty) {
              final filtered = c.filters[tab]!.value.activeCount(fixedCategory: c.fixedCategoryId) > 0;
              return _EmptyState(
                query: c.submitted.value ?? '',
                what: tab.label.toLowerCase(),
                onClearFilters: filtered ? () => c.clearFilters(tab) : null,
              );
            }
            return NotificationListener<ScrollNotification>(
              onNotification: (n) {
                if (n.metrics.pixels > n.metrics.maxScrollExtent - 600) c.loadMore(tab);
                return false;
              },
              child: RefreshIndicator(
                color: kSearchAccent,
                onRefresh: () => c.loadTab(tab, force: true),
                child: CustomScrollView(
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  slivers: [
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 2.h),
                        child: Text(
                          '${r.total.value} result${r.total.value == 1 ? '' : 's'}',
                          style: TextStyle(color: Colors.white38, fontSize: 12.sp),
                        ),
                      ),
                    ),
                    _body(r.items),
                    SliverToBoxAdapter(
                      child: SizedBox(
                        height: 70.h,
                        child: r.loadingMore.value
                            ? Center(
                                child: SizedBox(
                                  width: 22.r,
                                  height: 22.r,
                                  child: const CircularProgressIndicator(strokeWidth: 2, color: kSearchAccent),
                                ),
                              )
                            : null,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
        ),
      ],
    );
  }

  Widget _body(List<Map<String, dynamic>> items) {
    switch (tab) {
      case SearchTab.products:
        return SliverPadding(
          padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
          sliver: SliverGrid(
            delegate: SliverChildBuilderDelegate((_, i) => SearchProductTile(product: items[i]), childCount: items.length),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisSpacing: 12.h,
              crossAxisSpacing: 12.w,
              childAspectRatio: 0.58,
            ),
          ),
        );
      case SearchTab.shows:
        return SliverPadding(
          padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
          sliver: SliverGrid(
            delegate: SliverChildBuilderDelegate((_, i) => SearchShowCard(show: items[i]), childCount: items.length),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisSpacing: 12.h,
              crossAxisSpacing: 12.w,
              childAspectRatio: 0.52,
            ),
          ),
        );
      case SearchTab.sellers:
        return SliverPadding(
          padding: EdgeInsets.symmetric(horizontal: 16.w),
          sliver: SliverList(
            delegate: SliverChildBuilderDelegate(
              (_, i) => SearchSellerRow(key: ValueKey(items[i]['_id']), seller: items[i]),
              childCount: items.length,
            ),
          ),
        );
      default:
        return SliverPadding(
          padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
          sliver: SliverList(
            delegate: SliverChildBuilderDelegate(
              (_, i) => Padding(
                padding: EdgeInsets.only(bottom: 10.h),
                child: SearchCategoryTile(category: items[i]),
              ),
              childCount: items.length,
            ),
          ),
        );
    }
  }
}

class _FilterBar extends StatelessWidget {
  final SearchPageController c;
  final SearchTab tab;
  const _FilterBar({required this.c, required this.tab});

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final f = c.filters[tab]!.value;
      final n = f.activeCount(fixedCategory: c.fixedCategoryId);
      final chips = <(String, VoidCallback)>[
        if (f.showStatus != 'all')
          (f.showStatus == 'live' ? 'Live now' : 'Upcoming', () => c.applyFilters(tab, f.copy()..showStatus = 'all')),
        if (f.categoryId != null && f.categoryId != c.fixedCategoryId)
          (f.categoryName ?? 'Category', () => c.applyFilters(tab, f.copy()..categoryId = null..categoryName = null)),
        if (f.minPrice != null || f.maxPrice != null)
          (
            f.minPrice != null && f.maxPrice != null
                ? '${money(f.minPrice)}–${money(f.maxPrice)}'
                : f.minPrice != null
                    ? 'From ${money(f.minPrice)}'
                    : 'Up to ${money(f.maxPrice)}',
            () => c.applyFilters(tab, f.copy()..minPrice = null..maxPrice = null),
          ),
        if (f.sort != 'relevance')
          (_sortLabel(f.sort), () => c.applyFilters(tab, f.copy()..sort = 'relevance')),
      ];
      return SizedBox(
        height: 46.h,
        child: ListView(
          scrollDirection: Axis.horizontal,
          padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 6.h),
          children: [
            GestureDetector(
              onTap: () => showSearchFilterSheet(c, tab),
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 12.w),
                decoration: BoxDecoration(
                  color: n > 0 ? kSearchAccent.withValues(alpha: 0.15) : kSearchPill,
                  borderRadius: BorderRadius.circular(18.r),
                  border: Border.all(color: n > 0 ? kSearchAccent : Colors.white.withValues(alpha: 0.06)),
                ),
                child: Row(
                  children: [
                    Icon(Icons.tune_rounded, color: n > 0 ? kSearchAccent : Colors.white70, size: 16.sp),
                    SizedBox(width: 6.w),
                    Text(
                      n > 0 ? 'Filters · $n' : 'Filter & sort',
                      style: TextStyle(
                        color: n > 0 ? kSearchAccent : Colors.white70,
                        fontSize: 12.sp,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (tab == SearchTab.shows && f.showStatus == 'all') ...[
              SizedBox(width: 8.w),
              _QuickChip(text: 'Live now', onTap: () => c.applyFilters(tab, f.copy()..showStatus = 'live')),
            ],
            ...chips.map((ch) => Padding(
                  padding: EdgeInsets.only(left: 8.w),
                  child: _QuickChip(text: ch.$1, selected: true, onTap: ch.$2),
                )),
          ],
        ),
      );
    });
  }

  String _sortLabel(String s) => switch (s) {
        'newest' => 'Newest',
        'price_asc' => 'Price ↑',
        'price_desc' => 'Price ↓',
        'viewers' => 'Most viewers',
        'soonest' => 'Soonest',
        'followers' => 'Most followers',
        _ => 'Best match',
      };
}

class _QuickChip extends StatelessWidget {
  final String text;
  final bool selected;
  final VoidCallback onTap;
  const _QuickChip({required this.text, this.selected = false, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w),
        decoration: BoxDecoration(
          color: selected ? kSearchAccent : kSearchPill,
          borderRadius: BorderRadius.circular(18.r),
        ),
        child: Row(
          children: [
            Text(
              text,
              style: TextStyle(
                color: selected ? kSearchInk : Colors.white70,
                fontSize: 12.sp,
                fontWeight: FontWeight.w700,
              ),
            ),
            if (selected) ...[
              SizedBox(width: 4.w),
              Icon(Icons.close_rounded, color: kSearchInk, size: 14.sp),
            ],
          ],
        ),
      ),
    );
  }
}

class _ProductGrid extends StatelessWidget {
  final List<Map<String, dynamic>> items;
  final bool shrink;
  const _ProductGrid({required this.items, this.shrink = false});

  @override
  Widget build(BuildContext context) {
    return GridView.builder(
      shrinkWrap: shrink,
      physics: shrink ? const NeverScrollableScrollPhysics() : null,
      padding: EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 10.h),
      itemCount: items.length,
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12.h,
        crossAxisSpacing: 12.w,
        childAspectRatio: 0.58,
      ),
      itemBuilder: (_, i) => SearchProductTile(product: items[i]),
    );
  }
}

// ------------------------------------------------------------------- small

class _Header extends StatelessWidget {
  final String title;
  final VoidCallback? onSeeAll;
  const _Header(this.title, {this.onSeeAll});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 10.w, 8.h),
      child: Row(
        children: [
          Expanded(
            child: Text(title, style: TextStyle(color: Colors.white, fontSize: 17.sp, fontWeight: FontWeight.w800)),
          ),
          if (onSeeAll != null)
            TextButton(
              onPressed: onSeeAll,
              child: Text('See all', style: TextStyle(color: kSearchAccent, fontSize: 13.sp, fontWeight: FontWeight.w700)),
            ),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;
  final IconData? icon;
  final String? action;
  final VoidCallback? onAction;
  const _SectionTitle(this.title, {this.icon, this.action, this.onAction});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 8.h),
      child: Row(
        children: [
          if (icon != null) ...[
            Icon(icon, color: kSearchAccent, size: 18.sp),
            SizedBox(width: 6.w),
          ],
          Expanded(
            child: Text(title, style: TextStyle(color: Colors.white, fontSize: 16.sp, fontWeight: FontWeight.w800)),
          ),
          if (action != null)
            GestureDetector(
              onTap: onAction,
              child: Padding(
                padding: EdgeInsets.all(6.r),
                child: Text(action!, style: TextStyle(color: kSearchAccent, fontSize: 13.sp, fontWeight: FontWeight.w700)),
              ),
            ),
        ],
      ),
    );
  }
}

class _RecentRow extends StatelessWidget {
  final String text;
  final VoidCallback onTap;
  final VoidCallback onRemove;
  const _RecentRow({required this.text, required this.onTap, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 4.h),
        child: Row(
          children: [
            Icon(Icons.history_rounded, color: Colors.white38, size: 20.sp),
            SizedBox(width: 12.w),
            Expanded(
              child: Text(
                text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: Colors.white, fontSize: 14.sp),
              ),
            ),
            IconButton(
              onPressed: onRemove,
              tooltip: 'Remove',
              icon: Icon(Icons.close_rounded, color: Colors.white38, size: 18.sp),
            ),
          ],
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  final String text;
  final IconData? icon;
  /// Tilts the icon, e.g. an up arrow at 45° for "go to this search".
  final double iconAngle;
  final VoidCallback onTap;
  const _Chip({required this.text, this.icon, this.iconAngle = 0, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
        decoration: BoxDecoration(
          color: kSearchPill,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(color: Colors.white.withValues(alpha: 0.06)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(text, style: TextStyle(color: Colors.white, fontSize: 13.sp, fontWeight: FontWeight.w600)),
            if (icon != null) ...[
              SizedBox(width: 5.w),
              Transform.rotate(angle: iconAngle, child: Icon(icon, color: Colors.white38, size: 14.sp)),
            ],
          ],
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  final String query;
  final String? what;
  final VoidCallback? onClearFilters;
  const _EmptyState({required this.query, this.what, this.onClearFilters});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 40.w),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.search_off_rounded, color: Colors.white24, size: 48.sp),
            SizedBox(height: 14.h),
            Text(
              query.isEmpty ? 'Nothing here yet' : 'No ${what ?? 'results'} for "$query"',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white, fontSize: 16.sp, fontWeight: FontWeight.w700),
            ),
            SizedBox(height: 6.h),
            Text(
              onClearFilters != null
                  ? 'Try removing some filters.'
                  : 'Check the spelling or try a broader word.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white54, fontSize: 13.sp),
            ),
            if (onClearFilters != null) ...[
              SizedBox(height: 16.h),
              OutlinedButton(
                onPressed: onClearFilters,
                style: OutlinedButton.styleFrom(
                  foregroundColor: kSearchAccent,
                  side: const BorderSide(color: kSearchAccent),
                ),
                child: const Text('Clear filters'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  final String message;
  final Future<void> Function() onRetry;
  const _ErrorState({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 40.w),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.wifi_off_rounded, color: Colors.white24, size: 44.sp),
            SizedBox(height: 12.h),
            Text(message, textAlign: TextAlign.center, style: TextStyle(color: Colors.white70, fontSize: 14.sp)),
            SizedBox(height: 16.h),
            ElevatedButton(
              onPressed: onRetry,
              style: ElevatedButton.styleFrom(
                backgroundColor: kSearchAccent,
                foregroundColor: kSearchInk,
                elevation: 0,
              ),
              child: const Text('Try again'),
            ),
          ],
        ),
      ),
    );
  }
}
