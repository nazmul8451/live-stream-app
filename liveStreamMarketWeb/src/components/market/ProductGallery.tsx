"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconChevronRight } from "@/components/ui/icons";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { Product } from "@/lib/types";

type Slide = { kind: "image" | "video"; src: string };

/**
 * The listing's photos (and its clip, if it has one) as a slider.
 *
 * Built on native horizontal scroll with snap points, so a finger swipe on a
 * phone and a trackpad swipe on a laptop both just work; the arrows, the
 * thumbnails and the arrow keys drive the same scroll position.
 */
export function ProductGallery({ product }: { product: Product }) {
  const slides: Slide[] = [
    ...(product.images ?? []).map(mediaUrl).filter(Boolean).map((src) => ({ kind: "image" as const, src })),
    ...(product.video ? [{ kind: "video" as const, src: mediaUrl(product.video) }] : []).filter((s) => s.src),
  ];

  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const many = slides.length > 1;

  // Which slide is showing follows the scroll, however it was scrolled.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const index = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
      setActive(Math.min(slides.length - 1, Math.max(0, index)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [slides.length]);

  // A video that scrolls out of view stops playing.
  useEffect(() => {
    track.current?.querySelectorAll<HTMLVideoElement>("video[data-index]").forEach((video) => {
      if (Number(video.dataset.index) !== active) video.pause();
    });
  }, [active]);

  const goTo = useCallback((index: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" && active < slides.length - 1) {
      event.preventDefault();
      goTo(active + 1);
    } else if (event.key === "ArrowLeft" && active > 0) {
      event.preventDefault();
      goTo(active - 1);
    }
  }

  if (slides.length === 0) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-card-lg border border-hairline bg-surface text-sm font-medium text-ink-faint">
        No photo
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="group relative overflow-hidden rounded-card-lg border border-hairline bg-surface">
        <div
          ref={track}
          tabIndex={many ? 0 : -1}
          onKeyDown={onKeyDown}
          role={many ? "region" : undefined}
          aria-roledescription={many ? "carousel" : undefined}
          aria-label={many ? `${product.title} photos` : undefined}
          className="no-scrollbar flex aspect-square snap-x snap-mandatory overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          {slides.map((slide, index) => (
            <div
              key={slide.src}
              className="relative size-full shrink-0 snap-center snap-always"
              aria-roledescription={many ? "slide" : undefined}
              aria-label={many ? `${index + 1} of ${slides.length}` : undefined}
            >
              {slide.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote media host
                <img
                  src={slide.src}
                  alt={index === 0 ? product.title : ""}
                  loading={index === 0 ? "eager" : "lazy"}
                  draggable={false}
                  className="size-full object-cover"
                />
              ) : (
                <video data-index={index} src={slide.src} controls playsInline preload="metadata" className="size-full bg-black object-contain" />
              )}
            </div>
          ))}
        </div>

        {many ? (
          <>
            <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur">
              {active + 1} / {slides.length}
            </span>

            <SlideArrow side="left" hidden={active === 0} onClick={() => goTo(active - 1)} />
            <SlideArrow side="right" hidden={active === slides.length - 1} onClick={() => goTo(active + 1)} />

            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
              {slides.map((slide, index) => (
                <span
                  key={slide.src}
                  className={cn(
                    "h-1.5 rounded-full bg-white transition-all duration-300",
                    index === active ? "w-5 opacity-100" : "w-1.5 opacity-50",
                  )}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {many ? (
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto p-0.5">
          {slides.map((slide, index) => (
            <button
              key={slide.src}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`Show ${slide.kind === "video" ? "video" : `photo ${index + 1}`}`}
              aria-current={index === active}
              className={cn(
                "relative size-[72px] shrink-0 overflow-hidden rounded-xl border-2 transition-all",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                index === active ? "border-accent" : "border-transparent opacity-60 hover:opacity-100",
              )}
            >
              {slide.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote media host
                <img src={slide.src} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center bg-surface-high text-ink">
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
                    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SlideArrow({ side, hidden, onClick }: { side: "left" | "right"; hidden: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={hidden ? -1 : 0}
      aria-hidden={hidden}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={cn(
        "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-opacity hover:bg-black/75",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        side === "left" ? "left-3" : "right-3",
        hidden ? "pointer-events-none opacity-0" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100",
      )}
    >
      <IconChevronRight size={20} className={side === "left" ? "rotate-180" : undefined} />
    </button>
  );
}
