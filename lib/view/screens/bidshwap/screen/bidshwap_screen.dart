import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'dart:convert';
import '../../../../core/app_route.dart';
import '../../../../global/widgets/custom_background.dart';
import '../../../../global/widgets/custom_shimmer.dart';
import '../../../../global/widgets/user_avatar.dart';
import '../controller/bidshwap_controller.dart';
import '../model/trade_model.dart';
import '../../../../data/services/api_url.dart';

class BidShwapScreen extends GetView<BidShwapController> {
  const BidShwapScreen({super.key});

  @override
  Widget build(BuildContext context) {
    Get.put(BidShwapController());
    return CustomBackground(
      child: SafeArea(
        child: Column(
          children: [
            // Header
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 8.h),
              child: Center(
                child: Text(
                  "Marketplace",
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18.sp,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
            
            Expanded(
              child: RefreshIndicator(
                color: const Color(0xFF8B9BFF),
                backgroundColor: const Color(0xFF1E1B2E),
                onRefresh: () async {
                  await Future.wait([
                    controller.fetchTrades(),
                    controller.fetchCategories(),
                  ]);
                },
                child: SingleChildScrollView(
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  physics: const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics()),
                  child: Column(
                  children: [
                    SizedBox(height: 8.h),
                    
                    // Search Bar
                    _buildSearchBar(context),
                    
                    SizedBox(height: 14.h),
                    
                    // Filters
                    _buildFilters(),
                    
                    SizedBox(height: 16.h),
                    
                    // Trade List
                    Obx(() {
                      if (controller.isLoading.value && controller.trades.isEmpty) {
                        return _buildTradeGrid(
                          List.generate(4, (_) => TradeModel(userName: '', userAvatar: '', userRating: '', tradesCount: '', offeredItemName: '', offeredItemValue: '', offeredItemImage: '', lookingForItemName: '', lookingForItemValue: '')),
                          (_) => _buildGridShimmer(),
                        );
                      }

                      if (controller.trades.isEmpty) {
                        return Padding(
                          padding: EdgeInsets.symmetric(vertical: 60.h),
                          child: Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  Icons.search_off_rounded,
                                  color: Colors.white38,
                                  size: 48.sp,
                                ),
                                SizedBox(height: 16.h),
                                Text(
                                  "No trades found",
                                  style: TextStyle(
                                    color: Colors.white54,
                                    fontSize: 16.sp,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                SizedBox(height: 16.h),
                                ElevatedButton.icon(
                                  onPressed: () => controller.fetchTrades(),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF8B9BFF),
                                    foregroundColor: const Color(0xFF0F0B1E),
                                    padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 10.h),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                                  ),
                                  icon: Icon(Icons.refresh_rounded, size: 18.sp),
                                  label: Text(
                                    "Reload Marketplace",
                                    style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.bold),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }

                      return _buildTradeGrid(controller.trades, _buildTradeCard);
                    }),
                    
                    SizedBox(height: 190.h),
                  ],
                ),
              ),
            ),
          ),
          ],
        ),
      ),
    );
  }

