"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Logo, SiteFooter } from "@/components/layout/Brand";
import {
  IconBell,
  IconBox,
  IconChat,
  IconChevronRight,
  IconGavel,
  IconHeart,
  IconHome,
  IconLive,
  IconLogOut,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSwap,
  IconTruck,
  IconUser,
} from "@/components/ui/icons";
import {
  NavBidSwap,
  NavHome,
  NavActivity,
  NavProfile,
} from "@/components/ui/navIcons";
import { Dialog } from "@/components/ui/Dialog";
import { useAuthGuard } from "@/components/providers/AuthPrompt";
import { useSession } from "@/components/providers/SessionProvider";
import { useApi } from "@/hooks/useApi";
import { useMounted } from "@/hooks/useMounted";
import { cn } from "@/lib/cn";
import { chats, notifications, wins } from "@/lib/resources";
import { displayName } from "@/lib/types";

const PRIMARY_NAV = [
  { href: "/marketplace", label: "Marketplace", icon: IconHome },
  { href: "/live", label: "Live shows", icon: IconLive },
  { href: "/trades", label: "Trades", icon: IconSwap },
  { href: "/sell", label: "Sell", icon: IconGavel },
] as const;

/**
 * The frame every signed-in screen sits in.
 *
 * Desktop gets one bar with navigation, search and the account menu. Phones
 * get a thin bar and a bottom tab row, which is where a thumb is — the same
 * split the Flutter app makes, rather than squeezing a desktop header onto a
 * 390px screen.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col">
      {/* The bar reads the query string for the search box, so it streams in
          separately from the page under it. */}
      {/* Same height as the bar: phones add a search row under it (128 px),
          so a 64 px stand-in made the page jump down when the bar arrived. */}
      <Suspense fallback={<div className="h-32 border-b border-hairline lg:h-[65px]" />}>
        <AppTopBar />
      </Suspense>
      <main className="flex-1 pb-12">{children}</main>
      <SiteFooter className="pb-24 md:pb-0" />
      {/* Reads the path for its selected tab, so it streams in like the top
          bar rather than blocking the whole route from prerendering. */}
      <Suspense fallback={null}>
        <MobileTabBar />
      </Suspense>
    </div>
  );
}

function AppTopBar() {
  const pathname = usePathname();
  const { user, signedIn } = useSession();
  const mounted = useMounted();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-hairline bg-canvas/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 sm:gap-8 sm:px-6 lg:px-10">
        <Logo />

        <nav className="hidden items-center gap-1 md:flex">
          {PRIMARY_NAV.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[15px] transition-colors lg:px-3.5",
                  "focus-visible:outline-2 focus-visible:outline-accent",
                  active
                    ? "bg-[#9d8bff]/15 font-medium text-[#c4b8ff]"
                    : "text-ink-muted hover:bg-white/[0.05] hover:text-ink",
                )}
              >
                {active ? <span className="size-1.5 rounded-full bg-[#9d8bff]" /> : null}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <SearchBox className="ml-auto hidden max-w-sm flex-1 lg:flex" />

        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <MessagesButton />
          <NotificationBell />
          {mounted && signedIn ? (
            <AccountMenu />
          ) : !mounted ? (
            // Reserves the avatar's space so the bar does not jump when the
            // session resolves a frame later.
            <span aria-hidden className="size-9 shrink-0" />
          ) : (
            <div className="flex items-center gap-2 pl-1">
              <Link
                href="/login"
                className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:inline-flex"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-semibold text-[#0F172A] transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Join
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Phones put search on its own row rather than cramming it beside the
          logo, where it would be too narrow to read what you typed. */}
      <div className="border-t border-hairline px-4 py-2.5 lg:hidden">
        <SearchBox />
      </div>

      {user?.status === "restricted" ? (
        <p className="bg-danger/15 px-4 py-2 text-center text-xs font-medium text-danger">
          Your account is restricted. Buying, selling and trading are paused.
        </p>
      ) : null}
    </header>
  );
}

function SearchBox({ className }: { className?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState("");

  // Keep the box showing what the results are actually filtered by, including
  // after a back navigation.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(searchParams?.get("q") ?? "");
  }, [searchParams]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = value.trim();
    router.push(query ? `/marketplace?q=${encodeURIComponent(query)}` : "/marketplace");
  }

  return (
    <form onSubmit={handleSubmit} role="search" className={cn("flex w-full", className)}>
      <label className="flex w-full items-center gap-2.5 rounded-lg border border-hairline bg-surface px-4 transition-colors focus-within:border-accent/50">
        <IconSearch size={18} className="shrink-0 text-ink-dim" />
        <input
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Search cards, sellers, shows"
          aria-label="Search the marketplace"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm font-medium text-ink placeholder:text-ink-faint focus:outline-none"
        />
      </label>
    </form>
  );
}

