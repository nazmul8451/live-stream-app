"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { IconUser } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/format";
import { users } from "@/lib/resources";
import { displayName, type UserSummary } from "@/lib/types";

export type FollowKind = "followers" | "following";

/**
 * "12 followers · 4 following" as two buttons that open the list, like the
 * app's follow list screen.
 */
export function FollowCounts({
  userId,
  version = 0,
  className,
}: {
  userId: string;
  /** Bump after a follow or unfollow so the counts read again. */
  version?: number;
  className?: string;
}) {
  const [open, setOpen] = useState<FollowKind>();
  // The user record carries no follower counts, so they come from the
  // lists' own totals: one row each, only the meta is used.
  const followers = useApi(
    (signal) => users.followTotal(userId, "followers", signal),
    `follow-total-followers-${userId}-${version}`,
    { enabled: Boolean(userId) },
  ).data;
  const following = useApi(
    (signal) => users.followTotal(userId, "following", signal),
    `follow-total-following-${userId}-${version}`,
    { enabled: Boolean(userId) },
  ).data;
  const link = "rounded-sm hover:text-ink hover:underline underline-offset-2 focus-visible:outline-2";

  return (
    <>
      <span className={className}>
        <button type="button" className={link} onClick={() => setOpen("followers")}>
          {formatCount(followers)} {followers === 1 ? "follower" : "followers"}
        </button>
        <span aria-hidden> · </span>
        <button type="button" className={link} onClick={() => setOpen("following")}>
          {formatCount(following)} following
        </button>
      </span>
      {userId ? (
        <FollowListDialog
          userId={userId}
          kind={open}
          onKindChange={setOpen}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
    </>
  );
}

function FollowListDialog({
  userId,
  kind,
  onKindChange,
  onClose,
}: {
  userId: string;
  kind: FollowKind | undefined;
  onKindChange: (kind: FollowKind) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(kind)} onClose={onClose} title={kind === "following" ? "Following" : "Followers"}>
      <div role="tablist" className="mb-4 flex gap-1 rounded-full bg-surface p-1 text-sm font-medium">
        {(["followers", "following"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={kind === value}
            onClick={() => onKindChange(value)}
            className={cn(
              "flex-1 rounded-full px-3 py-1.5 capitalize transition-colors",
              kind === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-dim hover:text-ink",
            )}
          >
            {value}
          </button>
        ))}
      </div>
      {/* Keyed so switching tab or reopening starts a fresh list. */}
      {kind ? <FollowListBody key={kind} userId={userId} kind={kind} onPick={onClose} /> : null}
    </Dialog>
  );
}

function FollowListBody({
  userId,
  kind,
  onPick,
}: {
  userId: string;
  kind: FollowKind;
  onPick: () => void;
}) {
  const first = useApi(
    (signal) => users.followList(userId, kind, 1, signal),
    `follow-${kind}-${userId}`,
  );
  const [more, setMore] = useState<UserSummary[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState<number>();
  const loadMore = useAction(async () => {
    const result = await users.followList(userId, kind, page + 1);
    setMore((current) => [...current, ...result.items]);
    setPage(page + 1);
    setLastPage(result.totalPages);
  });

  const seen = new Set<string>();
  const people = [...(first.data?.items ?? []), ...more].filter((p) =>
    seen.has(p._id) ? false : (seen.add(p._id), true),
  );
  const totalPages = lastPage ?? first.data?.totalPages ?? 1;
  const error = first.error?.message ?? loadMore.error;

  return (
    <>
      {error ? <Alert className="mb-3">{error}</Alert> : null}

      <ul className="space-y-1">
        {people.map((person) => (
          <li key={person._id}>
            <Link
              href={`/u/${person._id}`}
              onClick={onPick}
              className="flex items-center gap-3 rounded-card px-2 py-2 hover:bg-surface"
            >
              <Avatar user={person} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{displayName(person)}</span>
                {person.username ? (
                  <span className="block truncate text-xs text-ink-dim">@{person.username}</span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
        {first.loading
          ? Array.from({ length: 4 }, (_, i) => (
              <li key={i}>
                <Skeleton className="h-12 w-full" />
              </li>
            ))
          : null}
      </ul>

      {!first.loading && !error && people.length === 0 ? (
        <EmptyState
          icon={<IconUser size={24} />}
          title={kind === "following" ? "Not following anyone yet" : "No followers yet"}
        />
      ) : null}

      {people.length > 0 && page < totalPages ? (
        <Button
          variant="secondary"
          className="mt-3 w-full"
          loading={loadMore.pending}
          onClick={() => void loadMore.run()}
        >
          Show more
        </Button>
      ) : null}
    </>
  );
}
