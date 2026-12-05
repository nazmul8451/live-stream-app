"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SessionExpiredError } from "@/lib/api";
import { session } from "@/lib/session";

interface State<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
}

/*
 * Stale-while-revalidate memory, so going back to a page shows what it showed a
 * moment ago instead of a skeleton for every request, while a fresh copy loads
 * behind it. Each API call is a few hundred milliseconds, so this is most of
 * what a revisit feels like.
 *
 * Kept in memory only (never storage), scoped to the signed-in account, wiped
 * on sign-out, capped in size, and only reused while young.
 */
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX = 100;
const cache = new Map<string, { data: unknown; at: number }>();

function scope(): string {
  // The account the data belongs to. Without a stored id, fall back to the
  // end of the token: still per account, and it never leaves memory.
  const id = session.userId || session.accessToken.slice(-16);
  return id || "guest";
}

function cacheKey(key: string) {
  const owner = scope();
  // Signed out: nothing private may stay in memory.
  if (owner === "guest") {
    for (const k of cache.keys()) if (!k.startsWith("guest|")) cache.delete(k);
  }
  return `${owner}|${key}`;
}

function readCache<T>(key: string): T | undefined {
  const hit = cache.get(cacheKey(key));
  if (!hit || Date.now() - hit.at > CACHE_TTL_MS) return undefined;
  return hit.data as T;
}

function writeCache(key: string, data: unknown) {
  const k = cacheKey(key);
  cache.delete(k); // re-insert so the oldest entry is first
  cache.set(k, { data, at: Date.now() });
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Forget every cached read. */
export function clearApiCache() {
  cache.clear();
}

/**
 * Reads from the API inside a client component.
 *
 * The session lives in `localStorage`, so every authenticated read has to
 * happen in the browser; there is no token on the server to render with. This
 * is the one place that knows it, which keeps every screen from repeating the
 * same loading/error/abort dance.
 *
 * `key` decides when to re-run. It is a string rather than a dependency array
 * because the fetcher is usually an inline arrow function, and depending on
 * that identity re-runs the request on every render. It also names the cached
 * copy, so two reads with the same key must return the same thing.
 */
export function useApi<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  key: string,
  options: { enabled?: boolean } = {},
): State<T> & { reload: () => void } {
  const { enabled = true } = options;
  const [state, setState] = useState<State<T>>(() => {
    const cached = enabled ? readCache<T>(key) : undefined;
    return { data: cached, error: undefined, loading: enabled && cached === undefined };
  });
  const [nonce, setNonce] = useState(0);
  const seenNonce = useRef(0);

  // Held in a ref so changing the fetcher's identity never re-triggers the
  // effect; `key` is the only thing that does. Written in an effect rather
  // than during render, and declared before the fetching effect so it is
  // already current by the time that one runs.
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) {
      // Clearing a disabled read is a reset, not a render-time derivation.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ data: undefined, error: undefined, loading: false });
      return;
    }

    const controller = new AbortController();
    let active = true;
    // A reload (nonce) always asks again and shows that it is loading; a new
    // key shows its cached copy at once, if there is a young one.
    const isReload = nonce !== seenNonce.current;
    seenNonce.current = nonce;
    const cached = isReload ? undefined : readCache<T>(key);
    setState((previous) =>
      cached !== undefined
        ? { data: cached, error: undefined, loading: false }
        : { ...previous, loading: true, error: undefined },
    );

    fetcherRef
      .current(controller.signal)
      .then((data) => {
        if (!active) return;
        writeCache(key, data);
        setState({ data, error: undefined, loading: false });
      })
      .catch((error: Error) => {
        if (!active || error?.name === "AbortError") return;
        // A background refresh that fails keeps what is on screen, unless the
        // session is over: that has to reach the page.
        if (cached !== undefined && !isSessionExpired(error)) return;
        setState({ data: undefined, error, loading: false });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [key, nonce, enabled]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

/** True when the failure means "sign in again", not "try again". */
export function isSessionExpired(error: unknown): boolean {
  return error instanceof SessionExpiredError;
}
