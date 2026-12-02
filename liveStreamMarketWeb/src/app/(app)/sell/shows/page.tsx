"use client";

import Link from "next/link";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconChevronRight, IconLive } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { formatDateTime } from "@/lib/format";
import { showShipping } from "@/lib/resources";

export default function ShowsToShipPage() {
  return (
    <RequireAuth>
      <ShowsToShip />
    </RequireAuth>
  );
}

/** Ended shows, newest first; each opens its packing list. Same as the app's Shipping Orders. */
function ShowsToShip() {
  const list = useApi((signal) => showShipping.shows(signal), "shipping-shows");
  const shows = list.data ?? [];

  return (
    <Container className="pb-16">
      <PageHeader
        title="Ship your shows"
        description="After a show, everything one buyer won ships together in one box. Pick a show to see what to pack."
        action={
          <Link href="/sell/sold" className="text-sm font-medium text-accent hover:underline">
            All sold items
          </Link>
        }
      />

      {list.error ? <Alert className="mb-6">{list.error.message}</Alert> : null}

      {list.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-card" />
          ))}
        </div>
      ) : shows.length === 0 ? (
        <EmptyState
          icon={<IconLive size={26} />}
          title="No finished shows yet"
          description="When a live show ends, its sales are grouped here by buyer, ready to pack and label."
          action={<ButtonLink href="/sell/live/new" variant="secondary">Go live</ButtonLink>}
        />
      ) : (
        <ul className="space-y-3">
          {shows.map((show) => (
            <li key={show._id}>
              <Link href={`/sell/shows/${show._id}`} className="block rounded-card focus-visible:outline-2 focus-visible:outline-accent">
                <Card className="flex items-center gap-4 transition-colors hover:border-hairline-strong">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <IconLive size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{show.title || "Live show"}</span>
                    <span className="block text-xs text-ink-dim">
                      {show.endedAt ? `Ended ${formatDateTime(show.endedAt)}` : "Ended"}
                    </span>
                  </span>
                  <IconChevronRight size={18} className="text-ink-dim" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
