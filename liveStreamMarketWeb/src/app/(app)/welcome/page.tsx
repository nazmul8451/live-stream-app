"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Container } from "@/components/layout/Page";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Card";
import { IconCheck } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { categories, users } from "@/lib/resources";

/** Short examples under each category, the same ones the app shows (lib/core/areis_categories.dart). */
const EXAMPLES: Record<string, string> = {
  "Trading Cards & TCG": "Sports cards, Pokémon, MTG",
  "Sports Memorabilia": "Jerseys, autographs, memorabilia",
  "Toys & Collectibles": "Action figures, LEGO, die-cast, plush",
  "Sneakers & Streetwear": "Sneakers, apparel, streetwear",
  "Fashion & Apparel": "Designer bags, clothing",
  "Watches & Luxury": "Watches, luxury items",
  "Jewelry & Accessories": "Chains, rings, accessories",
  "Electronics & Tech": "Phones, tablets, tech",
  "Coins & Currency": "Coins, currency",
  "Comics, Anime & Manga": "Comics, manga, graphic novels",
  "Video Games": "Consoles, retro games",
  "Vintage & Antiques": "Vintage collectibles, antiques",
  "Home & Lifestyle": "Decor, lifestyle",
  "Beauty & Personal Care": "Skincare, makeup, fragrance",
  "Books, Music & Media": "Books, movies, music",
};

export default function WelcomePage() {
  return (
    <RequireAuth>
      <Suspense fallback={null}>
        <Welcome />
      </Suspense>
    </RequireAuth>
  );
}

/** Only same-site paths, so `?next=` can't send a new account somewhere else. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/marketplace";
}

/**
 * Right after a new account is verified, as in the app's "Choose what you're
 * into" step: pick the categories you collect so the feed leans toward them.
 * Skippable; the same choice lives in Settings → Preferences.
 */
function Welcome() {
  const router = useRouter();
  const next = safeNext(useSearchParams()?.get("next") ?? null);
  const { refresh } = useSession();
  const list = useApi((signal) => categories.list(signal), "welcome-categories");
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const names = (list.data ?? []).map((c) => c.name).filter((n) => n && n !== "Other");

  async function save() {
    if (picked.length === 0) return setError("Pick at least one, or skip for now.");
    setSaving(true);
    setError(undefined);
    try {
      await users.updateProfile({ interest: picked });
      await refresh();
      router.replace(next);
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <Container className="max-w-4xl pb-20 pt-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-accent">Welcome to AREIS</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">Choose what you&apos;re into</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
            Pick the categories you collect. We&apos;ll put live shows and listings from them first. You can change this anytime in Settings.
          </p>
        </div>
        <button type="button" onClick={() => router.replace(next)} className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-ink-dim hover:text-ink">
          Skip
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.loading
          ? Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-[76px] w-full rounded-xl" />)
          : names.map((name) => {
              const on = picked.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== name) : [...p, name]))}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border-2 px-4 py-3.5 text-left transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    on ? "border-accent bg-accent/[0.08]" : "border-hairline hover:border-hairline-strong",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{name}</span>
                    {EXAMPLES[name] ? <span className="block truncate text-xs text-ink-dim">{EXAMPLES[name]}</span> : null}
                  </span>
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                      on ? "border-accent bg-accent text-[#0f1220]" : "border-hairline-strong",
                    )}
                  >
                    {on ? <IconCheck size={13} strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })}
      </div>

      {list.error ? <Alert className="mt-6">{list.error.message}</Alert> : null}
      {error ? <Alert className="mt-6">{error}</Alert> : null}

      <div className="sticky bottom-4 mt-8 flex items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface-raised/95 px-5 py-4 backdrop-blur">
        <p className="text-sm text-ink-muted">{picked.length ? `${picked.length} selected` : "Nothing selected yet"}</p>
        <Button loading={saving} disabled={picked.length === 0} onClick={() => void save()}>
          Continue
        </Button>
      </div>
    </Container>
  );
}
