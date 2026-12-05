"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  tone?: "danger";
}

/**
 * A "⋯" button with a short list of actions under it. Closes on a pick, a
 * click outside or Escape.
 */
export function Menu({
  label,
  items,
  className,
  trigger,
}: {
  /** Read by screen readers, e.g. "More actions for Local Seller". */
  label: string;
  items: MenuItem[];
  className?: string;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex h-11 min-w-11 items-center justify-center rounded-[10px] border border-hairline bg-white/[0.06] px-3 text-ink",
          "hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        )}
      >
        {trigger ?? (
          <span aria-hidden className="text-lg leading-none tracking-widest">
            ···
          </span>
        )}
      </button>
      {open ? (
        <ul
          id={menuId}
          role="menu"
          className="absolute right-0 z-30 mt-2 min-w-48 overflow-hidden rounded-card border border-hairline bg-surface-raised py-1 shadow-xl"
        >
          {items.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={cn(
                  "block w-full px-4 py-2.5 text-left text-sm font-medium hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none",
                  item.tone === "danger" ? "text-danger" : "text-ink",
                )}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
