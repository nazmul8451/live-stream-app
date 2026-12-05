"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Container } from "@/components/layout/Page";
import { SaveShowButton } from "@/components/live/SaveShowButton";
import { StreamCard } from "@/components/live/StreamCard";
import { ProductCard } from "@/components/market/ProductCard";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Card";
import { IconBox, IconChevronRight, IconGavel, IconHeart, IconLive, IconSwap, IconTag } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoney, timeAgo } from "@/lib/format";
import { orders, saved, streams, trades, wins } from "@/lib/resources";
import { displayName, refId, refObject, type LiveStream, type Order, type Product, type TradeOffer } from "@/lib/types";

/**
 * Everything you have done on AREIS, split the way people look for it:
 * Purchases, Bids (auction wins and payments due), Offers (trades), Sales
 * (sellers only) and Saved shows. Each tab has its own status filters.
 */
export default function ActivityPage() {
  return (
    <RequireAuth>
      <Activity />
    </RequireAuth>
  );
}

type Tab = "purchases" | "bids" | "offers" | "sales" | "saved";
type Tone = "muted" | "accent" | "success" | "warning" | "danger";

interface Row {
  key: string;
  at: number;
  title: string;
  meta: string;
  amount?: string;
  image?: string;
  href: string;
  status: { label: string; tone: Tone };
  /** Used by the status filters. */
  state: string;
}

