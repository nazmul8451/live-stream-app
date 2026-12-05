"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Container } from "@/components/layout/Page";
import { EditListingDialog } from "@/components/market/EditListingDialog";
import { ProductCard } from "@/components/market/ProductCard";
import { OfferDialog } from "@/components/market/OfferDialog";
import { ProductGallery } from "@/components/market/ProductGallery";
import { useAuthGuard } from "@/components/providers/AuthPrompt";
import { useSession } from "@/components/providers/SessionProvider";
import { TradeProposalDialog } from "@/components/trade/TradeProposalDialog";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconBox, IconCheck, IconHeart, IconShield, IconStar, IconSwap, IconTag, IconTruck } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { products, saved, users } from "@/lib/resources";
import { displayName, refId, refObject, type Product } from "@/lib/types";

/** Names for the package presets the seller picks when listing. */
const PACKAGES: Record<string, string> = {
  plain_envelope: "Plain envelope",
  small_bubble_mailer: "Small bubble mailer",
  large_bubble_mailer: "Large bubble mailer",
  small_box: "Small box",
  medium_box: "Medium box",
  large_box: "Large box",
  custom: "Custom box",
};

/** What checkout charges today; see CheckoutFlow. */
const FLAT_SHIPPING = 15;

export function ProductDetail({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useSession();
  const { requireAccount } = useAuthGuard();
  const listing = useApi((signal) => products.get(id, signal), `product-${id}`);
  const [dialog, setDialog] = useState<"swap" | "offer" | "edit">();

  const product = listing.data;
  const seller = refObject(product?.sellerId);
  const sellerId = refId(product?.sellerId);
  const category = refObject(product?.category);

  // Other listings from the same seller, which is the thing people actually
  // want next after looking at one item.
  const more = useApi(
    (signal) => products.list({ sellerId, status: "active", limit: 7 }, signal),
    `seller-more-${sellerId}`,
    { enabled: Boolean(sellerId) },
  );

  if (listing.loading) return <ProductDetailSkeleton />;

  if (listing.error || !product) {
    return (
      <Container>
        <div className="py-16">
          <EmptyState
            icon={<IconBox size={26} />}
            title="This listing is not available"
            description={listing.error?.message ?? "It may have sold, or the seller may have taken it down."}
            action={
              <Button variant="secondary" onClick={() => router.push("/marketplace")}>
                Back to the marketplace
              </Button>
            }
          />
        </div>
      </Container>
    );
  }

  const isMine = Boolean(user?._id && sellerId && user._id === sellerId);
  const sold = product.status === "sold";
  const pending = product.status === "pending";
  const stock = product.stock ?? 1;
  const outOfStock = !sold && stock <= 0;
  const tradeOnly = Boolean(product.isTradeOnly);
  const price = product.buyNowPrice ?? product.estValue;
  const open = !isMine && !sold && !pending && !outOfStock;
  const canBuy = open && !tradeOnly && price !== undefined;
  const canOffer = open && !tradeOnly && Boolean(product.allowOffers);
  const canSwap = open && Boolean(product.allowTrade || tradeOnly);
  const otherListings = (more.data?.items ?? []).filter((item) => item._id !== product._id).slice(0, 6);

  return (
    <Container className="pb-16">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 py-5 text-xs font-medium text-ink-dim">
        <Link href="/marketplace" className="shrink-0 hover:text-ink">
          Marketplace
        </Link>
        {category?.name ? (
          <>
            <span aria-hidden>/</span>
            <Link
              href={`/marketplace?category=${category._id}`}
              className="shrink-0 hover:text-ink"
            >
              {category.name}
            </Link>
          </>
        ) : null}
        <span aria-hidden>/</span>
        <span className="truncate text-ink-muted">{product.title}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
        {/* Left: media, then the long-form information on wide screens. */}
        <div className="flex flex-col gap-8">
          <ProductGallery product={product} />
          <div className="hidden flex-col gap-8 md:flex">
            <AboutItem product={product} />
          </div>
        </div>

        {/* Right: what it is, what it costs, and what you can do. */}
        <div className="flex flex-col gap-6 md:sticky md:top-24 md:self-start">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {sold ? (
                <Badge>Sold</Badge>
              ) : pending ? (
                <Badge tone="warning">Sale pending</Badge>
              ) : outOfStock ? (
                <Badge>Out of stock</Badge>
              ) : (
                <Badge tone="success">Available</Badge>
              )}
              {product.condition ? <Badge tone="accent">{product.condition}</Badge> : null}
              {tradeOnly ? (
                <Badge tone="violet">Trade only</Badge>
              ) : product.allowTrade && !sold ? (
                <Badge tone="violet">Open to trades</Badge>
              ) : null}
              {product.isGiveaway ? <Badge tone="warning">Giveaway</Badge> : null}
              {product.isFeatured ? <Badge tone="accent">Featured</Badge> : null}
            </div>

            <div className="flex items-start gap-3">
              <h1 className="min-w-0 flex-1 text-[1.75rem] font-semibold leading-tight text-ink sm:text-[2.1rem] md:text-[1.6rem] lg:text-[2.1rem]">
                {product.title}
              </h1>
              <div className="mt-1 flex shrink-0 gap-2">
                <SaveButton productId={product._id} />
                <ShareButton product={product} />
              </div>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {tradeOnly ? (
                <>
                  <p className="text-3xl font-semibold text-ink">Trade only</p>
                  {product.estValue ? (
                    <p className="text-sm font-medium text-ink-dim">Valued at {formatMoney(product.estValue)}</p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="text-3xl font-semibold text-ink">{formatMoney(price)}</p>
                  {product.estValue && product.buyNowPrice && product.estValue !== product.buyNowPrice ? (
                    <p className="text-sm font-medium text-ink-dim">Est. value {formatMoney(product.estValue)}</p>
                  ) : null}
                </>
              )}
            </div>

            <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-ink-dim">
              {!sold && !outOfStock ? (
                <span className={cn(stock === 1 && "text-gold")}>{stock === 1 ? "Only one" : `${stock} available`}</span>
              ) : null}
              {product.createdAt ? (
                <>
                  {!sold && !outOfStock ? <span aria-hidden>·</span> : null}
                  <span>Listed {timeAgo(product.createdAt)}</span>
                </>
              ) : null}
              {product.allowOffers && !tradeOnly && !sold ? (
                <>
                  <span aria-hidden>·</span>
                  <span>Accepts offers</span>
                </>
              ) : null}
            </p>
          </header>

          {isMine ? (
            <div className="flex flex-col gap-2.5">
              <Alert tone="info">
                This is your listing.{" "}
                <Link href="/inventory" className="font-semibold underline underline-offset-2">
                  Manage it in your inventory
                </Link>
                .
              </Alert>
              {!sold ? (
                <Button variant="secondary" size="lg" block onClick={() => setDialog("edit")}>
                  Edit listing
                </Button>
              ) : null}
              <EditListingDialog
                product={product}
                open={dialog === "edit"}
                onClose={() => setDialog(undefined)}
                onSaved={() => listing.reload()}
              />
            </div>
          ) : sold ? (
            <Alert tone="info">This one has sold. Follow the seller to catch the next drop.</Alert>
          ) : pending ? (
            <Alert tone="info">Someone is already checking out with this. It comes back if their order falls through.</Alert>
          ) : outOfStock ? (
            <Alert tone="info">Out of stock for now. Follow the seller to hear when it is back.</Alert>
          ) : (
            <div className="flex flex-col gap-2.5">
              {canBuy ? (
                <Button
                  size="lg"
                  block
                  onClick={() =>
                    requireAccount(() => router.push(`/checkout/${product._id}`), {
                      title: "Sign in to buy this",
                      description:
                        "An account is needed so the seller knows where to ship it and your payment can be held until it arrives.",
                    })
                  }
                >
                  Buy now · {formatMoney(price)}
                </Button>
              ) : null}

              {canOffer || canSwap ? (
                <div className={cn("grid gap-2.5", canOffer && canSwap ? "grid-cols-2" : "grid-cols-1")}>
                  {canOffer ? (
                    <Button
                      variant="secondary"
                      size="lg"
                      leading={<IconTag size={18} />}
                      onClick={() =>
                        requireAccount(() => setDialog("offer"), {
                          title: "Sign in to make an offer",
                          description: "The seller sees who is offering, and the offer is held to your account.",
                        })
                      }
                    >
                      Make an offer
                    </Button>
                  ) : null}
                  {canSwap ? (
                    <Button
                      variant={canBuy ? "secondary" : "primary"}
                      size="lg"
                      leading={<IconSwap size={18} />}
                      onClick={() =>
                        requireAccount(() => setDialog("swap"), {
                          title: "Sign in to offer a swap",
                          description: "Trading needs an account on both sides — yours holds the item you are putting up.",
                        })
                      }
                    >
                      Offer a swap
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          <SellerPanel sellerId={sellerId} fallbackName={displayName(seller)} />

          <ul className="grid gap-2.5 rounded-card border border-hairline p-4 text-sm text-ink-muted">
            <Assurance icon={<IconShield size={18} />}>Payment is held until the item is marked delivered.</Assurance>
            <Assurance icon={<IconTruck size={18} />}>
              Shipping {formatMoney(FLAT_SHIPPING)} flat, tracked, sent by the seller.
            </Assurance>
            <Assurance icon={<IconCheck size={18} />}>Every seller is identity-verified before they can list.</Assurance>
          </ul>

          {/* On phones the long-form part follows the actions. */}
          <div className="flex flex-col gap-8 md:hidden">
            <AboutItem product={product} />
          </div>
        </div>
      </div>

      {otherListings.length > 0 ? (
        <section className="pt-14">
          <div className="flex items-center justify-between pb-4">
            <h2 className="text-[15px] font-medium text-ink">More from {displayName(seller)}</h2>
            <Link href={`/u/${sellerId}`} className="text-[13px] font-medium text-accent hover:text-accent/80">
              See all
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {otherListings.map((item) => (
              <ProductCard key={item._id} product={item} />
            ))}
          </div>
        </section>
      ) : null}

      {dialog === "swap" ? (
        <TradeProposalDialog
          target={product}
          onClose={() => setDialog(undefined)}
          onProposed={() => {
            setDialog(undefined);
            router.push("/trades/offers");
          }}
        />
      ) : null}
      {dialog === "offer" ? (
        <OfferDialog
          target={product}
          onClose={() => setDialog(undefined)}
          onSent={() => {
            setDialog(undefined);
            router.push("/trades/offers");
          }}
        />
      ) : null}
    </Container>
  );
}

/** Description, the spec sheet and the swap wishlist. */
function AboutItem({ product }: { product: Product }) {
  const category = refObject(product.category);
  const pkg = product.packageType ? (PACKAGES[product.packageType] ?? product.packageType) : undefined;
  const dims = product.packageDimensions;
  const showTrade = Boolean(product.allowTrade || product.isTradeOnly);

  const rows: [string, ReactNode][] = [];
  if (category?.name) rows.push(["Category", category.name]);
  if (product.condition) rows.push(["Condition", product.condition]);
  rows.push(["Quantity", String(Math.max(0, product.stock ?? 1))]);
  if (product.estValue) rows.push(["Estimated value", formatMoney(product.estValue)]);
  if (pkg) {
    rows.push([
      "Ships in",
      dims && product.packageType === "custom"
        ? `${pkg} · ${dims.lengthIn} × ${dims.widthIn} × ${dims.heightIn} in`
        : pkg,
    ]);
  }
  if (product.shippingWeight) rows.push(["Shipping weight", `${product.shippingWeight} lb`]);
  if (product.createdAt) rows.push(["Listed", formatDateTime(product.createdAt)]);

  return (
    <>
      {product.description ? (
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-semibold text-ink">Description</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink-muted">{product.description}</p>
        </section>
      ) : null}

      <section className="space-y-2.5">
        <h2 className="text-[15px] font-semibold text-ink">Details</h2>
        <dl className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[minmax(0,140px)_1fr] gap-4 px-4 py-3 text-sm">
              <dt className="text-ink-dim">{label}</dt>
              <dd className="font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {showTrade && (product.lookingFor || product.targetCategory || product.minValue || product.maxValue) ? (
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-semibold text-ink">What the seller would swap for</h2>
          <Card className="space-y-2">
            {product.lookingFor ? <p className="text-sm font-semibold text-ink">{product.lookingFor}</p> : null}
            <div className="flex flex-wrap gap-2">
              {product.targetCategory ? <Badge tone="violet">{product.targetCategory}</Badge> : null}
              {product.minValue || product.maxValue ? (
                <Badge>
                  {product.minValue && product.maxValue
                    ? `${formatMoney(product.minValue)} – ${formatMoney(product.maxValue)}`
                    : product.minValue
                      ? `From ${formatMoney(product.minValue)}`
                      : `Up to ${formatMoney(product.maxValue)}`}
                </Badge>
              ) : null}
            </div>
          </Card>
        </section>
      ) : null}
    </>
  );
}

/** Saves the listing to the account's Saved items, or takes it off. */
function SaveButton({ productId }: { productId: string }) {
  const { signedIn } = useSession();
  const { requireAccount } = useAuthGuard();
  const list = useApi((signal) => saved.list(signal), "saved-products", { enabled: signedIn });
  const [override, setOverride] = useState<boolean>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const isSaved = override ?? (list.data ?? []).some((p) => p._id === productId);

  async function toggle() {
    setPending(true);
    setError(undefined);
    const next = !isSaved;
    setOverride(next);
    try {
      const result = await saved.toggle(productId);
      setOverride(result?.status ? result.status === "added" : next);
    } catch (failure) {
      setOverride(!next);
      setError(failure instanceof Error ? failure.message : "Could not save this listing.");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => requireAccount(() => void toggle(), { title: "Sign in to save listings", description: "Saved items stay with your account on every device." })}
      aria-pressed={isSaved}
      aria-label={isSaved ? "Remove from saved items" : "Save this listing"}
      title={error ?? (isSaved ? "Saved" : "Save")}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-full border transition-colors disabled:opacity-60",
        "focus-visible:outline-2 focus-visible:outline-accent",
        isSaved ? "border-[#ff5d7a]/40 bg-[#ff5d7a]/10 text-[#ff5d7a]" : "border-hairline bg-surface text-ink-muted hover:text-ink",
        error && "border-danger/50",
      )}
    >
      <IconHeart size={17} className={isSaved ? "fill-current" : undefined} />
    </button>
  );
}

function ShareButton({ product }: { product: Product }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    void products.share(product._id).catch(() => undefined);
    if (navigator.share) {
      try {
        await navigator.share({ title: product.title, url });
        return;
      } catch {
        // Cancelled, or not allowed here: fall back to copying.
      }
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={() => void share()}
      aria-label="Share this listing"
      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 text-[13px] font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    >
      {copied ? (
        <IconCheck size={16} />
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
      )}
      {copied ? "Link copied" : "Share"}
    </button>
  );
}

function SellerPanel({ sellerId, fallbackName }: { sellerId: string; fallbackName: string }) {
  const { user } = useSession();
  const profile = useApi((signal) => users.byId(sellerId, signal), `user-${sellerId}`, {
    enabled: Boolean(sellerId),
  });
  const reviews = useApi((signal) => users.reviews(sellerId, signal), `reviews-${sellerId}`, {
    enabled: Boolean(sellerId),
  });
  const status = useApi((signal) => users.followStatus(sellerId, signal), `follow-${sellerId}`, {
    enabled: Boolean(sellerId && user?._id && user._id !== sellerId),
  });
  // The user record has no follower count; the follow list's total is the real one.
  const followers = useApi(
    (signal) => users.followTotal(sellerId, "followers", signal),
    `follow-total-followers-${sellerId}`,
    { enabled: Boolean(sellerId) },
  );
  const [following, setFollowing] = useState<boolean>();
  const follow = useAction(async () => {
    const result = await users.follow(sellerId);
    setFollowing(result?.followed ?? !isFollowing);
    followers.reload();
  });

  const isFollowing = following ?? status.data?.following ?? false;
  const seller = profile.data;
  const isMe = Boolean(user?._id && user._id === sellerId);
  const list = reviews.data ?? [];
  const rating = list.length ? list.reduce((sum, r) => sum + (r.rating || 0), 0) / list.length : undefined;

  if (!sellerId) return null;

  return (
    <Card className="space-y-3.5">
      <div className="flex items-center gap-3.5">
        <Link href={`/u/${sellerId}`} className="shrink-0">
          <Avatar user={seller} size="lg" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/u/${sellerId}`} className="flex items-center gap-1.5 text-base font-semibold text-ink hover:text-accent">
            <span className="truncate">{seller ? displayName(seller) : fallbackName}</span>
            {seller?.sellerVerified || seller?.verified ? (
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent text-[#0f1220]" title="Verified seller">
                <IconCheck size={11} strokeWidth={3} />
              </span>
            ) : null}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-medium text-ink-dim">
            {rating !== undefined ? (
              <span className="inline-flex items-center gap-1 text-ink">
                <IconStar size={13} className="fill-gold text-gold" />
                {rating.toFixed(1)}
                <span className="text-ink-dim">
                  ({list.length} {list.length === 1 ? "review" : "reviews"})
                </span>
              </span>
            ) : (
              <span>No reviews yet</span>
            )}
            <span aria-hidden>·</span>
            {followers.data !== undefined ? (
              <span>
                {followers.data} {followers.data === 1 ? "follower" : "followers"}
              </span>
            ) : null}
          </p>
        </div>
        {!isMe ? (
          <Button
            variant={isFollowing ? "secondary" : "outline"}
            size="sm"
            loading={follow.pending}
            onClick={() => void follow.run()}
          >
            {isFollowing ? "Following" : "Follow"}
          </Button>
        ) : null}
      </div>

      {list[0]?.comment ? (
        <blockquote className="rounded-lg bg-white/[0.03] px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-muted">
          “{list[0].comment}”
          <footer className="mt-1 text-[11px] text-ink-dim">— {displayName(refObject(list[0].reviewerId))}</footer>
        </blockquote>
      ) : null}
    </Card>
  );
}

function Assurance({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 shrink-0 text-accent">{icon}</span>
      <span className="text-[13px] leading-relaxed">{children}</span>
    </li>
  );
}

function ProductDetailSkeleton() {
  return (
    <Container className="pb-16">
      <div className="h-14" />
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
        <Skeleton className="aspect-square rounded-card-lg" />
        <div className="space-y-5">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-card" />
        </div>
      </div>
    </Container>
  );
}
