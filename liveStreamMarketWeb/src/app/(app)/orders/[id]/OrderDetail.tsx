"use client";

import Link from "next/link";
import { useState } from "react";
import { Container } from "@/components/layout/Page";
import { RefundDialog, REFUND_REASONS, ReviewDialog } from "@/components/orders/OrderActionsDialogs";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { ShipFromForm } from "@/components/shipping/ShipFromForm";
import { IconBox, IconCheck, IconChevronRight, IconStar, IconTruck } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney } from "@/lib/format";
import { orders, refunds, reviews } from "@/lib/resources";
import { displayName, hasDeliveryAddress, refId, refObject, type Order, type RefundRequest } from "@/lib/types";

/** "#ORD-1A2B3" — the same short number the app shows. */
export const orderNumber = (id: string) => `#ORD-${id.slice(-5).toUpperCase()}`;

const STEPS = ["Order placed", "Label created", "Shipped", "Delivered"] as const;

function stepOf(order: Order): number {
  if (order.deliveryStatus === "delivered") return 3;
  if (order.deliveryStatus === "shipped") return 2;
  if (order.shippingLabelUrl || order.trackingDetails?.trackingNumber) return 1;
  return 0;
}

/** Where the order stands while it waits on the seller, in plain words. */
function shipByLine(shipByDate?: string): string | undefined {
  if (!shipByDate) return undefined;
  const days = (new Date(shipByDate).getTime() - Date.now()) / 86_400_000;
  if (!Number.isFinite(days)) return undefined;
  if (days < 0) return "The shipping deadline has passed. This order will be cancelled and refunded automatically.";
  if (days < 1) return "The seller has until today to ship it.";
  const n = Math.ceil(days);
  return `The seller has ${n} ${n === 1 ? "day" : "days"} left to ship it.`;
}

export function OrderDetail({ orderId }: { orderId: string }) {
  return (
    <RequireAuth>
      <Detail orderId={orderId} />
    </RequireAuth>
  );
}