/** Messages, beside the bell on every screen size, with the unread count. */
function MessagesButton() {
  const { signedIn } = useSession();
  const { data: conversations } = useApi(
    (signal) => chats.list(signal),
    "chats-badge",
    { enabled: signedIn },
  );
  const unread = (conversations ?? []).reduce((sum, chat) => sum + (chat.unreadCount ?? 0), 0);

  return (
    <Link
      href="/messages"
      aria-label={unread > 0 ? `Messages, ${unread} unread` : "Messages"}
      className="relative inline-flex rounded-full p-2.5 text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    >
      <IconChat size={21} />
      {unread > 0 ? (
        <span className="absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full bg-danger text-[10px] font-semibold text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

function NotificationBell() {
  const { signedIn } = useSession();
  const { data } = useApi(
    (signal) => notifications.mine(signal),
    "notifications-badge",
    { enabled: signedIn },
  );

  const unread = (data ?? []).filter((item) => !item.isRead).length;

  return (
    <Link
      href="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      className="relative rounded-full p-2.5 text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    >
      <IconBell size={21} />
      {unread > 0 ? (
        <span className="absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full bg-danger text-[10px] font-semibold text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

const ACCOUNT_LINKS = [
  { href: "/profile", label: "Your profile", icon: IconUser },
  { href: "/activity", label: "Activity", icon: NavActivity },
  { href: "/orders", label: "Purchases", icon: IconTruck },
  { href: "/saved", label: "Saved items", icon: IconHeart },
  { href: "/inventory", label: "Your inventory", icon: IconBox },
  { href: "/sell", label: "Seller tools", icon: IconGavel },
  { href: "/settings", label: "Settings", icon: IconSettings },
] as const;

function AccountMenu() {
  const { user, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Any navigation closes it; without this the panel survives a route change
  // and hangs over the new page.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative pl-1">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Avatar user={user} size="sm" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+10px)] w-64 overflow-hidden rounded-card border border-hairline-strong bg-surface-raised shadow-2xl shadow-black/60"
        >
          <div className="flex items-center gap-3 border-b border-hairline px-4 py-3.5">
            <Avatar user={user} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {displayName(user)}
              </p>
              <p className="truncate text-xs text-ink-dim">{user?.email}</p>
            </div>
          </div>

          <nav className="p-1.5">
            {ACCOUNT_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                <item.icon size={19} className="text-ink-dim" />
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="border-t border-hairline p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={signOut}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconLogOut size={19} />
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The phone bar, built to match `CustomBottomNavbar` in the Flutter app:
 * same five slots in the same order, the same raised Sell button in the
 * middle, the same selected pill, label and underline dot, and the same
 * surface, edge and shadows.
 *
 * Messages, Sell and Profile ask for an account the way the app's AuthGuard
 * does, so a guest can still reach everything that is browse-only.
 */
const TABS = [
  { href: "/marketplace", label: "Home", icon: NavHome },
  { href: "/trades", label: "Marketplace", icon: NavBidSwap },
  { href: "/activity", label: "Activity", icon: NavActivity, needsAccount: true },
  { href: "/profile", label: "Profile", icon: NavProfile, needsAccount: true },
] as const;

function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { signedIn } = useSession();
  const { requireAccount } = useAuthGuard();
  const [sellOpen, setSellOpen] = useState(false);

  // Activity shows a badge for what is waiting on you: auction wins to pay.
  const { data: unpaidWins } = useApi((signal) => wins.unpaid(signal), "wins-unpaid", {
    enabled: signedIn,
  });
  const waiting = (unpaidWins ?? []).filter((win) => !win.confirming).length;

  function go(href: string, needsAccount: boolean) {
    if (!needsAccount) {
      router.push(href);
      return;
    }
    requireAccount(() => router.push(href), {
      title:
        href === "/activity"
          ? "Sign in to see your activity"
          : "Sign in to view your Profile",
      description:
        href === "/activity"
          ? "Your purchases, sales, bids and trades show up here once you have an account."
          : "Sign in or create an account to view your trade history, manage listings and update profile settings.",
    });
  }

  const items = [
    ...TABS.slice(0, 2),
    null, // the Sell button sits in the middle
    ...TABS.slice(2),
  ];

  return (
    <>
      <nav
        aria-label="Primary"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-hairline",
          "bg-canvas-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden",
        )}
      >
        <ul className="mx-auto flex max-w-lg items-stretch px-2 pt-2.5 pb-2.5">
          {items.map((tab) =>
            tab === null ? (
              <li key="sell" className="flex-1">
                <SellButton onOpen={() => setSellOpen(true)} />
              </li>
            ) : (
              <li key={tab.href} className="flex-1">
                <TabButton
                  label={tab.label}
                  icon={tab.icon}
                  active={
                    pathname === tab.href || pathname.startsWith(`${tab.href}/`)
                  }
                  badge={tab.href === "/activity" ? waiting : 0}
                  onClick={() =>
                    go(tab.href, "needsAccount" in tab && tab.needsAccount)
                  }
                />
              </li>
            ),
          )}
        </ul>
      </nav>

      <SellOptionsSheet open={sellOpen} onClose={() => setSellOpen(false)} />
    </>
  );
}

function TabButton({
  label,
  icon: Icon,
  active,
  badge,
  onClick,
}: {
  label: string;
  icon: (props: { size?: number }) => React.ReactElement;
  active: boolean;
  badge: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="flex w-full flex-col items-center justify-center gap-[3px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      <span className="relative">
        <span
          className={cn(
            "flex items-center justify-center rounded-2xl px-2.5 py-1 transition-colors duration-250",
            active ? "bg-accent/15 text-accent" : "text-ink-dim",
          )}
        >
          <Icon size={21} />
        </span>

        {badge > 0 ? (
          <span className="absolute -top-0.5 right-0.5 inline-flex min-h-4 min-w-4 items-center justify-center rounded-[10px] border-[1.5px] border-canvas-raised bg-nav-badge px-1 text-[9px] font-semibold leading-none text-white ">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>

      <span
        className={cn(
          "text-[11px]",
          active ? "font-medium text-accent" : "text-ink-dim",
        )}
      >
        {label}
      </span>

      {/* The active dot under the label. */}
      <span
        aria-hidden
        className={cn(
          "h-[3px] rounded-sm transition-all duration-250",
          active ? "w-3.5 bg-accent" : "w-0 bg-transparent",
        )}
      />
    </button>
  );
}

function SellButton({ onOpen }: { onOpen: () => void }) {
  const { requireAccount } = useAuthGuard();

  return (
    <button
      type="button"
      onClick={() =>
        requireAccount(onOpen, {
          title: "Sign in to Sell",
          description:
            "Guest mode is browse-only. Sign in to add inventory and start trading with others.",
        })
      }
      className="flex w-full flex-col items-center justify-center gap-[3px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      aria-label="Sell"
    >
      <span
        className="flex size-[38px] items-center justify-center rounded-full bg-accent text-[#0f1220]"
      >
        <IconPlus size={24} />
      </span>
      <span className="text-[11px] font-medium text-accent">
        Sell
      </span>
      <span aria-hidden className="h-[3px] w-0" />
    </button>
  );
}

/**
 * The app's "What would you like to do?" sheet. Both choices open the same
 * form; the trade one arrives with "open to trades" already on.
 */
function SellOptionsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();

  function choose(path: string) {
    onClose();
    router.push(path);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="What would you like to do?"
      description="Both start from the same form — only the defaults differ."
    >
      <div className="space-y-3">
        <SellOption
          tone="accent"
          title="Trading"
          subtitle="List an item specifically for trading with another user."
          onClick={() => choose("/sell/new?mode=trade")}
          icon={<IconSwap size={22} />}
        />
        <SellOption
          tone="success"
          title="Add to inventory"
          subtitle="Save products to your inventory for giveaways and auctions in your live shows."
          onClick={() => choose("/sell/new")}
          icon={<IconBox size={22} />}
        />
      </div>
    </Dialog>
  );
}

function SellOption({
  tone,
  title,
  subtitle,
  icon,
  onClick,
}: {
  tone: "accent" | "success";
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-2xl border bg-surface-raised p-4 text-left",
        "transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        tone === "accent"
          ? "border-accent/35 hover:border-accent/60"
          : "border-success/35 hover:border-success/60",
      )}
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full",
          tone === "accent" ? "bg-accent/15 text-accent" : "bg-success/15 text-success",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold tracking-wide text-ink">
          {title}
        </span>
        <span className="block pt-1 text-xs leading-relaxed text-ink-muted">
          {subtitle}
        </span>
      </span>
      <IconChevronRight size={20} className="shrink-0 text-ink-faint" />
    </button>
  );
}
