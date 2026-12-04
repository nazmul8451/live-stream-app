"use client";

import Link from "next/link";
import { notificationHref } from "@/lib/notificationHref";
import { Container, PageHeader } from "@/components/layout/Page";
import { RequireAuth } from "@/components/providers/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconBell, IconClose } from "@/components/ui/icons";
import { useAction } from "@/hooks/useAction";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/format";
import { notifications } from "@/lib/resources";
import type { AppNotification } from "@/lib/types";

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <Notifications />
    </RequireAuth>
  );
}

function Notifications() {
  const list = useApi((signal) => notifications.mine(signal), "notifications");
  // Hidden right away when removed; the server catches up in the background.
  const [removed, setRemoved] = useState<string[]>([]);
  const items = (list.data ?? []).filter((item) => !removed.includes(item._id));
  const unread = items.filter((item) => !item.isRead);
  const read = items.filter((item) => item.isRead);

  const clearRead = useAction(async () => {
    const ids = read.map((item) => item._id);
    setRemoved((current) => [...current, ...ids]);
    await Promise.all(ids.map((id) => notifications.archive(id)));
    list.reload();
  });

  const markAll = useAction(async () => {
    await api.patch("/notifications/read-all");
    list.reload();
  });

  return (
    <Container className="max-w-3xl pb-16">
      <PageHeader
        title="Notifications"
        description={
          unread.length > 0
            ? `${unread.length} unread.`
            : "Bids, offers, orders and follows land here."
        }
        action={
          unread.length > 0 || read.length > 0 ? (
            <div className="flex gap-2">
              {read.length > 0 ? (
                <Button variant="ghost" size="sm" loading={clearRead.pending} onClick={() => void clearRead.run()}>
                  Clear read
                </Button>
              ) : null}
              {unread.length > 0 ? (
                <Button variant="secondary" size="sm" loading={markAll.pending} onClick={() => void markAll.run()}>
                  Mark all read
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {list.error ? <Alert className="mb-6">{list.error.message}</Alert> : null}
      {markAll.error ? <Alert className="mb-6">{markAll.error}</Alert> : null}
      {clearRead.error ? <Alert className="mb-6">{clearRead.error}</Alert> : null}

      {list.loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-card" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconBell size={26} />}
          title="Nothing yet"
          description="You will hear when someone bids on your lot, offers a swap or buys something."
        />
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => (
            <li key={item._id}>
              <NotificationRow
                notification={item}
                onRead={list.reload}
                onRemove={() => {
                  setRemoved((current) => [...current, item._id]);
                  notifications.archive(item._id).catch(() => {
                    // Put it back if the server refused.
                    setRemoved((current) => current.filter((id) => id !== item._id));
                  });
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}

function NotificationRow({
  notification,
  onRead,
  onRemove,
}: {
  notification: AppNotification;
  onRead: () => void;
  onRemove: () => void;
}) {
  const read = useAction(async () => {
    await notifications.markRead(notification._id);
    onRead();
  });

  const body = (
    <Card
      className={cn(
        "flex items-start gap-3.5 transition-colors",
        !notification.isRead && "border-accent/25 bg-accent/[0.05]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          notification.isRead ? "bg-transparent" : "bg-accent",
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{notification.title}</p>
        {notification.content ? (
          <p className="pt-0.5 text-[13px] leading-relaxed text-ink-muted">
            {notification.content}
          </p>
        ) : null}
        <p className="pt-1.5 text-[11px] font-medium text-ink-faint">
          {timeAgo(notification.createdAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {!notification.isRead ? (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              void read.run();
            }}
            className="rounded-md px-2 py-1 text-xs font-semibold text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Mark read
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Remove notification"
          title="Remove"
          onClick={(event) => {
            event.preventDefault();
            onRemove();
          }}
          className="flex size-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <IconClose size={14} />
        </button>
      </div>
    </Card>
  );

  // Same destination the app opens for this kind of notification.
  const href = notificationHref(notification);
  return href ? (
    <Link
      href={href}
      className="block"
      onClick={() => {
        if (!notification.isRead) void read.run();
      }}
    >
      {body}
    </Link>
  ) : (
    body
  );
}
