"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { stripeFor } from "@/components/payment/StripePayment";
import { useSession } from "@/components/providers/SessionProvider";
import { ShipFromForm } from "@/components/shipping/ShipFromForm";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Skeleton } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { shareLink } from "@/lib/share";
import { cn } from "@/lib/cn";
import { categories, payments, users } from "@/lib/resources";
import { displayName } from "@/lib/types";

/* The parts of the app's Account settings that the web did not have yet. */

export function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card as="section" className="scroll-mt-24 space-y-4">
      <div id={id} className="space-y-1">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description ? <p className="text-[13px] leading-relaxed text-ink-dim">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

/* Payment methods --------------------------------------------------------- */

export function PaymentMethods() {
  const cards = useApi((signal) => payments.methods(signal), "payment-methods");
  const [adding, setAdding] = useState<{ clientSecret: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const start = useAction(async () => {
    setAdding(await payments.setupIntent());
  });

  async function act(id: string, task: () => Promise<unknown>) {
    setBusy(id);
    setError(undefined);
    try {
      await task();
      cards.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(undefined);
    }
  }

  const list = cards.data ?? [];

  return (
    <Section id="payment" title="Payment methods" description="Cards saved here pay for wins in live shows automatically and speed up checkout.">
      {cards.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : list.length === 0 && !adding ? (
        <p className="text-sm text-ink-muted">No saved cards yet.</p>
      ) : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
          {list.map((card) => (
            <li key={card.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="flex h-8 w-12 items-center justify-center rounded-md bg-white/[0.06] text-[11px] font-bold uppercase text-ink">
                {card.brand ?? "card"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">•••• {card.last4}</p>
                <p className="text-xs text-ink-dim">
                  Expires {String(card.expMonth ?? "").padStart(2, "0")}/{String(card.expYear ?? "").slice(-2)}
                </p>
              </div>
              {card.isDefault ? (
                <Badge tone="accent">Default</Badge>
              ) : (
                <Button size="sm" variant="ghost" loading={busy === `d-${card.id}`} onClick={() => void act(`d-${card.id}`, () => payments.setDefault(card.id))}>
                  Make default
                </Button>
              )}
              <Button size="sm" variant="ghost" loading={busy === `r-${card.id}`} onClick={() => void act(`r-${card.id}`, () => payments.removeMethod(card.id))}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error ? <Alert>{error}</Alert> : null}
      {start.error ? <Alert>{start.error}</Alert> : null}

      {adding ? (
        <Elements
          stripe={stripeFor()}
          options={{
            clientSecret: adding.clientSecret,
            appearance: { theme: "night", variables: { colorPrimary: "#8B9BFF", colorBackground: "#11111A", borderRadius: "12px" } },
          }}
        >
          <AddCardForm
            onCancel={() => setAdding(undefined)}
            onSaved={() => {
              setAdding(undefined);
              cards.reload();
            }}
          />
        </Elements>
      ) : (
        <Button variant="secondary" loading={start.pending} onClick={() => void start.run()}>
          Add a card
        </Button>
      )}
    </Section>
  );
}

function AddCardForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setSaving(true);
    setError(undefined);
    const result = await stripe.confirmSetup({ elements, redirect: "if_required" });
    if (result.error) {
      setError(result.error.message ?? "The card was not saved.");
      setSaving(false);
      return;
    }
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-card border border-hairline p-4">
      <PaymentElement options={{ layout: "tabs" }} />
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex gap-2">
        <Button type="submit" loading={saving} disabled={!stripe}>
          Save card
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* Ship-from address ------------------------------------------------------- */

export function ShipFrom() {
  return (
    <Section id="ship-from" title="Shipping address" description="Where your packages ship from. Shipping labels for things you sell are made from this address.">
      <ShipFromForm />
    </Section>
  );
}

/* Partner / promo code ---------------------------------------------------- */

export function PromoCode() {
  const { user, refresh } = useSession();
  const [code, setCode] = useState("");
  const [done, setDone] = useState<string>();
  const apply = useAction(async () => {
    const result = await users.applyPromoCode(code.trim());
    setDone(result?.partnerName ? `Applied. You were referred by ${result.partnerName}.` : "Code applied.");
    setCode("");
    await refresh();
  });

  return (
    <Section id="promo" title="Partner / promo code" description="Got a code from a partner or creator? Add it here so they get credit.">
      {user?.promoCode ? (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          Current code <Badge tone="violet">{user.promoCode}</Badge>
        </div>
      ) : null}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setDone(undefined);
          if (code.trim()) void apply.run();
        }}
      >
        <div className="min-w-[200px] flex-1">
          <Field label="Code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="PARTNER10" autoCapitalize="characters" />
        </div>
        <Button type="submit" variant="secondary" loading={apply.pending} disabled={!code.trim()} className="self-end">
          {user?.promoCode ? "Change code" : "Apply"}
        </Button>
      </form>
      {apply.error ? <Alert>{apply.error}</Alert> : null}
      {done ? <Alert tone="success">{done}</Alert> : null}
      {user?.promoCode ? <InviteLink code={user.promoCode} /> : null}
    </Section>
  );
}

/**
 * Invite friends with your code, like the app's Copy link / Share code: the
 * link opens signup with the code already filled in and checked.
 */
function InviteLink({ code }: { code: string }) {
  const [note, setNote] = useState<string>();
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/signup?promo=${encodeURIComponent(code)}`;

  return (
    <div className="space-y-3 rounded-card border border-hairline bg-white/[0.02] p-4">
      <div>
        <p className="text-sm font-semibold text-ink">Invite friends</p>
        <p className="pt-0.5 text-[13px] text-ink-muted">
          Anyone who signs up with this link starts with code {code}.
        </p>
      </div>
      <p className="truncate rounded-lg bg-surface px-3 py-2 font-mono text-xs text-ink-muted">{link}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() =>
            void navigator.clipboard
              .writeText(link)
              .then(() => setNote("Link copied."))
              .catch(() => setNote("Could not copy. Select the link above instead."))
          }
        >
          Copy link
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            void shareLink(`Join me on AREIS with code ${code}`, link).then((how) =>
              setNote(how === "copied" ? "Link copied." : how === "failed" ? "Could not share the link." : undefined),
            )
          }
        >
          Share
        </Button>
      </div>
      {note ? <p className="text-xs text-success">{note}</p> : null}
    </div>
  );
}

/* Preferences ------------------------------------------------------------- */

export function Preferences() {
  const { user, refresh } = useSession();
  const list = useApi((signal) => categories.list(signal), "pref-categories");
  const [picked, setPicked] = useState<string[]>();
  const [saved, setSaved] = useState(false);

  const current = picked ?? user?.interest ?? [];
  const names = (list.data ?? []).map((c) => c.name).filter((n) => n && n !== "Other");

  const saveInterests = useAction(async () => {
    await users.updateProfile({ interest: current });
    await refresh();
    setPicked(undefined);
    setSaved(true);
  });

  const settings = {
    pushNotification: user?.settings?.pushNotification ?? true,
    emailNotification: user?.settings?.emailNotification ?? true,
    locationService: user?.settings?.locationService ?? true,
    profileStatus: user?.settings?.profileStatus ?? "public",
  };
  const toggle = useAction(async (patch: Partial<typeof settings>) => {
    await users.updateProfile({ settings: { ...settings, ...patch } });
    await refresh();
  });

  return (
    <>
      <Section id="preferences" title="Preferences" description="Pick the categories you collect. Your feed and recommendations lean toward them.">
        {list.loading ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <div className="flex flex-wrap gap-2">
            {names.map((name) => {
              const on = current.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setSaved(false);
                    setPicked(on ? current.filter((x) => x !== name) : [...current, name]);
                  }}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    on ? "border-accent/50 bg-accent/15 text-accent" : "border-hairline text-ink-muted hover:text-ink",
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-3">
          <Button variant="secondary" loading={saveInterests.pending} disabled={!picked || current.length === 0} onClick={() => void saveInterests.run()}>
            Save interests
          </Button>
          <span className="text-xs text-ink-dim">{current.length} selected</span>
        </div>
        {saveInterests.error ? <Alert>{saveInterests.error}</Alert> : null}
        {saved ? <Alert tone="success">Interests saved.</Alert> : null}
      </Section>

      <Section id="notifications" title="Notifications" description="How AREIS reaches you about bids, sales, offers and shows you follow.">
        <Toggle
          label="Push notifications"
          text="On your phone, from the AREIS app."
          on={settings.pushNotification}
          pending={toggle.pending}
          onChange={(v) => void toggle.run({ pushNotification: v })}
        />
        <Toggle
          label="Email notifications"
          text="Order receipts and shipping updates are always sent."
          on={settings.emailNotification}
          pending={toggle.pending}
          onChange={(v) => void toggle.run({ emailNotification: v })}
        />
        {toggle.error ? <Alert>{toggle.error}</Alert> : null}
      </Section>

      <Section id="privacy" title="Privacy" description="Who can see your profile.">
        <Toggle
          label="Public profile"
          text={settings.profileStatus === "public" ? "Anyone can see your profile, listings and shows." : "Only people you trade with can see your profile."}
          on={settings.profileStatus === "public"}
          pending={toggle.pending}
          onChange={(v) => void toggle.run({ profileStatus: v ? "public" : "private" })}
        />
      </Section>
    </>
  );
}

function Toggle({ label, text, on, pending, onChange }: { label: string; text: string; on: boolean; pending?: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-xs leading-relaxed text-ink-dim">{text}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={pending}
        onClick={() => onChange(!on)}
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          on ? "bg-accent" : "bg-white/[0.12]",
        )}
      >
        <span className={cn("absolute top-1 size-5 rounded-full bg-white shadow transition-all", on ? "left-6" : "left-1")} />
      </button>
    </div>
  );
}

/* Blocked users ----------------------------------------------------------- */

export function BlockedUsers() {
  const blocked = useApi((signal) => users.blocked(signal), "blocked-users");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const list = blocked.data ?? [];

  async function unblock(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await users.unblock(id);
      blocked.reload();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Section id="blocked" title="Blocked users" description="People you block cannot message you, bid in your shows or send you offers.">
      {blocked.loading ? (
        <Skeleton className="h-14 w-full" />
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-muted">You have not blocked anyone.</p>
      ) : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
          {list.map((person) => (
            <li key={person._id} className="flex items-center gap-3 px-4 py-3">
              <Avatar user={person} size="sm" />
              <Link href={`/u/${person._id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:text-accent">
                {displayName(person)}
              </Link>
              <Button size="sm" variant="ghost" loading={busy === person._id} onClick={() => void unblock(person._id)}>
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error ? <Alert>{error}</Alert> : null}
    </Section>
  );
}
