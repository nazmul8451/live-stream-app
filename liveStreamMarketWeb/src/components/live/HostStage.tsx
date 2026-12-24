"use client";

import { useEffect, useRef, useState } from "react";
import type {
  IAgoraRTCClient,
  ICameraVideoTrack,
  IMicrophoneAudioTrack,
} from "agora-rtc-sdk-ng";
import { cn } from "@/lib/cn";
import { streams } from "@/lib/resources";

type Status = "starting" | "live" | "error";

/**
 * The host half of a live show: this browser's camera and microphone,
 * published to the show's Agora channel.
 *
 * Joins as a broadcaster with a `role=publisher` token, the same request the
 * app's host makes. Everything is closed on unmount — a track left open keeps
 * the camera light on after the host has left the page.
 */
export function HostStage({ channelName, className }: { channelName: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<IAgoraRTCClient | undefined>(undefined);
  const micRef = useRef<IMicrophoneAudioTrack | undefined>(undefined);
  const camRef = useRef<ICameraVideoTrack | undefined>(undefined);

  const [status, setStatus] = useState<Status>("starting");
  const [message, setMessage] = useState<string>();
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  /** No usable camera: the show goes out as audio, with this note on screen. */
  const [audioOnly, setAudioOnly] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    if (!channelName) return;
    let cancelled = false;

    async function start() {
      try {
        const { default: AgoraRTC } = await import("agora-rtc-sdk-ng");
        if (cancelled) return;
        AgoraRTC.setLogLevel(3);

        const credentials = await streams.token(channelName, "publisher");
        const appId = credentials?.appId || process.env.NEXT_PUBLIC_AGORA_APP_ID || "";
        if (!appId) throw new Error("Live video is not configured on this server.");
        if (cancelled) return;

        // Camera and microphone together; if there is no usable camera, fall
        // back to the microphone alone rather than not going on air at all.
        let mic: IMicrophoneAudioTrack;
        let cam: ICameraVideoTrack | undefined;
        try {
          [mic, cam] = await AgoraRTC.createMicrophoneAndCameraTracks(
            { AEC: true, ANS: true },
            { encoderConfig: "720p_2", optimizationMode: "motion" },
          );
        } catch {
          mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true });
          if (!cancelled) setAudioOnly(true);
        }
        if (cancelled) {
          mic.close();
          cam?.close();
          return;
        }
        micRef.current = mic;
        camRef.current = cam;
        if (cam && containerRef.current) cam.play(containerRef.current, { fit: "cover", mirror: true });

        const client = AgoraRTC.createClient({ mode: "live", codec: "vp8" });
        clientRef.current = client;
        await client.setClientRole("host");
        client.on("connection-state-change", (state) => {
          if (!cancelled) setReconnecting(state === "RECONNECTING");
        });
        const published = cam ? [mic, cam] : [mic];

        // Tokens last two hours; a fresh one keeps a longer show on air.
        const rejoin = async () => {
          try {
            const fresh = await streams.token(channelName, "publisher");
            if (cancelled) return;
            await client.leave();
            await client.join(appId, fresh?.channelName || channelName, fresh?.token || null, null);
            await client.publish(published);
          } catch {
            if (!cancelled) {
              setStatus("error");
              setMessage("The video was interrupted. Reload the page to go back on air.");
            }
          }
        };
        const renew = async () => {
          try {
            const fresh = await streams.token(channelName, "publisher");
            if (!cancelled && fresh?.token) await client.renewToken(fresh.token);
          } catch {
            // Tried again when the old token runs out.
          }
        };
        client.on("token-privilege-will-expire", () => void renew());
        client.on("token-privilege-did-expire", () => void rejoin());
        // A second, light copy of the video for viewers on weak networks.
        if (cam) {
          client.setLowStreamParameter({ width: 640, height: 360, framerate: 15, bitrate: 400 });
          await client.enableDualStream().catch(() => {});
        }
        await client.join(appId, credentials?.channelName || channelName, credentials?.token || null, null);
        if (cancelled) return;
        await client.publish(published);
        if (cancelled) return;
        setStatus("live");

        if (cam) {
          const list = await AgoraRTC.getCameras().catch(() => []);
          if (!cancelled) setCameras(list);
        }
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        const raw = error instanceof Error ? error.message : String(error);
        setMessage(
          /permission|NotAllowed/i.test(raw)
            ? "The browser blocked the microphone. Allow it in the address bar, then reload."
            : /NotFound|DEVICE_NOT_FOUND/i.test(raw)
              ? "No microphone was found on this computer. Plug one in (or a webcam with a mic), then reload."
              : raw || "Could not start the camera.",
        );
      }
    }

    void start();

    return () => {
      cancelled = true;
      micRef.current?.close();
      camRef.current?.close();
      micRef.current = undefined;
      camRef.current = undefined;
      const client = clientRef.current;
      clientRef.current = undefined;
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

  // Closing this tab takes the host off air; the server ends the show if the
  // host is gone for 90 seconds. Ask before leaving.
  useEffect(() => {
    if (status !== "live") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  async function toggleMic() {
    const next = !micOn;
    await micRef.current?.setEnabled(next);
    setMicOn(next);
  }

  async function toggleCam() {
    const next = !camOn;
    await camRef.current?.setEnabled(next);
    setCamOn(next);
  }

  async function switchCamera() {
    if (cameras.length < 2) return;
    const next = (cameraIndex + 1) % cameras.length;
    await camRef.current?.setDevice(cameras[next].deviceId);
    setCameraIndex(next);
  }

  return (
    <div className={cn("bg-black", className)}>
      <div ref={containerRef} className="absolute inset-0" />

      {audioOnly && status === "live" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b0b0f] p-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent/15 text-accent">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </span>
          <p className="text-sm font-medium text-white">On air with audio only</p>
          <p className="max-w-xs text-xs leading-relaxed text-white/60">No camera was found, so viewers hear you and see this screen. Connect a camera and reload to add video.</p>
        </div>
      ) : null}

      {reconnecting && status === "live" ? (
        <p role="status" className="absolute inset-x-0 top-16 z-10 mx-auto w-fit rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white">
          Reconnecting. Keep this page open.
        </p>
      ) : null}

      {!camOn && !audioOnly && status === "live" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b0b0f] text-sm text-white/70">
          Your camera is off. Viewers hear you but see this screen.
        </div>
      ) : null}

      {status !== "live" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
          {status === "starting" ? (
            <>
              <span className="size-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <p className="text-sm text-white/80">Starting your camera…</p>
              <p className="text-xs text-white/50">Allow camera and microphone if the browser asks.</p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-white">You are not on air</p>
              <p className="max-w-xs text-xs leading-relaxed text-white/70">{message}</p>
            </>
          )}
        </div>
      ) : null}

      {status === "live" ? (
        <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
          <ControlButton label={micOn ? "Mute microphone" : "Unmute microphone"} off={!micOn} onClick={() => void toggleMic()}>
            {micOn ? (
              <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />
            ) : (
              <path d="M3 3l18 18M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.9-.8M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3" />
            )}
          </ControlButton>
          {audioOnly ? null : (
          <ControlButton label={camOn ? "Turn camera off" : "Turn camera on"} off={!camOn} onClick={() => void toggleCam()}>
            {camOn ? (
              <path d="M15 10l5-3v10l-5-3M3 7h12v10H3z" />
            ) : (
              <path d="M3 3l18 18M15 10l5-3v10l-5-3M9 7h6v6M3 7h2m-2 0v10h12v-2" />
            )}
          </ControlButton>
          )}
          {audioOnly ? null : cameras.length > 1 ? (
            <ControlButton label="Switch camera" onClick={() => void switchCamera()}>
              <path d="M4 7h3l2-2h6l2 2h3v12H4zM9 13a3 3 0 0 0 5.2 2M15 11a3 3 0 0 0-5.2-2M15 9v2h-2M9 15v-2h2" />
            </ControlButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ControlButton({
  label,
  off,
  onClick,
  children,
}: {
  label: string;
  off?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-11 items-center justify-center rounded-full backdrop-blur transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        off ? "bg-danger text-white hover:bg-danger/90" : "bg-black/55 text-white hover:bg-black/75",
      )}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
