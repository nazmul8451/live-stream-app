"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { StreamCard } from "@/components/live/StreamCard";
import { ProductCard } from "@/components/market/ProductCard";
import { IconChevronRight, IconGavel, IconShield, IconSwap, IconTruck } from "@/components/ui/icons";
import { useSession } from "@/components/providers/SessionProvider";
import { useApi } from "@/hooks/useApi";
import { products, streams } from "@/lib/resources";
import { LotPreview, Slab } from "./LotPreview";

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
      <section className="relative isolate overflow-hidden border-b border-hairline">
        <HeroBackdrop />
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,640px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,720px)] lg:gap-12 lg:px-10 lg:py-24">
          <div className="max-w-2xl">
            <Link
              href={liveShows.length > 0 ? `/live/${liveShows[0]._id}` : "/live"}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-sm text-ink transition-colors hover:border-white/30"
            >
              <span className="size-2 rounded-full bg-danger shadow-[0_0_10px_rgba(240,79,79,0.8)]" />
              {liveShows.length > 0
                ? liveShows.length === 1
                  ? "1 show is live now"
                  : `${liveShows.length} shows are live now`
                : "Live card auctions"}
            </Link>
            <h1 className="text-[2.75rem] font-bold leading-[1.04] tracking-[-0.03em] text-white sm:text-[3.5rem] xl:text-[4rem]">
              Bid on cards{" "}
              <span className="bg-gradient-to-r from-[#a8b4ff] via-[#9d7bff] to-[#c07bff] bg-clip-text pr-2 italic text-transparent">
                live.
              </span>
              <br />
              Trade the ones you have.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-muted">
              Sellers open and auction trading cards and collectibles in live shows. Buy listings outright, or offer
              one of your cards in a swap. Payment is held until your order arrives.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/live" className={primaryCta}>
                <PlayIcon />
                Watch live shows
              </Link>
              <Link href="/marketplace" className={secondaryCta}>
                <StoreIcon />
                Browse the marketplace
              </Link>
            </div>
            <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-4">
              <Feature icon={<BoltIcon />} title="Live auctions" text="Real-time bidding" />
              <Feature icon={<IconShield size={18} />} title="Secure orders" text="Paid on delivery" />
              <Feature icon={<IconSwap size={18} />} title="Buy, sell or swap" text="Grow your collection" />
            </ul>
            {!signedIn ? (
              <p className="mt-8 text-sm text-ink-dim">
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
      <section className="relative border-b border-hairline">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-6 lg:px-10 lg:py-20">
          <h2 className="text-center text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
            Three ways to add to{" "}
            <span className="bg-gradient-to-r from-[#a8b4ff] to-[#b07bff] bg-clip-text text-transparent">your collection</span>
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3 lg:gap-6">
            <Way
              icon={<CartIcon />}
              title="Buy"
              text="Fixed-price listings from sellers verified through Stripe. Check out once and track the parcel."
              href="/marketplace"
            />
            <Way
              icon={<IconGavel size={24} />}
              title="Bid live"
              text="One card on the block at a time. Late bids add 15 seconds, and the winner pays right after."
              href="/live"
            />
            <Way
              icon={<IconSwap size={24} />}
              title="Trade or swap"
              text="Offer your cards for one you want, add cash either way, and ask the community to vote."
              href="/trades"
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
            <h2 className="text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">Every order is covered</h2>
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
          <div className="grid items-center gap-8 rounded-[22px] border border-[#9d8bff]/35 bg-[radial-gradient(80%_120%_at_100%_0%,rgba(124,92,255,0.25),transparent_60%),linear-gradient(180deg,#16132a,#0f0e18)] p-8 shadow-[0_30px_80px_-30px_rgba(124,92,255,0.5)] md:grid-cols-[1fr_auto] md:p-12">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">Sell your cards in a live show</h2>
              <p className="mt-3 text-ink-muted">
                Verify with Stripe, add your inventory here or in the app, then go live from your phone. Buyers bid,
                you ship, and payouts land in your Stripe account.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={signedIn ? "/sell" : "/signup"} className={primaryCta}>
                Start selling
              </Link>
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

function Way({ icon, title, text, href }: { icon: ReactNode; title: string; text: string; href: string }) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-5 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 transition-[border-color,background-color] hover:border-[#9d8bff]/50 lg:p-6"
    >
      <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-[#9d8bff]/25 bg-[#9d8bff]/15 text-[#b9a8ff] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold text-white">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{text}</span>
      </span>
      <IconChevronRight size={20} className="shrink-0 text-ink-dim transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
    </Link>
  );
}

function Feature({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#9d8bff]/40 text-[#b9a8ff]">
        {icon}
      </span>
      <span>
        <span className="block whitespace-nowrap text-sm font-semibold text-white">{title}</span>
        <span className="block whitespace-nowrap text-xs text-ink-muted">{text}</span>
      </span>
    </li>
  );
}

const primaryCta =
  "inline-flex h-13 items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#8b9bff] to-[#8a5cff] px-6 text-[15px] font-semibold text-white shadow-[0_10px_30px_-8px_rgba(138,92,255,0.7)] transition-[filter,transform] hover:brightness-110 active:scale-[0.98]";
const secondaryCta =
  "inline-flex h-13 items-center gap-2.5 rounded-xl border border-white/20 bg-white/[0.03] px-6 text-[15px] font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/[0.06]";

/** Violet light behind the hero and a few cards drifting at the edges. */
function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_75%_40%,rgba(124,92,255,0.22),transparent_70%),radial-gradient(45%_50%_at_10%_20%,rgba(139,155,255,0.12),transparent_70%),radial-gradient(50%_40%_at_50%_110%,rgba(124,92,255,0.18),transparent_70%)]" />
      <Slab className="absolute -left-10 top-[12%] hidden w-28 -rotate-[18deg] opacity-30 blur-[1.5px] lg:block" />
      <Slab className="absolute -left-6 bottom-[10%] hidden w-24 rotate-[14deg] opacity-25 blur-[2px] lg:block" />
      <Slab className="absolute -right-8 top-[8%] hidden w-24 rotate-[20deg] opacity-25 blur-[2px] xl:block" />
      <Slab className="absolute -right-10 bottom-[18%] hidden w-28 -rotate-[12deg] opacity-30 blur-[1.5px] xl:block" />
    </div>
  );
}

function svg(path: ReactNode, size = 18) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {path}
    </svg>
  );
}
const PlayIcon = () => svg(<><circle cx="12" cy="12" r="9" /><path d="m10 8.5 5 3.5-5 3.5z" fill="currentColor" /></>, 20);
const StoreIcon = () => svg(<><path d="M4 9h16l-1-4H5L4 9Z" /><path d="M5 9v10h14V9M9 19v-5h6v5" /></>, 20);
const BoltIcon = () => svg(<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />);
const CartIcon = () => svg(<><path d="M3 4h2l2.4 11h10.2L20 8H6.2" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></>, 26);

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#9d8bff]/40 bg-[#9d8bff]/10 text-[#b9a8ff]">{icon}</span>
      <span>
        <span className="block font-medium text-ink">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{children}</span>
      </span>
    </li>
  );
}
