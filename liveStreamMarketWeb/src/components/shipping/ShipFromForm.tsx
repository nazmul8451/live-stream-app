"use client";

import { useState, type FormEvent } from "react";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { useApi } from "@/hooks/useApi";
import { shipping } from "@/lib/resources";
import type { ShipFromAddress } from "@/lib/types";

const EMPTY: ShipFromAddress = { name: "", street1: "", street2: "", city: "", state: "", zip: "", country: "US", phone: "" };

/**
 * Where this seller's packages leave from. Carrier labels are bought against
 * it, so a label cannot be made until it is filled in.
 */
export function ShipFromForm({
  onSaved,
  submitLabel = "Save address",
  save = shipping.setShipFrom,
  nameLabel = "Name on the label",
  savedText = "Saved. Labels will ship from this address.",
  nested = false,
}: {
  onSaved?: (address: ShipFromAddress) => void;
  submitLabel?: string;
  /** Where the address goes; the seller's ship-from by default. Prefilled from it either way. */
  save?: (address: ShipFromAddress) => Promise<unknown>;
  nameLabel?: string;
  savedText?: string;
  /**
   * Inside another form (the listing form): render without a <form> of its
   * own, so saving the address never submits the listing.
   */
  nested?: boolean;
}) {
  const current = useApi((signal) => shipping.shipFrom(signal), "ship-from");
  const [draft, setDraft] = useState<ShipFromAddress>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const value = draft ?? { ...EMPTY, ...(current.data ?? {}) };
  const set = (key: keyof ShipFromAddress) => (event: { target: { value: string } }) => {
    setSaved(false);
    setDraft({ ...value, [key]: event.target.value });
  };

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      const clean: ShipFromAddress = {
        name: value.name.trim(),
        street1: value.street1.trim(),
        street2: value.street2?.trim() || undefined,
        city: value.city.trim(),
        state: value.state.trim().toUpperCase(),
        zip: value.zip.trim(),
        country: (value.country || "US").trim().toUpperCase(),
        phone: value.phone?.trim() || undefined,
      };
      await save(clean);
      setSaved(true);
      setDraft(undefined);
      current.reload();
      onSaved?.(clean);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  if (current.loading) return <p className="text-sm text-ink-dim">Loading your address…</p>;

  const Wrapper = nested ? "div" : "form";
  return (
    <Wrapper {...(nested ? {} : { onSubmit: submit })} className="space-y-3">
      <Field label={nameLabel} value={value.name} onChange={set("name")} autoComplete="name" required />
      <Field label="Street address" value={value.street1} onChange={set("street1")} autoComplete="address-line1" required />
      <Field label="Apartment, suite (optional)" value={value.street2 ?? ""} onChange={set("street2")} autoComplete="address-line2" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_90px_120px]">
        <Field label="City" value={value.city} onChange={set("city")} autoComplete="address-level2" required className="col-span-2 sm:col-span-1" />
        <Field label="State" value={value.state} onChange={set("state")} autoComplete="address-level1" placeholder="CA" maxLength={50} required />
        <Field label="ZIP" value={value.zip} onChange={set("zip")} autoComplete="postal-code" inputMode="numeric" required />
      </div>
      <Field label="Phone (optional)" value={value.phone ?? ""} onChange={set("phone")} autoComplete="tel" type="tel" hint="Carriers call this if there is a problem with the package." />
      {error ? <Alert>{error}</Alert> : null}
      {saved ? <Alert tone="success">{savedText}</Alert> : null}
      <Button
        type={nested ? "button" : "submit"}
        onClick={nested ? () => void submit() : undefined}
        loading={saving}
      >
        {submitLabel}
      </Button>
    </Wrapper>
  );
}
