"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { timeLeft } from "@/components/orders/UnpaidWins";
import { StripePayment, type PaymentIntentInfo } from "@/components/payment/StripePayment";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { IconBox } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { wins } from "@/lib/resources";
import type { UnpaidWin, User, WinShippingAddress } from "@/lib/types";

/** The app remembers the last address under the same idea; the web keeps its own copy. */
const ADDRESS_KEY = "aries.lastShippingAddress";

const EMPTY: WinShippingAddress = {
  fullName: "",
  phone: "",
  street: "",
  city: "",
  state: "",
  postalCode: "",
  country: "US",
};

const REQUIRED: Array<keyof WinShippingAddress> = ["fullName", "street", "city", "state", "postalCode", "country"];

function initialAddress(user?: User | null): WinShippingAddress {
  try {
    const saved = window.localStorage.getItem(ADDRESS_KEY);
    if (saved) return { ...EMPTY, ...(JSON.parse(saved) as Partial<WinShippingAddress>) };
  } catch {
    // Private mode or bad JSON: fall through to the profile.
  }
  return {
    ...EMPTY,
    fullName: user?.fullName ?? user?.name ?? "",
    street: user?.address?.presentAddress ?? "",
    city: user?.address?.city ?? "",
    postalCode: user?.address?.postalCode ?? "",
  };
}

export function PayWinFlow({ paymentId }: { paymentId: string }) {
  return (
    <RequireAuth>
      <PayWin paymentId={paymentId} />
    </RequireAuth>
  );
}

function PayWin({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const list = useApi((signal) => wins.unpaid(signal), `unpaid-win-${paymentId}`);
  const win = list.data?.find((w) => w.paymentId === paymentId);

  if (list.loading) {
    return (
      <Container className="pb-16">
        <PageHeader title="Pay for your win" />
        <Skeleton className="h-96 w-full rounded-card-lg" />
      </Container>
    );
  }

  if (list.error) {
    return (
      <Container className="pb-16">
        <PageHeader title="Pay for your win" />
        <Alert>{list.error.message}</Alert>
      </Container>
    );
  }

  if (!win || win.confirming) {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconBox size={26} />}
          title={win?.confirming ? "Payment is being confirmed" : "Nothing to pay here"}
          description={
            win?.confirming
              ? "Stripe has your payment. The order appears in Purchases in a moment."
              : "This win is already paid, or the 24 hours to pay ran out and the lot went back to the seller."
          }
          action={
            <Button variant="secondary" onClick={() => router.push("/orders")}>
              Go to Purchases
            </Button>
          }
        />
      </Container>
    );
  }

  return <PayForm win={win} />;
}

