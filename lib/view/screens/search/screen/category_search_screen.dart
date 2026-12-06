import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../core/app_route.dart';
import '../../../../global/widgets/custom_background.dart';
import '../controller/search_page_controller.dart';
import 'search_screen.dart';

/// A category's own page: its listings, its live and upcoming shows, and
/// the sellers who list in it. Opened from search or a category chip.
class CategorySearchScreen extends StatefulWidget {
  const CategorySearchScreen({super.key});

  @override
  State<CategorySearchScreen> createState() => _CategorySearchScreenState();
}

class _CategorySearchScreenState extends State<CategorySearchScreen> {
  static int _n = 0;
  late final Map args = Get.arguments is Map ? Get.arguments as Map : const {};
  late final String id = (args['id'] ?? '').toString();
  late final String name = (args['name'] ?? '').toString();
  late final String tag = 'search-cat-${_n++}';
  late final SearchPageController c = Get.put(
    SearchPageController(fixedCategoryId: id, fixedCategoryName: name),
    tag: tag,
  );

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
            Padding(
              padding: EdgeInsets.fromLTRB(8.w, 8.h, 8.w, 6.h),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () => Get.back(),
                    tooltip: 'Back',
                    icon: Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white, size: 20.sp),
                  ),
                  Expanded(
                    child: Text(
                      name.isEmpty ? 'Category' : name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white, fontSize: 20.sp, fontWeight: FontWeight.w800),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Get.toNamed(AppRoute.search),
                    tooltip: 'Search',
                    icon: Icon(Icons.search_rounded, color: Colors.white, size: 22.sp),
                  ),
                ],
              ),
            ),
            if (id.isEmpty)
              Expanded(
                child: Center(
                  child: Text('Category not found', style: TextStyle(color: Colors.white54, fontSize: 14.sp)),
                ),
              )
            else
              Expanded(
                child: SearchResultsView(
                  c: c,
                  tabs: const [SearchTab.products, SearchTab.shows, SearchTab.sellers],
                ),
              ),
            SizedBox(height: MediaQuery.of(context).padding.bottom),
          ],
        ),
      ),
    );
  }
}
