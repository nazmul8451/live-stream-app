"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AgoraPlayer } from "@/components/live/AgoraPlayer";
import { HostControls, ShowSummary } from "@/components/live/HostControls";
import { HostStage } from "@/components/live/HostStage";
import { LiveGiveawayCard } from "@/components/live/LiveGiveawayCard";
import type { LastWinner } from "@/components/live/HostPrizeTools";
import { SpinWheel } from "@/components/live/SpinWheel";
import { StripePayment, type PaymentIntentInfo } from "@/components/payment/StripePayment";
import { Container } from "@/components/layout/Page";
import { useAuthGuard } from "@/components/providers/AuthPrompt";
import { useSession } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { SaveShowButton } from "@/components/live/SaveShowButton";
import { BlockDialog, ReportDialog } from "@/components/safety/SafetyDialogs";
import { Avatar } from "@/components/ui/Avatar";
import { Menu } from "@/components/ui/Menu";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, Skeleton } from "@/components/ui/Card";
import { IconGavel, IconHeart, IconLive } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useApi } from "@/hooks/useApi";
import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatClock, formatCount, formatMoney } from "@/lib/format";
import { streams, users } from "@/lib/resources";
import { getSocket, joinStream, leaveStream, onAny, onConnectionChange, STREAM_EVENTS } from "@/lib/socket";
import {
  displayName,
  refId,
  refObject,
  type AuctionItem,
  type Product,
  type UserSummary,
} from "@/lib/types";

/* ------------------------------------------------------------------------ */
/* State shapes                                                              */
/* ------------------------------------------------------------------------ */

/** The lot on the block, normalised from REST and the three socket shapes. */
interface Lot {
  id: string;
  product?: Product;
  currentBid: number;
  bidIncrement: number;
  endsAt?: string;
  /** Id of the leading bidder, or "" before the first bid. */
  leaderId: string;
  leaderName?: string;
  status?: string;
}

interface ChatLine {
  id: string;
  clientId?: string;
  user?: UserSummary;
  name: string;
  text: string;
  likes: number;
  likedByMe: boolean;
  kind: "chat" | "tip" | "system";
}

interface Win {
  title: string;
  amount: number;
  checkoutUrl?: string;
  /** Pending payment record; pays on /orders/pay/:id instead of Stripe's page. */
  paymentId?: string;
  autoPaid?: boolean;
  /** Bid plus shipping, once known. */
  total?: number;
  /** A giveaway prize: a $0 order that may still need the winner's address. */
  giveaway?: { orderId?: string; needsAddress?: boolean };
}

/* ------------------------------------------------------------------------ */
/* Room                                                                      */
/* ------------------------------------------------------------------------ */

