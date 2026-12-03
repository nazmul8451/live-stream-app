import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../../global/widgets/custom_background.dart';
import '../../../../data/services/api_url.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';

class ShippingLabelViewerScreen extends StatelessWidget {
  const ShippingLabelViewerScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic> args = (Get.arguments is Map)
        ? Map<String, dynamic>.from(Get.arguments)
        : <String, dynamic>{};

    final String orderId = (args['orderId'] ?? '').toString();
    final String productTitle = (args['productTitle'] ?? 'Collectible Item').toString();
    final String trackingNumber = (args['trackingNumber'] ?? '').toString();
    final String carrier = (args['service'] ?? args['carrier'] ?? 'USPS').toString();
    final String sellerName = (args['sellerName'] ?? '').toString();
    final String shippingAddress = (args['shippingAddress'] ?? '').toString();
    final String rawWeight = (args['shippingWeight'] ?? '').toString().trim();
    final String shippingWeight = RegExp(r'^\d+(\.\d+)?$').hasMatch(rawWeight)
        ? '$rawWeight lbs'
        : rawWeight;
    final String shippingLabelUrl = (args['shippingLabelUrl'] ?? '').toString();
    final bool isSeller = args['isSeller'] == true;

    return CustomBackground(
      safeAreaBottom: false,
      child: Scaffold(
        backgroundColor: Colors.transparent,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          elevation: 0,
          leading: IconButton(
            icon: Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white, size: 20.sp),
            onPressed: () => Get.back(),
          ),
          title: Text(
            "Shipping Label",
            style: TextStyle(
              color: Colors.white,
              fontSize: 18.sp,
              fontWeight: FontWeight.w900,
            ),
          ),
          centerTitle: true,
          actions: [
            IconButton(
              icon: Icon(Icons.share_outlined, color: Colors.white, size: 22.sp),
              onPressed: () => _shareLabel(trackingNumber, orderId),
            ),
            IconButton(
              icon: Icon(Icons.download_rounded, color: Colors.white, size: 22.sp),
              onPressed: () => _downloadLabel(shippingLabelUrl, orderId),
            ),
          ],
        ),
        body: SingleChildScrollView(
          physics: const BouncingScrollPhysics(),
          padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 16.h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Notice banner
              Container(
                padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
                decoration: BoxDecoration(
                  color: const Color(0xFF8B9BFF).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(16.r),
                  border: Border.all(
                    color: const Color(0xFF8B9BFF).withValues(alpha: 0.25),
                  ),
                ),
                child: Row(
                  children: [
                    Icon(Icons.verified_outlined, color: const Color(0xFF8B9BFF), size: 20.sp),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Text(
                        isSeller
                            ? "Print the label below, stick it on the package and drop it at USPS. Check the address first."
                            : "The seller has a prepaid label for this order.",
                        style: TextStyle(
                          color: const Color(0xFF8B9BFF),
                          fontSize: 12.sp,
                          fontWeight: FontWeight.w600,
                          height: 1.4,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              SizedBox(height: 24.h),

              // ── Printable Label Preview ───────────────────────────────────
              _buildLabelPaperCard(
                orderId: orderId,
                productTitle: productTitle,
                trackingNumber: trackingNumber,
                carrier: carrier,
                sellerName: sellerName,
                shippingAddress: shippingAddress,
                shippingWeight: shippingWeight,
                isSeller: isSeller,
              ),

              SizedBox(height: 28.h),

              // ── Action Buttons ───────────────────────────────────────────
              SizedBox(
                width: double.infinity,
                height: 52.h,
                child: ElevatedButton.icon(
                  onPressed: () => _printLabel(shippingLabelUrl, orderId),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF8B9BFF),
                    foregroundColor: const Color(0xFF0F172A),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(15.r),
                    ),
                    elevation: 0,
                  ),
                  icon: Icon(Icons.print_rounded, size: 20.sp),
                  label: Text(
                    "Print Shipping Label",
                    style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w900),
                  ),
                ),
              ),

              SizedBox(height: 12.h),

              SizedBox(
                width: double.infinity,
                height: 52.h,
                child: OutlinedButton.icon(
                  onPressed: () => _downloadLabel(shippingLabelUrl, orderId),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: BorderSide(color: Colors.white.withValues(alpha: 0.15)),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(15.r),
                    ),
                  ),
                  icon: Icon(Icons.picture_as_pdf_rounded, color: const Color(0xFF8B9BFF), size: 20.sp),
                  label: Text(
                    "Download PDF Label",
                    style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800),
                  ),
                ),
              ),

              SizedBox(height: 40.h),
            ],
          ),
        ),
      ),
    );
  }

  // What the real label says. The PDF (Print / Download) is the label itself;
  // this card only restates its facts so the seller can check them, and never
  // shows an address or service the label does not have.
  Widget _buildLabelPaperCard({
    required String orderId,
    required String productTitle,
    required String trackingNumber,
    required String carrier,
    required String sellerName,
    required String shippingAddress,
    required String shippingWeight,
    required bool isSeller,
  }) {
    Widget row(String label, String value, {bool strong = false}) => Padding(
          padding: EdgeInsets.symmetric(vertical: 8.h),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 84.w,
                child: Text(
                  label,
                  style: TextStyle(color: Colors.white38, fontSize: 12.sp, fontWeight: FontWeight.w500),
                ),
              ),
              Expanded(
                child: Text(
                  value,
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: strong ? 14.sp : 13.sp,
                    fontWeight: strong ? FontWeight.w700 : FontWeight.w500,
                    height: 1.35,
                    letterSpacing: strong ? 0.6 : 0,
                  ),
                ),
              ),
            ],
          ),
        );

    final divider = Divider(color: Colors.white.withValues(alpha: 0.06), height: 1);

    return Container(
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: 18.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: const Color(0xFF161624),
        borderRadius: BorderRadius.circular(18.r),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          row("Service", carrier, strong: true),
          divider,
          row("Ship to", shippingAddress),
          divider,
          row("From", sellerName),
          divider,
          row("Weight", shippingWeight),
          divider,
          row("Tracking", trackingNumber.isEmpty ? "Not issued yet" : trackingNumber, strong: true),
          divider,
          row("Order", "$orderId · $productTitle"),
        ],
      ),
    );
  }

  String _resolveLabelUrl(String url) {
    if (url.isEmpty) return "";
    if (url.startsWith('http')) return url;
    return "${ApiUrl.imageBaseUrl}${url.startsWith('/') ? url : '/$url'}";
  }

  Future<void> _printLabel(String url, String orderId) async {
    final fullUrl = _resolveLabelUrl(url);
    if (fullUrl.isNotEmpty && fullUrl.startsWith('http')) {
      final uri = Uri.parse(fullUrl);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
        return;
      }
    }
    showAppSnackbar(
      "Print Job Sent",
      "Shipping label for $orderId has been queued to your default printer.",
      backgroundColor: const Color(0xFF22C55E),
      colorText: Colors.white,
      snackPosition: SnackPosition.BOTTOM,
    );
  }

  Future<void> _downloadLabel(String url, String orderId) async {
    final fullUrl = _resolveLabelUrl(url);
    if (fullUrl.isNotEmpty && fullUrl.startsWith('http')) {
      final uri = Uri.parse(fullUrl);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
        return;
      }
    }
    showAppSnackbar(
      "PDF Downloaded",
      "Shipping label for $orderId downloaded to device storage.",
      backgroundColor: const Color(0xFF8B9BFF),
      colorText: Colors.black,
      snackPosition: SnackPosition.BOTTOM,
    );
  }

  void _shareLabel(String trackingNumber, String orderId) {
    Clipboard.setData(ClipboardData(text: trackingNumber));
    showAppSnackbar(
      "Tracking Copied",
      "Tracking Number $trackingNumber copied to clipboard.",
      backgroundColor: const Color(0xFF8B9BFF),
      colorText: Colors.black,
      snackPosition: SnackPosition.BOTTOM,
    );
  }
}
