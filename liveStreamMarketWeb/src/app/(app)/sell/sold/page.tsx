"use client";

import Link from "next/link";
import { useState } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconTruck } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoney, timeAgo } from "@/lib/format";
import { orders } from "@/lib/resources";
import { PAYOUT_TEXT, ShipBy, ShipDialog, StatusBadge } from "@/components/seller/ShipDialog";
import type { HistoryRow } from "@/lib/types";

const PERIODS = [
  ["all", "All time"],
  ["30d", "30 days"],
  ["7d", "7 days"],
] as const;

/** Same tabs as the app's Sold items, in its order. */
const STATUSES = [
  [undefined, "All"],
  ["paid", "To ship"],
  ["shipped", "Shipped"],
  ["delivered", "Delivered"],
  ["refunded", "Refunded"],
] as const;

const KIND: Record<string, string> = {
  buy_now: "Buy now",
  auction_win: "Live auction",
  giveaway: "Giveaway",
  trade_cash: "Trade cash",
};



export default function SoldItemsPage() {
  return (
    <RequireAuth>
      <SoldItems />
    </RequireAuth>
  );
}

/**
 * Everything this seller has sold, with what they keep after the AREIS fee,
 * and the shipping step for each order: buy the label, print it, void it if
 * plans change, or mark it shipped with your own tracking.
 */
function SoldItems() {
  const [period, setPeriod] = useState<"all" | "30d" | "7d">("all");
  const [status, setStatus] = useState<string>();
  const [open, setOpen] = useState<HistoryRow>();
  const history = useApi((signal) => orders.sales({ period, status }, signal), `sales-${period}-${status ?? "all"}`);

  const summary = history.data?.summary;
  const rows = history.data?.rows ?? [];
  const toShip = rows.filter((row) => row.status === "paid" && row.orderId).length;

  return (
    <Container className="pb-16">
      <PageHeader
        title="Sold items"
        description="What you sold, what you keep after the AREIS fee, and what still needs to ship."
        action={
          <span className="flex gap-4">
            <Link href="/sell/shows" className="text-sm font-medium text-accent hover:underline">
              Ship by show
            </Link>
            <Link href="/sell/refunds" className="text-sm font-medium text-accent hover:underline">
              Refunds
            </Link>
            <Link href="/settings#ship-from" className="text-sm font-medium text-accent hover:underline">
              Ship-from address
            </Link>
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total earned" value={summary?.totalEarned} loading={history.loading} />
        <Stat label="This month" value={summary?.thisMonth} loading={history.loading} />
        <Stat label="On the way" value={summary?.inProgress} loading={history.loading} hint="Refundable until delivered" />
        <Stat
          label="Completed"
          value={summary?.completed}
          loading={history.loading}
          hint={summary?.heldByAreis ? `${formatMoney(summary.heldByAreis)} waiting for delivery` : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 py-6">
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {STATUSES.map(([value, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setStatus(value)}
              aria-pressed={status === value}
              className={cn(
                "shrink-0 rounded-lg border px-3.5 py-2 text-[13px] font-medium transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                status === value ? "border-accent/40 bg-accent/15 text-accent" : "border-hairline bg-surface text-ink-muted hover:text-ink",
              )}
            >
              {label}
              {value === "paid" && status === undefined && toShip > 0 ? (
                <span className="ml-1.5 rounded-full bg-gold/20 px-1.5 text-[11px] text-gold">{toShip}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex rounded-lg border border-hairline p-0.5">
          {PERIODS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPeriod(value)}
              aria-pressed={period === value}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                period === value ? "bg-white/[0.08] text-ink" : "text-ink-dim hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {history.error ? <Alert className="mb-6">{history.error.message}</Alert> : null}

      {history.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-card" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconTruck size={26} />}
          title="No sales here"
          description="Items you sell show up here with what you earned. Try another period or status."
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id}>
              <SaleRow row={row} onOpen={() => setOpen(row)} />
            </li>
          ))}
        </ul>
      )}

      {open?.orderId ? (
        <ShipDialog
          orderId={open.orderId}
          row={open}
          onClose={() => setOpen(undefined)}
          onChanged={() => history.reload()}
        />
      ) : null}
    </Container>
  );
}

function SaleRow({ row, onOpen }: { row: HistoryRow; onOpen: () => void }) {
  const image = mediaUrl(row.image);
  const toShip = row.status === "paid";
  const content = (
    <Card className="flex flex-wrap items-center gap-4 transition-colors hover:border-hairline-strong">
      <span className="size-16 shrink-0 overflow-hidden rounded-xl bg-surface-high">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote media host
          <img src={image} alt="" className="size-full object-cover" />
        ) : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{row.title}</p>
        <p className="truncate text-xs font-medium text-ink-dim">
          {row.counterparty?.name || "Buyer"} · {KIND[row.kind] ?? row.kind} · {timeAgo(row.date)}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <StatusBadge status={row.status} />
          {toShip && row.shipByDate ? <ShipBy date={row.shipByDate} /> : null}
        </div>
      </div>
      <div className="text-right">
        <p className="text-lg font-semibold text-ink">{formatMoney(row.net ?? row.totalPaid)}</p>
        <p className="text-[11px] text-ink-dim">
          {row.ariesFee || row.stripeFee
            ? `after ${formatMoney((row.ariesFee ?? 0) + (row.stripeFee ?? 0))} fees`
            : `paid ${formatMoney(row.totalPaid)}`}
        </p>
        {row.transferStatus ? <p className="text-[11px] text-ink-dim">{PAYOUT_TEXT[row.transferStatus]}</p> : null}
        {row.orderId ? (
          <p className={cn("pt-1 text-xs font-medium", toShip ? "text-accent" : "text-ink-dim")}>
            {toShip ? "Ship it →" : "Details →"}
          </p>
        ) : null}
      </div>
    </Card>
  );

  if (row.tradeOfferId && !row.orderId) {
    return (
      <Link href="/trades/offers" className="block rounded-card focus-visible:outline-2 focus-visible:outline-accent">
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onOpen} disabled={!row.orderId} className="block w-full rounded-card text-left focus-visible:outline-2 focus-visible:outline-accent">
      {content}
    </button>
  );
}

/** Keeps the deadline in view, so an order never cancels itself unnoticed. */


function Stat({ label, value, loading, hint }: { label: string; value?: number; loading: boolean; hint?: string }) {
  return (
    <Card className="space-y-1">
      <p className="text-xs font-semibold text-ink-dim">{label}</p>
      {loading ? <Skeleton className="h-7 w-20" /> : <p className="text-xl font-semibold text-ink">{formatMoney(value ?? 0)}</p>}
      {hint ? <p className="text-[11px] text-ink-faint">{hint}</p> : null}
    </Card>
  );
}

/* ------------------------------------------------------------------------ */
/* Shipping one order                                                        */
/* ------------------------------------------------------------------------ */
