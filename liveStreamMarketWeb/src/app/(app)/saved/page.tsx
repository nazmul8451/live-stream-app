"use client";

import { Container, PageHeader } from "@/components/layout/Page";
import { ProductCard, ProductCardSkeleton } from "@/components/market/ProductCard";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { IconHeart } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { saved } from "@/lib/resources";

export default function SavedPage() {
  return (
    <RequireAuth>
      <Saved />
    </RequireAuth>
  );
}

/** Listings saved with the heart on a product page. */
function Saved() {
  const list = useApi((signal) => saved.list(signal), "saved-products");
  const items = list.data ?? [];

  return (
    <Container className="pb-16">
      <PageHeader title="Saved items" description="Listings you saved with the heart. Sold ones stay here so you can find the seller again." />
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
