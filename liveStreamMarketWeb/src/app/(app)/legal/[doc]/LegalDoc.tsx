"use client";

import Link from "next/link";
import { Container } from "@/components/layout/Page";
import { Alert } from "@/components/ui/Alert";
import { Card, EmptyState, Skeleton } from "@/components/ui/Card";
import { IconShield } from "@/components/ui/icons";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { legalPaths, type LegalDocType } from "@/lib/endpoints";
import { legal } from "@/lib/resources";

const DOCS: Record<string, { type: LegalDocType; title: string }> = {
  terms: { type: "terms-and-condition", title: "Terms and conditions" },
  privacy: { type: "privacy-policy", title: "Privacy policy" },
  "marketplace-rules": { type: "marketplace-rules", title: "Marketplace rules" },
  "seller-policy": { type: "seller-policy", title: "Seller policy" },
};

const API_LEGAL_PATHS: Record<string, string> = {
  "/terms-and-conditions": legalPaths["terms-and-condition"],
  "/terms": legalPaths["terms-and-condition"],
  "/privacy-policy": legalPaths["privacy-policy"],
  "/marketplace-rules": legalPaths["marketplace-rules"],
  "/seller-policy": legalPaths["seller-policy"],
};

/** `https://api.areisco.com/privacy-policy` → `/legal/privacy`; anything else → undefined. */
function toLocalLegal(href: string): string | undefined {
  try {
    const url = new URL(href, window.location.origin);
    if (url.origin === window.location.origin && url.pathname.startsWith("/legal/")) return undefined;
    return API_LEGAL_PATHS[url.pathname.replace(/\/$/, "")];
  } catch {
    return undefined;
  }
}

/**
 * Strips anything that could run code from the admin-written HTML before it
 * is shown: scripts, embeds, inline event handlers and `javascript:` links.
 * The documents are plain headings, lists and links, so nothing real is lost.
 */
function sanitize(html: string): string {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, iframe, object, embed, link, meta, form").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on") || name === "style") el.removeAttribute(attr.name);
      if ((name === "href" || name === "src") && value.startsWith("javascript:")) el.removeAttribute(attr.name);
    }
    if (el.tagName === "A") {
      // Documents link to each other by their API-hosted pages (which the app
      // opens); on the web, keep those links on our own /legal pages.
      const local = toLocalLegal(el.getAttribute("href") ?? "");
      if (local) el.setAttribute("href", local);
      el.setAttribute("rel", "noreferrer noopener");
      if ((el.getAttribute("href") ?? "").startsWith("http")) el.setAttribute("target", "_blank");
    }
  });
  return doc.body.innerHTML;
}

/**
 * Typography for the admin-written HTML. Kept here as Tailwind descendant
 * classes (not global CSS) so the document styles live with the page that
 * shows them. Covers the classes the documents use: doc-header, last-updated,
 * lead, legal-section, summary-box, notice and contact-box.
 */
const PROSE = cn(
  "text-[15px] leading-[1.75] text-ink-muted",
  "[&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:tracking-tight [&_h1]:text-ink",
  "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:border-t [&_h2]:border-hairline [&_h2]:pt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink",
  "[&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-ink",
  "[&_p]:mt-3 [&_strong]:font-semibold [&_strong]:text-ink",
  "[&_a]:text-accent [&_a]:underline [&_a]:underline-offset-[3px]",
  "[&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1.5 [&_li::marker]:text-accent",
  "[&_.doc-header]:pb-6 [&_.last-updated]:mt-2 [&_.last-updated]:text-[13px] [&_.last-updated]:text-ink-dim",
  "[&_.lead]:text-base [&_.lead]:text-ink",
  "[&_.summary-box]:mt-6 [&_.summary-box]:rounded-[14px] [&_.summary-box]:border [&_.summary-box]:border-hairline [&_.summary-box]:bg-white/[0.025] [&_.summary-box]:px-5 [&_.summary-box]:py-4",
  "[&_.contact-box]:mt-6 [&_.contact-box]:rounded-[14px] [&_.contact-box]:border [&_.contact-box]:border-hairline [&_.contact-box]:bg-white/[0.025] [&_.contact-box]:px-5 [&_.contact-box]:py-4",
  "[&_.notice]:mt-6 [&_.notice]:rounded-[14px] [&_.notice]:border [&_.notice]:border-accent/35 [&_.notice]:bg-accent/[0.06] [&_.notice]:px-5 [&_.notice]:py-4",
  "[&_.summary-box>*:first-child]:mt-0 [&_.contact-box>*:first-child]:mt-0 [&_.notice>*:first-child]:mt-0",
);

export function LegalDoc({ slug }: { slug: string }) {
  const meta = DOCS[slug];
  const data = useApi((signal) => legal.get(meta!.type, signal), `legal-${slug}`, { enabled: Boolean(meta) });
  // Content arrives after mount (client fetch), so this never runs on the server.
  const html = data.data?.content ? sanitize(data.data.content) : "";

  if (!meta) {
    return (
      <Container className="py-16">
        <EmptyState icon={<IconShield size={26} />} title="Page not found" description="That document does not exist." />
      </Container>
    );
  }

  return (
    <Container className="pb-20 pt-8">
      <div className="grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="Legal documents" className="lg:sticky lg:top-24 lg:h-fit">
          <p className="mb-3 text-xs font-semibold text-ink-dim">Legal</p>
          <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1">
            {Object.entries(DOCS).map(([key, doc]) => (
              <li key={key} className="shrink-0">
                <Link
                  href={legalPaths[doc.type]}
                  aria-current={key === slug ? "page" : undefined}
                  className={cn(
                    "block rounded-lg px-3 py-2 text-sm transition-colors",
                    key === slug ? "bg-white/[0.06] font-medium text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {doc.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <Card className="px-5 py-7 sm:px-10 sm:py-10">
          {data.loading ? (
            <div className="space-y-3">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-6 h-40 w-full" />
            </div>
          ) : data.error ? (
            <Alert>{data.error.message}</Alert>
          ) : html ? (
            <article className={PROSE} dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <div className="space-y-3">
              <h1 className="text-2xl font-semibold text-ink">{meta.title}</h1>
              <p className="text-sm leading-relaxed text-ink-muted">
                The {meta.title.toLowerCase()} have not been published yet. Please check back soon.
              </p>
            </div>
          )}
        </Card>
      </div>
    </Container>
  );
}