const ORDER_FILTERS = [
  { value: "all", label: "All" },
  { value: "progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "refunds", label: "Refunds" },
];
const SALE_FILTERS = [
  { value: "all", label: "All" },
  { value: "to_ship", label: "To ship" },
  { value: "shipped", label: "Shipped" },
  { value: "completed", label: "Delivered" },
  { value: "refunds", label: "Refunds" },
];
const OFFER_FILTERS = [
  { value: "all", label: "All" },
  { value: "needs_you", label: "Needs you" },
  { value: "active", label: "Active" },
  { value: "closed", label: "Closed" },
];

const SAVED_FILTERS = [
  { value: "all", label: "All" },
  { value: "items", label: "Items" },
  { value: "shows", label: "Shows" },
];

const time = (value: string | undefined) => (value ? Date.parse(value) || 0 : 0);
const dateOf = (at: number) => (at ? timeAgo(new Date(at)) : "");

function productOf(ref: Order["productId"] | TradeOffer["receiverProductId"] | undefined): Product | undefined {
  return refObject(ref as never) as Product | undefined;
}

function kindLabel(order: Order) {
  if (order.isGiveaway) return "Giveaway";
  return order.purchaseType === "auction_win" ? "Auction win" : "Buy now";
}

/** Where an order stands, for a buyer or a seller. */
function orderState(order: Order, asSeller: boolean): Pick<Row, "status" | "state"> {
  if (order.paymentStatus === "refunded") return { status: { label: "Refunded", tone: "muted" }, state: "refunds" };
  if (order.paymentStatus !== "paid") return { status: { label: "Awaiting payment", tone: "warning" }, state: "progress" };
  switch (order.deliveryStatus) {
    case "delivered":
      return { status: { label: "Delivered", tone: "success" }, state: "completed" };
    case "shipped":
      return { status: { label: "On the way", tone: "accent" }, state: "shipped" };
    case "cancelled":
      return { status: { label: "Cancelled", tone: "muted" }, state: "refunds" };
    default:
      return asSeller
        ? { status: { label: "Ship now", tone: "warning" }, state: "to_ship" }
        : { status: { label: "Preparing", tone: "muted" }, state: "progress" };
  }
}

function orderRow(order: Order, asSeller: boolean): Row {
  const product = productOf(order.productId);
  const at = time((order as { createdAt?: string }).createdAt);
  const who = displayName(refObject(asSeller ? order.buyerId : order.sellerId));
  const price = asSeller ? order.amountDetails?.itemSubtotal : order.amountDetails?.totalPaid;
  return {
    key: `${asSeller ? "sale" : "order"}-${order._id}`,
    at,
    title: product?.title ?? "Item",
    meta: [kindLabel(order), who ? `${asSeller ? "To" : "From"} ${who}` : "", dateOf(at)].filter(Boolean).join(" · "),
    amount: order.isGiveaway ? "Free" : price !== undefined ? formatMoney(price) : undefined,
    image: mediaUrl(product?.images?.[0]),
    href: asSeller ? "/sell/sold" : `/orders/${order._id}`,
    ...orderState(order, asSeller),
  };
}

function Activity() {
  const { user, isSeller } = useSession();
  const me = user?._id ?? "";
  const [tab, setTab] = useState<Tab>("purchases");
  const [filter, setFilter] = useState("all");

  const bought = useApi((signal) => orders.mine(signal), "activity-purchases");
  const sold = useApi((signal) => orders.sold(signal).catch(() => [] as Order[]), "activity-sales", { enabled: isSeller });
  const offers = useApi((signal) => trades.offers(signal), "activity-trades");
  const unpaid = useApi((signal) => wins.unpaid(signal), "wins-unpaid");
  const savedShows = useApi((signal) => streams.saved(signal), "activity-saved-shows");
  // Same key as the heart on the product page, so both stay in step.
  const savedItems = useApi((signal) => saved.list(signal), "saved-products");

  const purchases = useMemo(
    () =>
      (bought.data ?? [])
        .filter((order) => order.purchaseType !== "trade_swap")
        .map((order) => orderRow(order, false))
        .sort((a, b) => b.at - a.at),
    [bought.data],
  );
  const wonOrders = useMemo(
    () =>
      (bought.data ?? [])
        .filter((order) => order.purchaseType === "auction_win")
        .map((order) => orderRow(order, false))
        .sort((a, b) => b.at - a.at),
    [bought.data],
  );
  const sales = useMemo(
    () =>
      (sold.data ?? [])
        .filter((order) => order.purchaseType !== "trade_swap")
        .map((order) => orderRow(order, true))
        .sort((a, b) => b.at - a.at),
    [sold.data],
  );
  const due = useMemo<Row[]>(
    () =>
      (unpaid.data ?? []).map((win) => ({
        key: `win-${win.paymentId}`,
        at: time(win.wonAt),
        title: win.productTitle,
        meta: [`From ${win.sellerName}`, dateOf(time(win.wonAt))].filter(Boolean).join(" · "),
        amount: formatMoney(win.amount),
        image: mediaUrl(win.productImage),
        href: `/orders/pay/${win.paymentId}`,
        status: win.confirming ? { label: "Confirming payment", tone: "accent" } : { label: "Pay now", tone: "warning" },
        state: win.confirming ? "confirming" : "due",
      })),
    [unpaid.data],
  );
  const tradeRows = useMemo<Row[]>(
    () =>
      (offers.data ?? [])
        .map((offer) => {
          const sent = refId(offer.senderId) === me;
          const other = displayName(refObject(sent ? offer.receiverId : offer.senderId));
          const theirs = productOf(sent ? offer.receiverProductId : offer.senderProductId);
          const mine = productOf(sent ? offer.senderProductId : offer.receiverProductId);
          const status = String(offer.status);
          const stage = (offer as { stage?: string }).stage;
          const at = time((offer as { updatedAt?: string }).updatedAt ?? offer.createdAt);
          const needsYou = (!sent && status === "pending") || stage === "awaiting_payment";
          const active = status === "pending" || status === "accepted";
          const label: Row["status"] =
            stage === "awaiting_payment"
              ? { label: "Pay to continue", tone: "warning" }
              : status === "pending"
                ? sent
                  ? { label: "Waiting for reply", tone: "muted" }
                  : { label: "Needs your reply", tone: "warning" }
                : status === "accepted"
                  ? { label: "In progress", tone: "accent" }
                  : status === "completed"
                    ? { label: "Completed", tone: "success" }
                    : { label: status.charAt(0).toUpperCase() + status.slice(1), tone: "muted" };
          const wanted = theirs?.title ?? "their item";
          const given = mine?.title ?? (offer.cashSupplement ? `${formatMoney(Math.abs(offer.cashSupplement))} cash` : "your item");
          return {
            key: `trade-${offer._id}`,
            at,
            title: sent ? `${given} for ${wanted}` : `${wanted} for ${given}`,
            meta: [sent ? `You offered ${other}` : `${other} offered you`, dateOf(at)].filter(Boolean).join(" · "),
            image: mediaUrl(theirs?.images?.[0] ?? mine?.images?.[0]),
            href: active || status === "completed" ? `/trades/${offer._id}` : "/trades/offers",
            status: label,
            state: needsYou ? "needs_you" : active ? "active" : "closed",
          } satisfies Row;
        })
        .sort((a, b) => b.at - a.at),
    [offers.data, me],
  );

  const counts: Record<Tab, number> = {
    purchases: 0,
    bids: due.filter((row) => row.state === "due").length,
    offers: tradeRows.filter((row) => row.state === "needs_you").length,
    sales: sales.filter((row) => row.state === "to_ship").length,
    saved: 0,
  };

  const tabs: { value: Tab; label: string }[] = [
    { value: "purchases", label: "Purchases" },
    { value: "bids", label: "Bids" },
    { value: "offers", label: "Offers" },
    ...(isSeller ? [{ value: "sales" as Tab, label: "Sales" }] : []),
    { value: "saved", label: "Saved" },
  ];

  const pick = (rows: Row[]) =>
    filter === "all"
      ? rows
      : rows.filter((row) =>
          filter === "progress" ? row.state === "progress" || row.state === "shipped" || row.state === "to_ship" : row.state === filter,
        );

  const changeTab = (next: Tab) => {
    setTab(next);
    setFilter("all");
  };

  return (
    <Container className="pb-16">
      <h1 className="pt-6 pb-4 text-3xl font-bold tracking-tight text-ink sm:pt-10">Activity</h1>

      <div role="tablist" className="no-scrollbar -mx-4 flex gap-6 overflow-x-auto border-b border-hairline px-4 sm:mx-0 sm:px-0">
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => changeTab(item.value)}
            className={cn(
              "relative flex shrink-0 items-center gap-2 pb-3 pt-1 text-base font-semibold transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              tab === item.value ? "text-ink" : "text-ink-dim hover:text-ink-muted",
            )}
          >
            {item.label}
            {counts[item.value] > 0 ? (
              <span className="min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-bold leading-5 text-white">
                {counts[item.value]}
              </span>
            ) : null}
            <span
              className={cn(
                "absolute inset-x-0 -bottom-px mx-auto h-[3px] rounded-full bg-ink transition-all",
                tab === item.value ? "w-full" : "w-0",
              )}
            />
          </button>
        ))}
      </div>

      <div className="pt-5">
        {tab === "purchases" ? (
          <OrderTab
            loading={bought.loading}
            error={bought.error?.message}
            filters={ORDER_FILTERS}
            filter={filter}
            onFilter={setFilter}
            all={purchases}
            rows={pick(purchases)}
            empty={
              <EmptyState
                icon={<IconBox size={26} />}
                title="Your purchases will live here"
                description="Win an auction or buy something, then check back here for your purchase history."
                action={<ButtonLink href="/marketplace">Browse the marketplace</ButtonLink>}
              />
            }
            more={{ href: "/orders", label: "See full purchase history" }}
          />
        ) : tab === "bids" ? (
          <BidsTab loading={bought.loading || unpaid.loading} due={due} won={wonOrders} />
        ) : tab === "offers" ? (
          <OrderTab
            loading={offers.loading}
            error={offers.error?.message}
            filters={OFFER_FILTERS}
            filter={filter}
            onFilter={setFilter}
            all={tradeRows}
            rows={pick(tradeRows)}
            empty={
              <EmptyState
                icon={<IconSwap size={26} />}
                title="No offers yet"
                description="Trade offers you send or receive show up here."
                action={<ButtonLink href="/trades">Browse trades</ButtonLink>}
              />
            }
            more={{ href: "/trades/offers", label: "Open all offers" }}
          />
        ) : tab === "sales" ? (
          <OrderTab
            loading={sold.loading}
            error={sold.error?.message}
            filters={SALE_FILTERS}
            filter={filter}
            onFilter={setFilter}
            all={sales}
            rows={pick(sales)}
            empty={
              <EmptyState
                icon={<IconTag size={26} />}
                title="No sales yet"
                description="Items you sell, in a show or on the marketplace, show up here."
                action={<ButtonLink href="/sell">Go to seller hub</ButtonLink>}
              />
            }
            more={{ href: "/sell/sold", label: "Open sold items" }}
          />
        ) : (
          <SavedTab
            filter={filter}
            onFilter={setFilter}
            shows={savedShows.data ?? []}
            items={savedItems.data ?? []}
            loading={(savedShows.loading && !savedShows.data) || (savedItems.loading && !savedItems.data)}
          />
        )}
      </div>
    </Container>
  );
}

