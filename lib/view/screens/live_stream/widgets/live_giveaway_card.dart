import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../../../../global/helper/auth_guard.dart';
import '../controller/agora_live_controller.dart';

const _gold = Color(0xFFFFB800);

String _clock(int seconds) =>
    '${(seconds ~/ 60).toString().padLeft(2, '0')}:${(seconds % 60).toString().padLeft(2, '0')}';

/// The giveaway running in this show: entries, time left, and Join for viewers
/// or Draw / Cancel for the host. Folds down to a small tag.
class LiveGiveawayCard extends StatefulWidget {
  const LiveGiveawayCard({super.key, required this.ctrl});

  final AgoraLiveController ctrl;

  @override
  State<LiveGiveawayCard> createState() => _LiveGiveawayCardState();
}

class _LiveGiveawayCardState extends State<LiveGiveawayCard> {
  /// The giveaway this person folded away. A new one opens again.
  String _foldedId = '';

  AgoraLiveController get ctrl => widget.ctrl;

  void _join() {
    AuthGuard.check(
      title: 'Join the giveaway',
      message: 'Sign in or create an account to enter. It is free.',
      onAuthorized: ctrl.joinGiveaway,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      if (ctrl.giveaway.isEmpty) return const SizedBox.shrink();
      final id = ctrl.giveaway['giveawayId']?.toString() ?? '';
      final title = ctrl.giveaway['title']?.toString() ?? 'Giveaway';
      final entries = ctrl.giveawayEntries.value;
      final seconds = ctrl.giveawaySecondsLeft.value;
      final entered = ctrl.giveawayEntered.value;
      final busy = ctrl.giveawayBusy.value;
      final host = ctrl.isHost.value;
      final time = seconds > 0 ? _clock(seconds) : 'Drawing…';
      final count = '$entries ${entries == 1 ? 'entry' : 'entries'}';

      if (_foldedId == id) {
        return GestureDetector(
          onTap: () => setState(() => _foldedId = ''),
          child: _box(
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 7.h),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(entered ? Icons.check_circle_rounded : Icons.card_giftcard_rounded, color: _gold, size: 16.sp),
                SizedBox(width: 6.w),
                Text('$entries · $time', style: _style(12, Colors.white, FontWeight.w700)),
              ],
            ),
          ),
        );
      }

      return _box(
        width: 250.w,
        padding: EdgeInsets.all(12.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Icon(Icons.card_giftcard_rounded, color: _gold, size: 16.sp),
                SizedBox(width: 6.w),
                Expanded(child: Text('Giveaway', style: _style(12, _gold, FontWeight.w700))),
                Text(time, style: _style(14, seconds <= 10 ? const Color(0xFFFF4D57) : Colors.white, FontWeight.w800)),
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => setState(() => _foldedId = id),
                  child: Padding(
                    padding: EdgeInsets.only(left: 10.w, top: 4.h, bottom: 4.h),
                    child: Icon(Icons.close_fullscreen_rounded, color: Colors.white70, size: 16.sp),
                  ),
                ),
              ],
            ),
            SizedBox(height: 6.h),
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: _style(13, Colors.white, FontWeight.w600)),
            SizedBox(height: 2.h),
            Text(count, style: _style(12, Colors.white70, FontWeight.w500)),
            SizedBox(height: 10.h),
            if (host)
              Row(
                children: [
                  Expanded(child: _button('Cancel', busy || seconds <= 0 ? null : ctrl.cancelGiveaway, filled: false)),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: _button('Draw now', busy || seconds <= 0 || entries == 0 ? null : ctrl.drawGiveawayNow),
                  ),
                ],
              )
            else if (entered)
              Row(
                children: [
                  Icon(Icons.check_circle_rounded, color: const Color(0xFF22C55E), size: 16.sp),
                  SizedBox(width: 6.w),
                  Expanded(child: Text("You're in! Stay to see who wins.", style: _style(12, Colors.white, FontWeight.w600))),
                ],
              )
            else
              SizedBox(
                width: double.infinity,
                child: _button(busy ? 'Joining…' : 'Join giveaway', busy || seconds <= 0 ? null : _join),
              ),
          ],
        ),
      );
    });
  }

  TextStyle _style(double size, Color color, FontWeight weight) =>
      TextStyle(color: color, fontSize: size.sp, fontWeight: weight);

  Widget _box({required Widget child, required EdgeInsets padding, double? width}) => Material(
        color: Colors.transparent,
        child: Container(
          width: width,
          padding: padding,
          decoration: BoxDecoration(
            color: Colors.black.withValues(alpha: 0.72),
            borderRadius: BorderRadius.circular(16.r),
            border: Border.all(color: _gold.withValues(alpha: 0.45)),
          ),
          child: child,
        ),
      );

  Widget _button(String label, VoidCallback? onTap, {bool filled = true}) => SizedBox(
        height: 38.h,
        child: TextButton(
          onPressed: onTap,
          style: TextButton.styleFrom(
            backgroundColor: filled ? _gold : Colors.white12,
            foregroundColor: filled ? Colors.black : Colors.white,
            disabledBackgroundColor: Colors.white12,
            disabledForegroundColor: Colors.white38,
            padding: EdgeInsets.zero,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          child: Text(label, style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700)),
        ),
      );
}

/// How long viewers have to join.
class GiveawayDurationPicker extends StatelessWidget {
  const GiveawayDurationPicker({super.key, required this.seconds});

  final RxInt seconds;

  static const _choices = {60: '1 min', 120: '2 min', 180: '3 min', 300: '5 min'};

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Time to join', style: TextStyle(color: Colors.white70, fontSize: 11.sp, fontWeight: FontWeight.w700)),
        SizedBox(height: 6.h),
        Obx(() => Row(
              children: [
                for (final choice in _choices.entries)
                  Expanded(
                    child: GestureDetector(
                      onTap: () => seconds.value = choice.key,
                      child: Container(
                        margin: EdgeInsets.only(right: choice.key == 300 ? 0 : 8.w),
                        padding: EdgeInsets.symmetric(vertical: 10.h),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: seconds.value == choice.key ? _gold : const Color(0xFF161B2E),
                          borderRadius: BorderRadius.circular(10.r),
                        ),
                        child: Text(
                          choice.value,
                          style: TextStyle(
                            color: seconds.value == choice.key ? Colors.black : Colors.white70,
                            fontSize: 12.sp,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            )),
      ],
    );
  }
}
