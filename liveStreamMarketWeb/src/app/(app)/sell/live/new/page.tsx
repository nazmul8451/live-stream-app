"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth, useSession } from "@/components/providers/SessionProvider";
import { SellerGate } from "@/components/seller/SellerGate";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { IconBox, IconCheck, IconLive, IconPlus } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { products, streams } from "@/lib/resources";
import type { Product } from "@/lib/types";

export default function GoLivePage() {
  return (
    <RequireAuth>
      <SellerGate action="go live">
        <GoLiveSetup />
      </SellerGate>
    </RequireAuth>
  );
}

/**
 * Setting up a live show from the browser, the web version of the app's
 * "Go live" screen: name it, pick what you will sell, check your camera, then
 * either go on air now or put it on the schedule.
 *
 * Only approved sellers get this far (SellerGate); the server checks again.
 */
function GoLiveSetup() {
  const router = useRouter();
  const { user } = useSession();
  const inventory = useApi((signal) => products.mine({ status: "active", limit: 100 }, signal), "go-live-inventory");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  const items = inventory.data?.items ?? [];
  const chosen = items.filter((item) => selected.includes(item._id));
  const cover = chosen[0]?.images?.[0] ?? "";

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim().length < 3) return setError("Give the show a title of at least 3 characters.");
    if (when === "later" && !scheduledAt) return setError("Pick when the show starts.");
    if (when === "later" && new Date(scheduledAt).getTime() < now()) return setError("Pick a time in the future.");

    setSubmitting(true);
    setError(undefined);
    try {
      const show = await streams.create({
        title: title.trim(),
        description: description.trim() || undefined,
        coverImage: cover,
        agoraChannelName: `stream_${user?._id ?? "host"}_${now()}`,
        inventoryIds: selected.length ? selected : undefined,
        ...(when === "later" ? { status: "scheduled", scheduledAt: new Date(scheduledAt).toISOString() } : {}),
      });
      const id = show?._id;
      if (!id) throw new Error("The show was created but the server did not return it. Check Your shows on the Sell page.");

      if (when === "now") {
        await streams.setStatus(id, "live");
        router.push(`/live/${id}`);
      } else {
        router.push("/sell?scheduled=1");
      }
    } catch (failure) {
      setError(errorMessage(failure));
      setSubmitting(false);
    }
  }

  return (
    <Container className="pb-16">
      <PageHeader
        title="Go live"
        description="Run a live auction from this browser. Viewers watch, chat and bid while you put items on the block."
      />

      <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-10">
        <div className="space-y-8">
          <section className="space-y-4">
            <StepTitle n={1}>About the show</StepTitle>
            <Field
              label="Title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Friday night slabs: PSA 10 holos"
              maxLength={80}
              required
            />
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-ink-muted">Description (optional)</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                maxLength={500}
                placeholder="What's on the block, and anything bidders should know."
                className="w-full resize-y rounded-[10px] border border-hairline bg-surface px-3.5 py-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none"
              />
            </label>
          </section>

          <section className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <StepTitle n={2}>What you will sell</StepTitle>
              <span className="text-xs text-ink-dim">
                {selected.length ? `${selected.length} selected` : "You can add more during the show"}
              </span>
            </div>

            {inventory.loading ? (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-square rounded-xl" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={<IconBox size={24} />}
                title="Nothing listed yet"
                description="List the items you want to auction first. You can still go live and add them later."
                action={
                  <Link href="/sell/new" className="text-sm font-medium text-accent hover:underline">
                    List an item
                  </Link>
                }
              />
            ) : (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {items.map((item) => (
                  <li key={item._id}>
                    <PickTile item={item} picked={selected.includes(item._id)} onToggle={() => toggle(item._id)} />
                  </li>
                ))}
                <li>
                  <Link
                    href="/sell/new"
                    className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-hairline-strong text-xs font-medium text-ink-dim transition-colors hover:border-accent/50 hover:text-ink"
                  >
                    <IconPlus size={20} />
                    List new
                  </Link>
                </li>
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <StepTitle n={3}>When</StepTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              <WhenOption active={when === "now"} onClick={() => setWhen("now")} title="Go live now" text="Your camera starts and the show opens to viewers right away." />
              <WhenOption active={when === "later"} onClick={() => setWhen("later")} title="Schedule it" text="Listed as coming up, so followers can save it. Start it from the Sell page." />
            </div>
            {when === "later" ? (
              <Field
                label="Starts at"
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                required
              />
            ) : null}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {when === "now" ? <CameraCheck /> : null}

          <Card className="space-y-3">
            <p className="text-xs font-semibold text-ink-dim">Show preview</p>
            <div className="flex items-center gap-3">
              <span className="size-14 shrink-0 overflow-hidden rounded-lg bg-surface-high">
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote media host
                  <img src={mediaUrl(cover)} alt="" className="size-full object-cover" />
                ) : null}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{title.trim() || "Untitled show"}</p>
                <p className="text-xs text-ink-dim">
                  {chosen.length} {chosen.length === 1 ? "item" : "items"} ·{" "}
                  {when === "now" ? "Live now" : scheduledAt ? new Date(scheduledAt).toLocaleString() : "Scheduled"}
                </p>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-ink-faint">The first item&apos;s photo is used as the show cover.</p>
          </Card>

          {error ? <Alert>{error}</Alert> : null}

          <Button type="submit" size="lg" block loading={submitting} leading={when === "now" ? <IconLive size={18} /> : undefined}>
            {when === "now" ? "Go live" : "Schedule show"}
          </Button>
        </aside>
      </form>
    </Container>
  );
}

