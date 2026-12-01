import { cn } from "@/lib/cn";

/**
 * A still of a live show, drawn in code: a graded card in its slab on a lit
 * stand, the bid bar under it and the room's chat beside it. It illustrates
 * the product and names no real seller.
 */
export function LotPreview({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative grid overflow-hidden rounded-[22px] border border-[#9d8bff]/40 bg-[#0e0d18]",
        "shadow-[0_0_0_1px_rgba(157,139,255,0.08),0_30px_80px_-20px_rgba(124,92,255,0.45)]",
        compact ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_240px]",
        className,
      )}
    >
      {/* Stage */}
      <div className="flex flex-col">
        <div className="relative aspect-[5/4] overflow-hidden">
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(70% 60% at 50% 45%, #2a1f5c 0%, #15112b 55%, #0b0a14 100%)",
            }}
          />
          {/* Light beams */}
          <div className="absolute -left-10 top-1/3 h-3 w-1/2 -rotate-[24deg] rounded-full bg-[#8b6bff]/50 blur-md" />
          <div className="absolute -right-10 top-1/4 h-3 w-1/2 rotate-[24deg] rounded-full bg-[#8b6bff]/40 blur-md" />

          <div className="absolute left-4 top-4 z-10 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#ff3b4e] px-2.5 py-1 text-xs font-bold text-white">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <path d="M2 1.5 8.5 5 2 8.5z" fill="currentColor" />
              </svg>
              LIVE
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-black/55 px-2.5 py-1 text-xs text-white">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              1.3K watching
            </span>
          </div>

          {/* Stand */}
          <div className="absolute bottom-[5%] left-1/2 h-[14%] w-[62%] -translate-x-1/2 rounded-[50%] border-2 border-[#a68bff] bg-[#1b1440] shadow-[0_0_30px_rgba(157,120,255,0.9),inset_0_0_24px_rgba(157,120,255,0.6)]" />
          <div className="absolute bottom-[9%] left-1/2 h-[6%] w-[44%] -translate-x-1/2 rounded-[50%] bg-[#c3b0ff]/40 blur-md" />

          <Slab glow className="absolute bottom-[13%] left-1/2 w-[36%] -translate-x-1/2 rotate-[4deg]" />
        </div>

        {/* Bid bar */}
        <div className="grid grid-cols-[auto_auto_1fr] items-center gap-5 border-t border-white/10 px-5 py-4">
          <div>
            <p className="text-[12px] text-white/70">Bidding ends in</p>
            <p className="mt-1 rounded-md bg-[#ff3b4e]/15 px-2 font-mono text-2xl font-semibold text-[#ff4d5e] tabular-nums">
              00:08
            </p>
          </div>
          <div>
            <p className="text-[12px] text-white/70">Current bid</p>
            <p className="mt-1 text-2xl font-bold text-white tabular-nums">$142</p>
          </div>
          <div className="flex h-12 items-center justify-center rounded-xl bg-gradient-to-r from-[#8b9bff] to-[#8a5cff] text-[15px] font-semibold text-white shadow-[0_8px_24px_-6px_rgba(138,92,255,0.8)]">
            Bid $147
          </div>
        </div>
      </div>

      {/* Chat */}
      {!compact ? (
        <div className="flex flex-col border-l border-white/10 bg-[#100e1c]">
          <div className="flex gap-5 border-b border-white/10 px-4 pt-3">
            <span className="border-b-2 border-[#9d8bff] pb-2.5 text-sm font-semibold text-white">Chat</span>
            <span className="pb-2.5 text-sm text-white/55">Bids (128)</span>
          </div>
          <div className="flex flex-1 flex-col gap-4 px-4 py-4">
            <Line letter="R" color="#5b4bd6" name="radic_collector" text="What a card" />
            <Line letter="S" color="#7d4bd6" name="samir.tcg" text="Is this a PSA 10?" />
            <Line letter="A" color="#4b5bd6" name="arifcards" text="Yes, gem mint 10" />
            <Line letter="N" color="#b5762f" name="nahid.h" text="Going higher" />
            <Line letter="M" color="#9b3fb5" name="collector_m" text="$147 is a great deal" />
          </div>
          <div className="p-3">
            <div className="flex h-11 items-center justify-between rounded-xl bg-white/[0.05] px-3.5 text-[13px] text-white/45">
              Say something
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a68bff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m22 2-7 20-4-9-9-4 20-7Z" />
              </svg>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Line({ letter, color, name, text }: { letter: string; color: string; name: string; text: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-white"
        style={{ backgroundColor: color }}
      >
        {letter}
      </span>
      <div className="min-w-0 leading-snug">
        <p className="truncate text-[12px] font-semibold text-white">{name}</p>
        <p className="truncate text-[12px] text-white/75">{text}</p>
      </div>
    </div>
  );
}

/** A graded card in its clear case: label on top, holo fire card below. */
export function Slab({ className, glow = false }: { className?: string; glow?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-[12px] border p-[5%]",
        glow
          ? "border-[#b9a8ff]/70 shadow-[0_0_24px_rgba(157,120,255,0.75),0_20px_40px_rgba(0,0,0,0.6)]"
          : "border-white/25 shadow-[0_20px_40px_rgba(0,0,0,0.5)]",
        className,
      )}
      style={{
        background:
          "linear-gradient(160deg, rgba(220,215,255,0.28) 0%, rgba(160,140,255,0.08) 45%, rgba(200,190,255,0.18) 100%)",
      }}
    >
      {/* Grading label */}
      <div className="flex items-center justify-between rounded-[5px] bg-[#f4f2ec] px-[7%] py-[5%] text-[#1b1b1b]">
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[7px] font-semibold sm:text-[8px]">HOLO RARE #025</p>
          <p className="truncate text-[7px] text-[#555] sm:text-[8px]">FIRE DRAGON</p>
          <div className="mt-[3px] h-[5px] w-[70%] bg-[repeating-linear-gradient(90deg,#222_0_1px,transparent_1px_2.5px)]" />
        </div>
        <div className="text-right leading-none">
          <p className="text-[7px] font-semibold text-[#444] sm:text-[8px]">GEM MT</p>
          <p className="text-base font-bold sm:text-lg">10</p>
        </div>
      </div>
      {/* Card */}
      <div className="relative mt-[6%] aspect-[5/7] overflow-hidden rounded-[5px] border-[3px] border-[#e9c25a]">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 50% at 50% 45%, #ffd36b 0%, #ff8a2a 35%, #d9361e 65%, #6b1410 100%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-50 mix-blend-overlay"
          style={{ background: "conic-gradient(from 0deg at 50% 50%, #fff0, #ffffff80, #fff0, #ffd0f080, #fff0)" }}
        />
        {/* Art window: a flame-winged dragon in silhouette over a burst */}
        <div className="absolute inset-x-[8%] bottom-[24%] top-[14%] overflow-hidden rounded-[3px] border border-[#f7d27a]/70 bg-[radial-gradient(circle_at_50%_60%,#fff3c4_0%,#ffb13a_25%,#e5481f_55%,#5a120c_100%)]">
          <div className="absolute inset-0 opacity-60 bg-[repeating-conic-gradient(from_0deg_at_50%_60%,#ffffff22_0deg_6deg,transparent_6deg_18deg)]" />
          <svg viewBox="0 0 100 80" className="absolute inset-0 size-full" aria-hidden>
            <path d="M50 70c-6-6-8-14-6-22-8 2-18-2-26-12 8 2 16 0 22-6-6-4-10-10-10-18 8 6 16 8 22 6 2-6 6-10 10-12-1 5 0 9 3 12 6 1 14-2 22-8 0 8-4 14-10 18 6 6 14 8 22 6-8 10-18 14-26 12 2 8 0 16-6 22z" fill="#3a0d08" opacity="0.85" />
            <path d="M44 74c2-10 4-16 6-20 2 4 4 10 6 20" fill="#ffd36b" opacity="0.8" />
          </svg>
        </div>
        <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-black/25 px-[6%] py-[3%] text-[6px] font-bold text-white sm:text-[7px]">
          <span>Fire Dragon</span>
          <span>330 HP</span>
        </div>
        <div className="absolute inset-x-[6%] bottom-[5%] h-[14%] rounded-[3px] bg-[#fff6e0]/85" />
      </div>
    </div>
  );
}
