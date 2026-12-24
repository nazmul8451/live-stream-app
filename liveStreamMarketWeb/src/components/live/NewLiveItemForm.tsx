"use client";

import { useRef, useState } from "react";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { IconClose, IconPlus } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { categories as categoriesApi, streams, uploads } from "@/lib/resources";
import type { Product } from "@/lib/types";

const CONDITIONS = ["Mint", "Near Mint", "Excellent", "Good", "Fair"] as const;

/** Same sizes as the app and the server (shipping.constants.ts). */
export const PACKAGES = [
  { id: "plain_envelope", label: "Plain envelope · 6 × 4 × 0.25 in" },
  { id: "small_bubble_mailer", label: "Small bubble mailer · 7.25 × 6 × 0.5 in" },
  { id: "large_bubble_mailer", label: "Large bubble mailer · 10.5 × 6.5 × 1 in" },
  { id: "small_box", label: "Small box · 8.6 × 5.4 × 1.6 in" },
  { id: "medium_box", label: "Medium box · 11 × 8.5 × 5.5 in" },
  { id: "large_box", label: "Large box · 12 × 12 × 6 in" },
] as const;

const control = cn(
  "h-11 w-full rounded-[10px] border border-hairline bg-surface px-3 text-sm text-ink placeholder:text-ink-dim",
  "focus-visible:border-accent/60 focus-visible:outline-none",
);

/**
 * Lists a new item without leaving the show, as the app's host can: a photo,
 * a name, a starting price, category and condition. With no photo the server
 * uses a placeholder, so a host can add something in seconds and fix it later.
 */
export function NewLiveItemForm({
  streamId,
  formId,
  onPendingChange,
  onCreated,
}: {
  streamId: string;
  /** Lets the dialog's footer button submit this form. */
  formId: string;
  onPendingChange: (pending: boolean) => void;
  onCreated: (product: Product, isGiveaway: boolean) => void;
}) {
  const cats = useApi((signal) => categoriesApi.list(signal), "live-item-categories");
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("1");
  const [ounces, setOunces] = useState("");
  const [packageType, setPackageType] = useState<string>("small_bubble_mailer");
  const [category, setCategory] = useState("");
  const [condition, setCondition] = useState<string>("Near Mint");
  const [giveaway, setGiveaway] = useState(false);
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const categoryId = category || cats.data?.[0]?._id || "";

  function pick(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Pick an image file.");
    if (file.size > 10 * 1024 * 1024) return setError("That photo is over 10 MB.");
    setError(undefined);
    setPhoto(file);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = title.trim();
    const amount = giveaway ? 0 : Number.parseFloat(price);
    if (name.length < 3) return setError("Give the item a name of at least 3 characters.");
    if (!giveaway && (!Number.isFinite(amount) || amount < 0)) return setError("Enter a starting price of $0 or more.");
    const weight = Number.parseFloat(ounces);
    if (!Number.isFinite(weight) || weight <= 0) return setError("Enter the packed weight in ounces, so shipping can be priced.");
    if (!categoryId) return setError("Pick a category.");
    setError(undefined);
    onPendingChange(true);
    try {
      const images = photo ? [await uploads.image(photo)] : undefined;
      const product = await streams.addLiveItem(streamId, {
        title: name,
        startingBid: amount,
        buyNowPrice: amount,
        category: categoryId,
        condition,
        images,
        isGiveaway: giveaway,
        shippingWeight: Math.round((weight / 16) * 1000) / 1000,
        packageType,
      });
      if (!product?._id) throw new Error("The item was not added. Try again.");
      onCreated(product, giveaway);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      onPendingChange(false);
    }
  }

  return (
    <form id={formId} onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="flex gap-4">
        <div className="shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Item photo"
            onChange={(event) => pick(event.target.files?.[0])}
          />
          {preview ? (
            <span className="relative block size-24 overflow-hidden rounded-xl border border-hairline">
              {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
              <img src={preview} alt="" className="size-full object-cover" />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => {
                  setPhoto(undefined);
                  setPreview(undefined);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
              >
                <IconClose size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex size-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-hairline-strong text-xs text-ink-dim hover:border-accent/60 hover:text-ink"
            >
              <IconPlus size={18} />
              Photo
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-ink-muted">Item name</span>
            <input
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. 2023 Prizm rookie, PSA 10"
              className={control}
              autoFocus
            />
          </label>
          {!giveaway ? (
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-muted">Starting price</span>
              <span className="flex items-center gap-2 rounded-[10px] border border-hairline bg-surface px-3 focus-within:border-accent/60">
                <span className="text-ink-dim">$</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className="h-11 w-full bg-transparent text-sm font-medium text-ink focus:outline-none"
                />
              </span>
            </label>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-ink-muted">Category</span>
          <select value={categoryId} onChange={(event) => setCategory(event.target.value)} className={control} disabled={cats.loading}>
            {cats.loading ? <option>Loading…</option> : null}
            {(cats.data ?? []).map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-ink-muted">Condition</span>
          <select value={condition} onChange={(event) => setCondition(event.target.value)} className={control}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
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
            className={control}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium text-ink-muted">Package</span>
          <select value={packageType} onChange={(event) => setPackageType(event.target.value)} className={control}>
            {PACKAGES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-hairline px-4 py-3">
        <input
          type="checkbox"
          checked={giveaway}
          onChange={(event) => setGiveaway(event.target.checked)}
          className="mt-0.5 size-4 accent-[#8B9BFF]"
        />
        <span>
          <span className="block text-sm font-medium text-ink">This is a giveaway</span>
          <span className="block text-xs text-ink-dim">Free to one of the viewers who join, instead of auctioned. You start it on the next step.</span>
        </span>
      </label>

      {error ? <Alert>{error}</Alert> : null}
    </form>
  );
}

/** Small toggle shown at the top of the host's Add dialog. */
export function AddModeTabs({ mode, onChange }: { mode: "inventory" | "new"; onChange: (mode: "inventory" | "new") => void }) {
  return (
    <div role="tablist" className="mb-4 flex rounded-lg border border-hairline p-0.5">
      {(
        [
          ["new", "New item"],
          ["inventory", "From inventory"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            "flex-1 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
            mode === value ? "bg-white/[0.08] text-ink" : "text-ink-dim hover:text-ink",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