function PayForm({ win }: { win: UnpaidWin }) {
  const router = useRouter();
  const { user } = useSession();
  const [address, setAddress] = useState<WinShippingAddress>(() => initialAddress(user));
  const [errors, setErrors] = useState<Partial<Record<keyof WinShippingAddress, string>>>({});
  const [intent, setIntent] = useState<PaymentIntentInfo>();
  /** Known once the address is in: shipping is priced to it. */
  const [shipping, setShipping] = useState<number>();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();

  const set = (key: keyof WinShippingAddress) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setAddress((a) => ({ ...a, [key]: event.target.value }));

  async function start() {
    const next: Partial<Record<keyof WinShippingAddress, string>> = {};
    for (const key of REQUIRED) if (!String(address[key] ?? "").trim()) next[key] = "Required";
    setErrors(next);
    if (Object.keys(next).length) return;

    const clean: WinShippingAddress = {
      fullName: address.fullName.trim(),
      phone: address.phone?.trim() || undefined,
      street: address.street.trim(),
      city: address.city.trim(),
      state: address.state.trim().toUpperCase(),
      postalCode: address.postalCode.trim(),
      country: address.country.trim().toUpperCase(),
    };
    setStarting(true);
    setStartError(undefined);
    try {
      const result = await wins.intent(win.paymentId, clean);
      if (!result?.clientSecret) throw new Error("The payment could not be started. Try again.");
      try {
        window.localStorage.setItem(ADDRESS_KEY, JSON.stringify(clean));
      } catch {
        // Remembering the address is a convenience only.
      }
      setShipping(result.shippingAmount);
      setIntent({
        clientSecret: result.clientSecret,
        paymentIntentId: result.paymentIntentId,
        stripeAccountId: result.stripeAccountId,
        publishableKey: result.publishableKey,
      });
    } catch (error) {
      setStartError(errorMessage(error));
    } finally {
      setStarting(false);
    }
  }

  /** Paid on Stripe: ask the server to make the order now (its webhook is the backup). */
  async function onPaid() {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { status } = await wins.confirm(win.paymentId);
        if (status === "paid") break;
      } catch {
        // The webhook will still create the order; keep trying briefly.
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    router.replace("/orders?paid=win");
  }

  const image = mediaUrl(win.productImage);
  const left = timeLeft(win.expiresAt);
  const locked = Boolean(intent);
  const total = win.amount + (locked ? shipping ?? 0 : 0);

  return (
    <Container className="pb-16">
      <PageHeader
        title="Pay for your win"
        description="You won this lot without a saved card. Pay here to lock it in."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
        <div className="space-y-6">
          <Card className="space-y-5">
            <h2 className="text-[15px] font-medium text-ink">Where should we ship it?</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" autoComplete="name" value={address.fullName} onChange={set("fullName")} error={errors.fullName} disabled={locked} />
              <Field label="Phone" type="tel" autoComplete="tel" value={address.phone ?? ""} onChange={set("phone")} disabled={locked} />
            </div>
            <Field label="Street" autoComplete="address-line1" value={address.street} onChange={set("street")} error={errors.street} disabled={locked} />
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="City" autoComplete="address-level2" value={address.city} onChange={set("city")} error={errors.city} disabled={locked} />
              <Field label="State" autoComplete="address-level1" value={address.state} onChange={set("state")} error={errors.state} disabled={locked} />
              <Field label="ZIP" autoComplete="postal-code" inputMode="numeric" value={address.postalCode} onChange={set("postalCode")} error={errors.postalCode} disabled={locked} />
              <Field label="Country" autoComplete="country" value={address.country} onChange={set("country")} error={errors.country} disabled={locked} />
            </div>
          </Card>

          {startError ? <Alert>{startError}</Alert> : null}

          {intent ? (
            <Card className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-medium text-ink">Payment</h2>
                <button
                  type="button"
                  onClick={() => setIntent(undefined)}
                  className="text-xs font-medium text-ink-dim hover:text-ink"
                >
                  Edit address
                </button>
              </div>
              <StripePayment intent={intent} total={total} onPaid={onPaid} />
            </Card>
          ) : (
            <Button size="lg" block loading={starting} onClick={start}>
              Continue to payment
            </Button>
          )}
        </div>

        <Card className="h-fit space-y-5 lg:sticky lg:top-24">
          <div className="flex gap-3.5">
            <span className="size-20 shrink-0 overflow-hidden rounded-xl bg-surface-high">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote media host
                <img src={image} alt="" className="size-full object-cover" />
              ) : null}
            </span>
            <div className="min-w-0 space-y-1.5">
              <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{win.productTitle}</p>
              {win.sellerName ? <p className="text-xs font-medium text-ink-dim">From {win.sellerName}</p> : null}
              <div className="flex flex-wrap gap-1.5">
                <Badge>Auction win</Badge>
                {left ? <Badge tone="warning">{left}</Badge> : null}
              </div>
            </div>
          </div>
          <dl className="space-y-2.5 border-t border-hairline pt-5 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-muted">Winning bid</dt>
              <dd className="font-medium text-ink">{formatMoney(win.amount)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-muted">Shipping (USPS)</dt>
              <dd className="font-medium text-ink">
                {locked && shipping !== undefined ? (shipping > 0 ? formatMoney(shipping) : "Already paid") : "Added after your address"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between border-t border-hairline pt-3">
              <dt className="text-sm font-semibold text-ink">Total</dt>
              <dd className="text-xl font-semibold text-ink">{formatMoney(total)}</dd>
            </div>
          </dl>
          <p className="text-xs text-ink-dim">
            Paid straight to the seller through Stripe. Unpaid wins go back to the seller after 24 hours.
          </p>
        </Card>
      </div>
    </Container>
  );
}
