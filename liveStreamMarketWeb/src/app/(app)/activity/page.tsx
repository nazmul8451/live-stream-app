"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { NavActivity } from "@/components/ui/navIcons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoney, timeAgo } from "@/lib/format";
import { orders, trades, wins } from "@/lib/resources";
import { displayName, refId, refObject, type Order, type Product, type TradeOffer } from "@/lib/types";

/**
 * Everything you have done on AREIS in one timeline: what you bought, won,
 * sold and traded. Things waiting on you (a win to pay, a sale to ship, an
 * offer to answer, a parcel to confirm) sit at the top.
 */
export default function ActivityPage() {
  return (
    <RequireAuth>
      <Activity />
    </RequireAuth>
  );
}

type Kind = "purchase" | "win" | "sale" | "trade";

interface Entry {
  key: string;
  kind: Kind;
  at: number;
  title: string;
  detail: string;
  amount?: number;
  image?: string;
  href: string;
  status?: { label: string; tone: "neutral" | "accent" | "success" | "warning" | "danger" | "violet" };
  /** Set when the next step is yours. */
  action?: string;
}

const FILTERS: { value: "all" | Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "purchase", label: "Purchases" },
  { value: "win", label: "Wins" },
  { value: "sale", label: "Sales" },
  { value: "trade", label: "Trades" },
];

const time = (value: string | undefined) => (value ? Date.parse(value) || 0 : 0);

function productOf(ref: Order["productId"] | TradeOffer["receiverProductId"] | undefined): Product | undefined {
  return refObject(ref as never) as Product | undefined;
}

function deliveryStatus(order: Order): Entry["status"] {
  if (order.paymentStatus === "refunded") return { label: "Refunded", tone: "neutral" };
  if (order.paymentStatus !== "paid") return { label: "Awaiting payment", tone: "warning" };
  switch (order.deliveryStatus) {
    case "delivered":
      return { label: "Delivered", tone: "success" };
    case "shipped":
      return { label: "On the way", tone: "accent" };
    case "cancelled":
      return { label: "Cancelled", tone: "neutral" };
    default:
      return { label: "Preparing", tone: "neutral" };
  }
}

