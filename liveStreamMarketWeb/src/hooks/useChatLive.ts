"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";

/**
 * The live parts of an open conversation, as the app has them: the other
 * person's "typing…", "Active now" / "Active 4m ago", and the sent →
 * delivered → seen ticks on your own messages.
 *
 * The server side lives in the backend's chat presence module: `chat-typing`
 * is relayed only to the other people in the chat, `chat-seen` and
 * `chat-delivered` go to the sender, and `user-presence` is shared only
 * between people who have a chat together.
 */
export function useChatLive(chatId: string, partnerId: string | undefined, meId: string) {
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [online, setOnline] = useState(false);
  const [lastActive, setLastActive] = useState<number>();
  // Receipts cover every message of mine sent up to that moment.
  const [seenAt, setSeenAt] = useState(0);
  const [deliveredAt, setDeliveredAt] = useState(0);
  const [, setTick] = useState(0);

  // ── Their typing, seen and delivered events ──────────────────────────────
  useEffect(() => {
    const socket = getSocket();
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    const sameChat = (data: unknown) =>
      Boolean(data && typeof data === "object" && String((data as { chatId?: unknown }).chatId) === chatId);

    const onTyping = (data: { chatId?: string; userId?: string; typing?: boolean }) => {
      if (!sameChat(data) || String(data.userId) === meId) return;
      clearTimeout(typingTimer);
      const typing = data.typing !== false;
      setPartnerTyping(typing);
      // They re-announce every couple of seconds; silence means they stopped.
      if (typing) typingTimer = setTimeout(() => setPartnerTyping(false), 5000);
    };
    const onSeen = (data: unknown) => {
      if (!sameChat(data)) return;
      const now = Date.now();
      setSeenAt(now);
      setDeliveredAt(now);
    };
    const onDelivered = (data: unknown) => {
      if (sameChat(data)) setDeliveredAt(Date.now());
    };

    socket.on("chat-typing", onTyping);
    socket.on("chat-seen", onSeen);
    socket.on("chat-delivered", onDelivered);
    return () => {
      clearTimeout(typingTimer);
      socket.off("chat-typing", onTyping);
      socket.off("chat-seen", onSeen);
      socket.off("chat-delivered", onDelivered);
    };
  }, [chatId, meId]);

  // ── Their presence ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!partnerId) return;
    const socket = getSocket();
    const ask = () => socket.emit("presence-get", { userId: partnerId });
    const onPresence = (data: { userId?: string; isOnline?: boolean; lastActive?: string }) => {
      if (String(data?.userId) !== partnerId) return;
      setOnline(data.isOnline === true);
      const at = data.lastActive ? Date.parse(data.lastActive) : NaN;
      if (!Number.isNaN(at)) setLastActive(at);
    };
    socket.on("user-presence", onPresence);
    // Ask now, and again after a reconnect, when anything may have changed.
    socket.on("connect", ask);
    ask();
    // Keeps "4m ago" counting up while the chat stays open.
    const timer = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => {
      socket.off("user-presence", onPresence);
      socket.off("connect", ask);
      clearInterval(timer);
    };
  }, [partnerId]);

  // ── Telling them we saw it ───────────────────────────────────────────────
  const markSeen = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    getSocket().emit("chat-seen", { chatId });
  }, [chatId]);

  useEffect(() => {
    markSeen();
    document.addEventListener("visibilitychange", markSeen);
    return () => document.removeEventListener("visibilitychange", markSeen);
  }, [markSeen]);

  // ── Our own typing signal ────────────────────────────────────────────────
  const typingRef = useRef({ on: false, lastSent: 0, stop: undefined as ReturnType<typeof setTimeout> | undefined });

  const sendTyping = useCallback(
    (typing: boolean) => {
      const state = typingRef.current;
      if (!typing && !state.on) return;
      state.on = typing;
      state.lastSent = typing ? Date.now() : 0;
      if (!typing) clearTimeout(state.stop);
      getSocket().emit("chat-typing", { chatId, typing });
    },
    [chatId],
  );

  /** Call on every keystroke; announces at most every 2s and stops after 3s idle. */
  const onTyped = useCallback(
    (text: string) => {
      const state = typingRef.current;
      if (!text.trim()) return sendTyping(false);
      if (!state.on || Date.now() - state.lastSent > 2000) sendTyping(true);
      clearTimeout(state.stop);
      state.stop = setTimeout(() => sendTyping(false), 3000);
    },
    [sendTyping],
  );

  const stopTyping = useCallback(() => sendTyping(false), [sendTyping]);

  // Leaving the chat should not leave them looking at "typing…".
  useEffect(() => () => sendTyping(false), [sendTyping]);

  return {
    partnerTyping,
    presence: presenceLabel(online, lastActive),
    seenAt,
    deliveredAt,
    markSeen,
    onTyped,
    stopTyping,
  };
}

/** "Active now", "Active 4m ago"…; empty when unknown or over a week ago. */
function presenceLabel(online: boolean, lastActive: number | undefined): string {
  if (online) return "Active now";
  if (!lastActive) return "";
  const minutes = Math.floor((Date.now() - lastActive) / 60_000);
  if (minutes < 1) return "Active just now";
  if (minutes < 60) return `Active ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Active ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `Active ${days}d ago` : "";
}