  Widget _buildSearchBar(BuildContext context) {
    return Container(
      // Same size as the Home search bar.
      height: 48.h,
      decoration: BoxDecoration(
        color: const Color(0xFF161622),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: Colors.white.withOpacity(0.08)),
      ),
      padding: EdgeInsets.only(left: 14.w, right: 6.w),
      child: Row(
        children: [
          Icon(Icons.search_rounded, color: Colors.white54, size: 20.sp),
          SizedBox(width: 10.w),
          Expanded(
            child: TextField(
              controller: controller.searchController,
              focusNode: controller.searchFocus,
              onChanged: (value) => controller.searchQuery.value = value,
              style: TextStyle(color: Colors.white, fontSize: 14.sp),
              cursorColor: const Color(0xFF8B9BFF),
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: "Search items or sellers",
                hintStyle: TextStyle(color: Colors.white38, fontSize: 14.sp),
                border: InputBorder.none,
                // Without this the field keeps Material's tall padding and
                // the hint sits below the middle of the bar.
                isDense: true,
              ),
            ),
          ),
          Obx(() {
            final hasFilter = controller.hasActiveFilter;
            return GestureDetector(
              onTap: () => _showFilterBottomSheet(context),
              child: Container(
                padding: EdgeInsets.all(8.r),
                decoration: BoxDecoration(
                  color: hasFilter
                      ? const Color(0xFF8B9BFF).withOpacity(0.15)
                      : Colors.transparent,
                  shape: BoxShape.circle,
                  border: hasFilter
                      ? Border.all(color: const Color(0xFF8B9BFF), width: 1.2)
                      : null,
                ),
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Icon(
                      Icons.tune_rounded,
                      color: hasFilter ? const Color(0xFF8B9BFF) : Colors.white70,
                      size: 20.sp,
                    ),
                    if (hasFilter)
                      Positioned(
                        top: -2.h,
                        right: -2.w,
                        child: Container(
                          width: 8.r,
                          height: 8.r,
                          decoration: const BoxDecoration(
                            color: Color(0xFF8B9BFF),
                            shape: BoxShape.circle,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildFilters() {
    // The page has 16pt side padding; the chip row breaks out of it so chips
    // scroll to the screen edge instead of being cut off at the padding.
    return SizedBox(
      height: 44.h,
      child: OverflowBox(
        maxWidth: 1.sw,
        minWidth: 1.sw,
        child: Obx(
        () => ListView.builder(
          scrollDirection: Axis.horizontal,
          padding: EdgeInsets.symmetric(horizontal: 16.w),
          itemCount: controller.filters.length,
          itemBuilder: (context, index) {
            return Obx(() {
              final isSelected = controller.selectedFilter.value == index;
              return GestureDetector(
                onTap: () => controller.changeFilter(index),
                child: Container(
                  margin: EdgeInsets.only(right: 12.w),
                  padding: EdgeInsets.symmetric(horizontal: 24.w),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: isSelected ? const Color(0xFF8B9BFF) : const Color(0xFF1E1E2C),
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                  child: Text(
                    controller.filters[index],
                    style: TextStyle(
                      color: isSelected ? Colors.black : Colors.white38,
                      fontSize: 12.sp,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              );
            });
          },
        ),
        ),
      ),
    );
  }

  /// Two cards per row, the way people browse a marketplace: photo, title,
  /// price, seller. Offers and buying happen on the listing itself.
  Widget _buildTradeGrid(List<TradeModel> trades, Widget Function(TradeModel) card) {
    final rows = <Widget>[];
    for (var i = 0; i < trades.length; i += 2) {
      rows.add(Padding(
        padding: EdgeInsets.only(bottom: 12.h),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: card(trades[i])),
              SizedBox(width: 12.w),
              Expanded(child: i + 1 < trades.length ? card(trades[i + 1]) : const SizedBox()),
            ],
          ),
        ),
      ));
    }
    return Column(children: rows);
  }

  Widget _buildTradeCard(TradeModel trade) {
    final bool hasBuyNow = trade.hasBuyNow;
    const Color green = Color(0xFF34D399);
    const Color indigo = Color(0xFF8B9BFF);

    // Every card has a price line, so the grid scans evenly: the buy-now
    // price, else the seller's estimate, else an invitation to offer.
    final String price;
    final String priceNote;
    final Color priceColor;
    if (hasBuyNow) {
      price = trade.offeredItemValue;
      priceNote = 'Buy now';
      priceColor = green;
    } else if (trade.estValue > 0) {
      price = trade.offeredItemValue.replaceFirst(RegExp(r'^Est\.\s*'), '');
      priceNote = 'Est. value';
      priceColor = Colors.white;
    } else {
      price = trade.allowTrade ? 'Open to trades' : 'Make an offer';
      priceNote = '';
      priceColor = indigo;
    }

    return GestureDetector(
      onTap: () => Get.toNamed(AppRoute.tradeDetails, arguments: trade.rawProduct),
      behavior: HitTestBehavior.opaque,
      child: Container(
        decoration: BoxDecoration(
          color: const Color(0xFF161624),
          borderRadius: BorderRadius.circular(15.r),
          border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 1,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  _buildTradeItemImageWidget(trade.offeredItemImage, fit: BoxFit.cover),
                  if (trade.condition.isNotEmpty)
                    Positioned(
                      top: 8.h,
                      left: 8.w,
                      child: Container(
                        padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 3.h),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.6),
                          borderRadius: BorderRadius.circular(6.r),
                        ),
                        child: Text(
                          trade.condition,
                          style: TextStyle(color: Colors.white, fontSize: 10.sp, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(10.w, 10.h, 10.w, 12.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      trade.offeredItemName,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 13.5.sp,
                        fontWeight: FontWeight.w600,
                        height: 1.25,
                      ),
                    ),
                    SizedBox(height: 6.h),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Flexible(
                          child: Text(
                            price,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: priceColor,
                              fontSize: priceNote.isEmpty ? 13.sp : 16.sp,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        if (priceNote.isNotEmpty) ...[
                          SizedBox(width: 5.w),
                          Text(priceNote, style: TextStyle(color: Colors.white38, fontSize: 10.5.sp)),
                        ],
                      ],
                    ),
                    const Spacer(),
                    SizedBox(height: 8.h),
                    Row(
                      children: [
                        UserAvatar(
                          imageUrl: trade.userAvatar,
                          radius: 9.r,
                          backgroundColor: const Color(0xFF23223A),
                          iconColor: const Color(0xFF9EA8FF),
                          iconSize: 11.sp,
                        ),
                        SizedBox(width: 6.w),
                        Flexible(
                          child: Text(
                            trade.userName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: Colors.white54, fontSize: 11.5.sp, fontWeight: FontWeight.w500),
                          ),
                        ),
                        if (trade.isVerified) ...[
                          SizedBox(width: 3.w),
                          Icon(Icons.verified_rounded, color: indigo, size: 12.sp),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Widget _buildMyTradeFilters() {
  //   return Container(
  //     height: 56.h,
  //     padding: EdgeInsets.all(4.r),
  //     decoration: BoxDecoration(
  //       color: const Color(0xFF161622),
  //       borderRadius: BorderRadius.circular(28.r),
  //     ),
  //     child: Row(
  //       children: List.generate(controller.myTradeFilters.length, (index) {
  //         return Expanded(
  //           child: Obx(() {
  //             final isSelected = controller.selectedMyTradeFilter.value == index;
  //             return GestureDetector(
  //               onTap: () => controller.changeMyTradeFilter(index),
  //               child: Container(
  //                 alignment: Alignment.center,
  //                 decoration: BoxDecoration(
  //                   color: isSelected ? const Color(0xFF282C36) : Colors.transparent,
  //                   borderRadius: BorderRadius.circular(24.r),
  //                 ),
  //                 child: Text(
  //                   controller.myTradeFilters[index],
  //                   style: TextStyle(
  //                     color: isSelected ? Colors.white : const Color(0xff97A9FF),
  //                     fontSize: 14.sp,
  //                     fontWeight: FontWeight.w800,
  //                   ),
  //                 ),
  //               ),
  //             );
  //           }),
  //         );
  //       }),
  //     ),
  //   );
  // }
  //
  // Widget _buildMyTradeCard(MyTradeModel trade) {
  //   Color statusColor;
  //   Color statusTextColor = Colors.white;
  //   String statusText;
  //   switch (trade.status) {
  //     case MyTradeStatus.shipped:
  //       statusColor = const Color(0xFF2E1E5D);
  //       statusText = "SHIPPED";
  //       break;
  //     case MyTradeStatus.pending:
  //       statusColor = const Color(0xFF282C36);
  //       statusText = "PENDING";
  //       break;
  //     case MyTradeStatus.completed:
  //       statusColor = const Color(0xFF5D1E4E);
  //       statusText = "COMPLETED";
  //       break;
  //   }
  //
  //   return Container(
  //     margin: EdgeInsets.only(bottom: 24.h),
  //     padding: EdgeInsets.all(24.r),
  //     decoration: BoxDecoration(
  //       color: const Color(0xFF161622),
  //       borderRadius: BorderRadius.circular(32.r),
  //     ),
  //     child: Column(
  //       crossAxisAlignment: CrossAxisAlignment.start,
  //       children: [
  //         Row(
  //           mainAxisAlignment: MainAxisAlignment.spaceBetween,
  //           children: [
  //             Text("TRADE ID: ${trade.tradeId}", style: TextStyle(color: const Color(0xFF8B9BFF), fontSize: 11.sp, fontWeight: FontWeight.w900, letterSpacing: 0.5)),
  //             Container(
  //               padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
  //               decoration: BoxDecoration(
  //                 color: statusColor,
  //                 borderRadius: BorderRadius.circular(20.r),
  //               ),
  //               child: Text(statusText, style: TextStyle(color: statusTextColor, fontSize: 10.sp, fontWeight: FontWeight.w900)),
  //             ),
  //           ],
  //         ),
  //         SizedBox(height: 12.h),
  //         Text(trade.title, style: TextStyle(color: Colors.white, fontSize: 20.sp, fontWeight: FontWeight.w900, height: 1.2)),
  //         SizedBox(height: 24.h),
  //
  //         if (trade.status == MyTradeStatus.completed) ...[
  //           Row(
  //             mainAxisAlignment: MainAxisAlignment.spaceBetween,
  //             children: [
  //               Column(
  //                 crossAxisAlignment: CrossAxisAlignment.start,
  //                 children: [
  //                   Text("TRADER", style: TextStyle(color: Colors.white38, fontSize: 10.sp, fontWeight: FontWeight.w800, letterSpacing: 0.5)),
  //                   SizedBox(height: 10.h),
  //                   Row(
  //                     children: [
  //                       CircleAvatar(radius: 14.r, backgroundImage: NetworkImage(trade.traderAvatar ?? "")),
  //                       SizedBox(width: 10.w),
  //                       Text(trade.traderName, style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w900)),
  //                     ],
  //                   ),
  //                 ],
  //               ),
  //               Column(
  //                 crossAxisAlignment: CrossAxisAlignment.end,
  //                 children: [
  //                   Text("DATE", style: TextStyle(color: Colors.white38, fontSize: 10.sp, fontWeight: FontWeight.w800, letterSpacing: 0.5)),
  //                   SizedBox(height: 10.h),
  //                   Text(trade.date ?? "", style: TextStyle(color: Colors.white, fontSize: 14.sp, fontWeight: FontWeight.w900)),
  //                 ],
  //               ),
  //             ],
  //           ),
  //           SizedBox(height: 24.h),
  //           _buildActionButton("View Receipt", const Color(0xFF8B9BFF), Colors.black),
  //           SizedBox(height: 24.h),
  //           Container(
  //             height: 180.h,
  //             width: double.infinity,
  //             decoration: BoxDecoration(
  //               color: Colors.black.withOpacity(0.2),
  //               borderRadius: BorderRadius.circular(28.r),
  //             ),
  //             child: Row(
  //               mainAxisAlignment: MainAxisAlignment.center,
  //               children: [
  //                 _buildTradeItemImage(trade.item1Image),
  //                 Padding(
  //                   padding: EdgeInsets.symmetric(horizontal: 20.w),
  //                   child: Icon(Icons.sync_alt_rounded, color: const Color(0xFF8B9BFF), size: 24.sp),
  //                 ),
  //                 _buildTradeItemImage(trade.item2Image),
  //               ],
  //             ),
  //           ),
  //         ] else ...[
  //           Row(
  //             children: [
  //               Expanded(
  //                 child: Row(
  //                   children: [
  //                     _buildTradeItemImage(trade.item1Image, small: true),
  //                     Padding(
  //                       padding: EdgeInsets.symmetric(horizontal: 8.w), // Reduced padding to prevent overflow
  //                       child: Icon(Icons.sync_alt_rounded, color: Colors.white10, size: 18.sp),
  //                     ),
  //                     _buildTradeItemImage(trade.item2Image, small: true),
  //                   ],
  //                 ),
  //               ),
  //               Column(
  //                 crossAxisAlignment: CrossAxisAlignment.end,
  //                 children: [
  //                   Text("Trader", style: TextStyle(color: Colors.white38, fontSize: 12.sp, fontWeight: FontWeight.w800)),
  //                   Text(trade.traderName, style: TextStyle(color: Colors.white, fontSize: 16.sp, fontWeight: FontWeight.w900)),
  //                 ],
  //               ),
  //             ],
  //           ),
  //           SizedBox(height: 28.h),
  //           Row(
  //             children: [
  //               Expanded(child: _buildActionButton("View Trade", const Color(0xFF1E1E2C), Colors.white)),
  //               SizedBox(width: 16.w),
  //               Container(
  //                 height: 56.h,
  //                 width: 56.h,
  //                 decoration: BoxDecoration(
  //                   color: const Color(0xFF1E1E2C),
  //                   borderRadius: BorderRadius.circular(20.r),
  //                 ),
  //                 child: Icon(Icons.chat_bubble_outline_rounded, color: const Color(0xFF8B9BFF), size: 22.sp),
  //               ),
  //             ],
  //           ),
  //         ],
  //       ],
  //     ),
  //   );
  // }

  Widget _buildTradeItemImageWidget(String imgStr, {BoxFit fit = BoxFit.cover}) {
    final Widget placeholder = Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF1F1C36), Color(0xFF121024)],
        ),
      ),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.inventory_2_outlined,
              color: Colors.white24,
              size: 40.sp,
            ),
            SizedBox(height: 6.h),
            Text(
              "No Photo",
              style: TextStyle(
                color: Colors.white24,
                fontSize: 11.sp,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );

    if (imgStr.isEmpty) {
      return placeholder;
    }

    if (imgStr.startsWith('data:image/') && imgStr.contains('base64,')) {
      try {
        final base64Content = imgStr.split('base64,').last;
        final bytes = base64Decode(base64Content);
        return Image.memory(
          bytes,
          fit: fit,
          errorBuilder: (context, error, stackTrace) => placeholder,
        );
      } catch (_) {
        return placeholder;
      }
    }

    final cleanUrl = imgStr.startsWith('http')
        ? imgStr
        : "${ApiUrl.imageBaseUrl}${imgStr.startsWith('/') ? imgStr : '/$imgStr'}";

    return Image.network(
      cleanUrl,
      fit: fit,
      errorBuilder: (context, error, stackTrace) => placeholder,
    );
  }

  Widget _buildGridShimmer() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AspectRatio(aspectRatio: 1, child: CustomShimmer.rectangular(width: double.infinity, height: double.infinity, shapeBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15.r)))),
        SizedBox(height: 10.h),
        CustomShimmer.rectangular(width: 120.w, height: 12.h, shapeBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4.r))),
        SizedBox(height: 8.h),
        CustomShimmer.rectangular(width: 60.w, height: 14.h, shapeBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4.r))),
        SizedBox(height: 14.h),
      ],
    );
  }

  void _showFilterBottomSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return Container(
          height: MediaQuery.of(context).size.height * 0.82,
          decoration: BoxDecoration(
            color: const Color(0xFF131127),
            borderRadius: BorderRadius.only(
              topLeft: Radius.circular(28.r),
              topRight: Radius.circular(28.r),
            ),
            border: Border.all(color: Colors.white.withOpacity(0.1)),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.8),
                blurRadius: 30.r,
                offset: const Offset(0, -10),
              ),
            ],
          ),
          child: Column(
            children: [
              // Drag handle
              Center(
                child: Container(
                  margin: EdgeInsets.only(top: 12.h, bottom: 8.h),
                  width: 44.w,
                  height: 4.h,
                  decoration: BoxDecoration(
                    color: Colors.white24,
                    borderRadius: BorderRadius.circular(2.r),
                  ),
                ),
              ),

              // Header
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 12.h),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: EdgeInsets.all(8.r),
                          decoration: BoxDecoration(
                            color: const Color(0xFF8B9BFF).withOpacity(0.15),
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                          child: Icon(Icons.tune_rounded, color: const Color(0xFF8B9BFF), size: 20.sp),
                        ),
                        SizedBox(width: 10.w),
                        Text(
                          "Filter Marketplace",
                          style: TextStyle(color: Colors.white, fontSize: 18.sp, fontWeight: FontWeight.bold),
                        ),
                        Obx(() {
                          final count = controller.activeFilterCount;
                          if (count == 0) return const SizedBox.shrink();
                          return Container(
                            margin: EdgeInsets.only(left: 8.w),
                            padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
                            decoration: BoxDecoration(
                              color: const Color(0xFF8B9BFF),
                              borderRadius: BorderRadius.circular(12.r),
                            ),
                            child: Text(
                              "$count",
                              style: TextStyle(color: Colors.black, fontSize: 11.sp, fontWeight: FontWeight.w900),
                            ),
                          );
                        }),
                      ],
                    ),
                    TextButton(
                      onPressed: () {
                        controller.resetFilters();
                        Get.back();
                      },
                      style: TextButton.styleFrom(
                        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
                        foregroundColor: const Color(0xFFFF5C5C),
                      ),
                      child: Text("Reset All", style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
              const Divider(color: Colors.white10, height: 1),

              // Filter Body
              Expanded(
                child: SingleChildScrollView(
                  padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 16.h),
                  physics: const BouncingScrollPhysics(),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // 1. Sort Options
                      _buildSectionTitle("SORT BY", Icons.swap_vert_rounded),
                      SizedBox(height: 10.h),
                      Obx(() => Wrap(
                        spacing: 8.w,
                        runSpacing: 8.h,
                        children: [
                          _buildFilterPill(
                            label: "Newest First",
                            isSelected: controller.selectedSort.value == "newest",
                            onTap: () => controller.selectedSort.value = "newest",
                          ),
                          _buildFilterPill(
                            label: "Price: Low to High",
                            isSelected: controller.selectedSort.value == "price_asc",
                            onTap: () => controller.selectedSort.value = "price_asc",
                          ),
                          _buildFilterPill(
                            label: "Price: High to Low",
                            isSelected: controller.selectedSort.value == "price_desc",
                            onTap: () => controller.selectedSort.value = "price_desc",
                          ),
                          _buildFilterPill(
                            label: "Top Rated Seller",
                            isSelected: controller.selectedSort.value == "rating",
                            onTap: () => controller.selectedSort.value = "rating",
                          ),
                        ],
                      )),

                      SizedBox(height: 24.h),

                      // 2. Listing Type
                      _buildSectionTitle("LISTING TYPE", Icons.shopping_bag_outlined),
                      SizedBox(height: 10.h),
                      Obx(() => Wrap(
                        spacing: 8.w,
                        runSpacing: 8.h,
                        children: [
                          _buildFilterPill(
                            label: "All Items",
                            isSelected: controller.selectedListingType.value == "all",
                            onTap: () => controller.selectedListingType.value = "all",
                          ),
                          _buildFilterPill(
                            label: "Direct Buy Now",
                            isSelected: controller.selectedListingType.value == "buy_now",
                            onTap: () => controller.selectedListingType.value = "buy_now",
                          ),
                          _buildFilterPill(
                            label: "Trade Swaps Only",
                            isSelected: controller.selectedListingType.value == "trade",
                            onTap: () => controller.selectedListingType.value = "trade",
                          ),
                          _buildFilterPill(
                            label: "Accepts Custom Offers",
                            isSelected: controller.selectedListingType.value == "offers",
                            onTap: () => controller.selectedListingType.value = "offers",
                          ),
                        ],
                      )),

                      SizedBox(height: 24.h),

                      // 3. Price / Value Range
                      _buildSectionTitle("PRICE / VALUE RANGE (\$)", Icons.attach_money_rounded),
                      SizedBox(height: 10.h),
                      Row(
                        children: [
                          Expanded(
                            child: _buildPriceInput(
                              textController: controller.minPriceController,
                              hint: "Min Price",
                              onChanged: (val) {
                                controller.minPrice.value = double.tryParse(val.trim()) ?? 0.0;
                              },
                            ),
                          ),
                          Padding(
                            padding: EdgeInsets.symmetric(horizontal: 12.w),
                            child: Text("to", style: TextStyle(color: Colors.white38, fontSize: 14.sp)),
                          ),
                          Expanded(
                            child: _buildPriceInput(
                              textController: controller.maxPriceController,
                              hint: "Max Price",
                              onChanged: (val) {
                                controller.maxPrice.value = double.tryParse(val.trim()) ?? 0.0;
                              },
                            ),
                          ),
                        ],
                      ),

                      SizedBox(height: 24.h),

                      // 4. Item Condition
                      _buildSectionTitle("ITEM CONDITION", Icons.verified_outlined),
                      SizedBox(height: 10.h),
                      Obx(() => Wrap(
                        spacing: 8.w,
                        runSpacing: 8.h,
                        children: [
                          _buildFilterPill(
                            label: "All Conditions",
                            isSelected: controller.selectedCondition.value == "all",
                            onTap: () => controller.selectedCondition.value = "all",
                          ),
                          _buildFilterPill(
                            label: "Mint / Gem Mint",
                            isSelected: controller.selectedCondition.value == "Mint",
                            onTap: () => controller.selectedCondition.value = "Mint",
                          ),
                          _buildFilterPill(
                            label: "Near Mint",
                            isSelected: controller.selectedCondition.value == "Near Mint",
                            onTap: () => controller.selectedCondition.value = "Near Mint",
                          ),
                          _buildFilterPill(
                            label: "Good / Played",
                            isSelected: controller.selectedCondition.value == "Good",
                            onTap: () => controller.selectedCondition.value = "Good",
                          ),
                        ],
                      )),

                      SizedBox(height: 30.h),
                    ],
                  ),
                ),
              ),

              // Bottom Apply Bar
              SafeArea(
                top: false,
                child: Container(
                  padding: EdgeInsets.fromLTRB(20.w, 14.h, 20.w, 16.h),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0F0B1E),
                    border: Border(top: BorderSide(color: Colors.white10, width: 1.w)),
                  ),
                  child: SizedBox(
                    width: double.infinity,
                    height: 52.h,
                    child: ElevatedButton(
                      onPressed: () {
                        controller.applyFilterAndSearch();
                        Get.back();
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF8B9BFF),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15.r)),
                        elevation: 4,
                      ),
                      child: Text(
                        "Apply Filters",
                        style: TextStyle(
                          color: Colors.black,
                          fontSize: 16.sp,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildSectionTitle(String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, color: const Color(0xFF8B9BFF), size: 16.sp),
        SizedBox(width: 6.w),
        Text(
          title,
          style: TextStyle(
            color: Colors.white70,
            fontSize: 12.sp,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.8,
          ),
        ),
      ],
    );
  }

  Widget _buildFilterPill({required String label, required bool isSelected, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF8B9BFF) : const Color(0xFF1E1E2C),
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(
            color: isSelected ? const Color(0xFF8B9BFF) : Colors.white12,
            width: 1.w,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected ? Colors.black : Colors.white70,
            fontSize: 13.sp,
            fontWeight: isSelected ? FontWeight.w800 : FontWeight.w500,
          ),
        ),
      ),
    );
  }

  Widget _buildPriceInput({
    required TextEditingController textController,
    required String hint,
    required ValueChanged<String> onChanged,
  }) {
    return Container(
      height: 48.h,
      decoration: BoxDecoration(
        color: const Color(0xFF1A1830),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: Colors.white12),
      ),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      child: Row(
        children: [
          Text("\$", style: TextStyle(color: const Color(0xFF8B9BFF), fontSize: 15.sp, fontWeight: FontWeight.bold)),
          SizedBox(width: 6.w),
          Expanded(
            child: TextField(
              controller: textController,
              onChanged: onChanged,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: TextStyle(color: Colors.white, fontSize: 14.sp),
              decoration: InputDecoration(
                hintText: hint,
                hintStyle: TextStyle(color: Colors.white24, fontSize: 13.sp),
                border: InputBorder.none,
                isDense: true,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
