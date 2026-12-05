"use client";

import { useEffect, useState } from "react";
import { formatCount } from "@/lib/format";
import { onAny } from "@/lib/socket";

/**
 * "N watching" on a live card. Starts from the count the list came with, then
 * follows the server's live updates, so the number is real before anyone taps
 * in.
 */
export function LiveViewers({ streamId, initial }: { streamId: string; initial?: number }) {
  const [live, setLive] = useState<{ id: string; count: number } | null>(null);

  useEffect(
    () =>
      onAny(["live-viewer-count"], (payload) => {
        const data = payload as { streamId?: string; viewersCount?: number } | null;
        if (data?.streamId === streamId && typeof data.viewersCount === "number") {
          setLive({ id: streamId, count: data.viewersCount });
        }
      }),
    [streamId],
  );

  const count = live?.id === streamId ? live.count : (initial ?? 0);
  return <>{formatCount(count)} watching</>;
}
