"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useApi } from "@/hooks/useApi";
import { shipping } from "@/lib/resources";
import type { ShipFromAddress } from "@/lib/types";
import { ShipFromForm } from "./ShipFromForm";

const oneLine = (a: ShipFromAddress) =>
  [a.street1, a.street2, `${a.city}, ${a.state} ${a.zip}`].filter(Boolean).join(", ");

/**
 * The listing form's "Ship from" (client feedback #3): the account's saved
 * address, entered once and used for every listing, so buyers and traders see
 * the real shipping cost. With none saved, the form opens in place.
 */
export function ShipFromPicker({
  onReadyChange,
  error,
}: {
  onReadyChange: (ready: boolean) => void;
  error?: string;
}) {
  const saved = useApi((signal) => shipping.shipFrom(signal), "ship-from");
  const [editing, setEditing] = useState(false);
  const address = saved.data?.street1 ? saved.data : null;

  useEffect(() => {
    if (!saved.loading) onReadyChange(Boolean(address));
  }, [saved.loading, address, onReadyChange]);

  if (saved.loading) return <p className="text-sm text-ink-dim">Loading your address…</p>;

  if (address && !editing) {
    return (
      <div className="flex items-start justify-between gap-4 rounded-card border border-white/10 bg-white/[0.03] px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{oneLine(address)}</p>
          <p className="pt-1 text-xs text-ink-dim">Used for all your listings.</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Change
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-relaxed text-ink-muted">
        {address
          ? "Update the address you ship from. It changes it for all your listings."
          : "Add the address you ship from. It is needed to work out shipping and is saved for all your listings."}
      </p>
      {error ? <p className="text-xs font-medium text-danger">{error}</p> : null}
      <ShipFromForm
        nested
        submitLabel="Save address"
        savedText="Saved for all your listings."
        onSaved={() => {
          setEditing(false);
          saved.reload();
        }}
      />
    </div>
  );
}
