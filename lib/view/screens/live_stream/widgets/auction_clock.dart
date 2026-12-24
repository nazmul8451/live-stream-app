import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../controller/agora_live_controller.dart';

/// Time left on the running lot, shown on the item card to host and viewers.
/// Red for the last 10 seconds. Hidden when no countdown is running.
class AuctionClock extends StatelessWidget {
  const AuctionClock({super.key, required this.ctrl});

  final AgoraLiveController ctrl;

  static const _low = Color(0xFFFF4D57);
  static const _sudden = Color(0xFFB07CFF);

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      if (!ctrl.auctionActive.value || !ctrl.hasAuctionClock.value) {
        return const SizedBox.shrink();
      }
      final seconds = ctrl.bidTimer.value;
      final isSudden = ctrl.isSuddenDeath.value;
      final color = seconds <= 10 ? _low : (isSudden ? _sudden : Colors.white);
      final minutes = (seconds ~/ 60).toString().padLeft(2, '0');
      final rest = (seconds % 60).toString().padLeft(2, '0');

      return Container(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: color.withValues(alpha: 0.6)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              isSudden ? 'Sudden death' : 'Time left',
              style: TextStyle(color: Colors.white70, fontSize: 9.sp, fontWeight: FontWeight.w600),
            ),
            Text(
              '$minutes:$rest',
              style: TextStyle(
                color: color,
                fontSize: 18.sp,
                fontWeight: FontWeight.w800,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
      );
    });
  }
}