function Activity() {
  const { user, isSeller } = useSession();
  const me = user?._id ?? "";
  const [filter, setFilter] = useState<"all" | Kind>("all");

  const bought = useApi((signal) => orders.mine(signal), "activity-purchases");
  const sold = useApi((signal) => orders.sold(signal).catch(() => [] as Order[]), "activity-sales", { enabled: isSeller });
  const offers = useApi((signal) => trades.offers(signal), "activity-trades");
  const unpaid = useApi((signal) => wins.unpaid(signal), "wins-unpaid");

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];

    for (const win of unpaid.data ?? []) {
      list.push({
        key: `win-${win.paymentId}`,
        kind: "win",
        at: time(win.wonAt),
        title: `You won ${win.productTitle}`,
        detail: `From ${win.sellerName}${win.confirming ? " · payment is being confirmed" : ""}`,
        amount: win.amount,
        image: mediaUrl(win.productImage),
        href: `/orders/pay/${win.paymentId}`,
        status: win.confirming ? { label: "Confirming", tone: "accent" } : { label: "Pay now", tone: "warning" },
        action: win.confirming ? undefined : "Pay for your win",
      });
    }

    for (const order of bought.data ?? []) {
      const product = productOf(order.productId);
      const isWin = order.purchaseType === "auction_win";
      const isTrade = order.purchaseType === "trade_swap";
      if (isTrade) continue; // shown with the trade itself
      list.push({
        key: `order-${order._id}`,
        kind: isWin ? "win" : "purchase",
        at: time((order as { createdAt?: string }).createdAt),
        title: order.isGiveaway
          ? `You won a giveaway: ${product?.title ?? "an item"}`
          : `${isWin ? "You won" : "You bought"} ${product?.title ?? "an item"}`,
        detail: `From ${displayName(refObject(order.sellerId))}`,
        amount: order.isGiveaway ? undefined : order.amountDetails?.totalPaid,
        image: mediaUrl(product?.images?.[0]),
        href: `/orders/${order._id}`,
        status: deliveryStatus(order),
        action: order.paymentStatus === "paid" && order.deliveryStatus === "shipped" ? "Confirm it arrived" : undefined,
      });
    }

    for (const order of sold.data ?? []) {
      const product = productOf(order.productId);
      if (order.purchaseType === "trade_swap") continue;
      const toShip =
        order.paymentStatus === "paid" && (!order.deliveryStatus || order.deliveryStatus === "pending");
      list.push({
        key: `sale-${order._id}`,
        kind: "sale",
        at: time((order as { createdAt?: string }).createdAt),
        title: `You sold ${product?.title ?? "an item"}`,
        detail: `To ${displayName(refObject(order.buyerId))}${order.purchaseType === "auction_win" ? " · auction" : ""}`,
        amount: order.amountDetails?.itemSubtotal,
        image: mediaUrl(product?.images?.[0]),
        href: "/sell/sold",
        status: deliveryStatus(order),
        action: toShip ? "Ship it" : undefined,
      });
    }

    for (const offer of offers.data ?? []) {
      const sent = refId(offer.senderId) === me;
      const other = refObject(sent ? offer.receiverId : offer.senderId);
      const wanted = productOf(offer.receiverProductId);
      const status = String(offer.status);
      const statusLabel: Entry["status"] =
        status === "pending"
          ? { label: sent ? "Waiting for reply" : "Needs your reply", tone: sent ? "neutral" : "warning" }
          : status === "accepted"
            ? { label: "Accepted", tone: "success" }
            : status === "completed"
              ? { label: "Completed", tone: "success" }
              : { label: status.charAt(0).toUpperCase() + status.slice(1), tone: "neutral" };
      list.push({
        key: `trade-${offer._id}`,
        kind: "trade",
        at: time(offer.createdAt),
        title: sent
          ? `You offered a trade to ${displayName(other)}`
          : `${displayName(other)} offered you a trade`,
        detail: wanted?.title ? `For ${wanted.title}` : "Trade offer",
        amount: offer.cashSupplement ? Math.abs(offer.cashSupplement) : undefined,
        image: mediaUrl(wanted?.images?.[0]),
        href: status === "accepted" || status === "completed" ? `/trades/${offer._id}` : "/trades/offers",
        status: statusLabel,
        action: !sent && status === "pending" ? "Answer the offer" : undefined,
      });
    }

    return list.sort((a, b) => b.at - a.at);
  }, [bought.data, sold.data, offers.data, unpaid.data, me]);

  const loading = bought.loading || offers.loading || unpaid.loading || (isSeller && sold.loading);
  const error = bought.error ?? offers.error ?? unpaid.error;
  const todo = entries.filter((entry) => entry.action);
  const shown = entries.filter((entry) => filter === "all" || entry.kind === filter);

  return (
    <Container className="pb-16">
      <PageHeader title="Activity" description="What you bought, won, sold and traded, newest first." />

      {error ? <Alert className="mb-6">{error.message}</Alert> : null}

      {!loading && todo.length > 0 ? (
        <section className="pb-8">
          <h2 className="pb-3 text-sm font-semibold text-ink">Waiting on you</h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {todo.slice(0, 6).map((entry) => (
              <li key={`todo-${entry.key}`} className="min-w-0">
                <Link
                  href={entry.href}
                  className="flex min-w-0 items-center gap-3 rounded-card border border-warning/40 bg-warning/[0.06] p-3.5 transition-colors hover:bg-warning/[0.1] focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Thumb src={entry.image} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{entry.action}</span>
                    <span className="block truncate text-xs text-ink-muted">{entry.title}</span>
                  </span>
                  {entry.amount !== undefined ? (
                    <span className="text-sm font-semibold text-ink">{formatMoney(entry.amount)}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div role="tablist" className="no-scrollbar flex gap-2 overflow-x-auto pb-6">
        {FILTERS.filter((item) => item.value !== "sale" || isSeller).map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={filter === item.value}
            onClick={() => setFilter(item.value)}
            className={cn(
              "shrink-0 rounded-lg border px-4 py-2 text-[13px] font-medium transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              filter === item.value
                ? "border-accent/40 bg-accent/15 text-accent"
                : "border-hairline bg-surface text-ink-muted hover:text-ink",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && entries.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-[76px] w-full rounded-card" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<NavActivity size={26} />}
          title={entries.length === 0 ? "Nothing here yet" : "Nothing in this view"}
          description={
            entries.length === 0
              ? "Buy, bid, sell or trade and it shows up here."
              : "Try another filter."
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {shown.map((entry) => (
            <li key={entry.key}>
              <Link href={entry.href} className="block rounded-card focus-visible:outline-2 focus-visible:outline-accent">
                <Card className="flex items-center gap-3.5 p-3.5 transition-colors hover:bg-white/[0.03]">
                  <Thumb src={entry.image} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{entry.title}</p>
                    <p className="truncate text-xs text-ink-dim">
                      {entry.detail}
                      {entry.at ? ` · ${timeAgo(new Date(entry.at))}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {entry.amount !== undefined ? (
                      <span className="text-sm font-semibold text-ink">{formatMoney(entry.amount)}</span>
                    ) : null}
                    {entry.status ? <Badge tone={entry.status.tone}>{entry.status.label}</Badge> : null}
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}

function Thumb({ src }: { src?: string }) {
  return (
    <span className="block size-12 shrink-0 overflow-hidden rounded-xl bg-surface-high">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={src} alt="" className="size-full object-cover" />
      ) : null}
    </span>
  );
}

