import { IconGavel, IconShield, IconSwap, IconTruck } from "@/components/ui/icons";
import { LotPreview } from "@/components/marketing/LotPreview";

/**
 * The product half of the signed-out screens: what a live show looks like and
 * the four rules every order runs under. No invented figures.
 */
export function AuthShowcase() {
  return (
    <div className="flex h-full flex-col justify-center px-10 py-16 xl:px-16">
      <div className="max-w-xl">
        <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.02em] text-ink xl:text-[2.75rem]">
          Bid on cards live. Trade the ones you have.
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-ink-muted">
          Live auctions, buy-now listings and card-for-card trades with sellers verified through Stripe.
        </p>

        <LotPreview className="mt-10" />

        <ul className="mt-10 grid max-w-lg gap-x-8 gap-y-3 sm:grid-cols-2">
          <Point icon={<IconShield size={16} />}>Payment held until delivery</Point>
          <Point icon={<IconTruck size={16} />}>Tracked shipping</Point>
          <Point icon={<IconSwap size={16} />}>Refunds reviewed by ARIES</Point>
          <Point icon={<IconGavel size={16} />}>Sellers verified through Stripe</Point>
        </ul>
      </div>
    </div>
  );
}

function Point({ icon, children }: { icon: React.ReactNode; children: string }) {
  return (
    <li className="flex items-center gap-2.5 text-sm text-ink-muted">
      <span className="text-ink-dim">{icon}</span>
      {children}
    </li>
  );
}
