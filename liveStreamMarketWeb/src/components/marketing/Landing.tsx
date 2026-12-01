"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { StreamCard } from "@/components/live/StreamCard";
import { ProductCard } from "@/components/market/ProductCard";
import { ButtonLink } from "@/components/ui/Button";
import { IconChevronRight, IconGavel, IconShield, IconSwap, IconTag, IconTruck } from "@/components/ui/icons";
import { useSession } from "@/components/providers/SessionProvider";
import { useApi } from "@/hooks/useApi";
import { products, streams } from "@/lib/resources";
import { LotPreview } from "./LotPreview";

/**
 * The front door. Signed out it explains the three ways ARIES works; signed
 * in it is still the overview, with what is live and new right now. Every
 * list here is real data and simply disappears when it is empty.
 */
export function Landing() {
  const { signedIn } = useSession();
  const live = useApi((signal) => streams.list("live", signal), "home-live");
  const upcoming = useApi((signal) => streams.list("scheduled", signal), "home-upcoming");
  const latest = useApi(
    (signal) => products.list({ limit: 8, sortBy: "createdAt", sortOrder: "desc" }, signal),
    "home-latest",
  );

  const liveShows = live.data ?? [];
  const nextShows = upcoming.data ?? [];
  const listings = latest.data?.items ?? [];

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-hairline">
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,620px)] lg:gap-16 lg:px-10 lg:py-24">
          <div className="max-w-xl">
            {liveShows.length > 0 ? (
              <Link
                href={`/live/${liveShows[0]._id}`}
                className="mb-6 inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-[13px] text-ink-muted transition-colors hover:text-ink"
              >
                <span className="size-1.5 rounded-full bg-danger" />
                {liveShows.length === 1 ? "1 show is live now" : `${liveShows.length} shows are live now`}
                <IconChevronRight size={14} />
              </Link>
            ) : null}
            <h1 className="text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.02em] text-ink sm:text-5xl lg:text-[3.5rem]">
              Bid on cards live. Trade the ones you have.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink-muted">
              Sellers open and auction trading cards and collectibles in live shows. Buy listings outright, or offer
              one of your cards in a swap. Payment is held until your order arrives.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/live" size="lg">
                Watch live shows
              </ButtonLink>
              <ButtonLink href="/marketplace" size="lg" variant="secondary">
                Browse the marketplace
              </ButtonLink>
            </div>
            {!signedIn ? (
              <p className="mt-5 text-sm text-ink-dim">
                New here?{" "}
                <Link href="/signup" className="text-ink-muted underline-offset-4 hover:text-ink hover:underline">
                  Create a free account
                </Link>
              </p>
            ) : null}
          </div>

          <LotPreview className="hidden sm:grid" />
          <LotPreview compact className="mx-auto w-full max-w-sm sm:hidden" />
        </div>
      </section>

      {/* Live now / upcoming */}
      {liveShows.length > 0 || nextShows.length > 0 ? (
        <Section
          title={liveShows.length > 0 ? "Live now" : "Coming up"}
          action={{ href: "/live", label: "All shows" }}
        >
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            {(liveShows.length > 0 ? liveShows : nextShows).slice(0, 5).map((stream) => (
              <StreamCard key={stream._id} stream={stream} />
            ))}
          </div>
        </Section>
      ) : null}

      {/* Three ways */}
      <section className="border-b border-hairline">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-6 lg:px-10 lg:py-20">
          <h2 className="max-w-xl text-2xl font-semibold text-ink sm:text-3xl">Three ways to add to your collection</h2>
          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline md:grid-cols-3">
            <Way
              icon={<IconGavel size={18} />}
              title="Live auctions"
              text="Hosts put one card on the block at a time. Bids land in seconds, the clock resets on late bids, and the winner pays right after."
              href="/live"
              cta="See who is live"
            />
            <Way
              icon={<IconTag size={18} />}
              title="Buy now"
              text="Fixed-price listings from sellers verified through Stripe. Checkout once, track the parcel, and confirm when it arrives."
              href="/marketplace"
              cta="Browse listings"
            />
            <Way
              icon={<IconSwap size={18} />}
              title="Card-for-card trades"
              text="Offer one of your cards for one you want, add cash either way, and let the community vote when you want a second opinion."
              href="/trades"
              cta="Open trades"
            />
          </div>
        </div>
      </section>

      {/* Latest listings */}
      {listings.length > 0 ? (
        <Section title="Just listed" action={{ href: "/marketplace", label: "Marketplace" }}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {listings.slice(0, 8).map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        </Section>
      ) : null}

      {/* Protection */}
      <section className="border-b border-hairline">
        <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,420px)_1fr] lg:px-10 lg:py-20">
          <div>
            <h2 className="text-2xl font-semibold text-ink sm:text-3xl">Every order is covered</h2>
            <p className="mt-3 text-ink-muted">
              The same rules apply whether you won it in a show, bought it outright or settled a trade.
            </p>
          </div>
          <ul className="grid gap-6 sm:grid-cols-2">
            <Point icon={<IconShield size={18} />} title="Payment held until delivery">
              The seller is paid once the order is marked delivered, not when you check out.
            </Point>
            <Point icon={<IconTruck size={18} />} title="Tracked shipping">
              Orders ship with tracking you can follow from Purchases.
            </Point>
            <Point icon={<IconSwap size={18} />} title="Refunds reviewed by ARIES">
              If something arrives wrong, open a refund request and our team reviews it.
            </Point>
            <Point icon={<IconGavel size={18} />} title="Sellers verified through Stripe">
              Nobody can list or go live until Stripe has verified who they are.
            </Point>
          </ul>
        </div>
      </section>

      {/* Sellers */}
      <section>
        <div className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-6 lg:px-10 lg:py-20">
          <div className="grid items-center gap-8 rounded-2xl border border-hairline bg-surface p-8 md:grid-cols-[1fr_auto] md:p-12">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold text-ink sm:text-3xl">Sell your cards in a live show</h2>
              <p className="mt-3 text-ink-muted">
                Verify with Stripe, add your inventory here or in the app, then go live from your phone. Buyers bid,
                you ship, and payouts land in your Stripe account.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={signedIn ? "/sell" : "/signup"} size="lg">
                Start selling
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="border-b border-hairline">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
          {action ? (
            <Link href={action.href} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
              {action.label}
              <IconChevronRight size={14} />
            </Link>
          ) : null}
        </div>
        {children}
      </div>
    </section>
  );
}

function Way({ icon, title, text, href, cta }: { icon: ReactNode; title: string; text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-col bg-surface p-6 lg:p-8">
      <span className="flex size-9 items-center justify-center rounded-lg bg-white/[0.06] text-ink-muted">{icon}</span>
      <h3 className="mt-5 text-lg font-medium text-ink">{title}</h3>
      <p className="mt-2 flex-1 text-[15px] leading-relaxed text-ink-muted">{text}</p>
      <Link href={href} className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-[#a9b5ff]">
        {cta}
        <IconChevronRight size={14} />
      </Link>
    </div>
  );
}

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 text-ink-dim">{icon}</span>
      <span>
        <span className="block font-medium text-ink">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{children}</span>
      </span>
    </li>
  );
}
