import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import 'user_avatar.dart';

/// Full-screen view of a profile or cover photo, with pinch to zoom.
///
/// Tapping a photo should show it first; changing it is a separate, explicit
/// choice. Pass [onChange] on the user's own profile to offer "Change photo".
class PhotoViewer extends StatelessWidget {
  const PhotoViewer({
    super.key,
    required this.url,
    this.title = '',
    this.onChange,
    this.changeLabel = 'Change photo',
  });

  final String url;
  final String title;
  final VoidCallback? onChange;
  final String changeLabel;

  /// Opens the viewer. Returns false (and opens nothing) when there is no
  /// photo to show, so the caller can fall back to "add a photo".
  static bool open(String? rawUrl, {String title = '', VoidCallback? onChange, String changeLabel = 'Change photo'}) {
    final url = UserAvatar.sanitizeUrl(rawUrl);
    if (url.isEmpty) return false;
    Get.to(
      () => PhotoViewer(url: url, title: title, onChange: onChange, changeLabel: changeLabel),
      transition: Transition.fadeIn,
      duration: const Duration(milliseconds: 200),
      fullscreenDialog: true,
    );
    return true;
  }

  Widget _image() {
    if (url.startsWith('data:image/')) {
      try {
        final bytes = base64Decode(url.substring(url.indexOf(',') + 1));
        return Image.memory(bytes, fit: BoxFit.contain);
      } catch (_) {
        return _broken();
      }
    }
    return Image.network(
      url,
      fit: BoxFit.contain,
      loadingBuilder: (_, child, progress) => progress == null
          ? child
          : const Center(child: CircularProgressIndicator(color: Colors.white54, strokeWidth: 2)),
      errorBuilder: (_, __, ___) => _broken(),
    );
  }

  Widget _broken() => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.broken_image_outlined, color: Colors.white38, size: 48.sp),
          SizedBox(height: 10.h),
          Text('Could not load this photo.', style: TextStyle(color: Colors.white54, fontSize: 14.sp)),
        ],
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () => Get.back(),
                    icon: Icon(Icons.close_rounded, color: Colors.white, size: 26.sp),
                    tooltip: 'Close',
                  ),
                  Expanded(
                    child: Text(
                      title,
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white, fontSize: 16.sp, fontWeight: FontWeight.w700),
                    ),
                  ),
                  SizedBox(width: 48.w),
                ],
              ),
            ),
            Expanded(
              child: InteractiveViewer(
                minScale: 1,
                maxScale: 4,
                child: Center(child: _image()),
              ),
            ),
            if (onChange != null)
              Padding(
                padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 16.h),
                child: SizedBox(
                  width: double.infinity,
                  height: 50.h,
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Get.back();
                      onChange!();
                    },
                    icon: Icon(Icons.camera_alt_rounded, size: 18.sp),
                    label: Text(changeLabel, style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w700)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF8B9BFF),
                      foregroundColor: const Color(0xFF0F0B1E),
                      elevation: 0,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(25.r)),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
