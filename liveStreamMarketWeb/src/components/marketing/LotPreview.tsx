import { cn } from "@/lib/cn";

/**
 * A still of a live show, drawn in code: a graded card in its slab on the
 * host's mat, the bid strip under it and the room's chat beside it. It is an
 * illustration of the product, not a record, so it names no real seller.
 */
export function LotPreview({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "grid overflow-hidden rounded-2xl border border-hairline-strong bg-surface shadow-2xl shadow-black/50",
        compact ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_220px]",
        className,
      )}
    >
      {/* Stage */}
      <div className="relative aspect-[4/5] overflow-hidden bg-[#0d0f14]">
        {/* The mat under the camera */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(120% 80% at 50% 35%, #1d2433 0%, #12151d 55%, #0b0d12 100%)",
          }}
        />
        <div className="absolute left-4 top-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-danger px-2 py-1 text-[11px] font-medium text-white">
            <span className="size-1.5 rounded-full bg-white" />
            Live
          </span>
          <span className="rounded-md bg-black/50 px-2 py-1 font-mono text-[11px] text-white/85">128 watching</span>
        </div>

        <Slab className="absolute left-1/2 top-[12%] w-[46%] -translate-x-1/2 -rotate-[4deg]" />

        {/* Bid strip */}
        <div className="absolute inset-x-3 bottom-3 rounded-xl border border-white/10 bg-black/70 p-3 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[12px] text-white/70">Rookie Prizm, PSA 10</p>
              <p className="font-mono text-xl text-white tabular-nums">$142</p>
            </div>
            <span className="rounded-md bg-danger/20 px-2 py-1 font-mono text-sm text-[#ff8a8a] tabular-nums">0:08</span>
          </div>
          <div className="mt-2.5 flex h-9 items-center justify-center rounded-lg bg-accent text-[13px] font-medium text-[#0f1220]">
            Bid $147
          </div>
        </div>
      </div>

      {/* Chat */}
      {!compact ? (
        <div className="flex flex-col border-l border-hairline">
          <p className="border-b border-hairline px-4 py-3 text-[13px] font-medium text-ink">Chat</p>
          <div className="flex flex-1 flex-col justify-end gap-3 px-4 py-4 text-[12px] leading-snug">
            <Line name="mike_breaks" text="centering looks perfect" />
            <Line name="sam.k" text="what's the next lot" />
            <Line name="host" text="PC box right after this one" accent />
            <Line name="jordan" text="bid $142" />
            <p className="rounded-lg bg-white/[0.04] px-2.5 py-2 text-[11px] text-ink-muted">
              <span className="text-gold">riley tipped $5</span>
            </p>
          </div>
          <div className="border-t border-hairline p-3">
            <div className="h-8 rounded-lg border border-hairline bg-canvas px-3 text-[12px] leading-8 text-ink-faint">Say something</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Line({ name, text, accent }: { name: string; text: string; accent?: boolean }) {
  return (
    <p>
      <span className={accent ? "text-accent" : "text-ink-dim"}>{name}</span> <span className="text-ink">{text}</span>
    </p>
  );
}

/** A graded card in its clear case: label on top, foil card below. */
export function Slab({ className }: { className?: string }) {
  return (
    <div
      className={cn("rounded-[14px] border border-white/25 p-[6%] shadow-[0_24px_48px_rgba(0,0,0,0.55)]", className)}
      style={{
        background: "linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 40%, rgba(255,255,255,0.12) 100%)",
      }}
    >
      {/* Grading label */}
      <div className="flex items-center justify-between rounded-[6px] bg-[#f3f1ea] px-[7%] py-[5%] text-[#1b1b1b]">
        <div className="min-w-0 leading-tight">
          <p className="truncate font-mono text-[8px] sm:text-[9px]">2021 PRIZM #24</p>
          <p className="truncate font-mono text-[8px] text-[#555] sm:text-[9px]">ROOKIE · SILVER</p>
        </div>
        <div className="text-right leading-tight">
          <p className="font-mono text-[8px] text-[#555] sm:text-[9px]">GEM MT</p>
          <p className="font-mono text-base font-medium sm:text-lg">10</p>
        </div>
      </div>
      {/* Card */}
      <div className="relative mt-[6%] aspect-[5/7] overflow-hidden rounded-[6px] border border-white/30">
        <div
          className="absolute inset-0"
          style={{
            background:
              "conic-gradient(from 210deg at 60% 40%, #c9d2ff, #8b9bff, #5a6bd8, #9fe3ff, #e6d7ff, #8b9bff, #c9d2ff)",
          }}
        />
        <div
          className="absolute inset-0 opacity-40 mix-blend-overlay"
          style={{ background: "repeating-linear-gradient(115deg, #fff 0 2px, transparent 2px 9px)" }}
        />
        <div className="absolute inset-[7%] rounded-[4px] border border-white/60 bg-[#1a2140]/85">
          <div
            className="absolute inset-x-[14%] bottom-0 top-[18%] rounded-t-full"
            style={{ background: "linear-gradient(180deg, #2f3a6e 0%, #222a52 100%)" }}
          />
          <p className="absolute right-[8%] top-[6%] font-mono text-[22px] font-medium text-white/90 sm:text-[28px]">24</p>
          <div className="absolute inset-x-0 bottom-0 bg-white/90 py-[4%] text-center font-mono text-[7px] text-[#1a2140] sm:text-[8px]">
            ROOKIE
          </div>
        </div>
      </div>
    </div>
  );
}
