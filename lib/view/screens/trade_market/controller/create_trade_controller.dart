import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';
import '../../../../data/helpers/image_helper.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/services/s3_upload_service.dart';
import '../../../../data/services/shipping_service.dart';
import '../../profile/controller/profile_controller.dart';
import 'package:live_stream_app/core/areis_categories.dart';
import 'package:live_stream_app/core/app_route.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';

class CreateTradeController extends GetxController {
  final ApiClient _apiClient = Get.find<ApiClient>();
  final ImagePicker _picker = ImagePicker();

  // Mode Selection: 0 = Trade Listing, 1 = Direct Sale / Inventory
  final RxInt listingMode = 0.obs;
  bool get isTradeMode => listingMode.value == 0;

  // Your Item Fields
  final itemNameController = TextEditingController();
  final descriptionController = TextEditingController();
  final estValueController = TextEditingController();
  final buyNowPriceController = TextEditingController(); // Optional instant buy price
  final RxBool enableBuyNow = false.obs; // Toggle for buy now price

  // Shipping Weight Fields (Feature 1)
  final shippingWeightController = TextEditingController();
  final RxString shippingWeightUnit = "lbs".obs;
  final weightUnits = ["lbs", "oz", "kg"];

  // Package the item ships in. Carriers need its size to quote a real rate.
  final RxString packageType = kDefaultPackage.obs;
  bool get isCustomPackage => packageType.value == kCustomPackage;
  final packageLengthController = TextEditingController();
  final packageWidthController = TextEditingController();
  final packageHeightController = TextEditingController();

  void setPackageType(String id) => packageType.value = id;

  /// Custom dimensions in inches, or null when any is missing or invalid.
  Map<String, double>? get _customDimensions {
    final l = double.tryParse(packageLengthController.text.trim());
    final w = double.tryParse(packageWidthController.text.trim());
    final h = double.tryParse(packageHeightController.text.trim());
    if (l == null || w == null || h == null || l <= 0 || w <= 0 || h <= 0) return null;
    return {"lengthIn": l, "widthIn": w, "heightIn": h};
  }

  // Custom Offer Settings (Feature 2)
  final RxBool allowOffers = true.obs; // Toggle for accepting custom offers
  final minOfferAmountController = TextEditingController(); // Minimum acceptable offer amount

  static List<String> get default16Categories => areisCategoryNames;

  var selectedCategory = areisCategories.first.name.obs;
  var selectedCondition = "Mint".obs;

  final RxList<String> categories = List<String>.from(areisCategoryNames).obs;
  final RxMap<String, String> categoryNameToId = <String, String>{}.obs;
  final conditions = ["Mint", "Near Mint", "Excellent", "Good", "Fair"];

  // Image handling
  final RxList<File> selectedImages = <File>[].obs;
  final RxInt selectedImageIndex = 0.obs; // Currently viewed image index
  final RxBool isLoading = false.obs;

  // What You Want Fields
  final desiredItemController = TextEditingController();
  final minValueController = TextEditingController();
  final maxValueController = TextEditingController();

  var targetCategory = "Any Category".obs;
  final RxList<String> targetCategories = <String>[
    "Any Category",
    ...areisCategoryNames,
  ].obs;

  Future<void> pickImages() async {
    try {
      final List<XFile> images = await _picker.pickMultiImage(
        maxWidth: 1920,
        maxHeight: 1920,
        imageQuality: 85,
        requestFullMetadata: false,
      );
      if (images.isNotEmpty) {
        for (final img in images) {
          final fixed = await ImageHelper.fixOrientation(File(img.path));
          selectedImages.add(fixed);
        }
        selectedImageIndex.value = selectedImages.length - 1; // set preview to last selected
      }
    } catch (e) {
      showAppSnackbar("Error", "Failed to pick images");
    }
  }

  void removeImage(int index) {
    if (index >= 0 && index < selectedImages.length) {
      selectedImages.removeAt(index);
      if (selectedImageIndex.value >= selectedImages.length) {
        selectedImageIndex.value = selectedImages.isEmpty ? 0 : selectedImages.length - 1;
      }
    }
  }

  @override
  void onInit() {
    super.onInit();
    // Opened from the Sell chooser: 0 = Trading, 1 = Add to Inventory
    final args = Get.arguments;
    if (args is Map && args['mode'] is int) {
      listingMode.value = args['mode'] as int;
    }
    fetchCategories();
    loadShipFrom();
  }

  // ── Ship-from address ──────────────────────────────────────────────────────
  // Saved once on the account and used for every listing, so buyers and
  // traders see the real shipping cost before they commit.
  final Rx<ShipFromAddress?> shipFrom = Rx<ShipFromAddress?>(null);
  final RxBool shipFromLoading = true.obs;

  Future<void> loadShipFrom() async {
    shipFromLoading.value = true;
    final result = await ShippingService.getShipFrom();
    if (result.ok) shipFrom.value = result.data;
    shipFromLoading.value = false;
  }

