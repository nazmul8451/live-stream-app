"use client";

import { useEffect, useRef, useState } from "react";
import type { IAgoraRTCClient, IAgoraRTCRemoteUser } from "agora-rtc-sdk-ng";
import { cn } from "@/lib/cn";
import { streams } from "@/lib/resources";

type Status = "connecting" | "waiting" | "playing" | "error";

/** Agora's ultra-low latency: the video keeps up with the bids. */
const ULTRA_LOW_LATENCY = 2;
/** On a weak network, take the light copy of the video instead of freezing. */
const FALL_BACK_TO_LIGHT_VIDEO = 1;

/**
 * The viewer half of a live show.
 *
 * Joins the Agora channel as an audience member with a token from
 * `GET /auctions/token?role=subscriber`, the same request the app makes. The
 * SDK is imported inside the effect because it touches `window` as it loads.
 * Everything it creates is torn down on unmount: a client left joined keeps
 * the feed (and the viewer count) alive after the person has left.
 *
 * Browsers refuse to start audio without a click, so sound starts muted when
 * the browser blocks it and the "Turn on sound" button unlocks it.
 */
export function AgoraPlayer({
  channelName,
  className,
  overlay,
}: {
  channelName: string;
  className?: string;
  /** Drawn over the video: badges, hearts, controls. */
  overlay?: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<IAgoraRTCRemoteUser | undefined>(undefined);
  const [status, setStatus] = useState<Status>("connecting");
  const [message, setMessage] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    if (!channelName) return;

    let client: IAgoraRTCClient | undefined;
    let cancelled = false;

    async function connect() {
      try {
        const { default: AgoraRTC } = await import("agora-rtc-sdk-ng");
        if (cancelled) return;
        AgoraRTC.setLogLevel(3);
        AgoraRTC.onAutoplayFailed = () => setAudioBlocked(true);

        const credentials = await streams.token(channelName, "subscriber");
        const appId = credentials?.appId || process.env.NEXT_PUBLIC_AGORA_APP_ID || "";
        if (!appId) throw new Error("Live video is not configured.");
        if (cancelled) return;

        client = AgoraRTC.createClient({ mode: "live", codec: "vp8" });
        await client.setClientRole("audience", { level: ULTRA_LOW_LATENCY });

        client.on("user-published", async (user: IAgoraRTCRemoteUser, mediaType) => {
          if (!client) return;
          await client.subscribe(user, mediaType);
          hostRef.current = user;
          if (mediaType === "video" && containerRef.current) {
            user.videoTrack?.play(containerRef.current, { fit: "contain" });
            void client.setStreamFallbackOption(user.uid, FALL_BACK_TO_LIGHT_VIDEO).catch(() => {});
            setStatus("playing");
          }
          if (mediaType === "audio") user.audioTrack?.play();
        });

        client.on("user-unpublished", (_user, mediaType) => {
          if (mediaType === "video") setStatus("waiting");
        });
        client.on("user-left", () => setStatus("waiting"));
        client.on("connection-state-change", (state) => setReconnecting(state === "RECONNECTING"));

        // Tokens last two hours; a fresh one keeps a longer show playing.
        const rejoin = async () => {
          try {
            const fresh = await streams.token(channelName, "subscriber");
            if (cancelled || !client) return;
            await client.leave();
            await client.join(appId, fresh?.channelName || channelName, fresh?.token || null, null);
          } catch {
            if (!cancelled) {
              setStatus("error");
              setMessage("The video was interrupted. Reload the page to keep watching.");
            }
          }
        };
        const renew = async () => {
          try {
            const fresh = await streams.token(channelName, "subscriber");
            if (!cancelled && fresh?.token) await client?.renewToken(fresh.token);
          } catch {
            // Tried again when the old token runs out.
          }
        };
        client.on("token-privilege-will-expire", () => void renew());
        client.on("token-privilege-did-expire", () => void rejoin());

        await client.join(
          appId,
          credentials?.channelName || channelName,
          credentials?.token || null,
          null,
        );
        if (cancelled) return;
        setStatus((current) => (current === "playing" ? current : "waiting"));
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        setMessage(
          error instanceof Error ? error.message : "Could not connect to the show.",
        );
      }
    }

    void connect();

    return () => {
      cancelled = true;
      hostRef.current = undefined;
      void (async () => {
        try {
          client?.removeAllListeners();
          await client?.leave();
        } catch {
          // Leaving a client that never finished joining throws; nothing to do.
        }
      })();
    };
  }, [channelName]);

  function toggleSound() {
    const audio = hostRef.current?.audioTrack;
    if (audioBlocked) {
      audio?.play();
      setAudioBlocked(false);
      setMuted(false);
      return;
    }
    const next = !muted;
    audio?.setVolume(next ? 0 : 100);
    setMuted(next);
  }

  const soundOff = muted || audioBlocked;

  return (
    <div className={cn("overflow-hidden bg-black", className ?? "relative")}>
      <div ref={containerRef} className="absolute inset-0" />

      {status !== "playing" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0c0d] px-6 text-center">
          {status === "error" ? (
            <>
              <p className="text-sm font-medium text-ink">Video unavailable</p>
              <p className="max-w-xs text-xs leading-relaxed text-ink-muted">{message}</p>
            </>
          ) : (
            <>
              <span
                role="status"
                aria-label="Connecting"
                className="size-6 animate-spin rounded-full border-2 border-ink-dim border-t-transparent"
              />
              <p className="text-xs text-ink-muted">
                {status === "connecting" ? "Connecting to the show" : "Waiting for the host's camera"}
              </p>
            </>
          )}
        </div>
      ) : null}

      {reconnecting && status !== "error" ? (
        <p role="status" className="absolute inset-x-0 top-16 mx-auto w-fit rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white">
          Reconnecting…
        </p>
      ) : null}

      {overlay}

      {status === "playing" ? (
        <button
          type="button"
          onClick={toggleSound}
          aria-label={soundOff ? "Turn on sound" : "Mute"}
          className={cn(
            "absolute bottom-4 left-4 inline-flex h-9 items-center gap-2 rounded-lg bg-black/60 px-3 text-xs font-medium text-white",
            "transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-accent",
          )}
        >
          <SpeakerIcon off={soundOff} />
          {audioBlocked ? "Turn on sound" : muted ? "Unmute" : "Mute"}
        </button>
      ) : null}
    </div>
  );
}

function SpeakerIcon({ off }: { off: boolean }) {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      {off ? (
        <path d="m22 9-6 6M16 9l6 6" />
      ) : (
        <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
      )}
    </svg>
  );
}
