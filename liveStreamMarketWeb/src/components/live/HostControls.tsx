"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { GiveawayDialog, SpinDialog, type LastWinner } from "@/components/live/HostPrizeTools";
import { AddModeTabs, NewLiveItemForm, PACKAGES } from "@/components/live/NewLiveItemForm";
import { IconCheck, IconGavel, IconPlus } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { products as productsApi, streams } from "@/lib/resources";
import { refId, type AuctionItem, type Product } from "@/lib/types";

const TIMERS = [15, 30, 45, 60, 90] as const;

const fieldClass = cn(
  "h-11 w-full rounded-[10px] border border-hairline bg-surface px-3 text-sm text-ink placeholder:text-ink-dim",
  "focus-visible:border-accent/60 focus-visible:outline-none",
);

/**
 * What the host works from during a show: the items in it, a button to put
 * each one on the block, and a way to add more from their inventory.
 *
 * Only one lot runs at a time, the same rule as the app; the buttons wait
 * until the current timer has run out.
 */
export function HostControls({
  streamId,
  products,
  lots,
  lotRunning,
  onStarted,
  onAdded,
  lastWinner,
}: {
  streamId: string;
  /** Who won the last lot here, offered as the spin wheel's prize winner. */
  lastWinner?: LastWinner;
  products: Product[];
  lots: AuctionItem[];
  /** True while a lot's timer is still counting down. */
  lotRunning: boolean;
  onStarted: (item: AuctionItem, product: Product) => void;
  onAdded: (added: Product[]) => void;
}) {
  const [setup, setSetup] = useState<Product>();
  const [adding, setAdding] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [giveaway, setGiveaway] = useState<Product>();
  const [givenAway, setGivenAway] = useState<string[]>([]);

  const soldIds = new Set(
    lots.filter((lot) => ["completed", "sold"].includes(lot.status ?? "")).map((lot) => refId(lot.productId)),
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
        <p className="text-sm font-semibold text-ink">
          Your items{products.length ? ` · ${products.length}` : ""}
        </p>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setSpinning(true)}>
            Spin wheel
          </Button>
          <Button size="sm" variant="ghost" leading={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            Add
          </Button>
        </div>
      </div>

      <p className="border-b border-hairline bg-gold/[0.07] px-4 py-2.5 text-[11px] leading-relaxed text-gold">
        Keep this page open while you are live. If you close it, or lose your connection for 90 seconds, the show ends for everyone.
      </p>
      <div className="max-h-[420px] overflow-y-auto p-2 xl:max-h-[calc(100dvh-420px)]">
        {products.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm text-ink-muted">No items in this show yet</p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => setAdding(true)}>
              Add an item
            </Button>
          </div>
        ) : (
          <ul className="space-y-1">
            {products.map((product) => {
              const given = givenAway.includes(product._id);
              const sold = soldIds.has(product._id) || given || product.status === "sold";
              return (
                <li key={product._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl p-2">
                  <Thumb src={product.images?.[0]} />
                  <span className="min-w-0 flex-1 basis-32">
                    <span className="block truncate text-sm text-ink">{product.title}</span>
                    <span className="block text-xs text-ink-dim">
                      {given ? "Given away" : sold ? "Sold in this show" : `Value ${formatMoney(product.estValue ?? product.buyNowPrice)}`}
                    </span>
                  </span>
                  {/* Under the name when the column is narrow, so names stay readable. */}
                  <span className="ml-auto flex gap-1">
                  {!sold ? (
                    <Button size="sm" variant="ghost" onClick={() => setGiveaway(product)} title="Give it to a random viewer">
                      Give away
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant={sold ? "ghost" : "outline"}
                    disabled={lotRunning || sold}
                    onClick={() => setSetup(product)}
                    title={lotRunning ? "Wait for the current lot to close" : undefined}
                  >
                    {sold ? "Sold" : "Auction"}
                  </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {setup ? (
        <StartLotDialog
          streamId={streamId}
          product={setup}
          onClose={() => setSetup(undefined)}
          onStarted={(item) => {
            onStarted(item, setup);
            setSetup(undefined);
          }}
        />
      ) : null}

      {spinning ? <SpinDialog streamId={streamId} lastWinner={lastWinner} onClose={() => setSpinning(false)} /> : null}

      {giveaway ? (
        <GiveawayDialog
          streamId={streamId}
          product={giveaway}
          onClose={() => setGiveaway(undefined)}
          onDone={(id) => setGivenAway((list) => [...list, id])}
        />
      ) : null}

      {adding ? (
        <AddItemsDialog
          streamId={streamId}
          current={products}
          onClose={() => setAdding(false)}
          onAdded={(added) => {
            onAdded(added);
            setAdding(false);
          }}
          onCreated={(product, isGiveaway) => {
            onAdded([product]);
            setAdding(false);
            // Straight on to the next step, as the app's host screen does.
            if (isGiveaway) setGiveaway(product);
            else if (!lotRunning) setSetup(product);
          }}
        />
      ) : null}
    </div>
  );
}

function StartLotDialog({
  streamId,
  product,
  onClose,
  onStarted,
}: {
  streamId: string;
  product: Product;
  onClose: () => void;
  onStarted: (item: AuctionItem) => void;
}) {
  // Start from the price the host gave the item, when it has one.
  const [startingBid, setStartingBid] = useState(String(product.startingBid || product.buyNowPrice || 1));
  const [increment, setIncrement] = useState("1");
  const [timer, setTimer] = useState<number>(30);
  // Listed before weights were asked for; the buyer's shipping is priced from it.
  const needsWeight = !(Number(product.shippingWeight) > 0);
  const [ounces, setOunces] = useState("");
  const [packageType, setPackageType] = useState<string>(product.packageType && product.packageType !== "custom" ? product.packageType : "small_bubble_mailer");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function start() {
    const bid = Number.parseFloat(startingBid);
    const step = Number.parseFloat(increment);
    if (!Number.isFinite(bid) || bid < 0) return setError("Enter a starting bid of $0 or more.");
    if (!Number.isFinite(step) || step <= 0) return setError("The bid increment must be more than $0.");
    const weight = Number.parseFloat(ounces);
    if (needsWeight && !(weight > 0)) return setError("Enter the packed weight, so shipping can be charged to the buyer.");
    if (needsWeight && weight > 1120) return setError("The most a package can weigh is 1,120 oz (70 lbs).");
    setPending(true);
    setError(undefined);
    try {
      const item = await streams.quickStart({
        streamId,
        productId: product._id,
        startingBid: bid,
        bidIncrement: step,
        timerDuration: timer,
        ...(needsWeight ? { shippingWeight: Math.round((weight / 16) * 1000) / 1000, packageType } : {}),
      });
      onStarted({
        ...item,
        productId: product,
        startingBid: bid,
        currentBid: item?.currentBid ?? bid,
        bidIncrement: step,
        endsAt: item?.endsAt ?? new Date(Date.now() + timer * 1000).toISOString(),
        status: "active",
      });
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Start an auction"
      description={product.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={pending} leading={<IconGavel size={16} />} onClick={() => void start()}>
            Start · {timer}s
          </Button>
        </>
      }
    >
      {error ? <Alert className="mb-4">{error}</Alert> : null}
      <div className="grid grid-cols-2 gap-3">
        <MoneyInput label="Starting bid" value={startingBid} onChange={setStartingBid} />
        <MoneyInput label="Bid increment" value={increment} onChange={setIncrement} />
      </div>
      {needsWeight ? (
        <div className="mt-4 space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-muted">Packed weight (oz)</span>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={ounces}
                onChange={(event) => setOunces(event.target.value)}
                placeholder="e.g. 4"
                className={fieldClass}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-muted">Package</span>
              <select value={packageType} onChange={(event) => setPackageType(event.target.value)} className={fieldClass}>
                {PACKAGES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-ink-dim">This item has no weight yet. The buyer is charged shipping from it.</p>
        </div>
      ) : null}
      <p className="mb-2 mt-5 text-[13px] font-medium text-ink-muted">Timer</p>
      <div className="flex flex-wrap gap-2">
        {TIMERS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            onClick={() => setTimer(seconds)}
            aria-pressed={timer === seconds}
            className={cn(
              "rounded-lg border px-3.5 py-2 text-[13px] font-medium transition-colors",
              timer === seconds ? "border-accent/50 bg-accent/15 text-accent" : "border-hairline text-ink-muted hover:text-ink",
            )}
          >
            {seconds}s
          </button>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-dim">
        Every bid in the last seconds adds a little time, so late bids still count. The highest bidder when the timer runs out wins and is charged.
      </p>
    </Dialog>
  );
}

function MoneyInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[13px] font-medium text-ink-muted">{label}</span>
      <span className="flex items-center gap-2 rounded-[10px] border border-hairline bg-surface px-3 focus-within:border-accent/60">
        <span className="text-ink-dim">$</span>
        <input
          type="number"
          min="0"
          step="1"
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-full bg-transparent text-sm font-medium text-ink focus:outline-none"
        />
      </span>
    </label>
  );
}

function AddItemsDialog({
  streamId,
  current,
  onClose,
  onAdded,
  onCreated,
}: {
  streamId: string;
  current: Product[];
  onClose: () => void;
  onAdded: (added: Product[]) => void;
  onCreated: (product: Product, isGiveaway: boolean) => void;
}) {
  const [mode, setMode] = useState<"inventory" | "new">("new");
  const [creating, setCreating] = useState(false);
  const mine = useApi((signal) => productsApi.mine({ status: "active", limit: 100 }, signal), "host-add-items");
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const inShow = new Set(current.map((p) => p._id));
  const options = (mine.data?.items ?? []).filter((p) => !inShow.has(p._id));

  async function add() {
    setPending(true);
    setError(undefined);
    try {
      await streams.setInventory(streamId, [...current.map((p) => p._id), ...picked]);
      onAdded(options.filter((p) => picked.includes(p._id)));
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Add items to the show"
      description="They appear in the show's shop right away, ready to put on the block."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {mode === "new" ? (
            <Button type="submit" form="new-live-item" loading={creating}>
              Add to show
            </Button>
          ) : (
            <Button loading={pending} disabled={picked.length === 0} onClick={() => void add()}>
              Add {picked.length || ""}
            </Button>
          )}
        </>
      }
    >
      <AddModeTabs mode={mode} onChange={setMode} />
      {mode === "new" ? (
        <NewLiveItemForm streamId={streamId} formId="new-live-item" onPendingChange={setCreating} onCreated={onCreated} />
      ) : (
      <>
      {error ? <Alert className="mb-4">{error}</Alert> : null}
      {mine.loading ? (
        <p className="py-8 text-center text-sm text-ink-dim">Loading your inventory…</p>
      ) : options.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-dim">
          Everything you have listed is already in this show.{" "}
          <Link href="/sell/new" target="_blank" className="text-accent hover:underline">
            List a new item
          </Link>
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {options.map((item) => {
            const on = picked.includes(item._id);
            return (
              <li key={item._id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== item._id) : [...p, item._id]))}
                  className={cn(
                    "relative block w-full overflow-hidden rounded-xl border-2 text-left",
                    on ? "border-accent" : "border-hairline hover:border-hairline-strong",
                  )}
                >
                  <span className="block aspect-square bg-surface-high">
                    {item.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- remote media host
                      <img src={mediaUrl(item.images[0])} alt="" className="size-full object-cover" />
                    ) : null}
                  </span>
                  <span className="block truncate px-2 py-1.5 text-[11px] text-ink">{item.title}</span>
                  {on ? (
                    <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-accent text-[#0f1220]">
                      <IconCheck size={14} strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </>
      )}
    </Dialog>
  );
}

function Thumb({ src }: { src?: string }) {
  const url = mediaUrl(src);
  return (
    <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-high">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={url} alt="" className="size-full object-cover" />
      ) : null}
    </span>
  );
}

/** `GET /auctions/stream/:id/summary`: what sold, and for how much. */
export function ShowSummary({ data }: { data: Record<string, unknown> | undefined }) {
  const metrics = ((data ?? {}) as { metrics?: { totalItemsSold?: number; paidOrders?: number; totalRevenue?: number } })
    .metrics;
  const stats: [string, string][] = [
    ["Items sold", String(metrics?.totalItemsSold ?? 0)],
    ["Paid so far", String(metrics?.paidOrders ?? 0)],
    ["Revenue", formatMoney(metrics?.totalRevenue ?? 0)],
  ];
  return (
    <div className="grid grid-cols-3 gap-3">
      {stats.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-white/[0.04] px-4 py-3">
          <p className="text-xs text-ink-dim">{label}</p>
          <p className="pt-1 text-xl font-semibold text-ink tabular-nums">{value}</p>
        </div>
      ))}
    </div>
  );
}
