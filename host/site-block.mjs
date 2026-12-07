export function normalizeBlockRule(raw) {
  let s = String(raw || "").trim().toLowerCase();
  if (!s || s.startsWith("#")) return "";
  s = s.replace(/^['"`]+|['"`]+$/g, "");
  s = s.replace(/^[a-z*]+:\/\//i, "");
  if (!s.includes("/")) {
    s = s.replace(/:\d+$/, "");
  } else {
    s = s.replace(/\/+$/, "");
  }
  return s.trim();
}

export function normalizeBlockedWebsites(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\n,]+/)
      : [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = normalizeBlockRule(String(item || ""));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function globToRegexBody(pattern) {
  return pattern
    .split("*")
    .map((part) => part.split("?").map(escapeRegex).join("."))
    .join(".*");
}

function parseTarget(target) {
  const raw = String(target || "").trim();
  if (!raw) return null;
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
    return { host, hostAndPath };
  } catch {
    return null;
  }
}

export function doesUrlMatchRule(targetUrl, rawRule) {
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
    return new RegExp(`^${hostReStr}${pathReStr}$`, "i").test(hostAndPath);
  }

  if (rule.startsWith("*.")) {
    const base = rule.slice(2);
    if (!base) return false;
    return new RegExp(`^(?:[^.]+\\.)*${globToRegexBody(base)}$`, "i").test(host);
  }

  if (rule.includes("*") || rule.includes("?")) {
    return new RegExp(`^${globToRegexBody(rule)}$`, "i").test(host);
  }

  const bareRule = rule.replace(/^www\./, "");
  return host === rule || host === bareRule || host === `www.${bareRule}`;
}

export function findMatchingBlockRule(targetUrl, rules) {
  if (!targetUrl || !Array.isArray(rules) || rules.length === 0) return null;
  for (const r of rules) {
    if (doesUrlMatchRule(targetUrl, r)) return normalizeBlockRule(r) || r;
  }
  return null;
}

export function isUrlBlocked(targetUrl, rules) {
  return findMatchingBlockRule(targetUrl, rules) !== null;
}

export function findBlockedTokenInText(text, rules) {
  if (!text || !Array.isArray(rules) || rules.length === 0) return null;
  const urls = String(text).match(/https?:\/\/[^\s"'`<>()[\]{}]+/gi) || [];
  for (const u of urls) {
    const m = findMatchingBlockRule(u, rules);
    if (m) return m;
  }
  const hostTokens = String(text).match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s"'`<>()[\]{}]*)?/gi) || [];
  for (const tok of hostTokens) {
    const m = findMatchingBlockRule(tok, rules);
    if (m) return m;
  }
  return null;
}