export function LiveRoom({ streamId }: { streamId: string }) {
  const router = useRouter();
  const { user, signedIn } = useSession();
  const { requireAccount } = useAuthGuard();
  const myId = user?._id ?? "";

  const show = useApi((signal) => streams.get(streamId, signal), `stream-${streamId}`);
  const lots = useApi((signal) => streams.items(streamId, signal), `stream-items-${streamId}-${signedIn}`, {
    enabled: signedIn,
  });

  const [socketLot, setSocketLot] = useState<Lot>();
  // Live counts from the socket; until the first one arrives, the show's own.
  const [socketViewers, setViewers] = useState<number>();
  const [socketLikes, setLikes] = useState<number>();
  const [liked, setLiked] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [hearts, setHearts] = useState<number[]>([]);
  const [bidError, setBidError] = useState<string>();
  const [outbid, setOutbid] = useState(false);
  const [win, setWin] = useState<Win>();
  const [banner, setBanner] = useState<string>();
  const [ended, setEnded] = useState(false);
  const [offline, setOffline] = useState(false);
  /** Goes up after every reconnect. */
  const [syncKey, setSyncKey] = useState(0);
  const [extraProducts, setExtraProducts] = useState<Product[]>([]);
  /** Last lot's buyer, offered to the host's spin wheel as the prize winner. */
  const [lastWinner, setLastWinner] = useState<LastWinner>();
  /** A spin the host just ran, replayed on every viewer's screen. */
  const [viewerSpin, setViewerSpin] = useState<{ key: string; items: string[]; index: number; prize: string; mine: boolean; landed: boolean }>();

  const stream = show.data;
  const host = refObject(stream?.sellerId);
  const hostId = refId(stream?.sellerId);
  const isHost = Boolean(myId) && myId === hostId;

  // REST fallback for the lot on the block; the socket overrides it.
  const restLot = useMemo(() => {
    const active = (lots.data ?? []).find((item) => item.status === "active");
    return active ? lotFromItem(active) : undefined;
  }, [lots.data]);
  const lot = socketLot ?? restLot;

  // The bid handler needs the REST lot when the socket has not sent one yet.
  const restLotRef = useRef<Lot | undefined>(undefined);
  useEffect(() => {
    restLotRef.current = restLot;
  }, [restLot]);

  const leaderRef = useRef("");
  useEffect(() => {
    leaderRef.current = lot?.leaderId ?? "";
  }, [lot?.leaderId]);

  const viewers = socketViewers ?? stream?.viewersCount;
  const likes = socketLikes ?? stream?.likesCount;

  const reloadLotsRef = useRef(lots.reload);
  useEffect(() => {
    reloadLotsRef.current = lots.reload;
  }, [lots.reload]);

  /* Socket ----------------------------------------------------------------- */

  useEffect(() => {
    if (!streamId) return;
    joinStream(streamId, () => {
      // Back after a drop: ask for the lot again rather than showing an old price.
      setSocketLot(undefined);
      reloadLotsRef.current();
      setSyncKey((n) => n + 1);
    });

    const push = (line: ChatLine) =>
      setChat((previous) => {
        if (line.clientId && previous.some((l) => l.clientId === line.clientId)) {
          // Our own line coming back from the server: swap in the real id.
          return previous.map((l) => (l.clientId === line.clientId ? { ...l, id: line.id } : l));
        }
        if (previous.some((l) => l.id === line.id)) return previous;
        return [...previous, line].slice(-150);
      });

    const off = [
      onConnectionChange((online) => setOffline(!online)),
      onAny(STREAM_EVENTS.itemStarted, (payload) => {
        const next = lotFromSocket(payload);
        if (!next) return;
        setSocketLot(next);
        setBidError(undefined);
        setOutbid(false);
      }),
      onAny(STREAM_EVENTS.bid, (payload) => {
        const p = payload as {
          auctionItemId?: string;
          currentBid?: number;
          endsAt?: string;
          serverNow?: string;
          highestBidder?: UserSummary & { _id: string };
        } | null;
        if (!p?.auctionItemId) return;
        const leaderId = p.highestBidder?._id ?? "";
        // I was leading and someone else just took it.
        if (myId && leaderRef.current === myId && leaderId && leaderId !== myId) setOutbid(true);
        if (leaderId === myId) setOutbid(false);
        setBidError(undefined);
        setSocketLot((previous) => {
          const base = previous && previous.id === p.auctionItemId ? previous : restLotRef.current;
          return {
            ...(base ?? { id: p.auctionItemId!, bidIncrement: 1, currentBid: 0, leaderId: "" }),
            id: p.auctionItemId!,
            currentBid: p.currentBid ?? base?.currentBid ?? 0,
            endsAt: onLocalClock(p.endsAt, p.serverNow) ?? base?.endsAt,
            leaderId,
            leaderName: p.highestBidder ? displayName(p.highestBidder) : undefined,
          };
        });
      }),
      onAny(STREAM_EVENTS.bidError, (payload) => setBidError(messageOf(payload) ?? "That bid did not go through.")),
      onAny(STREAM_EVENTS.viewers, (payload) => {
        const p = payload as { viewersCount?: number; count?: number } | null;
        const next = p?.viewersCount ?? p?.count;
        if (typeof next === "number") setViewers(next);
      }),
      onAny(STREAM_EVENTS.chatHistory, (payload) => {
        const p = payload as { messages?: RawChat[] } | null;
        const lines = (p?.messages ?? []).map(chatFromRaw).filter(Boolean) as ChatLine[];
        setChat((previous) => {
          const known = new Set(lines.map((l) => l.id));
          return [...lines, ...previous.filter((l) => !known.has(l.id))].slice(-150);
        });
      }),
      onAny(STREAM_EVENTS.chat, (payload) => {
        const line = chatFromRaw(payload as RawChat);
        if (line) push(line);
      }),
      onAny(STREAM_EVENTS.chatLiked, (payload) => {
        const p = payload as { messageId?: string; likes?: number; userId?: string; liked?: boolean } | null;
        if (!p?.messageId) return;
        setChat((previous) =>
          previous.map((l) =>
            l.id === p.messageId
              ? { ...l, likes: p.likes ?? l.likes, likedByMe: p.userId === myId ? Boolean(p.liked) : l.likedByMe }
              : l,
          ),
        );
      }),
      onAny(STREAM_EVENTS.chatError, (payload) => setBanner(messageOf(payload) ?? "Message not sent.")),
      onAny(STREAM_EVENTS.reaction, (payload) => {
        const p = payload as { likesCount?: number } | null;
        if (typeof p?.likesCount === "number") setLikes(p.likesCount);
        setHearts((previous) => [...previous, Date.now() + Math.random()].slice(-12));
      }),
      onAny(STREAM_EVENTS.likeState, (payload) => {
        const p = payload as { liked?: boolean; likesCount?: number } | null;
        if (typeof p?.liked === "boolean") setLiked(p.liked);
        if (typeof p?.likesCount === "number") setLikes(p.likesCount);
      }),
      onAny(STREAM_EVENTS.tip, (payload) => {
        const p = payload as { tipId?: string; amount?: number; sender?: UserSummary & { image?: string }; message?: string } | null;
        if (!p?.amount) return;
        push({
          id: `tip-${p.tipId ?? Date.now()}`,
          name: p.sender?.name ?? "Someone",
          user: p.sender ? { ...p.sender, profile: p.sender.image } : undefined,
          text: `Tipped ${formatMoney(p.amount)}${p.message ? ` · ${p.message}` : ""}`,
          likes: 0,
          likedByMe: false,
          kind: "tip",
        });
      }),
      onAny(STREAM_EVENTS.inventory, (payload) => {
        const p = payload as { product?: Product } | null;
        if (p?.product?._id) {
          setExtraProducts((previous) =>
            previous.some((x) => x._id === p.product!._id) ? previous : [p.product!, ...previous],
          );
        }
      }),
      onAny(STREAM_EVENTS.giveawayWinner, (payload) => {
        const p = payload as { prizeName?: string; winnerName?: string; buyerId?: string } | null;
        if (!p?.prizeName) return;
        const mine = p.buyerId && p.buyerId === myId;
        push({
          id: `give-${Date.now()}`,
          name: "Giveaway",
          text: `${mine ? "You" : p.winnerName ?? "A viewer"} won ${p.prizeName}`,
          likes: 0,
          likedByMe: false,
          kind: "system",
        });
      }),
      onAny(STREAM_EVENTS.giveawayWon, (payload) => {
        const p = payload as { prizeName?: string; orderId?: string | null; needsAddress?: boolean } | null;
        if (!p?.prizeName) return;
        setWin({
          title: p.prizeName,
          amount: 0,
          giveaway: { orderId: p.orderId ?? undefined, needsAddress: p.needsAddress },
        });
      }),
      onAny(STREAM_EVENTS.spinResult, (payload) => {
        // The server sends `winningItem`, `items` and `winningIndex`; older builds sent `prize`.
        const p = payload as {
          winningItem?: string;
          items?: string[];
          winningIndex?: number;
          buyerId?: string;
          timestamp?: string;
          prize?: string;
        } | null;
        const prize = p?.winningItem ?? p?.prize;
        if (!prize) return;
        const mine = Boolean(p?.buyerId) && p?.buyerId === myId;
        const items = Array.isArray(p?.items) ? p.items.map(String) : [];
        const index = typeof p?.winningIndex === "number" ? p.winningIndex : -1;
        const key = `${p?.timestamp ?? Date.now()}-${index}`;
        // The server emits to two rooms; the socket may be in both.
        setViewerSpin((current) => {
          if (current?.key === key) return current;
          if (items.length >= 2 && index >= 0 && index < items.length) {
            return { key, items, index, prize, mine, landed: false };
          }
          return current;
        });
        // Posted once the wheel stops, so chat doesn't give the result away mid-spin.
        setTimeout(
          () =>
            push({
              id: `spin-${key}`,
              name: "Spin wheel",
              text: `${mine ? "You won " : "Landed on "}${prize}`,
              likes: 0,
              likedByMe: false,
              kind: "system",
            }),
          items.length >= 2 ? 4300 : 0,
        );
      }),
      onAny(STREAM_EVENTS.won, (payload) => {
        const p = payload as { productTitle?: string; winningBid?: number; checkoutUrl?: string; paymentId?: string; isAutoPaid?: boolean; totalAmount?: number } | null;
        setOutbid(false);
        setWin({
          title: p?.productTitle ?? "this lot",
          amount: p?.winningBid ?? 0,
          checkoutUrl: p?.checkoutUrl,
          paymentId: p?.paymentId,
          autoPaid: p?.isAutoPaid,
          total: p?.totalAmount,
        });
      }),
      onAny(STREAM_EVENTS.ended, () => setEnded(true)),
    ];

    return () => {
      for (const unsubscribe of off) unsubscribe();
      leaveStream(streamId);
    };
    // myId changes reopen the socket with the new identity.
  }, [streamId, myId]);

  useEffect(() => {
    if (hearts.length === 0) return;
    const timer = setTimeout(() => setHearts((previous) => previous.slice(1)), 1600);
    return () => clearTimeout(timer);
  }, [hearts]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(undefined), 6000);
    return () => clearTimeout(timer);
  }, [banner]);

  /* Hosting ---------------------------------------------------------------- */

  // When a lot's timer runs out the host closes it, as the app's host does;
  // the server makes the winner's checkout. (It also closes lots itself a few
  // seconds later if the host's tab has gone away.)
  const hostLotSeconds = useCountdown(isHost ? lot?.endsAt : undefined);
  const completedRef = useRef(new Set<string>());
  const reloadLots = lots.reload;
  useEffect(() => {
    // Read the clock from the lot itself: the countdown's state still shows
    // the previous lot's 0 for one render after a new lot starts.
    if (!isHost || !lot?.id || !lot.endsAt || hostLotSeconds > 0 || secondsUntil(lot.endsAt) > 0) return;
    if (completedRef.current.has(lot.id)) return;
    completedRef.current.add(lot.id);
    const sold = Boolean(lot.leaderId);
    const winner = sold ? { id: lot.leaderId, name: lot.leaderName ?? "Top bidder", lotTitle: lot.product?.title } : undefined;
    streams
      .completeItem(lot.id)
      .then(() => {
        if (winner) setLastWinner(winner);
      })
      .then(() => setBanner(sold ? `Sold to ${lot.leaderName ?? "the top bidder"} for ${formatMoney(lot.currentBid)}` : "No bids, so that lot did not sell"))
      .catch((failure: unknown) => {
        const message = messageOf(failure) ?? String(failure);
        // This computer's clock is ahead of the server's: the lot is not over
        // yet, and the server closes it itself when it is.
        if (/still running/i.test(message)) {
          completedRef.current.delete(lot.id);
          return;
        }
        setBanner(sold ? `The winner's checkout was not created: ${message}` : "That lot closed without a sale");
      })
      .finally(() => reloadLots());
  }, [isHost, lot?.id, lot?.endsAt, lot?.leaderId, lot?.leaderName, lot?.currentBid, lot?.product?.title, hostLotSeconds, reloadLots]);

  const [ending, setEnding] = useState<"confirm" | "working" | "done">();
  const [endError, setEndError] = useState<string>();
  const [summary, setSummary] = useState<Record<string, unknown>>();

  async function endShow() {
    setEnding("working");
    setEndError(undefined);
    try {
      await streams.setStatus(streamId, "ended");
      setEnded(true);
      setSummary(await streams.summary(streamId).catch(() => undefined));
      setEnding("done");
    } catch (failure) {
      setEndError(failure instanceof Error ? failure.message : "The show did not end. Try again.");
      setEnding("confirm");
    }
  }

  /* Render ----------------------------------------------------------------- */

  if (show.loading) return <LiveRoomSkeleton />;

  if (show.error || !stream) {
    return (
      <Container className="py-16">
        <EmptyState
          icon={<IconLive size={24} />}
          title="This show is not available"
          description={show.error?.message ?? "It may have ended or been taken down."}
          action={
            <Button variant="secondary" onClick={() => router.push("/live")}>
              Back to live shows
            </Button>
          }
        />
      </Container>
    );
  }

  const isLive = stream.status === "live" && !ended;
  const products = dedupe([
    ...extraProducts,
    ...((stream.inventoryIds ?? []).map((ref) => refObject(ref)).filter(Boolean) as Product[]),
  ]);

  function like() {
    requireAccount(
      () => {
        if (liked) return;
        setLiked(true);
        getSocket().emit("stream-reaction", { streamId, reactionType: "heart" });
      },
      { title: "Sign in to like this show" },
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-4 sm:px-6 lg:px-8">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[300px_minmax(0,1fr)_380px] xl:gap-5">
        {/* Left: host and shop (below the video on smaller screens) */}
        <aside className="order-3 space-y-4 xl:order-1">
          <HostCard host={host} hostId={hostId} isHost={isHost} title={stream.title} description={stream.description} streamId={streamId} ended={ended || stream.status === "ended"} />
          {isHost && isLive ? (
            <HostControls
              streamId={streamId}
              products={products}
              lots={lots.data ?? []}
              lotRunning={hostLotSeconds > 0}
              lastWinner={lastWinner}
              onStarted={(item, product) => {
                setSocketLot({ ...lotFromItem(item), product });
                setBidError(undefined);
                reloadLots();
              }}
              onAdded={(added) => setExtraProducts((previous) => dedupe([...added, ...previous]))}
            />
          ) : (
            <ShopPanel products={products} lots={lots.data ?? []} currentLotId={lot?.id} signedIn={signedIn} />
          )}
        </aside>

        {/* Centre: the stage */}
        <section className="order-1 xl:order-2">
          <div className="relative mx-auto aspect-[9/16] w-full max-w-[520px] overflow-hidden rounded-2xl border border-hairline bg-black lg:h-[calc(100dvh-140px)] lg:max-h-[860px] lg:w-auto lg:max-w-none">
            {isHost && isLive && stream.agoraChannelName ? (
              <HostStage channelName={stream.agoraChannelName} className="absolute inset-0" />
            ) : !isLive ? (
              <OfflineStage
                cover={stream.coverImage}
                ended={ended || stream.status === "ended"}
              />
            ) : !signedIn ? (
              <SignInStage cover={stream.coverImage} />
            ) : stream.agoraChannelName ? (
              <AgoraPlayer
                channelName={stream.agoraChannelName}
                className="absolute inset-0"
                overlay={null}
              />
            ) : (
              <OfflineStage cover={stream.coverImage} ended={false} />
            )}

            {/* Top overlay: status and counts */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/60 to-transparent p-4">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-danger px-2 py-1 text-xs font-medium text-white">
                  <span className="size-1.5 rounded-full bg-white" />
                  Live
                </span>
              ) : null}
              {typeof viewers === "number" ? (
                <span className="rounded-md bg-black/50 px-2 py-1 text-xs font-medium text-white tabular-nums">
                  {formatCount(viewers)} watching
                </span>
              ) : null}
              {isHost && isLive ? (
                <button
                  type="button"
                  onClick={() => setEnding("confirm")}
                  className="pointer-events-auto ml-auto rounded-md bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#0f1220] transition-colors hover:bg-white"
                >
                  End show
                </button>
              ) : null}
            </div>

            {viewerSpin && !isHost ? (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/60 p-4 backdrop-blur-sm">
                <SpinWheel
                  items={viewerSpin.items}
                  landOn={viewerSpin.index}
                  spinKey={viewerSpin.key}
                  size={220}
                  onLanded={() => setViewerSpin((v) => (v ? { ...v, landed: true } : v))}
                />
                {viewerSpin.landed ? (
                  <div className="space-y-2 text-center">
                    <p className="text-lg font-semibold text-white">
                      {viewerSpin.mine ? `You won ${viewerSpin.prize}!` : `Landed on ${viewerSpin.prize}`}
                    </p>
                    {viewerSpin.mine ? <p className="text-xs text-white/80">It ships with your order from this show.</p> : null}
                    <button
                      type="button"
                      onClick={() => setViewerSpin(undefined)}
                      className="rounded-md bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#0f1220] hover:bg-white"
                    >
                      Close
                    </button>
                  </div>
                ) : (
                  <p className="text-sm font-medium text-white/90">The host is spinning the prize wheel…</p>
                )}
              </div>
            ) : null}

            {/* Right rail: like, tip, share */}
            <div className="absolute bottom-4 right-4 flex flex-col items-center gap-3">
              <div className="pointer-events-none absolute bottom-full right-1 flex flex-col items-center">
                {hearts.map((id) => (
                  <span key={id} className="text-[#ff5d7a]" style={{ animation: "float 1.6s ease-out forwards" }}>
                    <IconHeart size={22} className="fill-current" />
                  </span>
                ))}
              </div>
              <StageButton label={liked ? "Liked" : "Like"} count={likes} onClick={like} disabled={!isLive} active={liked}>
                <IconHeart size={20} className={liked ? "fill-current" : ""} />
              </StageButton>
              {!isHost ? (
                <TipButton streamId={streamId} hostName={displayName(host)} disabled={!isLive} />
              ) : null}
              <ShareButton />
            </div>
          </div>
        </section>

        {/* Right: bidding and chat */}
        <aside className="order-2 flex flex-col gap-4 md:row-span-2 md:sticky md:top-36 md:h-[calc(100dvh-200px)] md:max-h-[860px] lg:top-24 lg:h-[calc(100dvh-140px)] xl:order-3 xl:row-span-1">
          {offline && isLive ? <Alert tone="info">Live updates paused. Reconnecting…</Alert> : null}
          {banner ? <Alert tone="info">{banner}</Alert> : null}
          {win ? <WinCard win={win} onClose={() => setWin(undefined)} /> : null}
          <LiveGiveawayCard streamId={streamId} isHost={isHost} myId={myId} syncKey={syncKey} />
          <BidPanel
            lot={lot}
            live={isLive}
            myId={myId}
            isHost={isHost}
            outbid={outbid}
            error={bidError}
            onNeedsAccount={() =>
              requireAccount(() => {}, {
                title: "Sign in to bid",
                description: "Bids are binding, so they need an account behind them. Watching stays open either way.",
              })
            }
            onBidPlaced={(amount) => {
              setOutbid(false);
              setSocketLot((previous) => {
                const base = previous ?? restLot;
                return base ? { ...base, currentBid: Math.max(base.currentBid, amount), leaderId: myId, leaderName: "You" } : previous;
              });
            }}
          />
          <ChatPanel
            streamId={streamId}
            lines={chat}
            signedIn={signedIn}
            me={user}
            live={isLive}
            onLocalLine={(line) => setChat((previous) => [...previous, line].slice(-150))}
          />
        </aside>
      </div>

      {isHost ? (
        <Dialog
          open={ending === "confirm" || ending === "working"}
          onClose={() => setEnding(undefined)}
          title="End the show?"
          description="Viewers are told the show is over and bidding stops. Lots already won still go to checkout."
          footer={
            <>
              <Button variant="ghost" onClick={() => setEnding(undefined)}>
                Keep going
              </Button>
              <Button variant="danger" loading={ending === "working"} onClick={() => void endShow()}>
                End show
              </Button>
            </>
          }
        >
          {endError ? <Alert>{endError}</Alert> : <p className="text-sm text-ink-muted">{stream.title}</p>}
        </Dialog>
      ) : null}

      {isHost ? (
        <Dialog
          open={ending === "done"}
          onClose={() => router.push("/sell")}
          title="Show ended"
          description="Thanks for hosting. Ship what sold from Sold items."
          footer={
            <>
              <ButtonLink href="/sell" variant="ghost">
                Back to Sell
              </ButtonLink>
              <ButtonLink href={`/sell/shows/${streamId}`}>Ship this show</ButtonLink>
            </>
          }
        >
          <ShowSummary data={summary} />
        </Dialog>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Stage pieces                                                              */
/* ------------------------------------------------------------------------ */

function OfflineStage({ cover, ended }: { cover?: string; ended: boolean }) {
  return (
    <div className="absolute inset-0">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={mediaUrl(cover)} alt="" className="size-full object-cover opacity-30" />
      ) : null}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center">
        <p className="text-lg font-medium text-ink">{ended ? "This show has ended" : "Not started yet"}</p>
        <p className="max-w-xs text-sm text-ink-muted">
          {ended ? "Follow the host to hear about the next one" : "Come back when the host goes live"}
        </p>
      </div>
    </div>
  );
}

function SignInStage({ cover }: { cover?: string }) {
  return (
    <div className="absolute inset-0">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={mediaUrl(cover)} alt="" className="size-full object-cover opacity-30" />
      ) : null}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
        <p className="text-lg font-medium text-ink">Sign in to watch</p>
        <p className="max-w-xs text-sm text-ink-muted">Live video, bidding and chat need a free account</p>
        <div className="flex gap-2 pt-1">
          <ButtonLink href="/login" size="sm">Sign in</ButtonLink>
          <ButtonLink href="/signup" size="sm" variant="secondary">Create account</ButtonLink>
        </div>
      </div>
    </div>
  );
}

