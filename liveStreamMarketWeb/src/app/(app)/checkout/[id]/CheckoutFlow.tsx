"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { IconBox } from "@/components/ui/icons";
import { StripePayment } from "@/components/payment/StripePayment";
import { useApi } from "@/hooks/useApi";
import { api, mediaUrl } from "@/lib/api";
import { endpoints } from "@/lib/endpoints";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { payments, products, shipping as shippingApi } from "@/lib/resources";
import { refId, type Product, type ShippingRate } from "@/lib/types";

/** Used only when live rates cannot be had (seller has no ship-from, carrier down). */
const DEFAULT_SHIPPING = 15;

/** "GroundAdvantage" → "Ground Advantage". */
const serviceName = (service: string) => service.replace(/([a-z])([A-Z])/g, "$1 $2");
const TAX_RATE = 0.05;

interface Address {
  fullName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

const EMPTY_ADDRESS: Address = {
  fullName: "",
  phone: "",
  street: "",
  city: "",
  state: "",
  postalCode: "",
  country: "USA",
};

export function CheckoutFlow({ productId }: { productId: string }) {
  return (
    <RequireAuth>
      <Checkout productId={productId} />
    </RequireAuth>
  );
}

function Checkout({ productId }: { productId: string }) {
  const router = useRouter();
  const { user } = useSession();
  const listing = useApi(
    (signal) => products.get(productId, signal),
    `checkout-product-${productId}`,
  );

  const [address, setAddress] = useState<Address>(EMPTY_ADDRESS);
  const [errors, setErrors] = useState<Partial<Record<keyof Address, string>>>({});
  const [intent, setIntent] = useState<{
    clientSecret: string;
    paymentIntentId?: string;
    stripeAccountId?: string;
    publishableKey?: string;
  }>();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();

  // Live carrier rates, fetched once the address is complete — the same
  // request the app's checkout makes. The buyer picks one; it sets the
  // shipping charge and is sent with the order so the seller's label matches.
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [rate, setRate] = useState<ShippingRate>();
  const [ratesState, setRatesState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [ratesMessage, setRatesMessage] = useState<string>();
  const addressReady =
    address.street.trim().length > 2 &&
    address.city.trim().length > 0 &&
    address.state.trim().length >= 2 &&
    address.postalCode.trim().length >= 5;
  const rateKey = addressReady
    ? [address.street, address.city, address.state, address.postalCode].map((v) => v.trim().toLowerCase()).join("|")
    : "";

  useEffect(() => {
    if (!rateKey || intent) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setRatesState("loading");
      setRatesMessage(undefined);
      try {
        const result = await shippingApi.rates(
          productId,
          {
            name: address.fullName.trim() || undefined,
            street1: address.street.trim(),
            city: address.city.trim(),
            state: address.state.trim(),
            zip: address.postalCode.trim(),
          },
          controller.signal,
        );
        const list = [...(result?.rates ?? [])].sort((a, b) => a.amount - b.amount);
        setRates(list);
        setRate((current) => list.find((r) => r.service === current?.service) ?? list[0]);
        setRatesState(list.length ? "ready" : "failed");
        if (!list.length) setRatesMessage("No carrier could quote this address.");
      } catch (error) {
        if (controller.signal.aborted) return;
        setRates([]);
        setRate(undefined);
        setRatesState("failed");
        setRatesMessage(errorMessage(error));
      }
    }, 600);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // The name only labels the parcel; re-quoting on every keystroke of it is waste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateKey, productId, intent]);

  const product = listing.data;
  const subtotal = product?.buyNowPrice ?? product?.estValue ?? 0;
  const shipping = rate?.amount ?? DEFAULT_SHIPPING;
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = Math.round((subtotal + shipping + tax) * 100) / 100;

  async function startPayment() {
    const required: Array<keyof Address> = [
      "fullName",
      "street",
      "city",
      "state",
      "postalCode",
    ];
    const next: Partial<Record<keyof Address, string>> = {};
    for (const key of required) {
      if (!address[key].trim()) next[key] = "Required";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setStartError(undefined);
    setStarting(true);
    try {
      const session = await payments.checkoutSession({
        amount: total,
        shipping,
        tax,
        currency: "USD",
        productName: product?.title ?? "Collector item",
        metadata: {
          purchaseType: "buy_now",
          productId,
          shippingStreet: address.street.trim(),
          shippingCity: address.city.trim(),
          shippingZip: address.postalCode.trim(),
        },
      });
      if (!session?.clientSecret) {
        throw new Error("The payment could not be started. Try again.");
      }
      setIntent({
        clientSecret: session.clientSecret,
        paymentIntentId:
          (session as { paymentIntentId?: string }).paymentIntentId ?? undefined,
        stripeAccountId:
          (session as { stripeAccountId?: string }).stripeAccountId ?? undefined,
        publishableKey: session.publishableKey,
      });
    } catch (error) {
      setStartError(errorMessage(error));
    } finally {
      setStarting(false);
    }
  }

  /** Records the order once Stripe says the money moved. */
  async function recordOrder(paymentIntentId?: string) {
    if (!product) return;
    await api.post(endpoints.orders.list, {
      productId: product._id,
      sellerId: refId(product.sellerId),
      buyerId: user?._id,
      purchaseType: "buy_now",
      totalPaid: total,
      ...(rate ? { shippingService: rate.service } : {}),
      ...(paymentIntentId?.startsWith("pi_") ? { paymentIntentId } : {}),
      amountDetails: {
        itemSubtotal: subtotal,
        shipping,
        taxes: tax,
        processingFee: 0,
        charityContribution: 0,
        totalPaid: total,
      },
      shippingAddress: {
        fullName: address.fullName.trim(),
        phone: address.phone.trim(),
        street: address.street.trim(),
        city: address.city.trim(),
        state: address.state.trim(),
        postalCode: address.postalCode.trim(),
        zipCode: address.postalCode.trim(),
        country: address.country.trim() || "USA",
      },
      trackingDetails: { status: "Order Placed" },
    });
  }

  if (listing.loading) {
    return (
      <Container className="pb-16">
        <PageHeader title="Checkout" />
        <Skeleton className="h-96 w-full rounded-card-lg" />
      </Container>
    );
  }

  if (!product) {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconBox size={26} />}
          title="This listing is gone"
          description="It may have sold while you were looking at it."
          action={
            <Button variant="secondary" onClick={() => router.push("/marketplace")}>
              Back to the marketplace
            </Button>
          }
        />
      </Container>
    );
  }

  if (product.status === "sold") {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconBox size={26} />}
          title="Already sold"
          description="Someone got there first. Nothing has been charged."
          action={
            <Button variant="secondary" onClick={() => router.push("/marketplace")}>
              Find something else
            </Button>
          }
        />
      </Container>
    );
  }

  return (
    <Container className="pb-16">
      <PageHeader
        title="Checkout"
        description="Payment is held until the seller ships and the item is marked delivered."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
        <div className="space-y-6">
          <Card className="space-y-5">
            <h2 className="text-[15px] font-medium text-ink">
              Delivery address
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Full name"
                autoComplete="name"
                value={address.fullName}
                onChange={(event) =>
                  setAddress((a) => ({ ...a, fullName: event.target.value }))
                }
                error={errors.fullName}
                disabled={Boolean(intent)}
              />
              <Field
                label="Phone"
                type="tel"
                autoComplete="tel"
                value={address.phone}
                onChange={(event) =>
                  setAddress((a) => ({ ...a, phone: event.target.value }))
                }
                disabled={Boolean(intent)}
              />
            </div>

            <Field
              label="Street"
              autoComplete="address-line1"
              value={address.street}
              onChange={(event) =>
                setAddress((a) => ({ ...a, street: event.target.value }))
              }
              error={errors.street}
              disabled={Boolean(intent)}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                label="City"
                autoComplete="address-level2"
                value={address.city}
                onChange={(event) =>
                  setAddress((a) => ({ ...a, city: event.target.value }))
                }
                error={errors.city}
                disabled={Boolean(intent)}
              />
              <Field
                label="State"
                autoComplete="address-level1"
                value={address.state}
                onChange={(event) =>
                  setAddress((a) => ({ ...a, state: event.target.value }))
                }
                error={errors.state}
                disabled={Boolean(intent)}
              />
              <Field
                label="ZIP"
                autoComplete="postal-code"
                inputMode="numeric"
                value={address.postalCode}
                onChange={(event) =>
                  setAddress((a) => ({ ...a, postalCode: event.target.value }))
                }
                error={errors.postalCode}
                disabled={Boolean(intent)}
              />
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-[15px] font-medium text-ink">Shipping</h2>
            {!addressReady ? (
              <p className="text-sm text-ink-dim">Enter your address to see shipping options.</p>
            ) : ratesState === "loading" || ratesState === "idle" ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : ratesState === "failed" ? (
              <Alert tone="info">
                Live rates are not available{ratesMessage ? `: ${ratesMessage}` : "."} The flat {formatMoney(DEFAULT_SHIPPING)} rate applies.
              </Alert>
            ) : (
              <div role="radiogroup" aria-label="Shipping option" className="space-y-2">
                {rates.map((option) => {
                  const on = rate?.id === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={Boolean(intent)}
                      onClick={() => setRate(option)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors disabled:opacity-70",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                        on ? "border-accent bg-accent/[0.07]" : "border-hairline hover:border-hairline-strong",
                      )}
                    >
                      <span className={cn("size-4 shrink-0 rounded-full border-2", on ? "border-accent bg-accent" : "border-hairline-strong")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink">
                          {option.carrier} {serviceName(option.service)}
                        </span>
                        <span className="block text-xs text-ink-dim">
                          {option.deliveryDays ? `Arrives in about ${option.deliveryDays} ${option.deliveryDays === 1 ? "day" : "days"}` : "Tracked"}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-ink">{formatMoney(option.amount)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {startError ? <Alert>{startError}</Alert> : null}

          {intent ? (
            <Card className="space-y-5">
              <h2 className="text-[15px] font-medium text-ink">
                Payment
              </h2>
              <StripePayment
                intent={intent}
                total={total}
                onPaid={async (paymentIntentId) => {
                  await recordOrder(paymentIntentId);
                  router.replace("/orders?placed=1");
                }}
              />
            </Card>
          ) : (
            <Button size="lg" block loading={starting} disabled={addressReady && ratesState === "loading"} onClick={startPayment}>
              Continue to payment
            </Button>
          )}
        </div>

        <OrderSummary
          product={product}
          subtotal={subtotal}
          shipping={shipping}
          tax={tax}
          total={total}
        />
      </div>
    </Container>
  );
}

function OrderSummary({
  product,
  subtotal,
  shipping,
  tax,
  total,
}: {
  product: Product;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
}) {
  const image = useMemo(() => mediaUrl(product.images?.[0]), [product.images]);

  return (
    <Card className="h-fit space-y-5 lg:sticky lg:top-24">
      <div className="flex gap-3.5">
        <span className="size-20 shrink-0 overflow-hidden rounded-xl bg-surface-high">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- remote media host
            <img src={image} alt="" className="size-full object-cover" />
          ) : null}
        </span>
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
            {product.title}
          </p>
          {product.condition ? (
            <p className="mt-1 text-xs font-medium text-ink-dim">{product.condition}</p>
          ) : null}
        </div>
      </div>

      <dl className="space-y-2.5 border-t border-hairline pt-5 text-sm">
        <Row label="Item">{formatMoney(subtotal)}</Row>
        <Row label="Shipping">{formatMoney(shipping)}</Row>
        <Row label="Estimated tax">{formatMoney(tax)}</Row>
        <div className="flex items-baseline justify-between border-t border-hairline pt-3">
          <dt className="text-sm font-semibold text-ink">Total</dt>
          <dd className="text-xl font-semibold text-ink">
            {formatMoney(total)}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}
