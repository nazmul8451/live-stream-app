"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useAction } from "@/hooks/useAction";
import { cn } from "@/lib/cn";
import { users, type ReportReason } from "@/lib/resources";

const REASONS: { key: ReportReason; label: string }[] = [
  { key: "harassment", label: "Harassment or bullying" },
  { key: "spam", label: "Spam or scam links" },
  { key: "fraud", label: "Fraud or counterfeit goods" },
  { key: "other", label: "Other inappropriate conduct" },
];

/**
 * Report a person or a live show, like the app's report sheet: pick a reason,
 * say what happened, and the AREIS team reviews it.
 */
export function ReportDialog({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: { kind: "user"; userId: string; name: string } | { kind: "stream"; streamId: string; hostId?: string; name: string };
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={target.kind === "user" ? `Report ${target.name}` : "Report this show"}
      description="The AREIS team reviews every report."
    >
      {open ? <ReportForm target={target} onClose={onClose} /> : null}
    </Dialog>
  );
}

function ReportForm({
  target,
  onClose,
}: {
  target: { kind: "user"; userId: string; name: string } | { kind: "stream"; streamId: string; hostId?: string; name: string };
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason>("harassment");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [missing, setMissing] = useState(false);

  const send = useAction(async () => {
    if (!message.trim()) {
      setMissing(true);
      return;
    }
    await users.report(
      target.kind === "user"
        ? { contentType: "user", reason, message: message.trim(), reportedUser: target.userId }
        : {
            contentType: "stream",
            reason,
            message: message.trim(),
            reportedStream: target.streamId,
            ...(target.hostId ? { reportedUser: target.hostId } : {}),
          },
    );
    setSent(true);
  });

  if (sent) {
    return (
      <div className="space-y-4">
        <Alert tone="success">Thanks. Your report reached the AREIS team.</Alert>
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send.run();
      }}
    >
      {send.error ? <Alert>{send.error}</Alert> : null}
      <fieldset className="space-y-2">
        <legend className="pb-2 text-xs font-semibold text-ink-dim">What is wrong?</legend>
        {REASONS.map((item) => (
          <label
            key={item.key}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-card border px-4 py-3 text-sm font-medium transition-colors",
              reason === item.key ? "border-accent/50 bg-accent/[0.08] text-ink" : "border-hairline bg-surface text-ink-muted hover:text-ink",
            )}
          >
            <input
              type="radio"
              name="report-reason"
              value={item.key}
              checked={reason === item.key}
              onChange={() => setReason(item.key)}
              className="size-4 accent-[var(--color-accent,#8b9bff)]"
            />
            {item.label}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-ink-dim">What happened?</span>
        <textarea
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setMissing(false);
          }}
          rows={4}
          placeholder="A few words help the team act quickly."
          className={cn(
            "w-full rounded-card border bg-surface px-4 py-3 text-[15px] font-medium text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none",
            missing ? "border-danger/60" : "border-hairline",
          )}
        />
        {missing ? <span className="text-xs text-danger">Say what happened so the team can look into it.</span> : null}
      </label>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" loading={send.pending}>
          Send report
        </Button>
      </div>
    </form>
  );
}

/**
 * Block someone. The backend then stops chats, messages, follows, trades and
 * bids between the two of you. Undo it in Settings → Blocked users.
 */
export function BlockDialog({
  open,
  onClose,
  userId,
  name,
  onBlocked,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  name: string;
  onBlocked?: () => void;
}) {
  const block = useAction(async () => {
    await users.block(userId);
    onBlocked?.();
    onClose();
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Block ${name}?`}
      description="You will not be able to message, follow or trade with each other. You can unblock them in Settings."
    >
      <div className="space-y-4">
        {block.error ? <Alert>{block.error}</Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={block.pending} onClick={() => void block.run()}>
            Block
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
