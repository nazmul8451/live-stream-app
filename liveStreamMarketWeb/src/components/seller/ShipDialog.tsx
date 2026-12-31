"use client";

import { useState } from "react";
import { ShipFromForm } from "@/components/shipping/ShipFromForm";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Skeleton } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { IconTruck } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney } from "@/lib/format";
import { orders } from "@/lib/resources";
import { displayName, hasDeliveryAddress, refObject, type HistoryRow } from "@/lib/types";

/** Where the seller's money is, on sales AREIS charged. */
export const PAYOUT_TEXT: Record<NonNullable<HistoryRow["transferStatus"]>, string> = {
  held: "AREIS sends your money after delivery.",
  pending: "Your payout is being sent.",
  transferred: "Sent to your Stripe balance.",
  reversed: "Refunded, so there is no payout.",
  failed: "Your payout is delayed. AREIS will try again.",
};

export type ShipDialogRow = Pick<
  HistoryRow,
  "title" | "ariesFee" | "net" | "stripeFee" | "refundedAmount" | "transferStatus"
> & {
  date?: string;
  counterparty?: { name?: string };
  /** A show's box: every item under this one label, listed instead of one order's money. */
  boxItems?: Array<{ title: string; soldPrice: number }>;
  /** Set for a show's box (any order in it may carry the address); otherwise read from the order. */
  needsAddress?: boolean;
};

const SERVICES = [
  [undefined, "Cheapest", "Usually USPS Ground Advantage, 2–5 days"],
  ["Priority", "Priority Mail", "1–3 days"],
] as const;

/**
 * The shipping step for one order: buy the label, print it, void it if plans
 * change, or mark it shipped with your own tracking.
 */
