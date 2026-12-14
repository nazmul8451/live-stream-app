"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { StreamCard } from "@/components/live/StreamCard";
import { ProductCard } from "@/components/market/ProductCard";
import { IconChevronRight, IconGavel, IconShield, IconSwap, IconTruck } from "@/components/ui/icons";
import { useSession } from "@/components/providers/SessionProvider";
import { useApi } from "@/hooks/useApi";
import { categories, homeContent, products, streams, type HomeContent, type HomeIcon } from "@/lib/resources";
import { mediaUrl } from "@/lib/api";
import { Slab } from "./LotPreview";

/**
 * The front door. Signed out it explains the three ways AREIS works; signed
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

  const saved = useApi((signal) => homeContent.get(signal), "home-content");
  const home = saved.data ?? HOME_FALLBACK;
  const hero = { ...HOME_FALLBACK.hero, ...home.hero };

  const liveShows = live.data ?? [];
  const nextShows = upcoming.data ?? [];
  const listings = latest.data?.items ?? [];

  return (
    <div>
      {/* Hero, tiles and badges: edited by admins from the dashboard */}
      <section className="relative isolate overflow-hidden">
        <HeroBackdrop />
        <div className="relative mx-auto w-full max-w-[1440px] px-4 pb-7 pt-9 sm:px-6 md:pb-12 md:pt-16 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:items-center lg:gap-12 lg:px-10 lg:pb-14 lg:pt-20">
          <div className="relative z-10">
            <h1 className="text-[2.15rem] font-extrabold leading-[1.05] tracking-[-0.03em] text-white min-[400px]:text-[2.4rem] sm:text-[3.6rem] xl:text-[4.25rem]">
              {hero.titleLine1}
              {hero.titleLine2 ? (
                <span className="block whitespace-nowrap bg-gradient-to-r from-[#b96bff] to-[#6d8dff] bg-clip-text pb-1 text-transparent">
                  {hero.titleLine2}
                </span>
              ) : null}
            </h1>
            {hero.subtitle ? (
              <p className="mt-3 max-w-[58%] text-[15px] leading-snug text-white/80 sm:mt-5 sm:max-w-md sm:text-lg lg:max-w-lg">
                {hero.subtitle}
              </p>
            ) : null}
            <SmartLink href={hero.ctaLink || "/marketplace"} className={heroCta}>
              <span className="flex size-6 items-center justify-center rounded-full bg-white/15">
                <PlayIcon />
              </span>
              {hero.ctaLabel}
              <span aria-hidden>→</span>
            </SmartLink>
            {!signedIn ? (
              <p className="mt-4 text-sm text-ink-dim">
                New here?{" "}
                <Link href="/signup" className="text-ink-muted underline-offset-4 hover:text-ink hover:underline">
                  Create a free account
                </Link>
              </p>
            ) : null}
          </div>
          <HeroArt imageUrl={hero.imageUrl} />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <CategoryTiles tiles={home.tiles} />
          <TrustRow items={home.trust} />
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
            <Point icon={<IconSwap size={18} />} title="Refunds reviewed by AREIS">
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

const primaryCta =
  "inline-flex h-13 items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#8b9bff] to-[#8a5cff] px-6 text-[15px] font-semibold text-white shadow-[0_10px_30px_-8px_rgba(138,92,255,0.7)] transition-[filter,transform] hover:brightness-110 active:scale-[0.98]";

/**
 * Where each floating card sits around the hero, how it leans, and which card
 * it is. They only appear on screens wide enough to leave a gutter beside the
 * hero content, and tuck further in once there is more room.
 */
const FLOATERS = [
  { theme: "water", delay: "0s", spot: "-left-4 top-[8%] w-28 -rotate-[14deg] min-[1880px]:left-6" },
  { theme: "rookie", delay: "-3s", spot: "left-0 bottom-[8%] w-24 rotate-[12deg] min-[1880px]:left-10" },
  { theme: "electric", delay: "-5s", spot: "-right-2 top-[7%] w-24 rotate-[16deg] min-[1880px]:right-8" },
  { theme: "fire", delay: "-1.5s", spot: "-right-4 bottom-[8%] w-28 -rotate-[10deg] min-[1880px]:right-4" },
] as const;