  /// Opens the address form; when the seller saves, the form closes and the
  /// new address shows here straight away.
  Future<void> editShipFrom() async {
    await Get.toNamed(AppRoute.shipFromAddress, arguments: {'returnOnSave': true});
    await loadShipFrom();
  }

  void setCategory(String val) => selectedCategory.value = val;
  void setCondition(String val) => selectedCondition.value = val;
  
  Future<void> fetchCategories() async {
    try {
      Get.log("🔄 [fetchCategories] Fetching category from: ${ApiUrl.categoryList}");
      var response = await _apiClient.getData(ApiUrl.categoryList);

      if (response.statusCode == 200 || response.statusCode == 201) {
        var decoded = jsonDecode(response.body);
        List<dynamic> dataList = [];
        
        if (decoded is List) {
          dataList = decoded;
        } else if (decoded is Map) {
          if (decoded['data'] is List) {
            dataList = decoded['data'];
          } else if (decoded['categories'] is List) {
            dataList = decoded['categories'];
          } else if (decoded['data'] is Map && decoded['data']['data'] is List) {
            dataList = decoded['data']['data'];
          }
        }

        // If categories are empty, try the other endpoint just in case
        if (dataList.isEmpty && response.request?.url.path.endsWith("/categories") == true) {
          Get.log("🔄 [fetchCategories] /categories was empty, trying fallback: ${ApiUrl.category}");
          response = await _apiClient.getData(ApiUrl.categoryList);
          decoded = jsonDecode(response.body);
          if (decoded is List) {
            dataList = decoded;
          } else if (decoded is Map) {
            if (decoded['data'] is List) {
              dataList = decoded['data'];
            } else if (decoded['categories'] is List) {
              dataList = decoded['categories'];
            }
          }
        }

        categoryNameToId.clear();
        final Map<String, String> backendByLower = {};
        for (var item in dataList) {
          if (item is Map) {
            final String name =
                (item['name']?.toString() ?? item['title']?.toString() ?? "")
                    .trim();
            final String id =
                (item['_id']?.toString() ?? item['id']?.toString() ?? "")
                    .trim();
            if (name.isNotEmpty && id.isNotEmpty) {
              backendByLower[name.toLowerCase()] = id;
              // Also index base name before parentheses if present
              final baseName = name.split('(').first.trim().toLowerCase();
              backendByLower.putIfAbsent(baseName, () => id);
            }
          }
        }

        // Always keep the exact 16 official AREIS categories (ending with "Other")
        // in client-specified order, mapped to their backend MongoDB ObjectIds.
        for (final officialName in areisCategoryNames) {
          final lower = officialName.toLowerCase();
          String? matchedId = backendByLower[lower];
          if (matchedId == null && lower == 'other') {
            matchedId = backendByLower['other / not listed'];
          }
          if (matchedId != null && matchedId.isNotEmpty) {
            categoryNameToId[officialName] = matchedId;
          }
        }

        Get.log(
          "🔄 [fetchCategories] Mapped ${categoryNameToId.length}/${areisCategoryNames.length} official AREIS categories",
        );

        categories.assignAll(areisCategoryNames);
        targetCategories.assignAll(["Any Category", ...areisCategoryNames]);
        if (!categories.contains(selectedCategory.value)) {
          selectedCategory.value = categories.first;
        }
      }
    } catch (e) {
      Get.log("Error fetching categories: $e");
    }
  }

  void setTargetCategory(String val) => targetCategory.value = val;

  Future<String?> _uploadImageToS3(File file) async {
    return await S3UploadService.uploadToS3(
      imageFile: file,
      folder: 'products',
    );
  }

  Future<void> addToInventory() async {
    await _submitProduct(isTradeMarket: false);
  }

  Future<void> postTrade() async {
    await _submitProduct(isTradeMarket: true);
  }

