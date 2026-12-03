"use client";

import Link from "next/link";
import { useState } from "react";
import { Container } from "@/components/layout/Page";
import { timeLeft } from "@/components/orders/UnpaidWins";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { ShipDialog } from "@/components/seller/ShipDialog";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconBox, IconChevronRight, IconTruck } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { showShipping } from "@/lib/resources";
import type { ShowShipment } from "@/lib/types";

export function ShowShipping({ streamId }: { streamId: string }) {
  return (
    <RequireAuth>
      <Shipping streamId={streamId} />
    </RequireAuth>
  );
}

/**
 * One finished show's packing list: a box per buyer with every item they
 * paid for, the label for that box, and the winners who still owe.
 */
function Shipping({ streamId }: { streamId: string }) {
  const data = useApi((signal) => showShipping.forShow(streamId, signal), `show-shipping-${streamId}`);
  const [open, setOpen] = useState<ShowShipment>();

  const show = data.data?.show;
  const boxes = data.data?.shipments ?? [];
  const awaiting = data.data?.awaitingPayment ?? [];
  const toLabel = boxes.filter((b) => !b.labelUrl && !b.needsAddress && (b.deliveryStatus ?? "pending") === "pending").length;
  const revenue = boxes.reduce((sum, b) => sum + (b.total || 0), 0);
  const owed = awaiting.reduce((sum, w) => sum + (w.amount || 0), 0);

  return (
    <Container className="pb-16 pt-6">
      <nav className="mb-5 flex items-center gap-1.5 text-[13px] text-ink-dim">
        <Link href="/sell/shows" className="hover:text-ink">Ship your shows</Link>
        <IconChevronRight size={14} />
        <span className="truncate text-ink-muted">{show?.title ?? "Show"}</span>
      </nav>

      {data.loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-card" />
          <Skeleton className="h-40 w-full rounded-card" />
        </div>
      ) : data.error ? (
        <Alert>{data.error.message}</Alert>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3 pb-6">
            <div>
              <h1 className="text-2xl font-semibold text-ink">{show?.title || "Live show"}</h1>
              {show?.endedAt ? <p className="pt-1 text-sm text-ink-dim">Ended {formatDateTime(show.endedAt)}</p> : null}
            </div>
            <Button variant="secondary" size="sm" onClick={() => data.reload()}>
              Refresh
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 pb-8 lg:grid-cols-4">
            <Stat label="Boxes" value={String(boxes.length)} />
            <Stat label="Need a label" value={String(toLabel)} tone={toLabel ? "warning" : undefined} />
            <Stat label="Paid" value={formatMoney(revenue)} />
            <Stat label="Awaiting payment" value={formatMoney(owed)} tone={awaiting.length ? "warning" : undefined} />
          </div>

          {awaiting.length ? (
            <section className="mb-8 space-y-3" aria-labelledby="awaiting">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="awaiting" className="text-[15px] font-semibold text-gold">Awaiting payment · {awaiting.length}</h2>
                <p className="text-xs text-ink-dim">Paid items move into a box below. An expired win frees the item to sell again.</p>
              </div>
              <ul className="space-y-2">
                {awaiting.map((win) => (
                  <li key={win.paymentId}>
                    <Card className="flex items-center gap-3 border-gold/25 bg-gold/[0.04] py-3">
                      <Thumb src={win.productImage} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{win.productTitle}</span>
                        <span className="block truncate text-xs text-ink-dim">
                          {[win.winnerName || "Winner", win.confirming ? "confirming payment" : timeLeft(win.expiresAt)?.replace("left", "to pay")]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-ink">{formatMoney(win.amount)}</span>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="boxes" className="space-y-3">
            <h2 id="boxes" className="text-[15px] font-semibold text-ink">Boxes · {boxes.length}</h2>
            {boxes.length === 0 ? (
              <EmptyState
                icon={<IconBox size={26} />}
                title="Nothing paid in this show yet"
                description={awaiting.length ? "Boxes appear here as winners pay." : "No lot sold in this show."}
                action={<ButtonLink href="/sell/shows" variant="secondary">Other shows</ButtonLink>}
              />
            ) : (
              <ul className="space-y-3">
                {boxes.map((box) => (
                  <li key={box.orderId}>
                    <BoxCard box={box} onShip={() => setOpen(box)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {open ? (
        <ShipDialog
          orderId={open.orderId}
          row={{
            title: `${open.buyerName}'s box · ${open.items.length} ${open.items.length === 1 ? "item" : "items"}`,
            counterparty: { name: open.buyerName },
            date: show?.endedAt,
            boxItems: open.items,
            needsAddress: open.needsAddress,
          }}
          onClose={() => setOpen(undefined)}
          onChanged={() => data.reload()}
        />
      ) : null}
    </Container>
  );
}

function BoxCard({ box, onShip }: { box: ShowShipment; onShip: () => void }) {
  const status = box.deliveryStatus ?? "pending";
  const shipped = status === "shipped" || status === "delivered";
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{box.buyerName}</p>
          <p className="text-xs text-ink-dim">
            {box.items.length} {box.items.length === 1 ? "item" : "items"} · {formatMoney(box.total)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {shipped ? (
            <Badge tone={status === "delivered" ? "success" : "accent"}>{status}</Badge>
          ) : box.labelUrl ? (
            <Badge tone="accent">Label ready</Badge>
          ) : box.needsAddress ? (
            <Badge tone="neutral">Waiting for address</Badge>
          ) : (
            <Badge tone="warning">Needs a label</Badge>
          )}
        </div>
      </div>

      <ul className="divide-y divide-hairline rounded-xl border border-hairline">
        {box.items.map((item) => (
          <li key={item.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
            <span className="min-w-0">
              <span className="block truncate text-sm text-ink">{item.title}</span>
              {item.soldPrice === 0 ? <span className="block text-xs text-ink-dim">Giveaway</span> : null}
            </span>
            <span className="shrink-0 text-sm font-medium text-ink-muted">{formatMoney(item.soldPrice)}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3">
        {box.trackingNumber ? (
          <span className="flex items-center gap-1.5 font-mono text-xs text-ink-muted">
            <IconTruck size={14} /> {box.trackingNumber}
          </span>
        ) : null}
        <span className="ml-auto flex gap-2">
          {box.labelUrl ? (
            <a
              href={mediaUrl(box.labelUrl)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-9 items-center rounded-lg border border-hairline px-3.5 text-[13px] font-medium text-ink hover:bg-white/[0.06]"
            >
              Print label
            </a>
          ) : null}
          <Button size="sm" variant={box.labelUrl || shipped || box.needsAddress ? "secondary" : "primary"} onClick={onShip}>
            {shipped ? "Tracking" : box.labelUrl ? "Manage" : box.needsAddress ? "Details" : "Get label"}
          </Button>
        </span>
      </div>
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div className="rounded-xl border border-hairline bg-surface px-4 py-3">
      <p className="text-xs text-ink-dim">{label}</p>
      <p className={`pt-1 text-xl font-semibold tabular-nums ${tone === "warning" ? "text-gold" : "text-ink"}`}>{value}</p>
    </div>
  );
}

function Thumb({ src }: { src?: string }) {
  const url = mediaUrl(src);
  return (
    <span className="size-11 shrink-0 overflow-hidden rounded-lg bg-surface-high">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={url} alt="" className="size-full object-cover" />
      ) : null}
    </span>
  );
}
