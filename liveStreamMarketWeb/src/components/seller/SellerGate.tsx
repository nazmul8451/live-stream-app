"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useSession } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, Skeleton } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { IconCheck } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { legalPaths } from "@/lib/endpoints";
import { seller, users, type SellerOnboarding } from "@/lib/resources";

/**
 * Selling (listing items, going live) is for approved sellers only, the same
 * rule the server enforces. Until `canSell`, this shows where the person is in
 * becoming a seller instead of the page:
 *   1. apply (what you sell, accept the policies)
 *   2. connect Stripe for payouts
 *   3. wait for ARIES to approve
 */
export function SellerGate({ children, action = "do this" }: { children: ReactNode; action?: string }) {
  const state = useApi((signal) => seller.application(signal), "seller-onboarding");

  if (state.loading) {
    return (
      <div className="space-y-3 py-6">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-48 w-full rounded-card" />
      </div>
    );
  }
  if (state.data?.canSell) return <>{children}</>;

  return <SellerOnboardingCard data={state.data} action={action} onChange={state.reload} error={state.error?.message} />;
}

export function SellerOnboardingCard({
  data,
  action = "sell",
  onChange,
  error,
  compact = false,
}: {
  data?: SellerOnboarding;
  action?: string;
  onChange: () => void;
  error?: string;
  compact?: boolean;
}) {
  const applied = Boolean(data?.hasApplied);
  const stripeDone = Boolean(data?.stripeOnboardingComplete);
  const approved = Boolean(data?.adminApproved);
  const rejected = data?.status === "rejected";

  const connect = useAction(async () => {
    const link = await seller.onboardingLink();
    if (link?.url) window.location.href = link.url;
  });

  const steps: [string, string, boolean][] = [
    ["Apply", "Tell us what you sell and accept the seller policies.", applied],
    ["Connect payouts", "Stripe verifies who you are and where to send your money.", stripeDone],
    ["Get approved", "The ARIES team reviews new sellers, usually within a day.", approved],
  ];

  return (
    <Card className={cn("space-y-5", !compact && "mx-auto my-6 max-w-2xl")}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-ink">Become a seller to {action}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">
          Selling on ARIES opens once all three steps are done. You can keep buying, bidding and trading meanwhile.
        </p>
      </div>

      <ol className="space-y-3">
        {steps.map(([title, text, done], index) => {
          const current = !done && steps.slice(0, index).every((s) => s[2]);
          return (
            <li key={title} className="flex gap-3">
              <span
                className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  done ? "bg-success/20 text-success" : current ? "bg-accent text-[#0f1220]" : "bg-white/[0.06] text-ink-dim",
                )}
              >
                {done ? <IconCheck size={14} strokeWidth={3} /> : index + 1}
              </span>
              <div>
                <p className={cn("text-sm font-semibold", done || current ? "text-ink" : "text-ink-dim")}>{title}</p>
                <p className="text-xs leading-relaxed text-ink-dim">{text}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {error ? <Alert>{error}</Alert> : null}

      {rejected ? (
        <Alert>
          Your application was not approved{data?.rejectionReason ? `: ${data.rejectionReason}` : "."} Contact support if you think this is a mistake.
        </Alert>
      ) : !applied ? (
        <ApplyForm onApplied={onChange} />
      ) : !stripeDone ? (
        <div className="space-y-2">
          {(data?.outstandingRequirements?.length ?? 0) > 0 ? (
            <p className="text-xs text-ink-dim">Stripe still needs: {data?.outstandingRequirements?.join(", ")}</p>
          ) : null}
          {connect.error ? <Alert>{connect.error}</Alert> : null}
          <Button loading={connect.pending} onClick={() => void connect.run()}>
            Connect with Stripe
          </Button>
        </div>
      ) : !approved ? (
        <Alert tone="info">Thanks. Your application is with the ARIES team. We&apos;ll notify you when it is approved.</Alert>
      ) : (
        <Alert tone="info">Almost there: Stripe has not enabled payouts on your account yet. Check your Stripe dashboard.</Alert>
      )}
    </Card>
  );
}

function ApplyForm({ onApplied }: { onApplied: () => void }) {
  const { refresh } = useSession();
  const [what, setWhat] = useState("");
  const [business, setBusiness] = useState("");
  const [accepted, setAccepted] = useState({ policy: false, terms: false, rules: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const all = accepted.policy && accepted.terms && accepted.rules;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await seller.apply({
        whatTheySell: what.trim(),
        businessName: business.trim() || undefined,
        acceptSellerPolicy: true,
        acceptTermsAndConditions: true,
        acceptMarketplaceRules: true,
      });
      // Acting as a seller is what the rest of the seller tools check.
      await users.switchRole("SELLER").catch(() => undefined);
      await refresh();
      onApplied();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  }

  const doc = (key: keyof typeof legalPaths) => legalPaths[key];

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-hairline pt-5">
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium text-ink-muted">What will you sell?</span>
        <textarea
          value={what}
          onChange={(event) => setWhat(event.target.value)}
          rows={3}
          maxLength={500}
          required
          minLength={3}
          placeholder="Graded Pokémon and sports cards, some sealed product."
          className="w-full resize-y rounded-[10px] border border-hairline bg-surface px-3.5 py-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none"
        />
      </label>
      <Field label="Shop or business name (optional)" value={business} onChange={(event) => setBusiness(event.target.value)} maxLength={200} />
      <div className="space-y-2 pt-1">
        <Agree checked={accepted.policy} onChange={(v) => setAccepted({ ...accepted, policy: v })} href={doc("seller-policy")} label="Seller policy" />
        <Agree checked={accepted.terms} onChange={(v) => setAccepted({ ...accepted, terms: v })} href={doc("terms-and-condition")} label="Terms and conditions" />
        <Agree checked={accepted.rules} onChange={(v) => setAccepted({ ...accepted, rules: v })} href={doc("marketplace-rules")} label="Marketplace rules" />
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <Button type="submit" loading={saving} disabled={!all || what.trim().length < 3}>
        Submit application
      </Button>
    </form>
  );
}

function Agree({ checked, onChange, href, label }: { checked: boolean; onChange: (v: boolean) => void; href: string; label: string }) {
  return (
    <label className="flex items-center gap-2.5 text-sm text-ink-muted">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 accent-[#8b9bff]" />
      <span>
        I accept the{" "}
        <a href={href} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">
          {label}
        </a>
      </span>
    </label>
  );
}
