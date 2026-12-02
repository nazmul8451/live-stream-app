"use client";

import Link from "next/link";
import { Container, PageHeader } from "@/components/layout/Page";
import { REFUND_REASONS } from "@/components/orders/OrderActionsDialogs";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconShield } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { refunds } from "@/lib/resources";
import { displayName, refId, refObject, type DisputeRecord, type RefundRequest } from "@/lib/types";

const orderNumber = (id: string) => `#ORD-${id.slice(-5).toUpperCase()}`;

const STATUS: Record<RefundRequest["status"], { tone: "warning" | "success" | "neutral" | "danger"; label: string }> = {
  pending: { tone: "warning", label: "Under review" },
  approved: { tone: "success", label: "Refunded" },
  rejected: { tone: "neutral", label: "Declined" },
  failed: { tone: "danger", label: "Refund failed" },
};

/** Stripe's dispute statuses in plain words. */
const DISPUTE: Record<string, { tone: "warning" | "success" | "danger" | "neutral"; label: string }> = {
  warning_needs_response: { tone: "warning", label: "Needs your response" },
  needs_response: { tone: "warning", label: "Needs your response" },
  warning_under_review: { tone: "neutral", label: "Under review" },
  under_review: { tone: "neutral", label: "Under review" },
  won: { tone: "success", label: "Won" },
  lost: { tone: "danger", label: "Lost" },
  warning_closed: { tone: "neutral", label: "Closed" },
};

export default function SellerRefundsPage() {
  return (
    <RequireAuth>
      <SellerRefunds />
    </RequireAuth>
  );
}

/**
 * The seller's side of refunds: what buyers have asked for on their sales and
 * any card chargebacks. ARIES decides refunds; an approved one comes out of
 * the seller's Stripe balance, so this is where they see why.
 */
function SellerRefunds() {
  const requests = useApi((signal) => refunds.forSeller(signal), "seller-refunds");
  const disputes = useApi((signal) => refunds.disputes(signal), "seller-disputes");
  const list = requests.data ?? [];
  const open = list.filter((r) => r.status === "pending").length;
  const refunded = list.filter((r) => r.status === "approved").reduce((sum, r) => sum + (r.refundedAmount ?? r.requestedAmount ?? 0), 0);

  return (
    <Container className="pb-16">
      <PageHeader
        title="Refunds and disputes"
        description="Buyers ask ARIES for refunds; ARIES reviews each one. An approved refund is taken from your Stripe balance."
        action={
          <Link href="/sell/sold" className="text-sm font-medium text-accent hover:underline">
            Sold items
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 pb-8 lg:grid-cols-3">
        <Stat label="Under review" value={String(open)} tone={open ? "warning" : undefined} />
        <Stat label="Refunded" value={formatMoney(refunded)} />
        <Stat label="Chargebacks" value={String(disputes.data?.length ?? 0)} />
      </div>

      <section aria-labelledby="refund-requests" className="space-y-3">
        <h2 id="refund-requests" className="text-[15px] font-semibold text-ink">Refund requests</h2>
        {requests.error ? <Alert>{requests.error.message}</Alert> : null}
        {requests.loading ? (
          <Skeleton className="h-24 w-full rounded-card" />
        ) : list.length === 0 ? (
          <EmptyState icon={<IconShield size={24} />} title="No refund requests" description="When a buyer asks for a refund on one of your sales, it shows here." />
        ) : (
          <ul className="space-y-3">
            {list.map((r) => (
              <li key={r._id}>
                <RequestRow request={r} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="disputes" className="mt-10 space-y-3">
        <h2 id="disputes" className="text-[15px] font-semibold text-ink">Card chargebacks</h2>
        <p className="text-xs text-ink-dim">
          A buyer disputed the charge with their card company. Respond through your Stripe dashboard before the deadline, with tracking and photos.
        </p>
        {disputes.error ? <Alert>{disputes.error.message}</Alert> : null}
        {disputes.loading ? (
          <Skeleton className="h-20 w-full rounded-card" />
        ) : (disputes.data ?? []).length === 0 ? (
          <p className="rounded-card border border-hairline px-4 py-6 text-center text-sm text-ink-dim">No chargebacks. Good.</p>
        ) : (
          <ul className="space-y-3">
            {(disputes.data ?? []).map((d) => (
              <li key={d._id}>
                <DisputeRow dispute={d} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </Container>
  );
}

function RequestRow({ request }: { request: RefundRequest }) {
  const status = STATUS[request.status] ?? STATUS.pending;
  const orderId = refId(request.orderId);
  const reason = REFUND_REASONS.find((x) => x.value === request.reason)?.label ?? request.reason;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{reason}</p>
          <p className="text-xs text-ink-dim">
            {displayName(refObject(request.buyerId))} · {timeAgo(request.createdAt)}
            {orderId ? (
              <>
                {" · "}
                <Link href={`/orders/${orderId}`} className="text-ink-muted hover:text-ink">
                  {orderNumber(orderId)}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={status.tone}>{status.label}</Badge>
          <span className="text-sm font-semibold text-ink">{formatMoney(request.refundedAmount ?? request.requestedAmount)}</span>
        </div>
      </div>
      {request.details ? (
        <p className="rounded-xl bg-white/[0.03] px-4 py-3 text-[13px] leading-relaxed text-ink-muted">“{request.details}”</p>
      ) : null}
      {request.decisionNote ? <p className="text-xs text-ink-dim">ARIES: {request.decisionNote}</p> : null}
    </Card>
  );
}

function DisputeRow({ dispute }: { dispute: DisputeRecord }) {
  const status = DISPUTE[dispute.status] ?? { tone: "neutral" as const, label: dispute.status };
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold capitalize text-ink">{(dispute.reason ?? "Chargeback").replace(/_/g, " ")}</p>
        <p className="text-xs text-ink-dim">
          Opened {timeAgo(dispute.createdAt)}
          {dispute.evidenceDueBy && !dispute.closedAt ? ` · respond by ${formatDateTime(dispute.evidenceDueBy)}` : ""}
          {dispute.orderId ? (
            <>
              {" · "}
              <Link href={`/orders/${dispute.orderId}`} className="text-ink-muted hover:text-ink">
                {orderNumber(dispute.orderId)}
              </Link>
            </>
          ) : null}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-sm font-semibold text-ink">{formatMoney(dispute.amount)}</span>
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