function OrderTab({
  loading,
  error,
  filters,
  filter,
  onFilter,
  all,
  rows,
  empty,
  more,
}: {
  loading: boolean;
  error?: string;
  filters: { value: string; label: string }[];
  filter: string;
  onFilter: (value: string) => void;
  all: Row[];
  rows: Row[];
  empty: ReactNode;
  more: { href: string; label: string };
}) {
  return (
    <>
      <FilterChips filters={filters} filter={filter} onFilter={onFilter} />
      {error && all.length === 0 ? <Alert className="mb-6">{error}</Alert> : null}
      {loading && all.length === 0 ? (
        <RowSkeletons />
      ) : all.length === 0 ? (
        empty
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing in this view" description="Try another filter." />
      ) : (
        <>
          <RowList rows={rows} />
          <MoreLink href={more.href} label={more.label} />
        </>
      )}
    </>
  );
}

function SavedTab({
  filter,
  onFilter,
  shows,
  items,
  loading,
}: {
  filter: string;
  onFilter: (value: string) => void;
  shows: LiveStream[];
  items: Product[];
  loading: boolean;
}) {
  const wantShows = filter !== "items";
  const wantItems = filter !== "shows";
  const showList = wantShows ? shows : [];
  const itemList = wantItems ? items : [];
  return (
    <>
      <FilterChips filters={SAVED_FILTERS} filter={filter} onFilter={onFilter} />
      {loading && shows.length === 0 && items.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[3/4] w-full rounded-card" />
          ))}
        </div>
      ) : showList.length === 0 && itemList.length === 0 ? (
        filter === "shows" ? (
          <EmptyState
            icon={<IconLive size={26} />}
            title="No saved shows"
            description="Save an upcoming show and we will remind you before it starts."
            action={<ButtonLink href="/live">See upcoming shows</ButtonLink>}
          />
        ) : (
          <EmptyState
            icon={<IconHeart size={26} />}
            title={filter === "items" ? "No saved items" : "Nothing saved yet"}
            description="Tap the heart on a listing, or save an upcoming show. They all show up here."
            action={<ButtonLink href="/marketplace">Browse the marketplace</ButtonLink>}
          />
        )
      ) : (
        <div className="space-y-8">
          {showList.length > 0 ? (
            <section>
              {wantItems ? <h2 className="pb-3 text-sm font-semibold text-ink">Shows</h2> : null}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {showList.map((show) => (
                  <StreamCard key={show._id} stream={show} action={<SaveShowButton streamId={show._id} compact />} />
                ))}
              </div>
            </section>
          ) : null}
          {itemList.length > 0 ? (
            <section>
              {wantShows ? <h2 className="pb-3 text-sm font-semibold text-ink">Items</h2> : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
                {itemList.map((product) => (
                  <ProductCard key={product._id} product={product} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}

function FilterChips({
  filters,
  filter,
  onFilter,
}: {
  filters: { value: string; label: string }[];
  filter: string;
  onFilter: (value: string) => void;
}) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-5 sm:mx-0 sm:px-0">
      {filters.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={filter === item.value}
          onClick={() => onFilter(item.value)}
          className={cn(
            "shrink-0 rounded-[10px] px-4 py-2 text-[13px] font-semibold transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            filter === item.value ? "bg-ink text-canvas" : "bg-surface-high text-ink-muted hover:text-ink",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function BidsTab({ loading, due, won }: { loading: boolean; due: Row[]; won: Row[] }) {
  if (loading && due.length === 0 && won.length === 0) return <RowSkeletons />;
  if (due.length === 0 && won.length === 0) {
    return (
      <EmptyState
        icon={<IconGavel size={26} />}
        title="Your wins will show here"
        description="Join a live show and bid. Auctions you win, and any payment due, show up here."
        action={<ButtonLink href="/live">Find a live show</ButtonLink>}
      />
    );
  }
  return (
    <div className="space-y-8">
      {due.length > 0 ? (
        <section>
          <h2 className="pb-1 text-sm font-semibold text-ink">Payment due</h2>
          <p className="pb-3 text-xs text-ink-dim">Pay before the link expires or the item goes back on sale.</p>
          <RowList rows={due} />
        </section>
      ) : null}
      {won.length > 0 ? (
        <section>
          <h2 className="pb-3 text-sm font-semibold text-ink">Auctions you won</h2>
          <RowList rows={won} />
        </section>
      ) : null}
    </div>
  );
}

const TONE: Record<Tone, string> = {
  muted: "text-ink-muted bg-ink-muted",
  accent: "text-accent bg-accent",
  success: "text-success bg-success",
  warning: "text-gold bg-gold",
  danger: "text-danger bg-danger",
};

function RowList({ rows }: { rows: Row[] }) {
  return (
    <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
      {rows.map((row) => {
        const [text, dot] = TONE[row.status.tone].split(" ");
        return (
          <li key={row.key} className="min-w-0">
            <Link
              href={row.href}
              className="flex min-w-0 items-center gap-3.5 rounded-card border border-hairline bg-surface p-3 transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="block size-14 shrink-0 overflow-hidden rounded-xl bg-surface-high">
                {row.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote media host
                  <img src={row.image} alt="" className="size-full object-cover" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{row.title}</span>
                <span className="block truncate pt-0.5 text-xs text-ink-dim">{row.meta}</span>
                <span className={cn("flex items-center gap-1.5 pt-1.5 text-xs font-semibold", text)}>
                  <span className={cn("size-1.5 rounded-full", dot)} />
                  {row.status.label}
                </span>
              </span>
              {row.amount ? <span className="shrink-0 text-sm font-bold text-ink">{row.amount}</span> : null}
              <IconChevronRight size={18} className="shrink-0 text-ink-dim" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RowSkeletons() {
  return (
    <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <Skeleton key={index} className="h-[82px] w-full rounded-card" />
      ))}
    </div>
  );
}

function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <div className="pt-5 text-center">
      <Link href={href} className="text-sm font-semibold text-accent hover:underline">
        {label}
      </Link>
    </div>
  );
}