/** Read at submit time, outside render. */
function now(): number {
  return Date.now();
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
      <span className="flex size-6 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">{n}</span>
      {children}
    </h2>
  );
}

function PickTile({ item, picked, onToggle }: { item: Product; picked: boolean; onToggle: () => void }) {
  const image = mediaUrl(item.images?.[0]);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={picked}
      className={cn(
        "group relative block w-full overflow-hidden rounded-xl border-2 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        picked ? "border-accent" : "border-hairline hover:border-hairline-strong",
      )}
    >
      <span className="block aspect-square bg-surface-high">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote media host
          <img src={image} alt="" className="size-full object-cover" />
        ) : null}
      </span>
      <span className="block truncate px-2 pt-1.5 text-[11px] font-medium text-ink">{item.title}</span>
      <span className="block px-2 pb-1.5 text-[11px] text-ink-dim">{formatMoney(item.buyNowPrice ?? item.estValue)}</span>
      <span
        className={cn(
          "absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border transition-colors",
          picked ? "border-accent bg-accent text-[#0f1220]" : "border-white/40 bg-black/40 text-transparent",
        )}
      >
        <IconCheck size={14} strokeWidth={3} />
      </span>
    </button>
  );
}

function WhenOption({ active, onClick, title, text }: { active: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-card border-2 p-4 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        active ? "border-accent bg-accent/[0.07]" : "border-hairline hover:border-hairline-strong",
      )}
    >
      <span className="block text-sm font-semibold text-ink">{title}</span>
      <span className="mt-1 block text-xs leading-relaxed text-ink-dim">{text}</span>
    </button>
  );
}

/** A local preview so the host sees framing and light before going on air. */
function CameraCheck() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"idle" | "on" | "blocked">("idle");

  useEffect(() => {
    if (state !== "on") return;
    let stream: MediaStream | undefined;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => !cancelled && setState("blocked"));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [state]);

  return (
    <div className="overflow-hidden rounded-card border border-hairline bg-surface">
      <div className="relative aspect-video bg-black">
        {state === "on" ? (
          <video ref={videoRef} autoPlay muted playsInline className="size-full -scale-x-100 object-cover" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center">
            <p className="text-sm text-white/80">
              {state === "blocked" ? "The browser blocked the camera." : "Check your camera before going live"}
            </p>
            {state === "blocked" ? (
              <p className="text-xs text-white/55">Allow camera and microphone from the address bar, then try again.</p>
            ) : null}
            <Button type="button" size="sm" variant="secondary" onClick={() => setState("on")}>
              {state === "blocked" ? "Try again" : "Turn on camera"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
