/**
 * Opens the system share sheet where there is one, and copies the link
 * otherwise (or when the sheet is cancelled or not allowed). Says which
 * happened, so the caller can show "Link copied".
 */
export async function shareLink(title: string, url: string): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch {
      // Cancelled, or not allowed here: fall back to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}
