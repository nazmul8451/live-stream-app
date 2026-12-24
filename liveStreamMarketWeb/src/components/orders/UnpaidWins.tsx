"use client";

import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { mediaUrl } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { UnpaidWin } from "@/lib/types";

/** "5h 12m left" — how long the buyer has before the lot is released. */
export function timeLeft(expiresAt: string | null | undefined, now = Date.now()): string | undefined {
  if (!expiresAt) return undefined;
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms)) return undefined;
  if (ms <= 0) return "Expiring now";
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours >= 1) return `${hours}h ${minutes % 60}m left`;
  return `${Math.max(1, minutes)}m left`;
}

/**
 * Auctions the buyer won without a saved card. Shown above the orders, since
 * the lot goes back to the seller if it is not paid within 24 hours.
 */
export function UnpaidWinsSection({ wins, error }: { wins: UnpaidWin[]; error?: string }) {
  if (error) return <Alert className="mb-6">Unpaid wins could not load: {error}</Alert>;
  if (wins.length === 0) return null;

  return (
    <section aria-labelledby="unpaid-wins" className="mb-8 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="unpaid-wins" className="text-[15px] font-semibold text-ink">
          Awaiting payment
          <span className="ml-2 text-sm font-medium text-ink-dim">{wins.length}</span>
        </h2>
        <p className="text-xs text-ink-dim">Unpaid wins go back to the seller after 24 hours.</p>
      </div>
      <ul className="space-y-3">
        {wins.map((win) => (
          <li key={win.paymentId || win.auctionItemId}>
            <UnpaidWinRow win={win} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function UnpaidWinRow({ win }: { win: UnpaidWin }) {
  const image = mediaUrl(win.productImage);
  const left = timeLeft(win.expiresAt);

  return (
    <Card className="flex flex-wrap items-center gap-4 border-gold/30 bg-gold/[0.04]">
      <span className="size-20 shrink-0 overflow-hidden rounded-xl bg-surface-high">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote media host
          <img src={image} alt="" className="size-full object-cover" />
        ) : null}
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{win.productTitle}</p>
        <p className="truncate text-xs font-medium text-ink-dim">
          {win.sellerName ? `From ${win.sellerName}` : "Auction win"}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Badge tone="warning">{win.confirming ? "Confirming payment" : "Unpaid"}</Badge>
          <Badge>Auction win</Badge>
          {left && !win.confirming ? (
            <span className="text-[11px] font-medium text-ink-dim">{left}</span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col items-end gap-2">
        <p className="text-lg font-semibold text-ink">{formatMoney(win.amount)} <span className="text-xs font-normal text-ink-dim">+ shipping</span></p>
        {win.confirming ? (
          <p className="max-w-44 text-right text-xs text-ink-dim">
            Paid. The order shows up here in a moment.
          </p>
        ) : win.paymentId ? (
          <ButtonLink href={`/orders/pay/${win.paymentId}`} size="sm">
            Pay now
          </ButtonLink>
        ) : win.checkoutUrl ? (
          <a
            href={win.checkoutUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-medium text-[#0f1220] hover:bg-accent/90"
          >
            Pay now
          </a>
        ) : null}
      </div>
    </Card>
  );
}