/** Violet light behind the hero, with graded cards drifting at the edges. */
function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_75%_40%,rgba(124,92,255,0.22),transparent_70%),radial-gradient(45%_50%_at_10%_20%,rgba(139,155,255,0.12),transparent_70%),radial-gradient(50%_40%_at_50%_110%,rgba(124,92,255,0.18),transparent_70%)]" />
      {FLOATERS.map(({ theme, delay, spot }) => (
        <div
          key={theme}
          className={`absolute hidden animate-[drift_9s_ease-in-out_infinite] min-[1700px]:block ${spot}`}
          style={{ animationDelay: delay }}
        >
          <Slab theme={theme} className="opacity-75" />
        </div>
      ))}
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

const heroCta =
  "mt-6 inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-gradient-to-r from-[#7a4cf5] to-[#a24cf0] pl-2.5 pr-5 text-[14px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(150,80,240,0.9)] transition-[filter,transform] hover:brightness-110 active:scale-[0.98] sm:mt-8 sm:h-13 sm:text-[15px]";

/** Shown while the saved version loads, and if the API is unreachable. */
const HOME_FALLBACK: HomeContent = {
  hero: {
    titleLine1: "Discover.",
    titleLine2: "Buy. Sell. Trade.",
    subtitle: "The ultimate marketplace for everything you love.",
    ctaLabel: "Explore the Marketplace",
    ctaLink: "/marketplace",
  },
  tiles: [
    { label: "Fashion", icon: "fashion", enabled: true },
    { label: "Jewelry", icon: "jewelry", enabled: true },
    { label: "Cards", icon: "cards", enabled: true },
    { label: "Electronics", icon: "electronics", enabled: true },
    { label: "Sneakers", icon: "sneakers", enabled: true },
    { label: "Collectibles", icon: "collectibles", enabled: true },
  ],
  trust: [
    { icon: "shield", text: "Authenticated Items" },
    { icon: "bolt", text: "Secure Checkout" },
    { icon: "people", text: "Trusted Community" },
  ],
};

/** Site paths stay in the app; full URLs open as normal links. */
function SmartLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (/^https?:\/\//i.test(href)) {
    return (
      <a href={href} className={className} rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return (
    <Link href={href.startsWith("/") ? href : "/marketplace"} className={className}>
      {children}
    </Link>
  );
}

/** The admin's picture if there is one, otherwise a fan of graded cards. */
function HeroArt({ imageUrl }: { imageUrl?: string }) {
  const src = mediaUrl(imageUrl);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute right-[-4%] top-5 w-[44%] max-w-[250px] [mask-image:linear-gradient(to_right,transparent,black_45%)] sm:right-2 sm:top-10 sm:w-[38%] sm:max-w-[320px] sm:[mask-image:none] lg:relative lg:right-auto lg:top-auto lg:mx-auto lg:w-full lg:max-w-[440px]"
    >
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,rgba(140,90,255,0.35),transparent)] blur-2xl" />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="relative aspect-[4/5] w-full object-contain" />
      ) : (
        <div className="relative aspect-[4/5]">
          <div className="absolute left-[2%] top-[14%] w-[54%] -rotate-[12deg]">
            <Slab theme="water" className="opacity-85" />
          </div>
          <div className="absolute right-0 top-[10%] w-[54%] rotate-[10deg]">
            <Slab theme="electric" className="opacity-85" />
          </div>
          <div className="absolute left-[20%] top-0 w-[62%] animate-[drift_9s_ease-in-out_infinite]">
            <Slab theme="fire" />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The shop-by tiles. A tile opens its chosen category, else its own link,
 * else the category whose name starts the same way (ids differ per server).
 */
function CategoryTiles({ tiles }: { tiles: HomeContent["tiles"] }) {
  const list = useApi((signal) => categories.list(signal), "categories");
  const all = list.data ?? [];
  const shown = tiles.filter((t) => t.enabled);
  if (!shown.length) return null;
  return (
    <nav aria-label="Shop by category" className="grid grid-cols-3 gap-3 sm:gap-4 lg:grid-cols-6">
      {shown.map((tile, i) => {
        const word = tile.label.trim().split(/\s+/)[0]?.toLowerCase().replace(/s$/, "") ?? "";
        const named = word ? all.find((c) => (c.name ?? "").toLowerCase().includes(word)) : undefined;
        const href = tile.link
          ? tile.link
          : tile.categoryId
            ? `/marketplace?category=${tile.categoryId}`
            : named
              ? `/marketplace?category=${named._id}`
              : `/marketplace?q=${encodeURIComponent(tile.label)}`;
        const img = mediaUrl(tile.imageUrl);
        return (
          <SmartLink
            key={`${tile.label}-${i}`}
            href={href}
            className="group flex aspect-[1.15] flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#7d64e8]/50 bg-[linear-gradient(165deg,#1b1631,#100e1c_60%)] px-2 text-white transition-[border-color,transform] hover:-translate-y-0.5 hover:border-[#b3a2ff]"
          >
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} alt="" className="size-10 object-contain sm:size-12" />
            ) : (
              <span className="text-white/95">{homeIcon(tile.icon, 32)}</span>
            )}
            <span className="max-w-full truncate text-[13px] font-medium sm:text-sm">{tile.label}</span>
          </SmartLink>
        );
      })}
    </nav>
  );
}

