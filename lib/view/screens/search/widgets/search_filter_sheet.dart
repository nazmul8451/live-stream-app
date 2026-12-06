import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../controller/search_page_controller.dart';
import 'search_cards.dart';

/// Filter and sort sheet for the Products, Shows and Sellers tabs.
/// Changes apply only when "Show results" is tapped.
Future<void> showSearchFilterSheet(SearchPageController c, SearchTab tab) {
  return Get.bottomSheet(
    _FilterSheet(controller: c, tab: tab),
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
  );
}

class _FilterSheet extends StatefulWidget {
  final SearchPageController controller;
  final SearchTab tab;
  const _FilterSheet({required this.controller, required this.tab});

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  late SearchFilters f = widget.controller.filters[widget.tab]!.value.copy();
  late final TextEditingController minCtrl =
      TextEditingController(text: f.minPrice?.toStringAsFixed(0) ?? '');
  late final TextEditingController maxCtrl =
      TextEditingController(text: f.maxPrice?.toStringAsFixed(0) ?? '');

  @override
  void dispose() {
    minCtrl.dispose();
    maxCtrl.dispose();
    super.dispose();
  }

  List<(String, String)> get _sorts => switch (widget.tab) {
        SearchTab.products => [
            ('relevance', 'Best match'),
            ('newest', 'Newest'),
            ('price_asc', 'Price: low to high'),
            ('price_desc', 'Price: high to low'),
          ],
        SearchTab.shows => [
            ('relevance', 'Best match'),
            ('viewers', 'Most viewers'),
            ('soonest', 'Starting soonest'),
          ],
        _ => [
            ('relevance', 'Best match'),
            ('followers', 'Most followers'),
          ],
      };

  void _apply() {
    f.minPrice = double.tryParse(minCtrl.text.trim());
    f.maxPrice = double.tryParse(maxCtrl.text.trim());
    if (f.minPrice != null && f.maxPrice != null && f.minPrice! > f.maxPrice!) {
      final t = f.minPrice;
      f.minPrice = f.maxPrice;
      f.maxPrice = t;
    }
    widget.controller.applyFilters(widget.tab, f);
    Get.back();
  }

  void _clear() {
    setState(() {
      f = SearchFilters(
        categoryId: widget.controller.fixedCategoryId,
        categoryName: widget.controller.fixedCategoryName,
      );
      minCtrl.clear();
      maxCtrl.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
      decoration: BoxDecoration(
        color: kSearchField,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24.r)),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                margin: EdgeInsets.only(top: 10.h),
                width: 40.w,
                height: 4.h,
                decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2.r)),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(20.w, 14.h, 12.w, 4.h),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Filter ${widget.tab.label.toLowerCase()}',
                      style: TextStyle(color: Colors.white, fontSize: 18.sp, fontWeight: FontWeight.w800),
                    ),
                  ),
                  TextButton(
                    onPressed: _clear,
                    child: Text('Clear all', style: TextStyle(color: kSearchAccent, fontSize: 13.sp, fontWeight: FontWeight.w700)),
                  ),
                ],
              ),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: EdgeInsets.fromLTRB(20.w, 4.h, 20.w, 12.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (widget.tab == SearchTab.shows) ...[
                      _label('Time of show'),
                      _chips(
                        [('all', 'All'), ('live', 'Live now'), ('upcoming', 'Upcoming')],
                        f.showStatus,
                        (v) => setState(() => f.showStatus = v),
                      ),
                      SizedBox(height: 18.h),
                    ],
                    _label('Sort by'),
                    _chips(_sorts, f.sort, (v) => setState(() => f.sort = v)),
                    if (widget.tab == SearchTab.products) ...[
                      SizedBox(height: 18.h),
                      _label('Price'),
                      Row(
                        children: [
                          Expanded(child: _priceField(minCtrl, 'Min')),
                          Padding(
                            padding: EdgeInsets.symmetric(horizontal: 10.w),
                            child: Text('to', style: TextStyle(color: Colors.white54, fontSize: 13.sp)),
                          ),
                          Expanded(child: _priceField(maxCtrl, 'Max')),
                        ],
                      ),
                    ],
                    if (!c.isCategoryPage) ...[
                      SizedBox(height: 18.h),
                      _label('Category'),
                      Obx(() => _chips(
                            [
                              ('', 'All'),
                              ...c.allCategories.map((cat) => (
                                    (cat['_id'] ?? '').toString(),
                                    (cat['name'] ?? '').toString(),
                                  )),
                            ],
                            f.categoryId ?? '',
                            (v) => setState(() {
                              f.categoryId = v.isEmpty ? null : v;
                              f.categoryName = v.isEmpty
                                  ? null
                                  : c.allCategories
                                      .firstWhereOrNull((x) => (x['_id'] ?? '').toString() == v)?['name']
                                      ?.toString();
                            }),
                          )),
                    ],
                  ],
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(20.w, 6.h, 20.w, 12.h),
              child: SizedBox(
                width: double.infinity,
                height: 50.h,
                child: ElevatedButton(
                  onPressed: _apply,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kSearchAccent,
                    foregroundColor: kSearchInk,
                    elevation: 0,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15.r)),
                  ),
                  child: Text('Show results', style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800)),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _label(String t) => Padding(
        padding: EdgeInsets.only(bottom: 10.h),
        child: Text(t, style: TextStyle(color: Colors.white70, fontSize: 13.sp, fontWeight: FontWeight.w700)),
      );

  Widget _chips(List<(String, String)> options, String selected, ValueChanged<String> onTap) {
    return Wrap(
      spacing: 8.w,
      runSpacing: 8.h,
      children: options.map((o) {
        final on = o.$1 == selected;
        return GestureDetector(
          onTap: () => onTap(o.$1),
          child: Container(
            padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
            decoration: BoxDecoration(
              color: on ? kSearchAccent : kSearchPill,
              borderRadius: BorderRadius.circular(20.r),
              border: Border.all(color: on ? kSearchAccent : Colors.white.withValues(alpha: 0.06)),
            ),
            child: Text(
              o.$2,
              style: TextStyle(
                color: on ? kSearchInk : Colors.white70,
                fontSize: 13.sp,
                fontWeight: on ? FontWeight.w800 : FontWeight.w600,
              ),
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _priceField(TextEditingController ctrl, String hint) {
    return Container(
      height: 46.h,
      padding: EdgeInsets.symmetric(horizontal: 12.w),
      decoration: BoxDecoration(
        color: kSearchPill,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: Colors.white.withValues(alpha: 0.06)),
      ),
      alignment: Alignment.center,
      child: TextField(
        controller: ctrl,
        keyboardType: TextInputType.number,
        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
        style: TextStyle(color: Colors.white, fontSize: 14.sp),
        cursorColor: kSearchAccent,
        decoration: InputDecoration(
          isDense: true,
          border: InputBorder.none,
          prefixText: '\$ ',
          prefixStyle: TextStyle(color: Colors.white54, fontSize: 14.sp),
          hintText: hint,
          hintStyle: TextStyle(color: Colors.white30, fontSize: 14.sp),
        ),
      ),
    );
  }
}
