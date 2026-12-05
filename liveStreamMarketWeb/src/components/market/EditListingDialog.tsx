"use client";

import { useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { useAction } from "@/hooks/useAction";
import { cn } from "@/lib/cn";
import { products } from "@/lib/resources";
import type { Product } from "@/lib/types";

const CONDITIONS = ["Mint", "Near Mint", "Excellent", "Good", "Fair"] as const;

/**
 * Edit a listing after it is up, like the app's Edit sheet: name, description,
 * condition, value, buy-now price, cash offers and whether it is open to
 * trades. `PATCH /products/:id` takes only what changed.
 */
export function EditListingDialog({
  product,
  open,
  onClose,
  onSaved,
}: {
  product: Product;
  open: boolean;
  onClose: () => void;
  onSaved: (product: Product) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Edit listing" size="lg">
      {/* Keyed so reopening starts from the listing as it is now. */}
      {open ? <EditForm key={product.updatedAt ?? product._id} product={product} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

const asText = (value: number | undefined) => (value === undefined || value === null ? "" : String(value));

function EditForm({
  product,
  onClose,
  onSaved,
}: {
  product: Product;
  onClose: () => void;
  onSaved: (product: Product) => void;
}) {
  const [title, setTitle] = useState(product.title ?? "");
  const [description, setDescription] = useState(product.description ?? "");
  const [condition, setCondition] = useState(product.condition ?? "Near Mint");
  const [estValue, setEstValue] = useState(asText(product.estValue));
  const [buyNowPrice, setBuyNowPrice] = useState(asText(product.buyNowPrice));
  const [allowOffers, setAllowOffers] = useState(Boolean(product.allowOffers));
  const [minOfferAmount, setMinOfferAmount] = useState(asText(product.minOfferAmount));
  const [allowTrade, setAllowTrade] = useState(Boolean(product.allowTrade || product.isTradeOnly));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const tradeOnly = Boolean(product.isTradeOnly);

  const save = useAction(async () => {
    const found: Record<string, string> = {};
    const money = (text: string, key: string, required = false) => {
      if (!text.trim()) {
        if (required) found[key] = "Enter an amount.";
        return undefined;
      }
      const value = Number(text);
      if (!Number.isFinite(value) || value < 0) found[key] = "Enter a number of 0 or more.";
      return value;
    };
    if (title.trim().length < 3) found.title = "At least 3 characters.";
    const est = money(estValue, "estValue");
    const buyNow = tradeOnly ? undefined : money(buyNowPrice, "buyNowPrice");
    const minOffer = allowOffers ? money(minOfferAmount, "minOfferAmount") : undefined;
    setErrors(found);
    if (Object.keys(found).length) return;

    const body: Record<string, unknown> = {};
    const put = (key: string, value: unknown, before: unknown) => {
      if (value !== undefined && value !== before) body[key] = value;
    };
    put("title", title.trim(), product.title);
    put("description", description.trim(), product.description ?? "");
    put("condition", condition, product.condition);
    put("estValue", est, product.estValue);
    put("buyNowPrice", buyNow, product.buyNowPrice);
    put("allowOffers", tradeOnly ? undefined : allowOffers, Boolean(product.allowOffers));
    put("minOfferAmount", minOffer, product.minOfferAmount);
    put("allowTrade", tradeOnly ? undefined : allowTrade, Boolean(product.allowTrade));

    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    const updated = await products.update(product._id, body);
    onSaved({ ...product, ...body, ...(updated ?? {}) } as Product);
    onClose();
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save.run();
      }}
    >
      {save.error ? <Alert>{save.error}</Alert> : null}

      <Field label="Item name" value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} />

      <label className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-ink-dim">Description</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          className="w-full rounded-card border border-hairline bg-surface px-4 py-3 text-[15px] font-medium text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none"
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-ink-dim">Condition</span>
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            className="h-13 w-full rounded-card border border-hairline bg-surface px-4 text-[15px] font-medium text-ink focus:border-accent/60 focus:outline-none"
          >
            {CONDITIONS.map((item) => (
              <option key={item} value={item} className="bg-surface">
                {item}
              </option>
            ))}
          </select>
        </label>
        <Field
          label="Estimated value"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={estValue}
          onChange={(e) => setEstValue(e.target.value)}
          error={errors.estValue}
        />
      </div>

      {tradeOnly ? (
        <p className="text-[13px] text-ink-muted">This is a swap-only listing, so it has no price.</p>
      ) : (
        <>
          <Field
            label="Buy now price"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={buyNowPrice}
            onChange={(e) => setBuyNowPrice(e.target.value)}
            error={errors.buyNowPrice}
          />
          <Check checked={allowOffers} onChange={setAllowOffers} title="Accept cash offers" description="Buyers can propose their own price.">
            <Field
              label="Lowest offer you will see"
              type="number"
              inputMode="decimal"
              min="0"
              value={minOfferAmount}
              onChange={(e) => setMinOfferAmount(e.target.value)}
              placeholder="Leave empty to see them all"
              error={errors.minOfferAmount}
            />
          </Check>
          <Check
            checked={allowTrade}
            onChange={setAllowTrade}
            title="Open to trades"
            description="It shows on the trade market and people can offer a swap."
          />
        </>
      )}

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.pending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function Check({
  checked,
  onChange,
  title,
  description,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-card border border-hairline bg-white/[0.02]">
      <label className="flex cursor-pointer items-start gap-3 p-4">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className={cn(
            "mt-0.5 size-5 shrink-0 cursor-pointer appearance-none rounded-md border border-hairline-strong bg-white/[0.04]",
            "checked:border-accent checked:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          )}
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">{title}</span>
          <span className="block pt-0.5 text-[13px] leading-relaxed text-ink-muted">{description}</span>
        </span>
      </label>
      {checked && children ? <div className="border-t border-hairline p-4">{children}</div> : null}
    </div>
  );
}
