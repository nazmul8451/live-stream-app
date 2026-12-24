"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { StripePayment } from "@/components/payment/StripePayment";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { IconCheck, IconSwap, IconTruck } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { ApiError, mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { trades } from "@/lib/resources";
import {
  displayName,
  refId,
  refObject,
  type Product,
  type TradeDetailData,
  type TradeParty,
  type TradePaymentIntent,
  type TradeShipment,
  type TradeStage,
} from "@/lib/types";

/** The path a trade takes through AREIS, in order (the app's trade status screen). */
const STEPS: Array<{ stage: TradeStage | "agreed"; title: string; text: string }> = [
  { stage: "agreed", title: "Agreed", text: "Both traders accepted. The items are reserved." },
  { stage: "awaiting_payment", title: "Both pay", text: "Each side pays the 4% trade fee, packing and shipping (and any cash)." },
  { stage: "awaiting_shipment", title: "Ship to AREIS", text: "Print your label and send your items to AREIS." },
  { stage: "in_authentication", title: "Authentication", text: "AREIS checks every item is real and as described." },
  { stage: "shipping_back", title: "On the way to you", text: "AREIS ships each trader the items they traded for." },
  { stage: "completed", title: "Completed", text: "Ownership has moved and any cash is released." },
];

const STAGE_LABEL: Record<string, string> = {
  awaiting_payment: "Waiting for payment",
  awaiting_shipment: "Ship to AREIS",
  in_authentication: "Being authenticated",
  shipping_back: "Shipping back",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function TradeDetail({ offerId }: { offerId: string }) {
  return (
    <RequireAuth>
      <Detail offerId={offerId} />
    </RequireAuth>
  );
}

function Detail({ offerId }: { offerId: string }) {
  const router = useRouter();
  const detail = useApi((signal) => trades.detail(offerId, signal), `trade-detail-${offerId}`);
  const [notice, setNotice] = useState<string>();

  const decline = useAction(async () => {
    await trades.decline(offerId);
    detail.reload();
  });

  if (detail.loading && !detail.data) {
    return (
      <Container className="pb-16">
        <PageHeader title="Trade" />
        <Skeleton className="h-80 w-full rounded-card-lg" />
      </Container>
    );
  }

  const trade = detail.data;
  if (!trade || !trade.myRole) {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconSwap size={26} />}
          title="Trade not found"
          description={detail.error?.message ?? "It may have been withdrawn, or it belongs to another account."}
          action={
            <Button variant="secondary" onClick={() => router.push("/trades/offers")}>
              Back to your trades
            </Button>
          }
        />
      </Container>
    );
  }

  const iAmSender = trade.myRole === "sender";
  const other = refObject(iAmSender ? trade.receiverId : trade.senderId);
  const myItems = (iAmSender ? trade.senderProductIds : trade.receiverProductIds) ?? [];
  const theirItems = (iAmSender ? trade.receiverProductIds : trade.senderProductIds) ?? [];
  // Signed from my side: positive means I add cash, negative means I receive it.
  const myCash = iAmSender ? trade.cashSupplement : -trade.cashSupplement;
  const stage = trade.status === "accepted" || trade.stage ? trade.stage ?? "awaiting_payment" : undefined;
  const cancelled = trade.status === "cancelled" || stage === "cancelled" || trade.status === "declined";
  const party = trade.settlement?.parties?.[0];
  const label = cancelled ? "Cancelled" : stage ? STAGE_LABEL[stage] ?? stage : trade.status;

  return (
    <Container className="pb-16">
      <PageHeader
        title={trade.tradeCode ? `Trade ${trade.tradeCode}` : "Trade details"}
        description={`With ${displayName(other)} · offered ${timeAgo(trade.createdAt)}`}
      />

      {notice ? <Alert tone="success" className="mb-5">{notice}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
        <div className="space-y-5">
          <Card className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-medium text-ink">The swap</h2>
              <Badge tone={cancelled ? "danger" : stage === "completed" ? "success" : "warning"}>{label}</Badge>
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
              <ItemList label="You give" items={myItems} />
              <IconSwap size={24} className="mx-auto mt-8 hidden text-ink-dim sm:block" />
              <ItemList label="You get" items={theirItems} />
            </div>
            {myCash !== 0 ? (
              <p className="rounded-card bg-white/[0.04] px-4 py-3 text-center text-sm font-medium text-ink">
                {myCash > 0 ? `You add ${formatMoney(myCash)}` : `${displayName(other)} adds ${formatMoney(-myCash)}`}
              </p>
            ) : null}
          </Card>

          {cancelled ? (
            <Alert>
              This trade was cancelled{trade.cancelReason ? `: ${trade.cancelReason}` : "."} Anything you paid is refunded to your card.
            </Alert>
          ) : stage ? (
            <Card className="space-y-4">
              <h2 className="text-[15px] font-medium text-ink">Where it is</h2>
              <Progress stage={stage} />
            </Card>
          ) : null}

          {!cancelled && myCash < 0 ? <PayoutCard tradeId={trade._id} /> : null}

          <Shipments shipments={trade.shipments ?? []} shipBy={trade.shipBy} />
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <Avatar user={other} size="md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{displayName(other)}</p>
                <p className="text-xs font-medium text-ink-dim">Trading partner</p>
              </div>
            </div>

            {!cancelled && stage ? (
              <Payment
                trade={trade}
                stage={stage}
                party={party}
                otherName={displayName(other)}
                onPaid={(message) => {
                  setNotice(message);
                  // The webhook marks it paid a moment after Stripe confirms.
                  setTimeout(() => detail.reload(), 2000);
                }}
              />
            ) : null}

            <Button variant="secondary" block onClick={() => router.push(`/messages?user=${refId(other ? other : undefined)}`)}>
              Message {displayName(other).split(" ")[0]}
            </Button>

            {trade.status === "pending" ? (
              <Button variant="ghost" block loading={decline.pending} onClick={() => void decline.run()}>
                Cancel this offer
              </Button>
            ) : null}
            {decline.error ? <Alert>{decline.error}</Alert> : null}
          </Card>
        </div>
      </div>
    </Container>
  );
}

