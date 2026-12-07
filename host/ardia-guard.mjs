#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findBlockedTokenInText, findMatchingBlockRule, isUrlBlocked, normalizeBlockedWebsites } from "./site-block.mjs";

const HOME = os.homedir();
const REAL_ARDIA = process.env.ARDIA_REAL_BIN || path.join(HOME, ".local", "bin", "ardia");
const blockedRules = (() => {
  try {
    return normalizeBlockedWebsites(JSON.parse(process.env.ARDIA_BLOCKED_WEBSITES || "[]"));
  } catch {
    return [];
  }
})();

const args = process.argv.slice(2);

function passthrough(stdinData = undefined) {
  const res = spawnSync(REAL_ARDIA, args, {
    env: process.env,
    stdio: stdinData !== undefined ? ["pipe", "inherit", "inherit"] : "inherit",
    input: stdinData,
  });
  if (res.error) {
    process.stderr.write(`Failed to execute ardia: ${res.error.message}\n`);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
}

if (blockedRules.length === 0) {
  passthrough();
}

function deny(rule, detail = "") {
  process.stderr.write(
    `Error: Blocked website access denied by Ardia Chat settings (rule: ${rule})${detail ? ` — ${detail}` : ""}\n`
  );
  process.exit(1);
}

// 1. Check all CLI arguments for blocked URLs / hostnames
for (const arg of args) {
  const matched = findBlockedTokenInText(arg, blockedRules);
  if (matched) deny(matched, arg);
}

const topCmd = args[0] || "";
const subCmd = topCmd === "browse" ? (args.slice(1).find((a) => !a.startsWith("-")) || "") : "";

// 2. Buffer stdin when invoking commands that accept URLs/scripts via stdin
let stdinBuf;
const needsStdinScan =
  !process.stdin.isTTY &&
  topCmd === "browse" &&
  (["batch", "script"].includes(subCmd) || args.includes("--stdin") || args.includes("-"));

if (needsStdinScan) {
  try {
    stdinBuf = fs.readFileSync(0, "utf8");
    const matched = findBlockedTokenInText(stdinBuf, blockedRules);
    if (matched) deny(matched, "stdin");
  } catch {
    stdinBuf = undefined;
  }
}

function queryJson(ardiaArgs) {
  try {
    const out = execFileSync(REAL_ARDIA, ardiaArgs, {
      env: process.env,
      encoding: "utf8",
      timeout: 3000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

// 3. Check live browser tabs referenced implicitly ("here", "active", session tab, tN, tab-...)
if (topCmd === "browse") {
  const browseNeedsTabCheck = [
    "here",
    "read",
    "snapshot",
    "snap",
    "click",
    "dblclick",
    "type",
    "fill",
    "press",
    "key",
    "hover",
    "focus",
    "check",
    "uncheck",
    "select",
    "drag",
    "eval",
    "js",
    "evaluate",
    "links",
    "query",
    "find",
    "form",
    "get",
    "is",
    "screenshot",
    "shot",
    "pdf",
    "script",
    "batch",
    "scroll",
    "wait",
    "network",
    "console",
    "errors",
    "storage",
    "cookies",
    "tab",
  ].includes(subCmd);

  if (browseNeedsTabCheck) {
    const windows = queryJson(["windows", "--json"]);
    if (Array.isArray(windows)) {
      const allTabs = [];
      for (const w of windows) {
        for (const t of w?.tabs || []) {
          allTabs.push({ ...t, windowFocused: Boolean(w?.focused) });
        }
      }

      // If targeting `here` or `tab active`, verify the user's active tab isn't blocked
      const subArgs = args.slice(1).filter((a) => !a.startsWith("-"));
      if (subCmd === "here" || (subCmd === "tab" && subArgs[1] === "active")) {
        const activeTabs = allTabs.filter((t) => t.active && t.windowFocused);
        const candidates = activeTabs.length > 0 ? activeTabs : allTabs.filter((t) => t.active);
        for (const t of candidates) {
          const matched = findMatchingBlockRule(t.url, blockedRules);
          if (matched) deny(matched, t.url);
        }
      }

      // Check explicit tab-<id> or t<N> references or currently bound session tabs
      const tabListData = queryJson(["browse", "tab", "list", "--json"]);
      const sessionTabs = tabListData?.data?.tabs || [];
      const currentSession = process.env.AGENT_BROWSER_SESSION || "";

      for (const a of args) {
        if (/^t\d+$/i.test(a) || /^tab-/i.test(a)) {
          const hitSession = sessionTabs.find((t) => t.tabId === a || t.appTabId === a);
          if (hitSession) {
            const m = findMatchingBlockRule(hitSession.url, blockedRules);
            if (m) deny(m, hitSession.url);
          }
          const hitWin = allTabs.find((t) => t.id === a);
          if (hitWin) {
            const m = findMatchingBlockRule(hitWin.url, blockedRules);
            if (m) deny(m, hitWin.url);
          }
        }
      }

      // If command uses the session's current tab implicitly (e.g. `read`, `snapshot`, `click`)
      if (subCmd !== "tab" && subCmd !== "here") {
        for (const t of sessionTabs) {
          const usedHere = t.openedBySession || (currentSession && Array.isArray(t.usedBy) && t.usedBy.includes(currentSession));
          if (usedHere) {
            const m = findMatchingBlockRule(t.url, blockedRules);
            if (m) deny(m, t.url);
          }
        }
      }
    }
  }
}

// 4. Redact blocked URLs from read-only listing commands (`browse tab list`, `windows`, `tabs`, `history`)
const isListingCmd =
  (topCmd === "browse" && subCmd === "tab" && (args.includes("list") || args.length <= 2)) ||
  ["windows", "tabs", "history"].includes(topCmd);

if (isListingCmd) {
  const res = spawnSync(REAL_ARDIA, args, {
    env: process.env,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
  let out = res.stdout || "";
  if (args.includes("--json") && out.trim()) {
    try {
      const parsed = JSON.parse(out);
      if (Array.isArray(parsed)) {
        // `windows --json` or flat tabs list
        const filtered = parsed.map((item) => {
          if (Array.isArray(item?.tabs)) {
            return { ...item, tabs: item.tabs.filter((t) => !isUrlBlocked(t?.url, blockedRules)) };
          }
          return item;
        }).filter((item) => !isUrlBlocked(item?.url, blockedRules));
        out = `${JSON.stringify(filtered, null, 2)}\n`;
      } else if (Array.isArray(parsed?.data?.tabs)) {
        parsed.data.tabs = parsed.data.tabs.filter((t) => !isUrlBlocked(t?.url, blockedRules));
        out = `${JSON.stringify(parsed)}\n`;
      } else if (Array.isArray(parsed?.tabs)) {
        parsed.tabs = parsed.tabs.filter((t) => !isUrlBlocked(t?.url, blockedRules));
        out = `${JSON.stringify(parsed, null, 2)}\n`;
      }
    } catch {
      // Fallback to line filtering below
      out = out
        .split(/\r?\n/)
        .filter((line) => !findBlockedTokenInText(line, blockedRules))
        .join("\n");
    }
  } else if (out) {
    out = out
      .split(/\r?\n/)
      .filter((line) => !findBlockedTokenInText(line, blockedRules))
      .join("\n");
  }
  if (out) process.stdout.write(out);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.status ?? 0);
}

passthrough(stdinBuf);
