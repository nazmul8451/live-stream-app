"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useAction } from "@/hooks/useAction";
import { formatMoney } from "@/lib/format";
import { trades } from "@/lib/resources";
import { refId, type Product } from "@/lib/types";

/**
 * A cash offer below the asking price. On the server this is a trade offer
 * with nothing but cash on the buyer's side, which is why it lands with the
 * buyer's other offers and the seller accepts or declines it the same way.
 */
export function OfferDialog({
  target,
  onClose,
  onSent,
}: {
  target: Product;
  onClose: () => void;
  onSent: () => void;
}) {
  const asking = target.buyNowPrice ?? target.estValue ?? 0;
  const minimum = target.minOfferAmount && target.minOfferAmount > 0 ? target.minOfferAmount : 0;
  const [value, setValue] = useState("");
  const amount = Number.parseFloat(value || "0");
  const valid = Number.isFinite(amount) && amount > 0 && amount >= minimum;

  const send = useAction(async () => {
    await trades.propose({
      receiverId: refId(target.sellerId),
      receiverProductId: target._id,
      cashSupplement: amount,
    });
    onSent();
  });

  // Three quick picks under the asking price, never below the minimum.
  const picks = [0.9, 0.85, 0.8]
    .map((f) => Math.round(asking * f))
    .filter((v, i, all) => v > 0 && v >= minimum && all.indexOf(v) === i);

  return (
    <Dialog
      open
      onClose={onClose}
      title="Make an offer"
      description={`Asking ${formatMoney(asking)} for “${target.title}”. The seller can accept or decline.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={send.pending} disabled={!valid} onClick={() => void send.run()}>
            Send offer{valid ? ` · ${formatMoney(amount)}` : ""}
          </Button>
        </>
      }
    >
      {send.error ? <Alert className="mb-4">{send.error}</Alert> : null}

      <div className="flex items-center gap-3 rounded-card border border-hairline bg-surface px-4 focus-within:border-accent/60">
        <span className="text-xl font-semibold text-ink-dim">$</span>
        <input
          type="number"
          min={minimum || 1}
          step="1"
          inputMode="decimal"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={String(picks[0] ?? asking)}
          aria-label="Your offer"
          className="h-14 flex-1 bg-transparent text-xl font-semibold text-ink placeholder:text-ink-faint focus:outline-none"
        />
      </div>

      {picks.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {picks.map((pick) => (
            <button
              key={pick}
              type="button"
              onClick={() => setValue(String(pick))}
              className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:border-hairline-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {formatMoney(pick)}
            </button>
          ))}
        </div>
      ) : null}

      <p className="mt-4 text-xs text-ink-dim">
        {minimum > 0
          ? `The seller only looks at offers of ${formatMoney(minimum)} or more.`
          : "Any amount is allowed; a realistic offer is more likely to be accepted."}
      </p>
      {value && !valid && amount > 0 ? (
        <p className="mt-1 text-xs font-medium text-danger">That is below the seller&apos;s minimum.</p>
      ) : null}
    </Dialog>
  );
}
