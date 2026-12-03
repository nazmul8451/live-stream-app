import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import '../../../../core/app_route.dart';
import '../../../../data/services/api_client.dart';
import '../../../../data/services/api_url.dart';
import '../../../../data/helpers/shared_prefe.dart';
import '../../../../data/helpers/user_cache.dart';
import '../../../../data/services/socket_service.dart';
import '../../main/controller/main_controller.dart';
import 'messages_controller.dart';
import 'package:live_stream_app/global/helper/app_snackbar.dart';
import 'package:live_stream_app/data/helpers/api_list.dart';

class MessageDetailsController extends GetxController {
  final ApiClient _apiClient = Get.find<ApiClient>();

  final chatId = ''.obs;
  final partnerName = 'User'.obs;
  final partnerAvatar = ''.obs;
  final partnerId = ''.obs;
  final isLoading = true.obs;

  final messages = <Map<String, dynamic>>[].obs;

  // Trade info
  final associatedTrades = <dynamic>[].obs;

  // Order info — only populated when this chat is linked to a real order
  final hasOrder = false.obs;
  final orderData = <String, dynamic>{}.obs;

  final chatInputController = TextEditingController();
  final scrollController = ScrollController();

  // Known message IDs — used to deduplicate real-time socket events
  final Set<String> _knownMessageIds = {};
  // Track sent message IDs to suppress socket echo duplicates
  final Set<String> _sentMessageIds = {};
  // Active backend room event name: getMessage::<chatId>
  String? _activeChatEvent;

  // Live "typing…" from the other person, and our own typing signal.
  final partnerTyping = false.obs;
  Timer? _partnerTypingTimer;
  Timer? _myTypingStopTimer;
  DateTime? _lastTypingSentAt;
  bool _iAmTyping = false;

  // "Active now" / "Active 4m ago" for the other person (Messenger-style).
  final partnerOnline = false.obs;
  final partnerLastActive = Rxn<DateTime>();
  final _presenceTick = 0.obs; // bumps every 30s so "4m ago" keeps counting
  Timer? _presenceTimer;
  Worker? _connectionWorker;