function StageButton({
  label,
  count,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  count?: number;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex flex-col items-center gap-1 text-white disabled:opacity-40"
    >
      <span
        className={cn(
          "flex size-11 items-center justify-center rounded-full bg-black/55 transition-colors hover:bg-black/75",
          active && "text-[#ff5d7a]",
        )}
      >
        {children}
      </span>
      <span className="text-[11px] font-medium tabular-nums text-white/80">
        {typeof count === "number" ? formatCount(count) : label}
      </span>
    </button>
  );
}

function ShareButton() {
  const [copied, setCopied] = useState(false);
  return (
    <StageButton
      label={copied ? "Copied" : "Share"}
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ url: window.location.href });
          else await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          // Cancelled share sheet.
        }
      }}
    >
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
      </svg>
    </StageButton>
  );
}

/* ------------------------------------------------------------------------ */
/* Host and shop                                                             */
/* ------------------------------------------------------------------------ */

function HostCard({
  host,
  hostId,
  isHost,
  title,
  description,
  streamId,
  ended,
}: {
  host?: UserSummary;
  hostId: string;
  isHost: boolean;
  title: string;
  description?: string;
  streamId: string;
  ended: boolean;
}) {
  const [safety, setSafety] = useState<"report" | "block">();
  const { signedIn } = useSession();
  const { requireAccount } = useAuthGuard();
  const status = useApi((signal) => users.followStatus(hostId, signal), `follow-${hostId}-${signedIn}`, {
    enabled: signedIn && Boolean(hostId) && !isHost,
  });
  const [following, setFollowing] = useState<boolean>();
  const isFollowing = following ?? status.data?.following ?? false;
  const toggle = useAction(async () => {
    const result = await users.follow(hostId);
    setFollowing(result?.followed ?? !isFollowing);
  });

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-4">
      <div className="flex items-center gap-3">
        <Link href={`/u/${hostId}`} className="shrink-0">
          <Avatar user={host} size="md" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/u/${hostId}`} className="block truncate text-sm font-medium text-ink hover:underline">
            {displayName(host)}
          </Link>
          <p className="text-xs text-ink-dim">Host</p>
        </div>
        {!isHost ? (
          <Button
            size="sm"
            variant={isFollowing ? "secondary" : "primary"}
            loading={toggle.pending}
            onClick={() => requireAccount(() => void toggle.run(), { title: "Sign in to follow" })}
          >
            {isFollowing ? "Following" : "Follow"}
          </Button>
        ) : null}
        {!isHost ? (
          <Menu
            label="More actions for this show"
            items={[
              {
                label: "Report this show",
                tone: "danger",
                onSelect: () => requireAccount(() => setSafety("report"), { title: "Sign in to report" }),
              },
              {
                label: `Block ${displayName(host)}`,
                tone: "danger",
                onSelect: () => requireAccount(() => setSafety("block"), { title: "Sign in to block" }),
              },
            ]}
          />
        ) : null}
      </div>
      {!isHost ? (
        <>
          <ReportDialog
            open={safety === "report"}
            onClose={() => setSafety(undefined)}
            target={{ kind: "stream", streamId, hostId, name: title }}
          />
          <BlockDialog
            open={safety === "block"}
            onClose={() => setSafety(undefined)}
            userId={hostId}
            name={displayName(host)}
          />
        </>
      ) : null}
      <h1 className="pt-4 text-lg font-medium leading-snug text-ink">{title}</h1>
      {description ? <p className="pt-1 text-sm leading-relaxed text-ink-muted">{description}</p> : null}
      {!isHost && !ended ? (
        <div className="pt-3">
          <SaveShowButton streamId={streamId} />
        </div>
      ) : null}
      {toggle.error ? <p className="pt-2 text-xs text-danger">{toggle.error}</p> : null}
    </div>
  );
}

function ShopPanel({
  products,
  lots,
  currentLotId,
  signedIn,
}: {
  products: Product[];
  lots: AuctionItem[];
  currentLotId?: string;
  signedIn: boolean;
}) {
  const [tab, setTab] = useState<"shop" | "lots">("shop");
  const lotList = lots.filter((item) => item.status !== "pending" || item._id === currentLotId);

  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
      <div className="flex border-b border-hairline px-2">
        {(
          [
            ["shop", `Shop${products.length ? ` · ${products.length}` : ""}`],
            ["lots", `Auctions${lotList.length ? ` · ${lotList.length}` : ""}`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-3 text-sm transition-colors",
              tab === key ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="max-h-[420px] overflow-y-auto p-2 xl:max-h-[calc(100dvh-420px)]">
        {tab === "shop" ? (
          products.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-ink-dim">The host has not added items to this show</p>
          ) : (
            <ul className="space-y-1">
              {products.map((product) => (
                <li key={product._id}>
                  <Link
                    href={`/product/${product._id}`}
                    className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/[0.04]"
                  >
                    <Thumb src={product.images?.[0]} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{product.title}</span>
                      <span className="block text-xs text-ink-dim">
                        {product.isGiveaway ? "Giveaway" : product.buyNowPrice ? `Buy now ${formatMoney(product.buyNowPrice)}` : "Auction"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : !signedIn ? (
          <p className="px-3 py-8 text-center text-sm text-ink-dim">Sign in to see the auctions in this show</p>
        ) : lotList.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-ink-dim">No auctions have run yet</p>
        ) : (
          <ul className="space-y-1">
            {lotList.map((item) => {
              const product = refObject(item.productId);
              return (
                <li
                  key={item._id}
                  className={cn("flex items-center gap-3 rounded-xl p-2", item._id === currentLotId && "bg-white/[0.05]")}
                >
                  <Thumb src={item.image ?? product?.images?.[0]} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{item.title ?? product?.title ?? "Lot"}</span>
                    <span className="block text-xs text-ink-dim">
                      {item._id === currentLotId ? "On the block" : statusLabel(item.status)} · {formatMoney(item.currentBid)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function Thumb({ src }: { src?: string }) {
  const url = mediaUrl(src);
  return (
    <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-high">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote media host
        <img src={url} alt="" className="size-full object-cover" />
      ) : null}
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* Bidding                                                                   */
/* ------------------------------------------------------------------------ */

function BidPanel({
  lot,
  live,
  myId,
  isHost,
  outbid,
  error,
  onNeedsAccount,
  onBidPlaced,
}: {
  lot: Lot | undefined;
  live: boolean;
  myId: string;
  isHost: boolean;
  outbid: boolean;
  error?: string;
  onNeedsAccount: () => void;
  onBidPlaced: (amount: number) => void;
}) {
  const { signedIn } = useSession();
  const secondsLeft = useCountdown(lot?.endsAt);
  const [custom, setCustom] = useState("");
  const [confirm, setConfirm] = useState<number>();
  const productId = lot?.product?._id ?? "";
  const shipping = useApi((signal) => streams.lotShipping(productId, signal), `lot-shipping-${productId}-${myId}`, {
    enabled: signedIn && !isHost && Boolean(productId),
  });
  const shippingPrice = shipping.data?.amount;

  const hasBids = Boolean(lot?.leaderId);
  const increment = lot?.bidIncrement && lot.bidIncrement > 0 ? lot.bidIncrement : 1;
  const nextBid = lot ? (hasBids ? lot.currentBid + increment : Math.max(lot.currentBid, 1)) : 0;
  const closed = Boolean(lot?.endsAt) && secondsLeft <= 0;
  const leading = hasBids && lot?.leaderId === myId;

  const bid = useAction(async (amount: number) => {
    if (!lot?.id) throw new Error("No lot is on the block right now.");
    await streams.placeBid(lot.id, amount);
    onBidPlaced(amount);
    setCustom("");
    setConfirm(undefined);
  });

  function ask(amount: number) {
    if (!signedIn) return onNeedsAccount();
    setConfirm(amount);
  }

  if (!lot) {
    return (
      <div className="rounded-2xl border border-hairline bg-surface p-5 text-center">
        <IconGavel size={22} className="mx-auto text-ink-dim" />
        <p className="pt-2 text-sm font-medium text-ink">No auction running</p>
        <p className="pt-1 text-xs leading-relaxed text-ink-muted">
          {live ? "The next lot appears here the moment the host starts it" : "Bidding opens when the show starts"}
        </p>
      </div>
    );
  }

  const product = lot.product;
  const image = mediaUrl(product?.images?.[0]);

  return (
    <div className="space-y-4 rounded-2xl border border-hairline bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="size-16 shrink-0 overflow-hidden rounded-xl bg-surface-high">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- remote media host
            <img src={image} alt="" className="size-full object-cover" />
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium leading-snug text-ink">{product?.title ?? "Current lot"}</p>
          {product?.condition ? <p className="pt-0.5 text-xs text-ink-dim">{product.condition}</p> : null}
        </div>
        {lot.endsAt ? (
          <span
            className={cn(
              "shrink-0 rounded-md px-2 py-1 font-mono text-sm tabular-nums",
              closed ? "bg-white/[0.06] text-ink-dim" : secondsLeft <= 10 ? "bg-danger/20 text-danger" : "bg-white/[0.08] text-ink",
            )}
            aria-live="polite"
          >
            {closed ? "Closed" : formatClock(secondsLeft)}
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-3 rounded-xl bg-white/[0.04] px-4 py-3">
        <div>
          <p className="text-xs text-ink-dim">{hasBids ? "Current bid" : "Starting bid"}</p>
          <p className="text-3xl font-medium text-ink tabular-nums">{formatMoney(lot.currentBid)}</p>
          <p className="pt-0.5 text-xs text-ink-dim">
            {typeof shippingPrice === "number" ? `+ ${formatMoney(shippingPrice)} shipping` : "+ shipping"}
          </p>
        </div>
        <p className="pb-1 text-right text-xs text-ink-muted">
          {leading ? <span className="text-success">You are winning</span> : hasBids ? `Leading: ${lot.leaderName ?? "another bidder"}` : "No bids yet"}
        </p>
      </div>

      {outbid && !leading ? <Alert>You have been outbid</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {bid.error ? <Alert>{bid.error}</Alert> : null}

      {isHost ? (
        <p className="text-center text-sm text-ink-dim">You are hosting this show</p>
      ) : closed ? (
        <p className="text-center text-sm text-ink-dim">Bidding is closed on this lot</p>
      ) : !live ? (
        <p className="text-center text-sm text-ink-dim">Bidding opens when the host goes live</p>
      ) : (
        <>
          <Button size="lg" block loading={bid.pending} onClick={() => ask(nextBid)} disabled={leading}>
            {leading ? "You are the top bidder" : `Bid ${formatMoney(nextBid)}`}
          </Button>
          <div className="grid grid-cols-3 gap-2">
            {[1, 5, 10].map((raise) => {
              const amount = (hasBids ? lot.currentBid : nextBid - increment) + Math.max(raise, increment);
              return (
                <Button key={raise} variant="secondary" size="sm" onClick={() => ask(Math.max(amount, nextBid))}>
                  {formatMoney(Math.max(amount, nextBid))}
                </Button>
              );
            })}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const amount = Number.parseFloat(custom);
              if (!Number.isFinite(amount) || amount < nextBid) return;
              ask(amount);
            }}
          >
            <label className="flex flex-1 items-center gap-2 rounded-lg border border-hairline bg-canvas px-3 focus-within:border-accent/50">
              <span className="text-ink-dim">$</span>
              <input
                type="number"
                min={nextBid}
                step="1"
                inputMode="decimal"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                placeholder={`${nextBid} or more`}
                aria-label="Custom bid"
                className="h-10 w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
            </label>
            <Button type="submit" variant="secondary" size="sm" className="h-auto">
              Custom bid
            </Button>
          </form>
        </>
      )}

      <Dialog
        open={confirm !== undefined}
        onClose={() => setConfirm(undefined)}
        title={`Bid ${formatMoney(confirm)}?`}
        description="Bids are binding. If you win, your bid plus shipping is charged to your saved card, or you pay at checkout."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(undefined)}>
              Cancel
            </Button>
            <Button loading={bid.pending} onClick={() => confirm !== undefined && void bid.run(confirm)}>
              Confirm bid
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-muted">{product?.title ?? "Current lot"}</p>
      </Dialog>
    </div>
  );
}

function WinCard({ win, onClose }: { win: Win; onClose: () => void }) {
  return (
    <div className="space-y-3 rounded-2xl border border-success/40 bg-success/[0.08] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">You won {win.title}{win.giveaway ? " in the giveaway" : ""}</p>
          <p className="pt-0.5 text-xs text-ink-muted">
            {win.giveaway
              ? win.giveaway.needsAddress
                ? "It's free. Add your delivery address so the seller can ship it."
                : "It's free and ships to your saved address."
              : win.autoPaid
              ? `${formatMoney(win.total ?? win.amount)} was charged to your saved card${win.total && win.total > win.amount ? ", including shipping" : ""}. The order is in Purchases.`
              : `Winning bid ${formatMoney(win.amount)}, plus shipping. Complete payment to secure it.`}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-xs text-ink-dim hover:text-ink">
          Dismiss
        </button>
      </div>
      <div className="flex gap-2">
        {win.giveaway?.orderId ? (
          // A new tab, so the show keeps playing.
          <a
            href={`/orders/${win.giveaway.orderId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-medium text-[#0f1220] hover:bg-accent/90"
          >
            {win.giveaway.needsAddress ? "Add address" : "View order"}
          </a>
        ) : win.giveaway ? null : win.paymentId && !win.autoPaid ? (
          <ButtonLink href={`/orders/pay/${win.paymentId}`} size="sm">
            Pay now
          </ButtonLink>
        ) : win.checkoutUrl && !win.autoPaid ? (
          <a
            href={win.checkoutUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[13px] font-medium text-[#0f1220] hover:bg-accent/90"
          >
            Pay {formatMoney(win.total ?? win.amount)}
          </a>
        ) : null}
        <ButtonLink href="/orders" size="sm" variant="secondary">
          Purchases
        </ButtonLink>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Tips                                                                      */
/* ------------------------------------------------------------------------ */

const TIP_AMOUNTS = [2, 5, 10, 20];

function TipButton({ streamId, hostName, disabled }: { streamId: string; hostName: string; disabled?: boolean }) {
  const { requireAccount } = useAuthGuard();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(5);
  const [message, setMessage] = useState("");
  const [intent, setIntent] = useState<(PaymentIntentInfo & { totalCharged?: number }) | undefined>();
  const [done, setDone] = useState(false);

  const start = useAction(async () => {
    const result = await streams.createTip({ streamId, amount, message: message.trim() || undefined });
    if (result?.status === "succeeded") {
      setDone(true);
      return;
    }
    if (!result?.clientSecret) throw new Error("The tip could not be started.");
    setIntent({
      clientSecret: result.clientSecret,
      paymentIntentId: result.paymentIntentId,
      stripeAccountId: result.stripeAccountId,
      publishableKey: result.publishableKey,
      totalCharged: result.totalCharged,
    });
  });

  function close() {
    setOpen(false);
    setIntent(undefined);
    setDone(false);
    setMessage("");
  }

  return (
    <>
      <StageButton
        label="Tip"
        disabled={disabled}
        onClick={() => requireAccount(() => setOpen(true), { title: "Sign in to tip the host" })}
      >
        <span className="text-base font-medium">$</span>
      </StageButton>

      <Dialog open={open} onClose={close} title={`Tip ${hostName}`} description="Tips go to the host. A card processing fee is added at checkout.">
        {done ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ink">Thanks. Your {formatMoney(amount)} tip was sent.</p>
            <Button block onClick={close}>Done</Button>
          </div>
        ) : intent ? (
          <StripePayment
            intent={intent}
            total={intent.totalCharged ?? amount}
            label="Send tip"
            onPaid={async (paymentIntentId) => {
              await streams.confirmTip({
                streamId,
                paymentIntentId: paymentIntentId ?? intent.paymentIntentId ?? "",
                amount,
                message: message.trim() || undefined,
              });
              setDone(true);
            }}
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2">
              {TIP_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(value)}
                  className={cn(
                    "h-11 rounded-lg border text-sm tabular-nums transition-colors",
                    amount === value ? "border-accent bg-accent/10 text-ink" : "border-hairline text-ink-muted hover:text-ink",
                  )}
                >
                  {formatMoney(value)}
                </button>
              ))}
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-muted">Other amount</span>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(event) => setAmount(Math.max(1, Number(event.target.value) || 1))}
                className="h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus:border-accent/50 focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-muted">Message (optional)</span>
              <input
                value={message}
                maxLength={120}
                onChange={(event) => setMessage(event.target.value)}
                className="h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus:border-accent/50 focus:outline-none"
              />
            </label>
            {start.error ? <Alert>{start.error}</Alert> : null}
            <Button block size="lg" loading={start.pending} onClick={() => void start.run()}>
              Continue to payment
            </Button>
          </div>
        )}
      </Dialog>
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Chat                                                                      */
/* ------------------------------------------------------------------------ */

function ChatPanel({
  streamId,
  lines,
  signedIn,
  me,
  live,
  onLocalLine,
}: {
  streamId: string;
  lines: ChatLine[];
  signedIn: boolean;
  me?: UserSummary | null;
  live: boolean;
  onLocalLine: (line: ChatLine) => void;
}) {
  const { requireAccount } = useAuthGuard();
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const list = listRef.current;
    if (list && stick.current) list.scrollTop = list.scrollHeight;
  }, [lines]);

  function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    const clientId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    getSocket().emit("stream-chat", { streamId, message, clientId });
    onLocalLine({
      id: clientId,
      clientId,
      user: me ?? undefined,
      name: displayName(me ?? undefined),
      text: message,
      likes: 0,
      likedByMe: false,
      kind: "chat",
    });
    stick.current = true;
    setText("");
  }

  function like(line: ChatLine) {
    if (!line.id || line.id.startsWith("c-")) return;
    requireAccount(() => getSocket().emit("stream-chat-like", { streamId, messageId: line.id }), {
      title: "Sign in to like comments",
    });
  }

  return (
    <div className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface">
      <p className="border-b border-hairline px-4 py-3 text-sm font-medium text-ink">Chat</p>

      <div
        ref={listRef}
        onScroll={(event) => {
          const el = event.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
      >
        {lines.length === 0 ? (
          <p className="pt-10 text-center text-xs text-ink-dim">No messages yet</p>
        ) : (
          lines.map((line) =>
            line.kind === "system" ? (
              <p key={line.id} className="rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-ink-muted">
                <span className="font-medium text-ink">{line.name}</span> · {line.text}
              </p>
            ) : (
              <div key={line.id} className="group flex items-start gap-2.5">
                <Avatar user={line.user ?? { _id: line.id, name: line.name }} size="xs" />
                <div className="min-w-0 flex-1 text-[13px] leading-snug">
                  <span className={cn("font-medium", line.kind === "tip" ? "text-gold" : "text-ink-muted")}>{line.name}</span>{" "}
                  <span className={line.kind === "tip" ? "text-gold" : "text-ink"}>{line.text}</span>
                </div>
                {line.kind === "chat" ? (
                  <button
                    type="button"
                    onClick={() => like(line)}
                    aria-label={line.likedByMe ? "Unlike comment" : "Like comment"}
                    className={cn(
                      "flex shrink-0 items-center gap-1 text-[11px] tabular-nums transition-colors",
                      line.likedByMe ? "text-[#ff5d7a]" : "text-ink-faint hover:text-ink-muted",
                      !line.likes && !line.likedByMe && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                    )}
                  >
                    <IconHeart size={13} className={line.likedByMe ? "fill-current" : ""} />
                    {line.likes > 0 ? line.likes : null}
                  </button>
                ) : null}
              </div>
            ),
          )
        )}
      </div>

      <form onSubmit={send} className="flex gap-2 border-t border-hairline p-3">
        <input
          value={text}
          maxLength={300}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => {
            if (!signedIn) requireAccount(() => {}, { title: "Sign in to chat" });
          }}
          disabled={!live}
          placeholder={!live ? "Chat is closed" : signedIn ? "Say something" : "Sign in to chat"}
          aria-label="Chat message"
          className="h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-canvas px-3 text-[13px] text-ink placeholder:text-ink-faint focus:border-accent/50 focus:outline-none disabled:opacity-60"
        />
        <Button type="submit" size="sm" className="h-10" disabled={!signedIn || !live || !text.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Helpers                                                                   */
/* ------------------------------------------------------------------------ */

interface RawChat {
  messageId?: string;
  _id?: string;
  clientId?: string;
  user?: { _id?: string; name?: string; image?: string } | string;
  userName?: string;
  message?: string;
  text?: string;
  likes?: number;
  likedByMe?: boolean;
}

function chatFromRaw(raw: RawChat | null | undefined): ChatLine | undefined {
  const text = raw?.message ?? raw?.text;
  if (!raw || !text) return undefined;
  const user = typeof raw.user === "object" ? raw.user : undefined;
  const name = user?.name ?? (typeof raw.user === "string" ? raw.user : raw.userName) ?? "Viewer";
  const isTip = /^💛 Sent a \$/.test(text);
  return {
    id: raw.messageId ?? raw._id ?? `${Date.now()}-${Math.random()}`,
    clientId: raw.clientId,
    user: user?._id ? { _id: user._id, name, profile: user.image } : undefined,
    name,
    text: isTip ? text.replace(/^💛 /, "") : text,
    likes: raw.likes ?? 0,
    likedByMe: Boolean(raw.likedByMe),
    kind: isTip ? "tip" : "chat",
  };
}

function lotFromItem(item: AuctionItem, serverNow?: string): Lot {
  return {
    id: item._id,
    product: refObject(item.productId),
    currentBid: item.currentBid ?? item.startingBid ?? 0,
    bidIncrement: item.bidIncrement ?? 1,
    endsAt: onLocalClock(item.endsAt, serverNow ?? item.serverNow),
    leaderId: refId(item.highestBidderId ?? undefined),
    status: item.status,
  };
}

/** `new-auction-item` sends `{ auctionItem }`; `auction-item-started` sends flat fields. */
function lotFromSocket(payload: unknown): Lot | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const p = payload as {
    auctionItem?: AuctionItem;
    auctionItemId?: string;
    currentBid?: number;
    bidIncrement?: number;
    endsAt?: string;
    serverNow?: string;
    product?: Product;
  };
  if (p.auctionItem?._id) return lotFromItem(p.auctionItem, p.serverNow);
  if (!p.auctionItemId) return undefined;
  return {
    id: String(p.auctionItemId),
    product: p.product && typeof p.product === "object" ? p.product : undefined,
    currentBid: p.currentBid ?? 0,
    bidIncrement: p.bidIncrement ?? 1,
    endsAt: onLocalClock(p.endsAt, p.serverNow),
    leaderId: "",
    status: "active",
  };
}

function statusLabel(status?: string): string {
  switch (status) {
    case "completed":
      return "Sold";
    case "failed":
      return "No sale";
    case "active":
      return "Live";
    default:
      return "Queued";
  }
}

function dedupe(products: Product[]): Product[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (!product?._id || seen.has(product._id)) return false;
    seen.add(product._id);
    return true;
  });
}

function useCountdown(endsAt: string | undefined): number {
  const [left, setLeft] = useState(() => secondsUntil(endsAt));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLeft(secondsUntil(endsAt));
    if (!endsAt) return;
    const timer = setInterval(() => setLeft(secondsUntil(endsAt)), 500);
    return () => clearInterval(timer);
  }, [endsAt]);
  return left;
}

/** Moves a server time onto this computer's clock, which can be off by seconds. */
function onLocalClock(endsAt: string | undefined, serverNow: string | undefined): string | undefined {
  if (!endsAt || !serverNow) return endsAt;
  const left = new Date(endsAt).getTime() - new Date(serverNow).getTime();
  return Number.isNaN(left) ? endsAt : new Date(Date.now() + left).toISOString();
}

function secondsUntil(endsAt: string | undefined): number {
  if (!endsAt) return 0;
  const end = new Date(endsAt).getTime();
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - Date.now()) / 1000));
}

function messageOf(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const source = payload as { message?: string; error?: string };
  return source.message ?? source.error;
}

function LiveRoomSkeleton() {
  return (
    <Container className="pt-4">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="mx-auto aspect-[9/16] w-full max-w-[480px] rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    </Container>
  );
}
