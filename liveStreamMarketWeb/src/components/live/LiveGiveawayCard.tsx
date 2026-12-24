"use client";

import { useEffect, useState } from "react";
import { useAuthGuard } from "@/components/providers/AuthPrompt";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatClock } from "@/lib/format";
import { streams, type LiveGiveaway } from "@/lib/resources";
import { onAny, STREAM_EVENTS } from "@/lib/socket";

/** An open giveaway with its end on this browser's clock. */
type Open = LiveGiveaway & { deadline: number };

const toOpen = (g: LiveGiveaway): Open => ({
  ...g,
  deadline: Date.now() + (new Date(g.endsAt).getTime() - new Date(g.serverNow).getTime()),
});

/**
 * The giveaway running in this show: entries and time left, with Join for
 * viewers and Draw / Cancel for the host. Shows nothing when none is open.
 */
export function LiveGiveawayCard({
  streamId,
  isHost,
  myId,
  syncKey,
}: {
  streamId: string;
  isHost: boolean;
  myId: string;
  /** Changes after a reconnect, to load what was missed. */
  syncKey: number;
}) {
  const { requireAccount } = useAuthGuard();
  const [open, setOpen] = useState<Open>();
  const [left, setLeft] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  // myId: signing in reopens the socket and changes whether you have joined.
  useEffect(() => {
    const controller = new AbortController();
    streams
      .giveaway(streamId, controller.signal)
      .then((g) => {
        if (!controller.signal.aborted) setOpen(g ? toOpen(g) : undefined);
      })
      .catch(() => {
        // No card is the right fallback; the socket announces the next one.
      });

    const close = () => setOpen(undefined);
    const off = [
      onAny(STREAM_EVENTS.giveawayStarted, (payload) => {
        const g = payload as LiveGiveaway | null;
        if (!g?.giveawayId || g.streamId !== streamId) return;
        setError(undefined);
        setOpen(toOpen(g));
      }),
      onAny(STREAM_EVENTS.giveawayEntries, (payload) => {
        const p = payload as { giveawayId?: string; entries?: number } | null;
        setOpen((g) =>
          g && g.giveawayId === p?.giveawayId ? { ...g, entries: Math.max(g.entries, p?.entries ?? 0) } : g,
        );
      }),
      onAny(STREAM_EVENTS.giveawayEnded, close),
      onAny(STREAM_EVENTS.giveawayWinner, close),
    ];
    return () => {
      controller.abort();
      for (const unsubscribe of off) unsubscribe();
    };
  }, [streamId, myId, syncKey]);

  const deadline = open?.deadline;
  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const ms = deadline - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      // The result normally arrives at 0:00; don't leave a dead card if it was missed.
      if (ms < -15_000) setOpen(undefined);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [deadline]);

  if (!open) return null;
  const { giveawayId } = open;

  async function run(action: () => Promise<unknown>, done?: () => void) {
    setPending(true);
    setError(undefined);
    try {
      await action();
      done?.();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  const join = () =>
    requireAccount(() => {
      void run(
        () => streams.joinGiveaway(streamId, giveawayId),
        () => setOpen((g) => (g && g.giveawayId === giveawayId ? { ...g, entered: true } : g)),
      );
    });

  const over = left <= 0;
  return (
    <div className="space-y-3 rounded-2xl border border-gold/40 bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-gold">Giveaway</p>
          <p className="truncate text-sm font-medium text-ink">{open.title}</p>
          <p className="pt-0.5 text-xs text-ink-dim">
            {open.entries} {open.entries === 1 ? "entry" : "entries"}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-md px-2 py-1 font-mono text-sm tabular-nums",
            !over && left <= 10 ? "bg-danger/20 text-danger" : "bg-white/[0.08] text-ink",
          )}
        >
          {over ? "Drawing…" : formatClock(left)}
        </span>
      </div>
      {isHost ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={pending || over}
            onClick={() => void run(() => streams.cancelGiveaway(streamId, giveawayId), () => setOpen(undefined))}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            loading={pending}
            disabled={over || open.entries === 0}
            onClick={() => void run(() => streams.drawGiveaway(streamId, giveawayId))}
          >
            Draw now
          </Button>
        </div>
      ) : open.entered ? (
        <p className="text-sm text-success">You&apos;re in! Stay to see who wins.</p>
      ) : (
        <Button block loading={pending} disabled={over} onClick={join}>
          Join giveaway
        </Button>
      )}
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}