  Future<void> _submitProduct({required bool isTradeMarket}) async {
    final title = itemNameController.text.trim();
    final description = descriptionController.text.trim();
    final estValue = estValueController.text.trim();

    if (title.isEmpty || description.isEmpty || estValue.isEmpty) {
      showAppSnackbar(
        "Error",
        "Please fill all required fields",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
      return;
    }

    final double weightValue =
        double.tryParse(shippingWeightController.text.trim()) ?? 0.0;
    if (weightValue <= 0) {
      showAppSnackbar(
        "Shipping Weight Required",
        "Enter the packed weight so shipping can be calculated.",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
      return;
    }

    if (shipFrom.value == null) {
      showAppSnackbar(
        "Ship-From Address Required",
        "Add the address you ship from so buyers and traders see the real shipping cost.",
        backgroundColor: Colors.red.withValues(alpha: 0.8),
        colorText: Colors.white,
      );
      await editShipFrom();
      if (shipFrom.value == null) return;
    }

    if (isCustomPackage && _customDimensions == null) {
      showAppSnackbar(
        "Package Size Required",
        "Enter the length, width and height of your package in inches.",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
      return;
    }

    if (selectedImages.isEmpty) {
      showAppSnackbar(
        "Error",
        "Please select at least one image",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
      return;
    }

    isLoading.value = true;

    try {
      final String userId = SharePrefsHelper.getString(
        SharePrefsHelper.userIdKey,
      );

      final List<String> imageUrls = [];

      // S3 upload with local base64 fallback
      for (var file in selectedImages) {
        final s3Url = await _uploadImageToS3(file);
        if (s3Url != null && s3Url.isNotEmpty) {
          imageUrls.add(s3Url);
        } else {
          // Fallback to Base64 String
          final bytes = await file.readAsBytes();
          final base64Str = base64Encode(bytes);
          final mimeType = file.path.split('.').last.toLowerCase();
          imageUrls.add("data:image/$mimeType;base64,$base64Str");
        }
      }

      final String buyNowRaw = buyNowPriceController.text.trim();
      final double? buyNowParsed = enableBuyNow.value && buyNowRaw.isNotEmpty
          ? double.tryParse(buyNowRaw)
          : null;

      // The backend stores pounds; the unit picker is only for typing.
      final double shippingWeightLbs = double.parse(
        weightToPounds(weightValue, shippingWeightUnit.value).toStringAsFixed(3),
      );

      final String minOfferRaw = minOfferAmountController.text.trim();
      final double? minOfferParsed = allowOffers.value && minOfferRaw.isNotEmpty
          ? double.tryParse(minOfferRaw)
          : null;

      if (categoryNameToId.isEmpty) {
        await fetchCategories();
      }
      final selectedCategoryId =
          categoryNameToId[selectedCategory.value] ?? selectedCategory.value;

      final Map<String, dynamic> requestBody = {
        "title": title,
        "description": description,
        "category": selectedCategoryId, // ✅ Passes valid category reference
        "condition": selectedCondition.value,
        "estValue": double.tryParse(estValue) ?? 0.0,
        if (buyNowParsed != null) "buyNowPrice": buyNowParsed,
        "allowOffers": allowOffers.value,
        if (minOfferParsed != null) "minOfferAmount": minOfferParsed,
        "shippingWeight": shippingWeightLbs,
        "packageType": packageType.value,
        if (isCustomPackage) "packageDimensions": _customDimensions,
        "allowTrade": isTradeMarket, // true: published to Trade Market, false: personal inventory
        "sellerId": userId,
        "images": imageUrls,
        "lookingFor": isTradeMarket ? desiredItemController.text.trim() : "",
        "targetCategory": isTradeMarket ? targetCategory.value : "Any Category",
        "minValue": isTradeMarket ? (double.tryParse(minValueController.text.trim()) ?? 0.0) : 0.0,
        "maxValue": isTradeMarket ? (double.tryParse(maxValueController.text.trim()) ?? 0.0) : 0.0,
      };

      final response = await _apiClient.postData(
        ApiUrl.products,
        requestBody,
      );

      if (response.statusCode == 200 || response.statusCode == 201) {
        // Refresh the profile controller if active in memory to display the new item instantly
        try {
          if (Get.isRegistered<ProfileController>()) {
            Get.find<ProfileController>().fetchProfileData();
          }
        } catch (_) {}

        Get.back();
        showAppSnackbar(
          isTradeMarket ? "Trade Posted! 🚀" : "Saved to Inventory! 📦",
          isTradeMarket
              ? "Your item is now live on the Trade Market."
              : "Item saved to your inventory. You can run it during live streams!",
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: const Color(0xFF22C55E),
          colorText: Colors.white,
          duration: const Duration(seconds: 4),
        );
      } else {
        String errorMessage = isTradeMarket ? "Failed to post trade" : "Failed to save to inventory";
        try {
          final data = jsonDecode(response.body);
          errorMessage = data['message'] ?? errorMessage;
        } catch (_) {}
        showAppSnackbar(
          "Error",
          errorMessage,
          backgroundColor: Colors.red.withOpacity(0.8),
          colorText: Colors.white,
        );
      }
    } catch (e) {
      showAppSnackbar(
        "Error",
        "An unexpected error occurred: $e",
        backgroundColor: Colors.red.withOpacity(0.8),
        colorText: Colors.white,
      );
    } finally {
      isLoading.value = false;
    }
  }

  @override
  void onClose() {
    itemNameController.dispose();
    descriptionController.dispose();
    estValueController.dispose();
    buyNowPriceController.dispose();
    shippingWeightController.dispose();
    packageLengthController.dispose();
    packageWidthController.dispose();
    packageHeightController.dispose();
    minOfferAmountController.dispose();
    desiredItemController.dispose();
    minValueController.dispose();
    maxValueController.dispose();
    super.onClose();
  }
}

