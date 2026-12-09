import type { PageContextData, TabContext, TabLink } from "./types";

/**
 * Readable page-context extraction for the non-ardia group: lets the agent read
 * logged-in pages (which webfetch cannot) without any browser-specific APIs.
 * The same extractor runs in the content script and, as a fallback via
 * chrome.scripting.executeScript, in pages where the content script is stale.
 * In the ardia group this is never fetched — the agent reads pages itself via
 * the ardia CLI, and the host ignores captured content there.
 *
 * NOTE: extractPageContextInPage must stay fully self-contained (no imports or
 * closure variables) because executeScript serializes it into the page.
 */

export const PAGE_CONTEXT_MAX_CHARS = 12000;
export const PAGE_CONTEXT_MAX_LINKS = 50;

export function extractPageContextInPage(): PageContextData {
  const maxChars = 12000;
  const maxLinks = 50;
  let text = "";
  try {
    text = (document.body?.innerText || "")
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } catch {
    text = "";
  }
  if (!text) {
    try {
      text = document.title || "";
    } catch {
      text = "";
    }
  }
  if (text.length > maxChars) text = text.slice(0, maxChars);

  const links: TabLink[] = [];
  try {
    const seen = new Set<string>();
    document.querySelectorAll("a[href]").forEach((a) => {
      if (links.length >= maxLinks) return;
      const href = (a as HTMLAnchorElement).href || "";
      if (!/^https?:\/\//i.test(href) || seen.has(href)) return;
      seen.add(href);
      const label = (((a as HTMLElement).innerText || "") as string)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      links.push({ text: label || href, href });
    });
  } catch {
    // Links are best-effort context; text above is the important part.
  }
  return { title: document.title || "", url: location.href || "", text, links };
}

function normalizePageContext(raw: unknown): PageContextData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<PageContextData>;
  if (typeof r.text !== "string" || !r.text.trim()) return null;
  const links: TabLink[] = Array.isArray(r.links)
    ? r.links
        .filter(
          (l): l is TabLink =>
            !!l && typeof l.href === "string" && /^https?:\/\//i.test(l.href)
        )
        .slice(0, PAGE_CONTEXT_MAX_LINKS)
        .map((l) => ({ text: String(l.text || l.href).slice(0, 80), href: l.href }))
    : [];
  return {
    title: typeof r.title === "string" ? r.title : "",
    url: typeof r.url === "string" ? r.url : "",
    text: r.text.slice(0, PAGE_CONTEXT_MAX_CHARS),
    links,
  };
}

/**
 * Fetch readable context for a tab: declared content script first, then the
 * scripting fallback (older tabs where the content script predates an update).
 * Returns null when neither path can read the page (internal pages, etc.).
 */
export async function fetchPageContext(tabId: number): Promise<PageContextData | null> {
  try {
    const resp = await chrome.tabs.sendMessage(tabId, { type: "get_page_context" });
    const normalized = normalizePageContext(resp);
    if (normalized) return normalized;
  } catch {
    // Content script not in this tab (stale or never injected) — try scripting.
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: extractPageContextInPage,
    });
    return normalizePageContext(results?.[0]?.result);
  } catch {
    return null;
  }
}

export function withPageContext(tab: TabContext, pc: PageContextData): TabContext {
  return {
    ...tab,
    content: pc.text,
    links: pc.links,
    contentTruncated: pc.text.length >= PAGE_CONTEXT_MAX_CHARS,
  };
}