function TrustRow({ items }: { items: HomeContent["trust"] }) {
  if (!items.length) return null;
  return (
    <ul
      className="mb-10 mt-4 grid divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03] py-3 sm:mt-6 lg:mb-14"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, i) => (
        <li key={`${item.text}-${i}`} className="flex items-center justify-center gap-2 px-2 text-white/85">
          <span className="shrink-0 text-white">{homeIcon(item.icon, 20)}</span>
          <span className="text-[11px] leading-tight sm:text-sm">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

const ICON_PATHS: Record<HomeIcon, ReactNode> = {
  fashion: <path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3Z" />,
  jewelry: <><path d="M6 4h12l3 5-9 11L3 9l3-5Z" /><path d="M3 9h18M9 4l3 16 3-16" /></>,
  cards: <><rect x="6" y="3" width="12" height="18" rx="2" /><rect x="9" y="6" width="6" height="7" rx="1" /><path d="M9 16h6" /></>,
  electronics: <><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M2 19h20" /></>,
  sneakers: <><path d="M2 16c0-2 1-6 2-7l3 1c1 2 3 3 5 3l7 1c2 .5 3 1.5 3 3v1H2v-2Z" /><path d="M9 11.5l1.5-1.5M11.5 12.5 13 11" /></>,
  collectibles: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7L12 3Z" />,
  star: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7L12 3Z" />,
  watch: <><circle cx="12" cy="12" r="5" /><path d="M9 7.5 9.5 3h5l.5 4.5M9 16.5l.5 4.5h5l.5-4.5M12 10v2l1.5 1" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" /><path d="M14.5 9.5c-.4-.9-1.3-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.2 0-2.1-.6-2.5-1.5M12 6.5v11" /></>,
  gamepad: <><path d="M7 8h10a4 4 0 0 1 3.9 4.9l-.8 3.5a2 2 0 0 1-3.4.9L15 15.5H9l-1.7 1.8a2 2 0 0 1-3.4-.9l-.8-3.5A4 4 0 0 1 7 8Z" /><path d="M8 11v3M6.5 12.5h3M15 12h.01M17 13.5h.01" /></>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z" /><path d="M4 19a2 2 0 0 1 2-2h13" /></>,
  home: <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10M10 20v-6h4v6" /></>,
  sparkle: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.3 7.5 9.5 4.4-1.2 7.5-5.1 7.5-9.5V6L12 3Z" /><path d="m9 12 2 2 4-4" /></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14c3 0 5 1.6 5 4.5" /></>,
  truck: <><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.5" /><circle cx="17" cy="17.5" r="1.5" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8L3 12Z" /><circle cx="7.5" cy="7.5" r="1.2" /></>,
};

function homeIcon(name: HomeIcon, size: number) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={size > 24 ? 1.4 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICON_PATHS[name] ?? ICON_PATHS.sparkle}
    </svg>
  );
}
