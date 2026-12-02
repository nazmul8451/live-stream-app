"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconChevronRight } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * A single row that scrolls sideways (filter pills, tabs). When it overflows,
 * the hidden side fades out and gets an arrow button, so it is obvious there is
 * more to see and a mouse user can get to it without a trackpad.
 */
export function ScrollRow({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  /** Names the arrows for screen readers, e.g. "categories". */
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    // Pills arrive after the categories load, so watch the content too.
    const mutations = new MutationObserver(update);
    mutations.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener("scroll", update);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [update]);

  const scrollBy = (direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: "smooth" });
  };

  return (
    <div className="relative">
      <div ref={ref} className={cn("no-scrollbar flex overflow-x-auto py-1", className)}>
        {children}
      </div>

      <Arrow side="left" show={canLeft} onClick={() => scrollBy(-1)} label={`Scroll ${label} left`} />
      <Arrow side="right" show={canRight} onClick={() => scrollBy(1)} label={`Scroll ${label} right`} />
    </div>
  );
}

function Arrow({
  side,
  show,
  onClick,
  label,
}: {
  side: "left" | "right";
  show: boolean;
  onClick: () => void;
  label: string;
}) {
  const left = side === "left";
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-y-0 flex items-center transition-opacity duration-200",
        left
          ? "left-0 bg-gradient-to-r from-canvas from-40% to-transparent pr-10"
          : "right-0 justify-end bg-gradient-to-l from-canvas from-40% to-transparent pl-10",
        show ? "opacity-100" : "opacity-0",
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        tabIndex={show ? 0 : -1}
        aria-hidden={!show}
        className={cn(
          "flex size-9 items-center justify-center rounded-full border border-hairline-strong bg-surface-raised text-ink shadow-[0_4px_14px_rgba(0,0,0,0.5)] transition-colors hover:border-white/25 hover:bg-surface-high",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          show ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <IconChevronRight size={18} className={left ? "rotate-180" : undefined} />
      </button>
    </div>
  );
}
