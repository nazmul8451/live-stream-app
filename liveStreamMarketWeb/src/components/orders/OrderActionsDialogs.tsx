"use client";

import { useState } from "react";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { IconStar } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { refunds, reviews } from "@/lib/resources";
import type { RefundReason } from "@/lib/types";

/** Same reasons, in the same order, as the app and the admin screen. */
export const REFUND_REASONS: Array<{ value: RefundReason; label: string }> = [
  { value: "item_not_received", label: "I never received the item" },
  { value: "not_as_described", label: "Not as described" },
  { value: "damaged", label: "Arrived damaged" },
  { value: "wrong_item", label: "Wrong item was sent" },
  { value: "other", label: "Something else" },
];

const textareaClass = cn(
  "w-full rounded-xl border border-hairline bg-surface px-3.5 py-3 text-sm text-ink placeholder:text-ink-dim",
  "focus-visible:border-accent focus-visible:outline-none",
);

export function RefundDialog({
  open,
  orderId,
  onClose,
  onDone,
}: {
  open: boolean;
  orderId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<RefundReason>("item_not_received");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    setSending(true);
    setError(undefined);
    try {
      await refunds.request({ orderId, reason, details: details.trim() || undefined });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Request a refund"
      description="AREIS reviews every request. Nothing is charged back to the seller until it is approved."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={sending} onClick={submit}>
            Send request
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Reason" className="space-y-2">
          {REFUND_REASONS.map((option) => {
            const on = option.value === reason;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setReason(option.value)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  on ? "border-danger/60 bg-danger/[0.07] text-ink" : "border-hairline text-ink-muted hover:border-hairline-strong",
                )}
              >
                <span className={cn("size-4 shrink-0 rounded-full border-2", on ? "border-danger bg-danger" : "border-hairline-strong")} />
                {option.label}
              </button>
            );
          })}
        </div>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-ink-muted">What happened? (optional)</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            placeholder="A few words help AREIS decide faster."
            className={textareaClass}
          />
        </label>
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Dialog>
  );
}

export function ReviewDialog({
  open,
  orderId,
  sellerId,
  sellerName,
  onClose,
  onDone,
}: {
  open: boolean;
  orderId: string;
  sellerId: string;
  sellerName: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    if (!text.trim()) {
      setError("Write a line about how it went.");
      return;
    }
    setSending(true);
    setError(undefined);
    try {
      await reviews.create({ orderId, reviewee: sellerId, rating, review: text.trim() });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Review ${sellerName}`}
      description="Your rating shows on the seller's profile. You can leave one per order."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={sending} onClick={submit}>
            Post review
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Rating" className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} star${value === 1 ? "" : "s"}`}
              onClick={() => setRating(value)}
              className={cn(
                "rounded-lg p-1 transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                value <= rating ? "text-gold" : "text-ink-dim hover:text-ink-muted",
              )}
            >
              <IconStar size={28} />
            </button>
          ))}
        </div>
        <textarea
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Was it packed well? As described? Shipped on time?"
          className={textareaClass}
        />
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Dialog>
  );
}