function Detail({ orderId }: { orderId: string }) {
  const { user } = useSession();
  const order = useApi((signal) => orders.get(orderId, signal), `order-${orderId}`);
  const refundList = useApi((signal) => refunds.mine(signal), `refunds-${orderId}`);
  const reviewList = useApi((signal) => reviews.forReference(orderId, signal), `order-reviews-${orderId}`);

  const [dialog, setDialog] = useState<"refund" | "review" | "deliver" | "address">();
  const [notice, setNotice] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string>();

  if (order.loading) {
    return (
      <Container className="space-y-4 pb-16 pt-8">
        <Skeleton className="h-40 w-full rounded-card-lg" />
        <Skeleton className="h-64 w-full rounded-card-lg" />
      </Container>
    );
  }

  const data = order.data;
  if (!data) {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconBox size={26} />}
          title="Order not found"
          description={order.error?.message ?? "It may have been removed."}
          action={<ButtonLink href="/orders" variant="secondary">Back to Purchases</ButtonLink>}
        />
      </Container>
    );
  }

  const product = refObject(data.productId);
  const seller = refObject(data.sellerId);
  const sellerId = refId(data.sellerId);
  const isBuyer = refId(data.buyerId) === user?._id;
  const cancelled = data.deliveryStatus === "cancelled";
  const step = stepOf(data);
  const image = mediaUrl(product?.images?.[0]);
  const waiting = !cancelled && step < 2 ? shipByLine(data.shipByDate) : undefined;

  // Refund: the newest request for this order decides what the buyer sees.
  const refund: RefundRequest | undefined = (refundList.data ?? [])
    .filter((r) => refId(r.orderId) === data._id)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const canRefund =
    isBuyer && data.paymentStatus === "paid" && !data.isGiveaway && (!refund || refund.status === "rejected");

  const myReview = (reviewList.data ?? []).find((r) => refId(r.reviewer) === user?._id);
  const canReview = isBuyer && data.deliveryStatus === "delivered" && !myReview && !reviewList.loading;
  const canConfirm = isBuyer && data.deliveryStatus === "shipped";

  // Newest first; with no checkpoints, only "placed" (or "cancelled") has really happened.
  const journey = [...(data.trackingDetails?.journeyUpdates ?? [])].reverse();
  // Seller checkpoints don't include the purchase itself, so it closes the list.
  const placedText = data.isGiveaway
    ? isBuyer ? "You won this in a live show giveaway." : "Given away in your live show."
    : data.chargeModel === "separate_transfers"
      ? "Payment confirmed. AREIS pays the seller after delivery."
      : "Payment confirmed and sent to the seller.";
  const placed = { status: "Order placed", description: placedText, timestamp: data.createdAt ?? "" };
  const timeline = journey.length
    ? journey.some((j) => /placed/i.test(j.status)) ? journey : [...journey, placed]
    : [
        cancelled
          ? { status: "Order cancelled", description: data.cancelReason || "This order has been cancelled.", timestamp: data.createdAt ?? "" }
          : {
              status: "Order placed",
              description: `${placedText}${waiting ? ` ${waiting}` : ""}`,
              timestamp: data.createdAt ?? "",
            },
      ];

  async function confirmDelivery() {
    setConfirming(true);
    setConfirmError(undefined);
    try {
      await orders.confirmDelivery(data!._id);
      setDialog(undefined);
      setNotice("Thanks for confirming. The order is marked delivered.");
      order.reload();
    } catch (e) {
      setConfirmError(errorMessage(e));
    } finally {
      setConfirming(false);
    }
  }

  const amounts = data.amountDetails ?? ({} as Order["amountDetails"]);
  const address = data.shippingAddress;
  const addressReady = hasDeliveryAddress(address);
  const hasLabel = Boolean(data.shipment?.shipmentId) && !data.shipment?.refundedAt;
  // A giveaway or win with no saved address: the seller cannot ship until the buyer adds one.
  const canSetAddress = isBuyer && !cancelled && data.deliveryStatus === "pending" && !hasLabel;
  const needsAddress = canSetAddress && !addressReady;

  return (
    <Container className="pb-16 pt-6">
      <nav className="mb-5 flex items-center gap-1.5 text-[13px] text-ink-dim">
        <Link href="/orders" className="hover:text-ink">Purchases</Link>
        <IconChevronRight size={14} />
        <span className="text-ink-muted">{orderNumber(data._id)}</span>
      </nav>

      {notice ? <Alert tone="success" className="mb-5">{notice}</Alert> : null}
      {needsAddress ? (
        <Alert tone="info" className="mb-5">
          <span className="block font-medium">Add your delivery address</span>
          <span className="block pt-0.5">
            {data.isGiveaway ? "You won this giveaway. " : ""}The seller can ship it as soon as you tell us where it goes.
          </span>
          <Button size="sm" className="mt-3" onClick={() => setDialog("address")}>Add address</Button>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="space-y-6">
          {/* Summary */}
          <Card className="flex flex-wrap items-start gap-4">
            <span className="size-24 shrink-0 overflow-hidden rounded-xl bg-surface-high">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote media host
                <img src={image} alt="" className="size-full object-cover" />
              ) : null}
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="text-lg font-semibold leading-snug text-ink">{product?.title ?? "Item"}</h1>
              <p className="text-[13px] text-ink-dim">
                {isBuyer ? <>From <Link href={`/u/${sellerId}`} className="text-ink-muted hover:text-ink">{displayName(seller)}</Link></> : <>Sold to {displayName(refObject(data.buyerId))}</>}
                {data.createdAt ? ` · ${formatDateTime(data.createdAt)}` : ""}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge tone={cancelled ? "danger" : data.deliveryStatus === "delivered" ? "success" : "accent"}>
                  {data.deliveryStatus}
                </Badge>
                {data.paymentStatus !== "paid" ? <Badge tone="danger">{data.paymentStatus}</Badge> : null}
                {data.purchaseType === "auction_win" && !data.isGiveaway ? <Badge>Auction win</Badge> : null}
                {data.purchaseType === "trade_swap" ? <Badge>Trade</Badge> : null}
                {data.isGiveaway ? <Badge tone="violet">Giveaway</Badge> : null}
              </div>
            </div>
            <p className="text-xl font-semibold text-ink">{formatMoney(amounts.totalPaid)}</p>
          </Card>

          {/* Progress */}
          <Card className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-medium text-ink">Tracking</h2>
              {data.trackingDetails?.estimatedDelivery && !cancelled ? (
                <span className="text-xs text-ink-dim">Estimated {data.trackingDetails.estimatedDelivery}</span>
              ) : null}
            </div>

            {cancelled ? (
              <Alert>{data.cancelReason || "This order was cancelled."} Any payment is refunded to the original card.</Alert>
            ) : (
              <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
                {STEPS.map((label, index) => {
                  const done = index <= step;
                  return (
                    <li key={label} className="space-y-2">
                      <span className={cn("block h-1.5 rounded-full", done ? "bg-accent" : "bg-white/[0.08]")} />
                      <span className={cn("block text-[11px] font-medium sm:text-xs", done ? "text-ink" : "text-ink-dim")}>
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}

            {data.trackingDetails?.trackingNumber ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-surface px-4 py-3">
                <IconTruck size={18} className="text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-ink-dim">{data.trackingDetails.carrier ?? "Carrier"}</p>
                  <p className="truncate font-mono text-sm text-ink">{data.trackingDetails.trackingNumber}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(data.trackingDetails!.trackingNumber!)}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Copy
                </button>
              </div>
            ) : waiting ? (
              <p className="text-sm text-ink-muted">{waiting}</p>
            ) : null}

            <ol className="relative space-y-5 border-l border-hairline pl-5">
              {timeline.map((entry, index) => (
                <li key={`${entry.status}-${index}`} className="relative">
                  <span
                    className={cn(
                      "absolute -left-[26px] top-1 size-3 rounded-full border-2",
                      index === 0 ? "border-accent bg-accent" : "border-hairline-strong bg-surface",
                    )}
                  />
                  <p className="text-sm font-medium text-ink">{entry.status}</p>
                  {entry.description ? <p className="text-[13px] text-ink-muted">{entry.description}</p> : null}
                  <p className="pt-0.5 text-[11px] text-ink-dim">
                    {[("location" in entry ? entry.location : undefined), entry.timestamp ? formatDateTime(entry.timestamp) : ""].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ol>
          </Card>

          {/* Refund state */}
          {isBuyer && refund ? <RefundNotice refund={refund} /> : null}
        </div>

        <div className="space-y-6">
          {/* Actions */}
          {isBuyer ? (
            <Card className="space-y-3">
              {canConfirm ? (
                <Button block onClick={() => setDialog("deliver")}>
                  <IconCheck size={16} /> I received it
                </Button>
              ) : null}
              {canReview ? (
                <Button block variant={canConfirm ? "secondary" : "primary"} onClick={() => setDialog("review")}>
                  <IconStar size={16} /> Review the seller
                </Button>
              ) : null}
              {myReview ? (
                <p className="flex items-center gap-2 text-sm text-ink-muted">
                  <IconStar size={16} className="text-gold" /> You rated this order {myReview.rating}/5.
                </p>
              ) : null}
              <ButtonLink href="/messages" block variant="secondary">
                Message the seller
              </ButtonLink>
              {canRefund ? (
                <Button block variant="ghost" className="text-danger hover:text-danger" onClick={() => setDialog("refund")}>
                  Request a refund
                </Button>
              ) : null}
            </Card>
          ) : (
            <Card className="space-y-2">
              <p className="text-sm text-ink-muted">You sold this item. Labels and shipping updates are on your sales page.</p>
              <ButtonLink href="/sell/sold" block variant="secondary">Open sold items</ButtonLink>
            </Card>
          )}

          {/* Payment */}
          <Card className="space-y-3">
            <h2 className="text-[15px] font-medium text-ink">Payment</h2>
            <dl className="space-y-2 text-sm">
              <Row label="Item">{formatMoney(amounts.itemSubtotal)}</Row>
              <Row label="Shipping">{amounts.shipping ? formatMoney(amounts.shipping) : data.bundledWithOrderId ? "Bundled" : formatMoney(0)}</Row>
              {amounts.taxes ? <Row label="Tax">{formatMoney(amounts.taxes)}</Row> : null}
              {amounts.processingFee ? <Row label="Processing">{formatMoney(amounts.processingFee)}</Row> : null}
              <div className="flex items-baseline justify-between border-t border-hairline pt-2.5">
                <dt className="font-semibold text-ink">Total</dt>
                <dd className="text-lg font-semibold text-ink">{formatMoney(amounts.totalPaid)}</dd>
              </div>
            </dl>
          </Card>

          {/* Address */}
          {addressReady ? (
            <Card className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-medium text-ink">Shipping to</h2>
                {canSetAddress ? (
                  <button type="button" onClick={() => setDialog("address")} className="text-xs font-medium text-accent hover:underline">
                    Change
                  </button>
                ) : null}
              </div>
              <address className="text-sm not-italic leading-relaxed text-ink-muted">
                {address!.street}
                <br />
                {[address!.city, address!.state, address!.postalCode].filter(Boolean).join(", ")}
                {address!.country ? <><br />{address!.country}</> : null}
              </address>
            </Card>
          ) : isBuyer && !cancelled ? (
            <Card className="space-y-2">
              <h2 className="text-[15px] font-medium text-ink">Shipping to</h2>
              <p className="text-sm text-ink-muted">No delivery address yet.</p>
              {canSetAddress ? <Button size="sm" variant="secondary" onClick={() => setDialog("address")}>Add address</Button> : null}
            </Card>
          ) : !isBuyer && !addressReady && !cancelled ? (
            <Card className="space-y-2">
              <h2 className="text-[15px] font-medium text-ink">Shipping to</h2>
              <p className="text-sm text-ink-muted">Waiting for the buyer to add their delivery address.</p>
            </Card>
          ) : null}
        </div>
      </div>

      <Dialog
        open={dialog === "deliver"}
        onClose={() => setDialog(undefined)}
        title="Confirm delivery"
        description="Have you received the package in good condition? This marks the order as delivered."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDialog(undefined)}>Cancel</Button>
            <Button loading={confirming} onClick={confirmDelivery}>Yes, I have it</Button>
          </div>
        }
      >
        {confirmError ? <Alert>{confirmError}</Alert> : <p className="text-sm text-ink-muted">After this you can review the seller.</p>}
      </Dialog>

      <Dialog
        open={dialog === "address"}
        onClose={() => setDialog(undefined)}
        title={addressReady ? "Change delivery address" : "Add delivery address"}
        description="The carrier checks it before it is saved. Items from the same show ship to it together."
      >
        <ShipFromForm
          nameLabel="Full name"
          submitLabel="Save address"
          savedText="Saved."
          save={(value) => orders.setAddress(data!._id, value)}
          onSaved={() => {
            setDialog(undefined);
            setNotice("Address saved. The seller can ship your order now.");
            order.reload();
          }}
        />
      </Dialog>

      <RefundDialog
        open={dialog === "refund"}
        orderId={data._id}
        onClose={() => setDialog(undefined)}
        onDone={() => {
          setDialog(undefined);
          setNotice("Refund requested. AREIS will review it and let you know.");
          refundList.reload();
        }}
      />

      <ReviewDialog
        open={dialog === "review"}
        orderId={data._id}
        sellerId={sellerId}
        sellerName={displayName(seller)}
        onClose={() => setDialog(undefined)}
        onDone={() => {
          setDialog(undefined);
          setNotice("Thanks. Your review is on the seller's profile.");
          reviewList.reload();
        }}
      />
    </Container>
  );
}

function RefundNotice({ refund }: { refund: RefundRequest }) {
  const reason = REFUND_REASONS.find((r) => r.value === refund.reason)?.label ?? refund.reason;
  const copy: Record<RefundRequest["status"], { tone: "info" | "success" | "danger"; text: string }> = {
    pending: { tone: "info", text: "Refund request under review by AREIS." },
    approved: {
      tone: "success",
      text: `Refund approved${refund.refundedAmount ? ` (${formatMoney(refund.refundedAmount)})` : ""}. The money is on its way back to your card.`,
    },
    rejected: {
      tone: "danger",
      text: `Refund declined${refund.decisionNote ? `: ${refund.decisionNote}` : "."} You can send a new request.`,
    },
    failed: { tone: "danger", text: "The refund could not be processed. AREIS is looking into it." },
  };
  const { tone, text } = copy[refund.status] ?? copy.pending;
  return (
    <Alert tone={tone}>
      <span className="block font-medium">{text}</span>
      <span className="block pt-0.5 text-xs opacity-80">Reason: {reason}</span>
    </Alert>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}
