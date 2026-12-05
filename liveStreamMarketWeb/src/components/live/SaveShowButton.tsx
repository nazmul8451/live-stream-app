"use client";

import { useState } from "react";
import { useAuthGuard } from "@/components/providers/AuthPrompt";
import { useSession } from "@/components/providers/SessionProvider";
import { Button } from "@/components/ui/Button";
import { IconBell } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { streams } from "@/lib/resources";

/**
 * "Remind me" for a show, the app's bookmark: saved shows are listed on
 * /saved until they end. Whether this one is saved comes from that list.
 */
export function SaveShowButton({
  streamId,
  compact = false,
}: {
  streamId: string;
  /** A round icon button for a card corner instead of a labelled button. */
  compact?: boolean;
}) {
  const { signedIn } = useSession();
  const { requireAccount } = useAuthGuard();
  const savedList = useApi((signal) => streams.saved(signal), `saved-shows-${signedIn}`, { enabled: signedIn });
  const [override, setOverride] = useState<boolean>();
  const isSaved = override ?? (savedList.data ?? []).some((show) => show._id === streamId);

  const toggle = useAction(async () => {
    const result = await streams.toggleBookmark(streamId);
    setOverride(result?.isBookmarked ?? !isSaved);
  });

  const onClick = () =>
    requireAccount(() => void toggle.run(), {
      title: "Sign in to save shows",
      description: "Saved shows are kept on your Saved page so you can come back when they start.",
    });

  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={toggle.pending}
        aria-pressed={isSaved}
        aria-label={isSaved ? "Saved. Remove from saved shows" : "Save this show"}
        title={toggle.error ?? (isSaved ? "Saved" : "Save this show")}
        className={cn(
          "flex size-9 items-center justify-center rounded-full border border-hairline bg-black/60 backdrop-blur-sm transition-colors disabled:opacity-60",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          isSaved ? "text-accent" : "text-ink hover:text-accent",
        )}
      >
        <IconBell size={16} className={isSaved ? "fill-current" : undefined} />
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        size="sm"
        variant={isSaved ? "secondary" : "outline"}
        loading={toggle.pending}
        onClick={onClick}
        leading={<IconBell size={15} className={isSaved ? "fill-current" : undefined} />}
      >
        {isSaved ? "Saved" : "Remind me"}
      </Button>
      {toggle.error ? <p className="text-xs text-danger">{toggle.error}</p> : null}
    </div>
  );
}