export function ShipDialog({
  orderId,
  row,
  onClose,
  onChanged,
}: {
  orderId: string;
  /** Heading and money lines; a sale row from Sold items, or a show's box. */
  row: ShipDialogRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const detail = useApi((signal) => orders.get(orderId, signal), `order-${orderId}`);
  const order = detail.data;
  const [service, setService] = useState<string>();
  const [busy, setBusy] = useState<"buy" | "void" | "mark">();
  const [error, setError] = useState<string>();
  const [needsAddress, setNeedsAddress] = useState(false);
  const [manual, setManual] = useState(false);
  const [carrier, setCarrier] = useState("USPS");
  const [tracking, setTracking] = useState("");

  const shipment = order?.shipment;
  const hasLabel = Boolean(shipment?.shipmentId) && !shipment?.refundedAt;
  const delivery = order?.deliveryStatus ?? "pending";
  const paid = order?.paymentStatus === "paid";
  const canBuy = paid && !hasLabel && delivery === "pending" && !order?.bundledWithOrderId;
  const canVoid = hasLabel && (shipment?.trackingStatus ?? "pre_transit") === "pre_transit";
  const canMarkShipped = paid && delivery === "pending";
  // A giveaway winner (or a win with no saved address) has not said where it goes yet.
  const waitingForAddress = !hasLabel && delivery === "pending" && (row.needsAddress ?? !hasDeliveryAddress(order?.shippingAddress));

  async function run(kind: "buy" | "void" | "mark", task: () => Promise<unknown>) {
    setBusy(kind);
    setError(undefined);
    try {
      await task();
      detail.reload();
      onChanged();
      return true;
    } catch (failure) {
      const message = errorMessage(failure);
      if (kind === "buy" && /ship.?from|shipping address|from address/i.test(message)) setNeedsAddress(true);
      else setError(message);
      return false;
    } finally {
      setBusy(undefined);
    }
  }

  const buy = () => run("buy", () => orders.buyLabel(orderId, service));

  return (
    <Dialog open onClose={onClose} size="lg" title={row.title} description={`Sold to ${row.counterparty?.name || "a buyer"} · ${formatDateTime(row.date)}`}>
      {detail.loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : detail.error || !order ? (
        <Alert>{detail.error?.message ?? "This order could not be loaded."}</Alert>
      ) : needsAddress ? (
        <div className="space-y-4">
          <Alert tone="info">Add the address your packages ship from. The label is made as soon as it is saved.</Alert>
          <ShipFromForm
            submitLabel="Save and get label"
            onSaved={() => {
              setNeedsAddress(false);
              void buy();
            }}
          />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Info title="Ship to">
              <p className="font-medium text-ink">{displayName(refObject(order.buyerId))}</p>
              {waitingForAddress ? (
                <p>No delivery address yet.</p>
              ) : (
                <>
                  <p>{order.shippingAddress?.street}</p>
                  <p>
                    {[order.shippingAddress?.city, order.shippingAddress?.state, order.shippingAddress?.postalCode].filter(Boolean).join(", ")}
                  </p>
                  <p>{order.shippingAddress?.country}</p>
                </>
              )}
            </Info>
            {row.boxItems?.length ? (
              <Info title="In this box">
                {row.boxItems.map((item, index) => (
                  <Line key={index} label={item.title} value={item.soldPrice ? formatMoney(item.soldPrice) : "Giveaway"} />
                ))}
                <Line label="Box total" value={formatMoney(row.boxItems.reduce((sum, item) => sum + (item.soldPrice || 0), 0))} strong />
              </Info>
            ) : (
            <Info title="Money">
              <Line label="Item" value={formatMoney(order.amountDetails?.itemSubtotal)} />
              <Line label="Shipping paid" value={formatMoney(order.amountDetails?.shipping)} />
              {row.ariesFee ? <Line label="AREIS fee" value={`−${formatMoney(row.ariesFee)}`} /> : null}
              {row.stripeFee ? <Line label="Card processing fee" value={`−${formatMoney(row.stripeFee)}`} /> : null}
              {row.refundedAmount ? <Line label="Refunded to buyer" value={formatMoney(row.refundedAmount)} /> : null}
              <Line label="You keep" value={formatMoney(row.net ?? order.amountDetails?.totalPaid)} strong />
              {row.transferStatus ? <p className="pt-1 text-xs text-ink-dim">{PAYOUT_TEXT[row.transferStatus]}</p> : null}
            </Info>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={delivery === "pending" && paid ? "paid" : delivery} />
            {order.shipByDate && delivery === "pending" ? <ShipBy date={order.shipByDate} /> : null}
            {order.shippingWeight ? <span className="text-xs text-ink-dim">· {order.shippingWeight} lb</span> : null}
          </div>

          {order.bundledWithOrderId ? (
            <Alert tone="info">This order ships in the same box as an earlier order from this buyer. Use that order&apos;s label.</Alert>
          ) : null}

          {/* Label */}
          {hasLabel ? (
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">Shipping label ready</p>
                  <p className="text-xs text-ink-dim">
                    {[shipment?.carrier, shipment?.service].filter(Boolean).join(" · ")}
                    {order.trackingDetails?.trackingNumber ? ` · ${order.trackingDetails.trackingNumber}` : ""}
                  </p>
                  {shipment?.test || shipment?.provider === "mock" ? (
                    <p className="pt-1 text-xs font-medium text-gold">Test label, not real postage. Do not mail with it.</p>
                  ) : null}
                </div>
                {order.shippingLabelUrl ? (
                  <a href={mediaUrl(order.shippingLabelUrl)} target="_blank" rel="noreferrer noopener" className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-[#0f1220] hover:bg-[#9daaff]">
                    Print label
                  </a>
                ) : null}
              </div>
              <p className="text-xs leading-relaxed text-ink-dim">Stick it on the package and drop it at the post office. Tracking updates the buyer automatically.</p>
              {canVoid ? (
                <Button size="sm" variant="ghost" loading={busy === "void"} onClick={() => void run("void", () => orders.voidLabel(orderId))}>
                  Void label and get the postage back
                </Button>
              ) : null}
            </Card>
          ) : canBuy && waitingForAddress ? (
            <Alert tone="info">
              Waiting for {row.counterparty?.name || "the buyer"} to add a delivery address. They have been asked to, and you get a notification when they do. Then you can get the label here.
            </Alert>
          ) : canBuy ? (
            <Card className="space-y-3">
              <p className="text-sm font-semibold text-ink">Get a shipping label</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {SERVICES.map(([value, label, text]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setService(value)}
                    aria-pressed={service === value}
                    className={cn(
                      "rounded-xl border-2 p-3 text-left transition-colors",
                      service === value ? "border-accent bg-accent/[0.07]" : "border-hairline hover:border-hairline-strong",
                    )}
                  >
                    <span className="block text-sm font-semibold text-ink">{label}</span>
                    <span className="block text-xs text-ink-dim">{text}</span>
                  </button>
                ))}
              </div>
              <Button loading={busy === "buy"} onClick={() => void buy()}>
                Get label
              </Button>
              <p className="text-[11px] leading-relaxed text-ink-faint">The label uses your ship-from address and the item&apos;s weight and package. You can void it until the carrier scans the package.</p>
            </Card>
          ) : null}

          {/* Shipping it yourself */}
          {canMarkShipped && !hasLabel && !waitingForAddress ? (
            manual ? (
              <Card className="space-y-3">
                <p className="text-sm font-semibold text-ink">Shipped it another way?</p>
                <div className="grid grid-cols-[120px_1fr] gap-3">
                  <Field label="Carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)} />
                  <Field label="Tracking number" value={tracking} onChange={(event) => setTracking(event.target.value)} placeholder="9400…" />
                </div>
                <div className="flex gap-2">
                  <Button
                    loading={busy === "mark"}
                    disabled={tracking.trim().length < 5}
                    onClick={() =>
                      void run("mark", () =>
                        orders.addJourney(orderId, {
                          status: "Shipped",
                          description: `Shipped with ${carrier.trim() || "carrier"}, tracking ${tracking.trim()}`,
                          deliveryStatus: "shipped",
                        }),
                      ).then((ok) => ok && setManual(false))
                    }
                  >
                    Mark as shipped
                  </Button>
                  <Button variant="ghost" onClick={() => setManual(false)}>
                    Cancel
                  </Button>
                </div>
              </Card>
            ) : (
              <button type="button" onClick={() => setManual(true)} className="text-xs font-medium text-ink-dim underline-offset-2 hover:text-ink hover:underline">
                Shipping with your own label? Add tracking instead
              </button>
            )
          ) : null}

          {error ? <Alert>{error}</Alert> : null}

          {/* Tracking history */}
          {(order.trackingDetails?.journeyUpdates?.length ?? 0) > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-dim">Tracking</p>
              <ol className="space-y-3 border-l border-hairline pl-4">
                {[...(order.trackingDetails?.journeyUpdates ?? [])].reverse().map((step, i) => (
                  <li key={`${step.timestamp}-${i}`} className="relative">
                    <span className={cn("absolute -left-[21px] top-1 size-2.5 rounded-full", i === 0 ? "bg-accent" : "bg-hairline-strong")} />
                    <p className="text-sm font-medium text-ink">{step.status}</p>
                    <p className="text-xs text-ink-dim">
                      {step.description}
                      {step.location ? ` · ${step.location}` : ""} · {formatDateTime(step.timestamp)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 rounded-xl border border-hairline p-3.5 text-[13px] leading-relaxed text-ink-muted">
      <p className="pb-1 text-xs font-semibold text-ink-dim">{title}</p>
      {children}
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <p className="flex justify-between gap-3">
      <span className="min-w-0 truncate">{label}</span>
      <span className={cn("shrink-0", strong ? "font-semibold text-ink" : "text-ink-muted")}>{value}</span>
    </p>
  );
}

export function ShipBy({ date }: { date: string }) {
  const hours = (new Date(date).getTime() - new Date().getTime()) / 3_600_000;
  const days = Math.ceil(hours / 24);
  const tone = hours <= 0 ? "text-danger" : hours <= 24 ? "text-gold" : "text-ink-dim";
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", tone)}>
      <IconTruck size={14} />
      {hours <= 0
        ? "Deadline passed: this order will be cancelled and refunded"
        : hours <= 24
          ? "Ship today to keep this order"
          : `Ship within ${days} ${days === 1 ? "day" : "days"}`}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, "warning" | "accent" | "success" | "neutral"]> = {
    paid: ["To ship", "warning"],
    shipped: ["Shipped", "accent"],
    delivered: ["Delivered", "success"],
    refunded: ["Refunded", "neutral"],
  };
  const [label, tone] = map[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}
