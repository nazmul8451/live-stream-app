"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "./SessionProvider";
import { Button } from "@/components/ui/Button";
import { IconBell, IconClose, IconGavel, IconShield, IconSwap } from "@/components/ui/icons";

interface Prompt {
  title: string;
  description: string;
  /** Where to come back to once there is an account. */
  next: string;
}

interface GuardValue {
  /**
   * Runs `action` when there is an account behind it. A guest gets the
   * sign-in panel instead, worded for whatever they were trying to do.
   */
  requireAccount: (action: () => void, prompt?: Partial<Prompt>) => void;
  signedIn: boolean;
}

const GuardContext = createContext<GuardValue | undefined>(undefined);

const DEFAULT: Omit<Prompt, "next"> = {
  title: "Sign in to continue",
  description:
    "Browsing is open to everyone. Bidding, buying and trading need an account so there is someone on the other end of the deal.",
};

/**
 * The current path, read when the panel opens rather than through
 * `usePathname()`.
 *
 * This provider wraps every page, and a URL hook here would mark the whole
 * app as request-dependent, which with Cache Components means no route under
 * it can be prerendered at all.
 */
function currentPath(): string {
  if (typeof window === "undefined") return "/marketplace";
  return window.location.pathname + window.location.search;
}

/**
 * Guest mode.
 *
 * A first-time visitor lands in the marketplace, not on a login form, and can
 * look at everything: listings, live shows, profiles. The account is asked for
 * at the moment it is actually needed, and the panel says what it is for, so
 * the request makes sense instead of arriving as a wall.
 *
 * This mirrors the AuthGuard bottom sheet in the Flutter app rather than
 * redirecting, because a redirect loses the page the person was reading.
 */
export function AuthPromptProvider({ children }: { children: ReactNode }) {
  const { signedIn } = useSession();
  const router = useRouter();
  const [prompt, setPrompt] = useState<Prompt>();

  const requireAccount = useCallback(
    (action: () => void, custom?: Partial<Prompt>) => {
      if (signedIn) {
        action();
        return;
      }
      setPrompt({ ...DEFAULT, next: currentPath(), ...custom });
    },
    [signedIn],
  );

  const value = useMemo<GuardValue>(
    () => ({ requireAccount, signedIn }),
    [requireAccount, signedIn],
  );

  // Coming back to where they were is the whole point of asking here rather
  // than at the door.
  const next = encodeURIComponent(prompt?.next ?? "/marketplace");

  return (
    <GuardContext.Provider value={value}>
      {children}

      <SignInPanel
        prompt={prompt}
        onClose={() => setPrompt(undefined)}
        onSignIn={() => router.push(`/login?next=${next}`)}
        onSignUp={() => router.push(`/signup?next=${next}`)}
      />
    </GuardContext.Provider>
  );
}

export function useAuthGuard(): GuardValue {
  const value = useContext(GuardContext);
  if (!value) {
    throw new Error("useAuthGuard must be used inside <AuthPromptProvider>.");
  }
  return value;
}

const PERKS = [
  { icon: IconGavel, title: "Bid live", text: "Win lots in real-time shows" },
  { icon: IconShield, title: "Buy protected", text: "Payment held until it arrives" },
  { icon: IconSwap, title: "Trade cards", text: "Swap through AREIS, authenticated" },
  { icon: IconBell, title: "Never miss a drop", text: "Alerts when sellers go live" },
] as const;

/**
 * The sign-in panel. Built on `<dialog>` like the shared Dialog (focus trap,
 * Escape, top layer), but laid out as a branded card: what the account is for
 * up top, two clear actions, and a quiet way out.
 */
function SignInPanel({
  prompt,
  onClose,
  onSignIn,
  onSignUp,
}: {
  prompt: Prompt | undefined;
  onClose: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = Boolean(prompt);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      aria-labelledby="signin-title"
      className="m-auto w-[calc(100vw-2rem)] max-w-[420px] overflow-hidden rounded-[22px] border border-hairline-strong bg-surface-raised p-0 text-ink shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm"
    >
      <div className="relative px-6 pb-6 pt-7 sm:px-7">
        {/* Soft brand light behind the mark */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(139,155,255,0.18),transparent)]" />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-ink-dim transition-colors hover:bg-white/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <IconClose size={16} />
        </button>

        <div className="relative flex flex-col items-center text-center">
          {/* The app's own logo (assets/images/app_img.png), cropped to its mark. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- small static asset */}
          <img
            src="/brand/aries-mark.jpg"
            alt="AREIS"
            width={64}
            height={64}
            className="size-16 rounded-full shadow-[0_0_32px_rgba(70,140,255,0.35)] ring-1 ring-white/10"
          />
          <h2 id="signin-title" className="mt-4 text-xl font-semibold tracking-tight text-ink">
            {prompt?.title ?? DEFAULT.title}
          </h2>
          <p className="mt-2 max-w-[320px] text-sm leading-relaxed text-ink-muted">
            {prompt?.description ?? DEFAULT.description}
          </p>
        </div>

        <ul className="relative mt-6 grid grid-cols-2 gap-2.5">
          {PERKS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-xl border border-hairline bg-white/[0.02] p-3">
              <Icon size={16} className="text-accent" />
              <p className="mt-2 text-[13px] font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-dim">{text}</p>
            </li>
          ))}
        </ul>

        <div className="relative mt-6 space-y-2.5">
          <Button size="lg" block autoFocus onClick={onSignUp}>
            Create a free account
          </Button>
          <Button size="lg" block variant="secondary" onClick={onSignIn}>
            I already have an account
          </Button>
        </div>

        <div className="relative mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-dim">
          <IconShield size={13} />
          <span>Payments secured by Stripe</span>
          <span aria-hidden>·</span>
          <button type="button" onClick={onClose} className="font-medium text-ink-muted hover:text-ink">
            Keep browsing
          </button>
        </div>
      </div>
    </dialog>
  );
}
