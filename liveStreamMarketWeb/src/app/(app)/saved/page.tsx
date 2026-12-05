"use client";

import { Container, PageHeader } from "@/components/layout/Page";
import { SaveShowButton } from "@/components/live/SaveShowButton";
import { StreamCard } from "@/components/live/StreamCard";
import { ProductCard, ProductCardSkeleton } from "@/components/market/ProductCard";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, SectionLabel, Skeleton } from "@/components/ui/Card";
import { IconHeart } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { saved, streams } from "@/lib/resources";

export default function SavedPage() {
  return (
    <RequireAuth>
      <Saved />
    </RequireAuth>
  );
}

/** Shows you asked to be reminded about, then listings saved with the heart. */
function Saved() {
  const list = useApi((signal) => saved.list(signal), "saved-products");
  const items = list.data ?? [];
  const shows = useApi((signal) => streams.saved(signal), "saved-shows-page");
  const showList = shows.data ?? [];

  return (
    <Container className="pb-16">
      <PageHeader title="Saved" description="Shows you want to catch and listings you saved with the heart. Sold listings stay so you can find the seller again." />

      {shows.loading ? (
        <Skeleton className="mb-8 h-40 w-full rounded-card" />
      ) : showList.length > 0 ? (
        <section className="pb-10">
          <SectionLabel className="pb-4">Saved shows</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {showList.map((show) => (
              <StreamCard key={show._id} stream={show} action={<SaveShowButton streamId={show._id} compact />} />
            ))}
          </div>
        </section>
      ) : null}

      <SectionLabel className="pb-4">Saved listings</SectionLabel>
      {list.error ? <Alert className="mb-6">{list.error.message}</Alert> : null}
      {list.loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconHeart size={24} />}
          title="Nothing saved yet"
          description="Tap the heart on any listing to keep it here."
          action={<ButtonLink href="/marketplace">Browse the marketplace</ButtonLink>}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {items.map((product) => (
            <ProductCard key={product._id} product={product} />
          ))}
        </div>
      )}
    </Container>
  );
}
