"use client";

import { useState } from "react";
import { SpinWheel } from "@/components/live/SpinWheel";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { IconClose, IconPlus } from "@/components/ui/icons";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { streams, type SpinResult } from "@/lib/resources";
import type { Product } from "@/lib/types";

/** The buyer who won the last lot, so a spin can award them a bonus prize. */
export interface LastWinner {
  id: string;
  name: string;
  lotTitle?: string;
}

const MAX_PRIZES = 4;
const STARTER_PRIZES = ["Bonus pack", "Sticker sheet"];

const inputClass = cn(
  "h-11 w-full rounded-[10px] border border-hairline bg-surface px-3 text-sm text-ink placeholder:text-ink-dim",
  "focus-visible:border-accent/60 focus-visible:outline-none",
);

/**
 * Host's prize wheel. The server picks the slice and broadcasts it, so every
 * viewer's wheel lands on the same prize; with a winner chosen, the prize is
 * written onto their order from this show.
 */
export function SpinDialog({
  streamId,
  lastWinner,
  onClose,
}: {
  streamId: string;
  lastWinner?: LastWinner;
  onClose: () => void;
}) {
  const [prizes, setPrizes] = useState<string[]>(STARTER_PRIZES);
  const [awardTo, setAwardTo] = useState<"winner" | "none">(lastWinner ? "winner" : "none");
  const [result, setResult] = useState<SpinResult>();
  const [landed, setLanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const clean = prizes.map((p) => p.trim()).filter(Boolean);
  const wheelItems = result?.items ?? (clean.length >= 2 ? clean : ["Prize 1", "Prize 2"]);
  const winner = awardTo === "winner" ? lastWinner : undefined;

  async function spin() {
    if (clean.length < 2) return setError("Add at least two prizes.");
    if (new Set(clean.map((p) => p.toLowerCase())).size !== clean.length) return setError("Each prize needs a different name.");
    setPending(true);
    setError(undefined);
    setLanded(false);
    try {
      const res = await streams.spin(streamId, { items: clean, buyerId: winner?.id });
      setResult({ ...res, items: res.items?.length ? res.items : clean });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  const spinning = Boolean(result) && !landed;

  return (
    <Dialog
      open
      onClose={spinning ? () => {} : onClose}
      title="Spin the prize wheel"
      description="Everyone watching sees the wheel spin. The server picks the prize, so it's fair."
      footer={
        result && landed ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setResult(undefined);
                setLanded(false);
              }}
            >
              Spin again
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={spinning}>
              Cancel
            </Button>
            <Button loading={pending || spinning} disabled={Boolean(result)} onClick={() => void spin()}>
              Spin
            </Button>
          </>
        )
      }
    >
      <div className="space-y-5">
        <SpinWheel items={wheelItems} landOn={result?.winningIndex} spinKey={result ? `${result.winningIndex}-${result.winningItem}` : undefined} onLanded={() => setLanded(true)} size={220} />

        {result && landed ? (
          <Alert tone="success">
            <span className="block text-base font-semibold">{result.winningItem}</span>
            <span className="block pt-0.5 text-xs opacity-90">
              {winner ? `Added to ${winner.name}'s order from this show.` : "Not attached to anyone's order."}
            </span>
          </Alert>
        ) : null}

        {!result ? (
          <>
            <div className="space-y-2">
              <p className="text-[13px] font-medium text-ink-muted">Prizes (2 to {MAX_PRIZES})</p>
              {prizes.map((value, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    value={value}
                    maxLength={40}
                    onChange={(event) => setPrizes((list) => list.map((p, i) => (i === index ? event.target.value : p)))}
                    placeholder={`Prize ${index + 1}`}
                    aria-label={`Prize ${index + 1}`}
                    className={inputClass}
                  />
                  {prizes.length > 2 ? (
                    <Button
                      variant="ghost"
                      aria-label={`Remove prize ${index + 1}`}
                      onClick={() => setPrizes((list) => list.filter((_, i) => i !== index))}
                    >
                      <IconClose size={16} />
                    </Button>
                  ) : null}
                </div>
              ))}
              {prizes.length < MAX_PRIZES ? (
                <Button size="sm" variant="ghost" leading={<IconPlus size={16} />} onClick={() => setPrizes((list) => [...list, ""])}>
                  Add a prize
                </Button>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-[13px] font-medium text-ink-muted">Who gets the prize?</p>
              <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
                <Choice
                  on={awardTo === "winner"}
                  disabled={!lastWinner}
                  onClick={() => setAwardTo("winner")}
                  title={lastWinner ? lastWinner.name : "Last lot's winner"}
                  hint={lastWinner ? `Won ${lastWinner.lotTitle ?? "the last lot"}` : "Sell a lot first"}
                />
                <Choice on={awardTo === "none"} onClick={() => setAwardTo("none")} title="Just for fun" hint="No order is changed" />
              </div>
            </div>
          </>
        ) : null}

        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Dialog>
  );
}

/** Confirms, then draws a random signed-in viewer for one of the host's items. */
export function GiveawayDialog({
  streamId,
  product,
  onClose,
  onDone,
}: {
  streamId: string;
  product: Product;
  onClose: () => void;
  onDone: (productId: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [winner, setWinner] = useState<{ name: string; eligible: number }>();
  const image = mediaUrl(product.images?.[0]);

  async function run() {
    setPending(true);
    setError(undefined);
    try {
      const res = await streams.runGiveaway(streamId, {
        itemTitle: product.title,
        productId: product._id,
        itemImage: product.images?.[0],
      });
      setWinner({ name: res.winner?.name ?? "A viewer", eligible: res.eligibleViewers ?? 0 });
      onDone(product._id);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={winner ? "We have a winner" : "Run a giveaway"}
      description={winner ? undefined : "A random signed-in viewer who is watching now wins it. They pay nothing, and you ship it like a sale."}
      footer={
        winner ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={pending} onClick={() => void run()}>
              Draw a winner
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="size-14 shrink-0 overflow-hidden rounded-xl bg-surface-high">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element -- remote media host
              <img src={image} alt="" className="size-full object-cover" />
            ) : null}
          </span>
          <p className="min-w-0 text-sm font-medium text-ink">{product.title}</p>
        </div>
        {winner ? (
          <Alert tone="success">
            <span className="block text-base font-semibold">{winner.name} won it</span>
            <span className="block pt-0.5 text-xs opacity-90">
              Drawn from {winner.eligible} {winner.eligible === 1 ? "viewer" : "viewers"}. It is in your sold items to ship.
            </span>
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Dialog>
  );
}

function Choice({
  on,
  disabled,
  onClick,
  title,
  hint,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-xl border-2 px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        on ? "border-accent bg-accent/[0.07]" : "border-hairline hover:border-hairline-strong",
      )}
    >
      <span className="block truncate text-sm font-medium text-ink">{title}</span>
      <span className="block truncate text-xs text-ink-dim">{hint}</span>
    </button>
  );
}
