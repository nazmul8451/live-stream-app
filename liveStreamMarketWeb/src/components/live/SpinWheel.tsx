"use client";

import { useEffect, useRef, useState } from "react";

/** Slice fills, alternating so neighbours never match; text stays dark on all of them. */
const FILLS = ["#8B9BFF", "#F5C46B", "#7DD3A8", "#F28BA8"];
const SPIN_MS = 4200;

/**
 * A 2–4 slice prize wheel that lands on whatever slice it is told to.
 *
 * The server decides the result; this only animates to it. Set `landOn` to a
 * slice index to spin there (a new `spinKey` spins again even to the same
 * slice). `onLanded` fires when the wheel stops.
 */
export function SpinWheel({
  items,
  landOn,
  spinKey,
  onLanded,
  size = 260,
}: {
  items: string[];
  landOn?: number;
  spinKey?: string | number;
  onLanded?: () => void;
  size?: number;
}) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const rotationRef = useRef(0);
  const landedRef = useRef(onLanded);
  useEffect(() => {
    landedRef.current = onLanded;
  });

  const n = Math.max(items.length, 1);
  const slice = 360 / n;

  useEffect(() => {
    if (landOn === undefined || landOn < 0 || landOn >= n) return;
    // Slice i spans [i*slice, (i+1)*slice) clockwise from 12 o'clock; the pointer
    // sits at 12, so bring the centre of the winning slice up to it after a few turns.
    const current = rotationRef.current;
    const target = 360 - (landOn + 0.5) * slice;
    const delta = (((target - current) % 360) + 360) % 360;
    const next = current + 5 * 360 + delta;
    rotationRef.current = next;
    // Starting a spin is the point of this effect: the prop says "spin now".
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpinning(true);
    setRotation(next);
    const timer = setTimeout(() => {
      setSpinning(false);
      landedRef.current?.();
    }, SPIN_MS);
    return () => clearTimeout(timer);
  }, [landOn, spinKey, n, slice]);

  const r = 100;
  const point = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [100 + radius * Math.cos(rad), 100 + radius * Math.sin(rad)] as const;
  };

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      {/* Pointer */}
      <svg viewBox="0 0 24 20" className="absolute left-1/2 top-[-6px] z-10 w-7 -translate-x-1/2 drop-shadow" aria-hidden>
        <path d="M12 20 L1 0 H23 Z" fill="#FFFFFF" />
      </svg>
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={`Prize wheel: ${items.join(", ")}`}
        className="size-full"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.17, 0.67, 0.12, 1)` : undefined,
        }}
      >
        {items.map((item, index) => {
          const start = index * slice;
          const end = start + slice;
          const [x1, y1] = point(start);
          const [x2, y2] = point(end);
          const large = slice > 180 ? 1 : 0;
          const mid = start + slice / 2;
          const [tx, ty] = point(mid, 60);
          const label = item.length > 14 ? `${item.slice(0, 13)}…` : item;
          return (
            <g key={`${item}-${index}`}>
              <path
                d={n === 1 ? "M100 0 A100 100 0 1 1 99.99 0 Z" : `M100 100 L${x1} ${y1} A${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`}
                fill={FILLS[index % FILLS.length]}
                stroke="#0f1220"
                strokeWidth="1.5"
              />
              <text
                x={tx}
                y={ty}
                fill="#0f1220"
                fontSize="11"
                fontWeight="600"
                textAnchor="middle"
                dominantBaseline="middle"
                transform={`rotate(${mid} ${tx} ${ty})`}
              >
                {label}
              </text>
            </g>
          );
        })}
        <circle cx="100" cy="100" r="14" fill="#0f1220" stroke="#FFFFFF" strokeWidth="3" />
      </svg>
    </div>
  );
}
