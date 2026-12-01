import Link from "next/link";
import { MEDIA_BASE_URL } from "@/lib/api";
import { legalPageUrls } from "@/lib/endpoints";
import { cn } from "@/lib/cn";

/** The ARIES wordmark with its mark: a solid periwinkle peak. */
export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      aria-label="ARIES home"
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent",
        className,
      )}
    >
      <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden>
        <defs>
          <linearGradient id="aries-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a8b4ff" />
            <stop offset="1" stopColor="#8a5cff" />
          </linearGradient>
        </defs>
        <path d="M12 2.5 22 21h-5.6L12 12.4 7.6 21H2L12 2.5Z" fill="url(#aries-mark)" />
      </svg>
      <span className="text-xl font-bold tracking-[0.02em] text-white">ARIES</span>
    </Link>
  );
}

const legal = (doc: keyof typeof legalPageUrls) => `${MEDIA_BASE_URL}${legalPageUrls[doc]}`;

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
  {
    title: "Shop",
    links: [
      { label: "Marketplace", href: "/marketplace" },
      { label: "Live shows", href: "/live" },
      { label: "Open trades", href: "/trades" },
      { label: "Community vote", href: "/trades/vote" },
    ],
  },
  {
    title: "Sell",
    links: [
      { label: "List an item", href: "/sell/new" },
      { label: "Seller tools", href: "/sell" },
      { label: "Your inventory", href: "/inventory" },
      { label: "Seller policy", href: legal("seller-policy"), external: true },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/signup" },
      { label: "Purchases", href: "/orders" },
      { label: "Settings", href: "/settings" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms and conditions", href: legal("terms-and-condition"), external: true },
      { label: "Privacy policy", href: legal("privacy-policy"), external: true },
      { label: "Marketplace rules", href: legal("marketplace-rules"), external: true },
    ],
  },
];

export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer className={cn("border-t border-hairline bg-canvas", className)}>
      <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)] lg:px-10 lg:py-16">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm leading-relaxed text-ink-muted">
            Live auctions, buy-now listings and card-for-card trades for collectors.
          </p>
          <a href="mailto:ceoareisco@gmail.com" className="inline-block text-sm text-ink-muted hover:text-ink">
            ceoareisco@gmail.com
          </a>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-4">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="space-y-3">
              <p className="text-sm font-medium text-ink">{column.title}</p>
              <ul className="space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a href={link.href} target="_blank" rel="noreferrer" className="text-sm text-ink-muted transition-colors hover:text-ink">
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className="text-sm text-ink-muted transition-colors hover:text-ink">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-hairline">
        <p className="mx-auto w-full max-w-[1440px] px-4 py-5 text-xs text-ink-dim sm:px-6 lg:px-10">
          © ARIES. Payments are processed by Stripe.
        </p>
      </div>
    </footer>
  );
}