/** This trader's money on the trade: pay their side, then any later shipping difference. */
function Payment({
  trade,
  stage,
  party,
  otherName,
  onPaid,
}: {
  trade: TradeDetailData;
  stage: TradeStage;
  party?: TradeParty;
  otherName: string;
  onPaid: (message: string) => void;
}) {
  const [intent, setIntent] = useState<{ kind: "side" | "extra"; data: TradePaymentIntent }>();
  const [busy, setBusy] = useState<"side" | "extra">();
  const [error, setError] = useState<string>();
  const [needsAddress, setNeedsAddress] = useState(false);

  const iPaid = party?.status === "paid";
  const extraDue = party?.extraDue ?? 0;

  async function start(kind: "side" | "extra") {
    setBusy(kind);
    setError(undefined);
    setNeedsAddress(false);
    try {
      const result = kind === "side" ? await trades.payMySide(trade._id) : await trades.payExtra(trade._id);
      if (result?.clientSecret) {
        setIntent({ kind, data: result as TradePaymentIntent });
      } else {
        onPaid(kind === "side" ? "Your side is paid. Waiting for the other trader." : "Nothing is due on this trade.");
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) setNeedsAddress(true);
      else setError(errorMessage(failure));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-3">
      {stage === "awaiting_payment" && !iPaid ? (
        <>
          <Button size="lg" block loading={busy === "side"} onClick={() => void start("side")}>
            Pay my side
          </Button>
          <p className="text-xs leading-relaxed text-ink-dim">
            Covers the 4% trade fee, packing, shipping to AREIS and back, and any cash you add.
            {trade.paymentDueAt ? ` Due by ${formatDateTime(trade.paymentDueAt)}.` : ""}
          </p>
        </>
      ) : stage === "awaiting_payment" && iPaid ? (
        <p className="rounded-card bg-white/[0.04] px-4 py-3 text-[13px] font-medium text-ink-muted">
          <IconCheck size={14} className="mr-1.5 inline text-success" />
          You paid {party?.totalAmount ? formatMoney(party.totalAmount) : "your side"}. Waiting for {otherName} to pay
          {trade.paymentDueAt ? ` by ${formatDateTime(trade.paymentDueAt)}` : ""}. If they don&apos;t, you get it all back.
        </p>
      ) : iPaid && party?.totalAmount ? (
        <p className="text-[13px] text-ink-muted">
          <IconCheck size={14} className="mr-1.5 inline text-success" />
          You paid {formatMoney(party.totalAmount)} for this trade.
        </p>
      ) : null}

      {extraDue > 0 ? (
        <div className="space-y-2 rounded-card border border-gold/30 bg-gold/[0.06] p-4">
          <p className="text-sm font-medium text-ink">
            {party?.extraReason === "return_shipping" ? "Return shipping" : "Shipping difference"}: {formatMoney(extraDue)}
          </p>
          <p className="text-xs text-ink-muted">
            {party?.extraReason === "return_shipping"
              ? "Shipping your items back to you after the trade was cancelled."
              : "Your label cost more than the estimate you paid at the start."}
          </p>
          <Button size="sm" loading={busy === "extra"} onClick={() => void start("extra")}>
            Pay {formatMoney(extraDue)}
          </Button>
        </div>
      ) : null}

      {needsAddress ? (
        <Alert>
          Your label and the items coming back to you need a shipping address.{" "}
          <Link href="/settings#ship-from" className="font-semibold underline">Add your address</Link>, then pay again.
        </Alert>
      ) : null}
      {error ? <Alert>{error}</Alert> : null}

      {intent ? (
        <Dialog
          open
          onClose={() => setIntent(undefined)}
          title={intent.kind === "side" ? "Pay for this trade" : "Pay the shipping difference"}
          description="AREIS holds this until the trade completes. If the other trader never pays, you get all of it back."
        >
          <div className="space-y-5">
            {intent.kind === "side" ? <Breakdown data={intent.data} /> : null}
            <StripePayment
              intent={{
                clientSecret: intent.data.clientSecret,
                paymentIntentId: intent.data.paymentIntentId,
                publishableKey: intent.data.publishableKey,
              }}
              total={intent.data.totalAmount}
              onPaid={async () => {
                const kind = intent.kind;
                setIntent(undefined);
                onPaid(
                  kind === "side"
                    ? "Payment received. Your shipping label appears here once both traders have paid."
                    : "Thanks, the shipping difference is paid.",
                );
              }}
            />
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function Breakdown({ data }: { data: TradePaymentIntent }) {
  const net = (data.feeAmount ?? 0) + (data.cashAmount ?? 0) + (data.materialFee ?? 0) + (data.shippingAmount ?? 0);
  const rows: Array<[string, number]> = [
    ["Trade fee (4%)", data.feeAmount ?? 0],
    ...((data.cashAmount ?? 0) > 0 ? [["Cash you add (held until done)", data.cashAmount ?? 0] as [string, number]] : []),
    ["Packing material", data.materialFee ?? 0],
    ["Shipping (to AREIS and back)", data.shippingAmount ?? 0],
    ["Card processing", Math.max(0, Math.round((data.totalAmount - net) * 100) / 100)],
  ];
  return (
    <dl className="space-y-2 rounded-xl border border-hairline p-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="text-ink">{formatMoney(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-hairline pt-2">
        <dt className="font-semibold text-ink">Total</dt>
        <dd className="font-semibold text-ink">{formatMoney(data.totalAmount)}</dd>
      </div>
    </dl>
  );
}

function Progress({ stage }: { stage: TradeStage }) {
  const current = Math.max(0, STEPS.findIndex((s) => s.stage === stage));
  return (
    <ol className="relative space-y-4 border-l border-hairline pl-5">
      {STEPS.map((step, index) => {
        const done = index < current || stage === "completed";
        const active = index === current && stage !== "completed";
        return (
          <li key={step.stage} className="relative">
            <span
              className={cn(
                "absolute -left-[26px] top-1 size-3 rounded-full border-2",
                done ? "border-success bg-success" : active ? "border-accent bg-accent" : "border-hairline-strong bg-surface",
              )}
            />
            <p className={cn("text-sm font-medium", done || active ? "text-ink" : "text-ink-dim")}>{step.title}</p>
            <p className="text-[13px] text-ink-dim">{step.text}</p>
          </li>
        );
      })}
    </ol>
  );
}

/** This trader's labels: to AREIS (print it), back from AREIS, or a return. */
function Shipments({ shipments, shipBy }: { shipments: TradeShipment[]; shipBy?: string }) {
  const live = shipments.filter((s) => s.status !== "voided" && s.status !== "quoted");
  if (live.length === 0) return null;
  const title: Record<TradeShipment["leg"], string> = {
    inbound: "Your items → AREIS",
    outbound: "AREIS → you",
    return: "Return to you",
  };
  return (
    <Card className="space-y-3">
      <h2 className="text-[15px] font-medium text-ink">Shipping</h2>
      {live.map((s, index) => (
        <div key={`${s.leg}-${index}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline px-4 py-3">
          <IconTruck size={18} className="text-ink-muted" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">{title[s.leg]}</p>
            <p className="truncate text-xs text-ink-dim">
              {[s.carrier, s.trackingCode, s.status === "delivered" ? "Delivered" : s.status === "in_transit" ? "In transit" : "Label ready"]
                .filter(Boolean)
                .join(" · ")}
              {s.leg === "inbound" && shipBy && s.status === "purchased" ? ` · ship by ${formatDateTime(shipBy)}` : ""}
            </p>
          </div>
          {s.leg === "inbound" && s.labelUrl ? (
            <a
              href={mediaUrl(s.labelUrl)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-[#0f1220] hover:bg-accent/90"
            >
              Print label
            </a>
          ) : null}
        </div>
      ))}
    </Card>
  );
}

function ItemList({ label, items }: { label: string; items: Product[] }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-ink-dim">{label}</p>
      {items.length === 0 ? (
        <p className="rounded-xl bg-white/[0.04] px-3 py-6 text-center text-xs text-ink-dim">Cash only</p>
      ) : (
        <ul className="space-y-2">
          {items.map((product) => {
            const image = mediaUrl(product?.images?.[0]);
            return (
              <li key={product._id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-2">
                <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-high">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- remote media host
                    <img src={image} alt="" className="size-full object-cover" />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2 block text-xs font-medium text-ink">{product?.title ?? "Item"}</span>
                  <span className="block text-xs text-ink-dim">{formatMoney(product?.estValue ?? product?.buyNowPrice)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Cash this trader receives needs somewhere to land (client feedback #1):
 * Stripe payouts, set up once. Re-checks when the tab comes back into focus,
 * since Stripe's form opens in a new tab.
 */
function PayoutCard({ tradeId }: { tradeId: string }) {
  const state = useApi((signal) => trades.payoutState(tradeId, signal), `trade-payout-${tradeId}`);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const { reload } = state;

  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);

  const data = state.data;
  if (!data) return null;
  const amount = data.waitingAmount > 0 ? data.waitingAmount : data.tradeCashIn;
  if (!(amount > 0)) return null;

  if (data.ready) {
    return (
      <Alert tone="success">
        Payouts are set up. The {formatMoney(amount)} from this trade goes to your bank when the trade completes.
      </Alert>
    );
  }

  async function open() {
    // Open the tab inside the click itself: Safari and others block a tab
    // opened later, after the link has been fetched.
    const tab = window.open("", "_blank");
    setOpening(true);
    setError(undefined);
    try {
      const link = await trades.payoutSetupLink();
      if (!link?.url) throw new Error("Stripe did not return a link. Please try again.");
      if (tab) {
        tab.opener = null;
        tab.location.href = link.url;
      } else {
        window.location.href = link.url;
      }
    } catch (failure) {
      tab?.close();
      setError(errorMessage(failure));
    } finally {
      setOpening(false);
    }
  }

  return (
    <Card className="space-y-3 border-amber-400/40">
      <h2 className="text-[15px] font-medium text-ink">
        {data.waitingAmount > 0
          ? `${formatMoney(amount)} is waiting for you`
          : `You receive ${formatMoney(amount)} in this trade`}
      </h2>
      <p className="text-[13px] leading-relaxed text-ink-muted">
        To be paid, add your bank details with Stripe, our payment partner. It takes a few minutes and only
        needs doing once. Come back to this tab when you are done.
      </p>
      {error ? <Alert>{error}</Alert> : null}
      <Button onClick={open} loading={opening}>
        {data.started ? "Continue payout setup" : "Set up payouts"}
      </Button>
    </Card>
  );
}