  @override
  void onInit() {
    super.onInit();
    final args = Get.arguments as Map<String, dynamic>? ?? {};
    chatId.value = args['chatId'] ?? '';
    
    partnerId.value = (args['participantId'] ?? args['partnerId'] ?? args['userId'] ?? args['sellerId'] ?? args['receiverId'] ?? '').toString();
    partnerAvatar.value = args['avatar'] ?? '';

    final String initialName = (args['name'] ?? args['fullName'] ?? '').toString();
    if (initialName.isNotEmpty && initialName.toLowerCase() != 'user') {
      partnerName.value = initialName.replaceAll('@', '').trim();
    } else {
      partnerName.value = '';
    }

    // Check instant in-memory UserCache
    if (partnerId.value.isNotEmpty) {
      final cached = UserCache.get(partnerId.value);
      if (cached != null) {
        if (cached['name']?.isNotEmpty == true) partnerName.value = cached['name']!;
        if (cached['avatar']?.isNotEmpty == true && partnerAvatar.value.isEmpty) {
          partnerAvatar.value = cached['avatar']!;
        }
      }
    }

    // Populate order info if passed from a purchase flow
    final order = args['order'];
    if (order != null && order is Map) {
      orderData.value = Map<String, dynamic>.from(order);
      hasOrder.value = true;
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (partnerId.value.isNotEmpty) {
        fetchPartnerDetails(partnerId.value);
      }

      if (chatId.value.isNotEmpty) {
        markAsSeen();
        fetchAssociatedTrades();
        fetchMessages(); // initial full load
        _setupSocketListener();
      } else if (partnerId.value.isNotEmpty) {
        _resolveExistingChatRoom(partnerId.value);
      } else {
        _loadMockMessages();
      }
    });
  }

  DateTime? _lastMarkedSeenAt;

  void markAsSeen({bool force = false}) {
    if (chatId.value.isEmpty || chatId.value.startsWith('mock_')) return;
    final now = DateTime.now();
    if (!force &&
        _lastMarkedSeenAt != null &&
        now.difference(_lastMarkedSeenAt!) < const Duration(seconds: 3)) {
      return;
    }
    _lastMarkedSeenAt = now;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      // 1. Mark in MessagesController (local UI state only — backend PATCH sent below)
      if (Get.isRegistered<MessagesController>()) {
        Get.find<MessagesController>().markRoomAsRead(chatId.value, syncBackend: false);
      }

      // 2. Mark in MainController
      if (Get.isRegistered<MainController>()) {
        Get.find<MainController>().markChatAsRead(chatId.value);
      }
    });

    // 3. Emit socket events to backend
    try {
      if (Get.isRegistered<SocketService>()) {
        final socket = Get.find<SocketService>();
        socket.emitEvent('chat-seen', {'chatId': chatId.value});
      }
    } catch (_) {}

    // 4. Send API call to backend to mark read in DB
    try {
      _apiClient.patchData('${ApiUrl.chat}/${chatId.value}/read', {});
    } catch (_) {}
  }

  Future<void> _resolveExistingChatRoom(String targetPartnerId) async {
    try {
      final chatListRes = await _apiClient.getData(ApiUrl.chat);
      if (chatListRes.statusCode == 200) {
        final resBody = jsonDecode(chatListRes.body);
        final List chats = (resBody['data'] is List)
            ? resBody['data']
            : (resBody['chats'] is List ? resBody['chats'] : []);
        for (var c in chats) {
          if (c is Map) {
            final String cId = (c['_id'] ?? c['id'] ?? '').toString();
            final participants = c['participants'] ?? [];
            bool matches = false;
            if (participants is List) {
              for (var p in participants) {
                final pId = (p is Map ? (p['_id'] ?? p['id']) : p).toString();
                if (pId == targetPartnerId) {
                  matches = true;
                  break;
                }
              }
            }
            if (matches && cId.isNotEmpty) {
              chatId.value = cId;
              Get.log("💬 [MessageCtrl] Joined existing chat room: $cId for partner: $targetPartnerId");
              markAsSeen();
              fetchAssociatedTrades();
              fetchMessages();
              _setupSocketListener();
              return;
            }
          }
        }
      }

      final createChatRes = await _apiClient.postData(ApiUrl.chat, {
        'receiverId': targetPartnerId,
        'participants': [targetPartnerId],
      });
      if (createChatRes.statusCode == 200 || createChatRes.statusCode == 201) {
        final resBody = jsonDecode(createChatRes.body);
        final chatData = resBody['data'] ?? resBody;
        if (chatData is Map) {
          final String newChatId = (chatData['_id'] ?? chatData['id'] ?? '').toString();
          if (newChatId.isNotEmpty) {
            chatId.value = newChatId;
            Get.log("💬 [MessageCtrl] Resolved new chat room: $newChatId");
            markAsSeen();
            fetchAssociatedTrades();
            fetchMessages();
            _setupSocketListener();
            return;
          }
        }
      }
    } catch (e) {
      Get.log("⚠️ [MessageCtrl] Resolve existing chat error: $e");
    }

    _loadMockMessages();
  }

  Future<void> fetchPartnerDetails(String userId) async {
    if (userId.isEmpty) return;
    try {
      final cached = UserCache.get(userId);
      if (cached != null && cached['name']?.isNotEmpty == true) {
        partnerName.value = cached['name']!;
        if (cached['avatar']?.isNotEmpty == true) {
          partnerAvatar.value = cached['avatar']!;
        }
        return;
      }

      final uData = await UserCache.fetchUser(_apiClient, userId);
      if (uData['name']?.isNotEmpty == true) {
        partnerName.value = uData['name']!;
        if (uData['avatar']?.isNotEmpty == true) {
          partnerAvatar.value = uData['avatar']!;
        }
      }
    } catch (_) {}
  }

  // ─── SOCKET (Real-time — no HTTP polling) ──────────────────────────────────

  void _setupSocketListener() {
    if (chatId.value.isEmpty || chatId.value.startsWith('mock_')) return;
    try {
      final socketService = Get.find<SocketService>();
      // Clean up any previous room listener before subscribing
      if (_activeChatEvent != null) {
        socketService.off(_activeChatEvent!, _onSocketMessage);
      }
      _activeChatEvent = 'getMessage::${chatId.value}';
      socketService.joinChat(chatId.value);
      socketService.on(_activeChatEvent!, _onSocketMessage);
      socketService.on('messageReceived', _onSocketMessage);
      socketService.on('newMessage', _onSocketMessage);
      socketService.on('new message', _onSocketMessage);
      socketService.off('chat-typing', _onPartnerTyping);
      socketService.off('chat-seen', _onSeenReceipt);
      socketService.off('chat-delivered', _onDeliveredReceipt);
      socketService.on('chat-typing', _onPartnerTyping);
      socketService.on('chat-seen', _onSeenReceipt);
      socketService.on('chat-delivered', _onDeliveredReceipt);
      socketService.off('user-presence', _onPresence);
      socketService.on('user-presence', _onPresence);
      socketService.initSocket();
      // Ask for their status now, and again whenever our socket reconnects.
      _requestPresence();
      _connectionWorker ??= ever<bool>(socketService.isConnected, (connected) {
        if (connected) _requestPresence();
      });
      _presenceTimer ??= Timer.periodic(const Duration(seconds: 30), (_) => _presenceTick.value++);
      Get.log('🔧 [MessageCtrl] Socket listening on $_activeChatEvent');
    } catch (e) {
      Get.log('❌ [MessageCtrl] Socket setup error: $e');
    }
  }

  void _onSocketMessage(dynamic data) {
    Get.log('📩 [Socket] Raw: $data');
    if (data == null) return;
    try {
      Map<String, dynamic> msgMap;
      if (data is String) {
        msgMap = Map<String, dynamic>.from(jsonDecode(data));
      } else if (data is Map) {
        msgMap = Map<String, dynamic>.from(data);
      } else {
        return;
      }

      final String text = (msgMap['text'] ?? msgMap['message'] ?? '').toString();
      final bool hasMedia = (msgMap['image']?.toString().isNotEmpty == true) ||
          (msgMap['file']?.toString().isNotEmpty == true);
      if (text.isEmpty && !hasMedia) return;

      // Only for this chat room
      final dynamic rawChat = msgMap['chatId'];
      final String incomingChat = rawChat is Map
          ? (rawChat['_id'] ?? rawChat['id'] ?? '').toString()
          : (rawChat ?? '').toString();
      if (incomingChat.isNotEmpty && incomingChat != chatId.value) return;

      final senderId = msgMap['senderId'] ?? msgMap['sender'] ?? '';
      final currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
      bool isMe = false;
      if (senderId is String) {
        isMe = senderId == currentUserId;
      } else if (senderId is Map) {
        isMe = senderId['_id'] == currentUserId || senderId['id'] == currentUserId;
      }

      final String msgId = (msgMap['_id'] ?? msgMap['id'] ?? '').toString();

      // If it's my own sent message, update the optimistic bubble instead of adding new
      if (isMe) {
        final idx = messages.indexWhere(
            (m) => m['isMe'] == true && m['message'] == text && m['time'] == 'Now');
        if (idx != -1) {
          messages[idx] = {
            '_id': msgId,
            'isMe': true,
            'message': text,
            'time': _formatTime(msgMap['createdAt']?.toString() ?? ''),
            'isRead': msgMap['isRead'] == true || msgMap['seen'] == true,
            'isDelivered': msgMap['delivered'] == true,
            'raw': msgMap,
          };
          messages.refresh();
          if (msgId.isNotEmpty) _knownMessageIds.add(msgId);
          return;
        }
      }

      // Skip if already known
      if (msgId.isNotEmpty && _knownMessageIds.contains(msgId)) return;
      if (msgId.isNotEmpty) _knownMessageIds.add(msgId);

      // Add at BOTTOM
      messages.add({
        '_id': msgId,
        'isMe': isMe,
        'message': text,
        'time': _formatTime(msgMap['createdAt']?.toString() ?? ''),
        'isRead': msgMap['isRead'] == true || msgMap['seen'] == true,
        'isDelivered': msgMap['delivered'] == true,
        'raw': msgMap,
      });
      if (msgMap['messageType'] == 'trade_proposal' ||
          text.contains('Proposed a new trade') ||
          text.contains('Proposed a new cash offer')) {
        fetchAssociatedTrades();
      }
      if (!isMe) {
        _setPartnerTyping(false);
        markAsSeen(force: true);
      }
      _scrollToBottom();
    } catch (e) {
      Get.log('❌ [Socket] Parse error: $e');
    }
  }

  void _loadMockMessages() {
    isLoading.value = false;
    messages.clear();
  }

  // ─── FETCH (initial full load) ──────────────────────────────────────────────

  Future<void> fetchMessages() async {
    isLoading.value = true;
    try {
      if (chatId.value.startsWith('mock_')) {
        _loadMockMessages();
        return;
      }

      final response = await _apiClient.getData('${ApiUrl.message}/${chatId.value}');
      if (response.statusCode == 200) {
        final List data = extractApiList(jsonDecode(response.body));
        final List<Map<String, dynamic>> parsedList = [];
        _knownMessageIds.clear();

        // Sort data oldest first (ascending chronological order)
        final List sortedData = List.from(data);
        sortedData.sort((a, b) {
          final String timeA = a['createdAt'] ?? '';
          final String timeB = b['createdAt'] ?? '';
          return timeA.compareTo(timeB);
        });

        if (sortedData.isNotEmpty) {
          parsedList.add({'isDate': true, 'message': 'TODAY'});
        }

        final currentUserId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);

        for (var msg in sortedData) {
          final String msgId = msg['_id'] ?? msg['id'] ?? '';
          if (msgId.isNotEmpty) _knownMessageIds.add(msgId);

          final sender = msg['senderId'] ?? msg['sender'];
          final isMe = sender == currentUserId ||
              (sender is Map &&
                  (sender['_id'] == currentUserId || sender['id'] == currentUserId));

          parsedList.add({
            '_id': msgId,
            'isMe': isMe,
            'message': msg['text'] ?? '',
            'time': _formatTime(msg['createdAt'] ?? ''),
            'isRead': msg['isRead'] == true || msg['seen'] == true,
            'isDelivered': msg['delivered'] == true,
            'raw': msg,
          });
        }

        // Oldest first → newest at BOTTOM
        messages.assignAll(parsedList);
        markAsSeen();
      } else {
        messages.clear();
      }
    } catch (e) {
      Get.log('❌ [MessageCtrl] fetchMessages error: $e');
      messages.clear();
    } finally {
      isLoading.value = false;
      _scrollToBottom();
    }
  }

  // ─── SEND ───────────────────────────────────────────────────────────────────

  Future<void> sendMessage(String text) async {
    if (text.trim().isEmpty) return;
    final msgText = text.trim();

    // Optimistic bubble — appears immediately on the RIGHT (isMe: true).
    // 'pending' shows a clock until the server has the message.
    final localKey = 'local_${DateTime.now().microsecondsSinceEpoch}';
    messages.add({
      'localKey': localKey,
      'isMe': true,
      'message': msgText,
      'time': 'Now',
      'isRead': false,
      'pending': true,
    });
    chatInputController.clear();
    _sendTyping(false);
    _scrollToBottom();

    try {
      if (chatId.value.isEmpty || chatId.value.startsWith('mock_')) {
        // Create chat room dynamically via API
        final createChatRes = await _apiClient.postData(ApiUrl.chat, {
          'receiverId': partnerId.value,
          'participants': [partnerId.value],
        });
        if (createChatRes.statusCode == 200 || createChatRes.statusCode == 201) {
          final resBody = jsonDecode(createChatRes.body);
          final chatData = resBody['data'] ?? resBody;
          if (chatData is Map) {
            chatId.value = (chatData['_id'] ?? chatData['id'] ?? '').toString();
            _setupSocketListener();
          }
        }
      }

      if (chatId.value.isNotEmpty && !chatId.value.startsWith('mock_')) {
        final response = await _apiClient.postData(ApiUrl.message, {
          'chatId': chatId.value,
          'text': msgText,
        });

        if (response.statusCode == 200 || response.statusCode == 201) {
          final resBody = jsonDecode(response.body);
          final messageData = resBody['data'];
          if (messageData != null) {
            final msgId = messageData['_id'] ?? messageData['id'] ?? '';
            if (msgId.isNotEmpty) {
              _sentMessageIds.add(msgId);
              _knownMessageIds.add(msgId); // prevent polling from re-adding
            }
            // Sent: one tick (two if they're online and it was delivered).
            final idx = messages.indexWhere((m) => m['localKey'] == localKey);
            if (idx != -1) {
              messages[idx] = {
                '_id': msgId,
                'isMe': true,
                'message': msgText,
                'time': _formatTime(messageData['createdAt']?.toString() ?? ''),
                'isRead': messageData['seen'] == true,
                'isDelivered': messageData['delivered'] == true,
                'raw': messageData,
              };
              messages.refresh();
            }
            // Emit to socket so the OTHER user gets it instantly
            try {
              final socketService = Get.find<SocketService>();
              socketService.emitEvent('new message', messageData);
            } catch (e) {
              Get.log('❌ [MessageCtrl] Socket emit error: $e');
            }
          }
        }
      }
    } catch (e) {
      Get.log('❌ [MessageCtrl] sendMessage error: $e');
    }
  }

  // ─── TYPING & RECEIPTS (live) ───────────────────────────────────────────────

  String _eventChatId(dynamic data) {
    if (data is Map) return (data['chatId'] ?? '').toString();
    return '';
  }

  /// Called on every keystroke in the message box.
  void onInputChanged(String text) {
    if (text.trim().isEmpty) {
      _sendTyping(false);
      return;
    }
    final now = DateTime.now();
    // Re-announce at most every 2s while typing; the other side times out at 5s.
    if (!_iAmTyping || _lastTypingSentAt == null || now.difference(_lastTypingSentAt!) > const Duration(seconds: 2)) {
      _sendTyping(true);
    }
    _myTypingStopTimer?.cancel();
    _myTypingStopTimer = Timer(const Duration(seconds: 3), () => _sendTyping(false));
  }

  void _sendTyping(bool typing) {
    if (chatId.value.isEmpty || chatId.value.startsWith('mock_')) return;
    if (!typing && !_iAmTyping) return;
    _iAmTyping = typing;
    _lastTypingSentAt = typing ? DateTime.now() : null;
    if (!typing) _myTypingStopTimer?.cancel();
    try {
      Get.find<SocketService>().emitEvent('chat-typing', {'chatId': chatId.value, 'typing': typing});
    } catch (_) {}
  }

  void _setPartnerTyping(bool typing) {
    _partnerTypingTimer?.cancel();
    partnerTyping.value = typing;
    if (typing) {
      // If "stopped" never arrives (they lost signal), clear it ourselves.
      _partnerTypingTimer = Timer(const Duration(seconds: 5), () => partnerTyping.value = false);
    }
  }

  void _onPartnerTyping(dynamic data) {
    if (_eventChatId(data) != chatId.value) return;
    final from = (data is Map ? data['userId'] : null)?.toString() ?? '';
    final me = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    if (from.isEmpty || from == me) return;
    _setPartnerTyping(data['typing'] != false);
  }

  /// They opened the chat: every message I sent so far is seen.
  void _onSeenReceipt(dynamic data) {
    if (_eventChatId(data) != chatId.value) return;
    var changed = false;
    for (var i = 0; i < messages.length; i++) {
      final m = messages[i];
      if (m['isMe'] == true && m['pending'] != true && m['isRead'] != true) {
        messages[i] = {...m, 'isRead': true, 'isDelivered': true};
        changed = true;
      }
    }
    if (changed) messages.refresh();
  }

  /// Their phone came online and received my messages.
  void _onDeliveredReceipt(dynamic data) {
    if (_eventChatId(data) != chatId.value) return;
    var changed = false;
    for (var i = 0; i < messages.length; i++) {
      final m = messages[i];
      if (m['isMe'] == true && m['pending'] != true && m['isDelivered'] != true) {
        messages[i] = {...m, 'isDelivered': true};
        changed = true;
      }
    }
    if (changed) messages.refresh();
  }

  // ─── PRESENCE ("Active now" / "Active 4m ago") ──────────────────────────────

  Future<void> _requestPresence() async {
    final pid = partnerId.value;
    if (pid.isEmpty || pid.startsWith('mock_')) return;
    try {
      final socketService = Get.find<SocketService>();
      if (await socketService.ensureConnected()) {
        socketService.emitEvent('presence-get', {'userId': pid});
      }
    } catch (_) {}
  }

  void _onPresence(dynamic data) {
    if (data is! Map) return;
    if ((data['userId'] ?? '').toString() != partnerId.value) return;
    partnerOnline.value = data['isOnline'] == true;
    final raw = data['lastActive']?.toString();
    if (raw != null && raw.isNotEmpty) {
      partnerLastActive.value = DateTime.tryParse(raw)?.toLocal() ?? partnerLastActive.value;
    }
  }

  /// Text under the name. Empty when we don't know or it was over a week ago.
  String get presenceLabel {
    _presenceTick.value; // re-evaluate as time passes
    if (partnerOnline.value) return 'Active now';
    final last = partnerLastActive.value;
    if (last == null) return '';
    final ago = DateTime.now().difference(last);
    if (ago.inMinutes < 1) return 'Active just now';
    if (ago.inMinutes < 60) return 'Active ${ago.inMinutes}m ago';
    if (ago.inHours < 24) return 'Active ${ago.inHours}h ago';
    if (ago.inDays < 7) return 'Active ${ago.inDays}d ago';
    return '';
  }

  // ─── HELPERS ────────────────────────────────────────────────────────────────

  String _formatTime(String timeStr) {
    if (timeStr.isEmpty) return 'Now';
    try {
      final parsed = DateTime.parse(timeStr).toLocal();
      return '${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return 'Now';
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (scrollController.hasClients) {
        scrollController.animateTo(
          0.0,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  // ─── LIFECYCLE ──────────────────────────────────────────────────────────────

  @override
  void onClose() {
    if (chatId.value.isNotEmpty) {
      try {
        final socketService = Get.find<SocketService>();
        socketService.leaveChat(chatId.value);
        if (_activeChatEvent != null) {
          socketService.off(_activeChatEvent!, _onSocketMessage);
        }
        socketService.off('messageReceived', _onSocketMessage);
        socketService.off('newMessage', _onSocketMessage);
        socketService.off('new message', _onSocketMessage);
        socketService.off('chat-typing', _onPartnerTyping);
        socketService.off('chat-seen', _onSeenReceipt);
        socketService.off('chat-delivered', _onDeliveredReceipt);
        socketService.off('user-presence', _onPresence);
      } catch (e) {
        Get.log('❌ [MessageCtrl] onClose cleanup error: $e');
      }
    }
    _sendTyping(false);
    _partnerTypingTimer?.cancel();
    _myTypingStopTimer?.cancel();
    _presenceTimer?.cancel();
    _connectionWorker?.dispose();
    chatInputController.dispose();
    scrollController.dispose();
    super.onClose();
  }

  // ─── TRADE OPERATIONS ────────────────────────────────────────────────────────
  Future<void> fetchAssociatedTrades() async {
    final userId = SharePrefsHelper.getString(SharePrefsHelper.userIdKey);
    final String userParam = userId.isNotEmpty ? "userId=$userId&" : "";

    try {
      final receivedResponse = await _apiClient.getData("${ApiUrl.tradeOffers}?${userParam}type=received");
      final sentResponse = await _apiClient.getData("${ApiUrl.tradeOffers}?${userParam}type=sent");

      List receivedData = [];
      List sentData = [];

      if (receivedResponse.statusCode == 200) {
        receivedData = extractApiList(jsonDecode(receivedResponse.body));
      }
      if (sentResponse.statusCode == 200) {
        sentData = extractApiList(jsonDecode(sentResponse.body));
      }

      associatedTrades.assignAll([...receivedData, ...sentData]);
    } catch (e) {
      Get.log("Error fetching associated trades: $e");
    }
  }

  Future<void> handleAcceptTrade(String tradeId) async {
    isLoading.value = true;
    try {
      final response = await _apiClient.postData("${ApiUrl.acceptTrade}/$tradeId", {});
      if (response.statusCode == 200 || response.statusCode == 201) {
        showAppSnackbar("Success", "Trade offer accepted successfully!", snackPosition: SnackPosition.BOTTOM);
        await fetchAssociatedTrades();
        await fetchMessages();
      } else {
        showAppSnackbar("Error", "Failed to accept trade offer", snackPosition: SnackPosition.BOTTOM);
      }
    } catch (e) {
      showAppSnackbar("Error", "An unexpected error occurred: $e", snackPosition: SnackPosition.BOTTOM);
    } finally {
      isLoading.value = false;
    }
  }

  Future<void> handleDeclineTrade(String tradeId) async {
    isLoading.value = true;
    try {
      final response = await _apiClient.postData("${ApiUrl.declineTrade}/$tradeId", {});
      if (response.statusCode == 200 || response.statusCode == 201) {
        showAppSnackbar("Success", "Trade offer declined.", snackPosition: SnackPosition.BOTTOM);
        await fetchAssociatedTrades();
        await fetchMessages();
      } else {
        showAppSnackbar("Error", "Failed to decline trade offer", snackPosition: SnackPosition.BOTTOM);
      }
    } catch (e) {
      showAppSnackbar("Error", "An unexpected error occurred: $e", snackPosition: SnackPosition.BOTTOM);
    } finally {
      isLoading.value = false;
    }
  }

  /// Paying, labels and tracking all live on the trade's own screen.
  Future<void> completeTradeOffer(String tradeId) async {
    await Get.toNamed(AppRoute.tradeStatus, arguments: {'id': tradeId});
    await fetchAssociatedTrades();
    await fetchMessages();
  }
}
