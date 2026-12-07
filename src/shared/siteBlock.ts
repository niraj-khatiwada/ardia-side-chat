export function normalizeBlockRule(raw: string): string {
  let s = String(raw || "").trim().toLowerCase();
  if (!s || s.startsWith("#")) return "";
  s = s.replace(/^['"`]+|['"`]+$/g, "");
  s = s.replace(/^[a-z*]+:\/\//i, "");
  // Strip port if only host[:port] without path
  if (!s.includes("/")) {
    s = s.replace(/:\d+$/, "");
  } else {
    // Strip trivial trailing "/" or "/*" on bare domain-like inputs? Keep "/*" if user wrote path glob
    s = s.replace(/\/+$/, "");
  }
  return s.trim();
}

export function normalizeBlockedWebsites(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\n,]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = normalizeBlockRule(String(item || ""));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function globToRegexBody(pattern: string): string {
  return pattern
    .split("*")
    .map((part) => part.split("?").map(escapeRegex).join("."))
    .join(".*");
}

function parseTarget(target: string): { host: string; hostAndPath: string; fullUrl: string } | null {
  const raw = String(target || "").trim();
  if (!raw) return null;

  // Ignore extension/browser internal pages
  const low = raw.toLowerCase();
  if (
    low.startsWith("chrome://") ||
    low.startsWith("ardia://") ||
    low.startsWith("chrome-extension://") ||
    low.startsWith("about:") ||
    low.startsWith("data:") ||
    low.startsWith("blob:")
  ) {
    return null;
  }

  let candidate = raw;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const u = new URL(candidate);
    const host = u.hostname.toLowerCase();
    if (!host) return null;
    const hostAndPath = `${host}${u.pathname}${u.search}`.toLowerCase();
    return { host, hostAndPath, fullUrl: u.href.toLowerCase() };
  } catch {
    return null;
  }
}

export function doesUrlMatchRule(targetUrl: string, rawRule: string): boolean {
  const rule = normalizeBlockRule(rawRule);
  if (!rule) return false;

  const parsed = parseTarget(targetUrl);
  if (!parsed) return false;
  const { host, hostAndPath } = parsed;

  if (rule.includes("/")) {
    const slashIdx = rule.indexOf("/");
    const hostPat = rule.slice(0, slashIdx);
    const pathPat = rule.slice(slashIdx);
    const hostReStr = hostPat.startsWith("*.")
      ? `(?:[^.]+\\.)*${globToRegexBody(hostPat.slice(2))}`
      : hostPat.includes("*") || hostPat.includes("?")
        ? globToRegexBody(hostPat)
        : `(?:www\\.)?${escapeRegex(hostPat.replace(/^www\./, ""))}`;
    const pathReStr = globToRegexBody(pathPat);
    const fullRe = new RegExp(`^${hostReStr}${pathReStr}$`, "i");
    return fullRe.test(hostAndPath);
  }

  if (rule.startsWith("*.")) {
    const base = rule.slice(2);
    if (!base) return false;
    const re = new RegExp(`^(?:[^.]+\\.)*${globToRegexBody(base)}$`, "i");
    return re.test(host);
  }

  if (rule.includes("*") || rule.includes("?")) {
    const re = new RegExp(`^${globToRegexBody(rule)}$`, "i");
    return re.test(host);
  }

  const bareRule = rule.replace(/^www\./, "");
  return host === rule || host === bareRule || host === `www.${bareRule}`;
}

export function findMatchingBlockRule(
  targetUrl: string | null | undefined,
  rules?: string[] | null
): string | null {
  if (!targetUrl || !Array.isArray(rules) || rules.length === 0) return null;
  for (const r of rules) {
    if (doesUrlMatchRule(targetUrl, r)) return normalizeBlockRule(r) || r;
  }
  return null;
}

export function isUrlBlocked(targetUrl: string | null | undefined, rules?: string[] | null): boolean {
  return findMatchingBlockRule(targetUrl, rules) !== null;
}

export function findBlockedTokenInText(text: string | null | undefined, rules?: string[] | null): string | null {
  if (!text || !Array.isArray(rules) || rules.length === 0) return null;
  // 1) Explicit http(s) URLs
  const urls = String(text).match(/https?:\/\/[^\s"'`<>()[\]{}]+/gi) || [];
  for (const u of urls) {
    const m = findMatchingBlockRule(u, rules);
    if (m) return m;
  }
  // 2) Bare domain/host tokens (e.g. drive.google.com, google.com/drive)
  const hostTokens = String(text).match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s"'`<>()[\]{}]*)?/gi) || [];
  for (const tok of hostTokens) {
    const m = findMatchingBlockRule(tok, rules);
    if (m) return m;
  }
  return null;
}
