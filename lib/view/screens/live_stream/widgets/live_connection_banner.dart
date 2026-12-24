import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../controller/agora_live_controller.dart';

/// Tells the host or a viewer what is wrong with the connection, the most
/// serious problem first. Shows nothing while everything works.
class LiveConnectionBanner extends StatelessWidget {
  const LiveConnectionBanner({super.key, required this.ctrl});

  final AgoraLiveController ctrl;

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final reconnecting = ctrl.isVideoReconnecting.value;
      final offline = ctrl.isRealtimeOffline.value;
      final weak = ctrl.isNetworkWeak.value;
      if (!reconnecting && !offline && !weak) return const SizedBox.shrink();

      final text = reconnecting
          ? 'Reconnecting…'
          : offline
              ? 'Live updates paused. Reconnecting…'
              : ctrl.isHost.value
                  ? 'Weak connection. Viewers may see lower quality.'
                  : 'Weak connection. Showing lower quality.';

      return IgnorePointer(
        child: Center(
          child: Container(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: 0.75),
              borderRadius: BorderRadius.circular(20.r),
              border: Border.all(color: Colors.amber.withValues(alpha: 0.6)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.wifi_off_rounded, color: Colors.amber, size: 14.sp),
                SizedBox(width: 6.w),
                Flexible(
                  child: Text(
                    text,
                    style: TextStyle(color: Colors.white, fontSize: 11.sp, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    });
  }
}
