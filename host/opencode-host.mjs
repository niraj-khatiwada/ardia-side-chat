#!/usr/bin/env node
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findBlockedTokenInText, findMatchingBlockRule, normalizeBlockedWebsites } from "./site-block.mjs";

const HOME = os.homedir();
const HOST_DIR = path.dirname(fileURLToPath(import.meta.url));
const OPENCODE_BIN = process.env.OPENCODE_BIN || path.join(HOME, ".opencode", "bin", "opencode");
const DEFAULT_WORKSPACE_DIR = path.join(HOME, "ardia-side-chat");
const DEFAULT_AGENTS_MD = `# Ardia Side Chat Agent Instructions

You are running inside the **Ardia Side Chat** browser side panel.
- When reading public web pages, prefer \`webfetch\` or \`ardia browse read <url> --fast\` (which avoid opening browser tabs).
- When reading links from the user's current page (especially logged-in consoles or docs), do **NOT** click \`target="_blank"\` links on the user's tab with \`ardia browse click\` (that spawns foreground tabs and steals focus). Instead, inspect link URLs with \`ardia browse links\` or \`ardia browse snapshot\` and read them with \`ardia browse read-urls <url...>\` (same-site, uses logins, zero new tabs) or \`ardia browse read <url...>\` (auto-closing background tabs).
- Never steal focus from the user's active tab: do not pass \`--show\` to \`ardia browse tab\` and do not pass \`--activate\` to \`ardia tabs open\` unless the user explicitly asks to switch tabs.
- Background tabs opened by \`ardia browse\` are automatically closed when your response completes. If the user explicitly asks you to open a page for them to view and keep open, use \`ardia tabs open <url>\`.
- Keep responses concise, structured, and easy to read in a narrow side panel.
`;

function ensureWorkspaceDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  const agentsPath = path.join(dirPath, "AGENTS.md");
  if (!fs.existsSync(agentsPath)) {
    fs.writeFileSync(agentsPath, DEFAULT_AGENTS_MD, "utf8");
  }
  return dirPath;
}

const WORKSPACE_DIR = ensureWorkspaceDir(DEFAULT_WORKSPACE_DIR);
const UPLOAD_DIR = path.join(os.tmpdir(), "ardia-side-chat-uploads");

function findRealArdiaBin() {
  const candidates = [
    path.join(HOME, ".local", "bin", "ardia"),
    "/opt/homebrew/bin/ardia",
    "/usr/local/bin/ardia",
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return "ardia";
}

function ensureArdiaGuardBin() {
  const guardSrc = path.join(HOST_DIR, "ardia-guard.mjs");
  const binDir = path.join(HOST_DIR, "bin");
  const shimPath = path.join(binDir, "ardia");
  if (!fs.existsSync(guardSrc)) return null;
  try {
    fs.mkdirSync(binDir, { recursive: true });
    const script = `#!/bin/sh\nexec "${process.execPath}" "${guardSrc}" "$@"\n`;
    fs.writeFileSync(shimPath, script, { encoding: "utf8", mode: 0o755 });
    fs.chmodSync(shimPath, 0o755);
    return binDir;
  } catch {
    return null;
  }
}

const GUARD_BIN_DIR = ensureArdiaGuardBin();
const REAL_ARDIA_BIN = findRealArdiaBin();

// Ensure guarded ardia shim + opencode + real ardia (~/.local/bin) are on PATH when launched by Ardia
const EXTRA_PATHS = [
  ...(GUARD_BIN_DIR ? [GUARD_BIN_DIR] : []),
  path.join(HOME, ".opencode", "bin"),
  path.join(HOME, ".local", "bin"),
  "/opt/homebrew/bin",
  "/usr/local/bin",
];
const CHILD_ENV = {
  ...process.env,
  ARDIA_REAL_BIN: REAL_ARDIA_BIN,
  PATH: [...EXTRA_PATHS, process.env.PATH || "/usr/bin:/bin"].join(":"),
};

let activeChild = null;
let activeBrowseCleanup = null;

function cleanupBrowseSession(sessionName) {
  if (!sessionName) return;
  try {
    const cleaner = spawn("ardia", ["browse", "close", "--session", sessionName], {
      env: CHILD_ENV,
      cwd: WORKSPACE_DIR,
      stdio: "ignore",
    });
    const timer = setTimeout(() => {
      try { cleaner.kill("SIGTERM"); } catch {}
    }, 8000);
    cleaner.on("close", () => clearTimeout(timer));
    cleaner.on("error", () => clearTimeout(timer));
  } catch {
    // ignore if ardia is unavailable
  }
}

function sendMessage(obj) {
  const json = JSON.stringify(obj);
  const buf = Buffer.from(json, "utf8");
  // Chrome Native Messaging limit is 1MB; guard against oversized payloads
  if (buf.length > 950_000) {
    const truncated = JSON.stringify({
      type: "error",
      message: "Response chunk exceeded Native Messaging 1MB limit and was truncated.",
    });
    const tBuf = Buffer.from(truncated, "utf8");
    const header = Buffer.alloc(4);
    header.writeUInt32LE(tBuf.length, 0);
    process.stdout.write(Buffer.concat([header, tBuf]));
    return;
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(buf.length, 0);
  process.stdout.write(Buffer.concat([header, buf]));
}

function runCommandCapture(bin, args) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { env: CHILD_ENV, cwd: WORKSPACE_DIR, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
      } else {
        resolve(stdout);
      }
    });
  });
}

async function handlePing() {
  let ardiaAvailable = false;
  try {
    await runCommandCapture("which", ["ardia"]);
    ardiaAvailable = true;
  } catch {
    ardiaAvailable = false;
  }
  sendMessage({
    type: "pong",
    opencodeAvailable: fs.existsSync(OPENCODE_BIN),
    ardiaAvailable,
  });
}

async function handleListModels() {
  try {
    const raw = await runCommandCapture(OPENCODE_BIN, ["api", "model.list"]);
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
    const models = list
      .map((m) => {
        const provider = m.providerID || m.provider || "";
        const id = provider ? `${provider}/${m.id}` : m.id;
        const variants = Array.isArray(m.variants)
          ? m.variants.map((v) => (typeof v === "string" ? v : v?.id)).filter(Boolean)
          : [];
        const contextLimit = m.limit?.context || m.contextLength || m.context_length || 200000;
        return { id, name: m.name || "", provider, variants, contextLimit };
      })
      .filter((m) => m.id);
    if (models.length > 0) {
      sendMessage({ type: "models", models });
      return;
    }
  } catch {
    // Fallback to plain `opencode models`
  }

  try {
    const out = await runCommandCapture(OPENCODE_BIN, ["models"]);
    const models = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && l.includes("/"))
      .map((id) => ({ id, name: "", provider: id.split("/")[0], variants: [] }));
    sendMessage({ type: "models", models });
  } catch (err) {
    sendMessage({ type: "error", message: `Failed to list models: ${err.message}` });
  }
}

async function handleListSessions() {
  try {
    const out = await runCommandCapture(OPENCODE_BIN, ["session", "list", "--format", "json", "--max-count", "25"]);
    let sessions = [];
    try {
      const parsed = JSON.parse(out);
      if (Array.isArray(parsed)) {
        sessions = parsed.map((s) => ({
          id: s.id || s.sessionID || s.session_id,
          title: s.title || s.summary || "Untitled chat",
          updatedAt: s.updatedAt || s.time?.updated || s.updated || null,
        })).filter((s) => s.id);
      }
    } catch {
      sessions = [];
    }
    sendMessage({ type: "sessions", sessions });
  } catch (err) {
    sendMessage({ type: "sessions", sessions: [], warning: err.message });
  }
}

function writeAttachments(files) {
  if (!Array.isArray(files) || files.length === 0) return [];
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const paths = [];
  for (const f of files) {
    if (!f?.name || !f?.dataBase64) continue;
    const safeName = `${Date.now()}-${path.basename(f.name).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const fullPath = path.join(UPLOAD_DIR, safeName);
    fs.writeFileSync(fullPath, Buffer.from(f.dataBase64, "base64"));
    paths.push(fullPath);
  }
  return paths;
}

function handleAbort() {
  if (activeChild) {
    try {
      activeChild.kill("SIGTERM");
    } catch {}
    activeChild = null;
  }
  if (activeBrowseCleanup) {
    const fn = activeBrowseCleanup;
    activeBrowseCleanup = null;
    fn();
  }
  sendMessage({ type: "aborted" });
}

function handleSendMessage(msg) {
  if (activeChild) {
    try {
      activeChild.kill("SIGTERM");
    } catch {}
    activeChild = null;
  }
  if (activeBrowseCleanup) {
    const fn = activeBrowseCleanup;
    activeBrowseCleanup = null;
    fn();
  }

  const { sessionId, fork, model, prompt, files, tabContext, selectedQuote, extraTabs, autoApprove, autoCloseBrowseTabs, blockedWebsites: rawBlocked, archived, agent, cwd } = msg;
  if (!prompt || !String(prompt).trim()) {
    sendMessage({ type: "error", message: "Empty prompt." });
    return;
  }

  const blockedWebsites = normalizeBlockedWebsites(rawBlocked);
  const blockedContextRule =
    (tabContext?.url ? findMatchingBlockRule(tabContext.url, blockedWebsites) : null) ||
    (Array.isArray(extraTabs) ? extraTabs.map((t) => findMatchingBlockRule(t?.url, blockedWebsites)).find(Boolean) : null) ||
    findBlockedTokenInText(prompt, blockedWebsites) ||
    findBlockedTokenInText(selectedQuote, blockedWebsites);
  if (blockedContextRule) {
    sendMessage({
      type: "error",
      message: `Blocked website (${blockedContextRule}): AI chat and CLI access are disabled for this site.`,
    });
    return;
  }

  let contextLines = [];
  if (blockedWebsites.length > 0) {
    contextLines.push(
      `[Blocked Websites Policy: NEVER read, fetch, search, open, or inspect any URL, domain, or open tab matching: ${blockedWebsites.join(", ")}.]`
    );
  }
  if (tabContext && (tabContext.title || tabContext.url)) {
    contextLines.push(`[Active Ardia Tab: "${tabContext.title || ""}" (${tabContext.url || ""})]`);
  }
  if (selectedQuote && String(selectedQuote).trim()) {
    contextLines.push(`[Selected Text from Page:\n"""\n${String(selectedQuote).trim()}\n"""]`);
  }
  if (Array.isArray(extraTabs) && extraTabs.length > 0) {
    for (const t of extraTabs) {
      if (t?.url) contextLines.push(`[Referenced Tab: "${t.title || ""}" (${t.url})]`);
    }
  }
  let finalPrompt = String(prompt).trim();
  if (contextLines.length > 0) {
    finalPrompt = `${contextLines.join("\n")}\n\n${finalPrompt}`;
  }

  const filePaths = writeAttachments(files);
  const args = ["run", "--format", "json"];
  if (!archived) args.push("--thinking");
  if (archived) args.push("--archived");
  if (autoApprove) args.push("--auto");
  if (agent && String(agent).trim()) args.push("--agent", String(agent).trim());
  if (sessionId) args.push("--session", String(sessionId));
  if (fork && sessionId) args.push("--fork");
  if (model) args.push("--model", String(model));
  for (const fp of filePaths) {
    args.push("--file", fp);
  }
  args.push(finalPrompt);

  let runCwd = WORKSPACE_DIR;
  if (cwd && String(cwd).trim()) {
    const expanded = String(cwd).trim().replace(/^~(?=\/|$)/, HOME);
    try {
      fs.mkdirSync(expanded, { recursive: true });
      runCwd = expanded;
    } catch {
      runCwd = WORKSPACE_DIR;
    }
  }

  const browseSession = `ardia-chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const shouldAutoClose = autoCloseBrowseTabs !== false;
  let usedArdiaBrowse = false;
  let browseCleaned = false;
  const triggerBrowseCleanup = () => {
    if (browseCleaned) return;
    browseCleaned = true;
    if (shouldAutoClose && usedArdiaBrowse) {
      cleanupBrowseSession(browseSession);
    }
  };

  const child = spawn(OPENCODE_BIN, args, {
    env: {
      ...CHILD_ENV,
      AGENT_BROWSER_SESSION: browseSession,
      ARDIA_BLOCKED_WEBSITES: JSON.stringify(blockedWebsites),
    },
    cwd: runCwd,
    stdio: ["ignore", "pipe", "pipe"],
  });
  activeChild = child;
  activeBrowseCleanup = triggerBrowseCleanup;

  let detectedSessionId = sessionId || null;
  let lineBuffer = "";
  let stderrBuffer = "";
  let emittedAnyText = false;

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    lineBuffer += chunk;
    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        // Non-JSON stdout fallback
        emittedAnyText = true;
        sendMessage({ type: "delta", text: line + "\n" });
        continue;
      }

      const sid = ev.sessionID || ev.sessionId || ev.session_id || ev.part?.sessionID;
      if (sid && sid !== detectedSessionId) {
        detectedSessionId = sid;
        sendMessage({ type: "session", sessionId: detectedSessionId });
      }

      // Normalize OpenCode JSON event shapes
      if (ev.type === "text" || ev.type === "text_delta" || ev.part?.type === "text") {
        const text = ev.part?.text ?? ev.delta ?? ev.text ?? "";
        if (text) {
          emittedAnyText = true;
          sendMessage({ type: "delta", text });
        }
      } else if (ev.type === "reasoning" || ev.type === "thinking" || ev.part?.type === "reasoning") {
        const text = ev.part?.text ?? ev.delta ?? ev.text ?? "";
        if (text && text.trim()) {
          sendMessage({ type: "thinking", text: text.trim().slice(0, 240) });
        }
      } else if (ev.type === "tool_use" || ev.type === "tool" || ev.part?.type === "tool") {
        const toolName = ev.part?.tool || ev.tool || ev.name || "tool";
        const status = ev.part?.state?.status || ev.status || "running";
        const state = ev.part?.state || {};
        const inp = state.input || ev.input || {};

        const stateTitle =
          typeof state.title === "string" &&
          state.title.trim() &&
          state.title.trim().toLowerCase() !== String(toolName).toLowerCase()
            ? state.title.trim()
            : "";

        const rawUrl = inp.url || inp.uri || inp.link || "";
        const primaryUrl =
          typeof rawUrl === "string" && /^https?:\/\//i.test(rawUrl.trim())
            ? rawUrl.trim()
            : "";

        const rawDetail =
          inp.command ||
          inp.cmd ||
          primaryUrl ||
          inp.query ||
          inp.search ||
          inp.q ||
          inp.filePath ||
          inp.file_path ||
          inp.path ||
          inp.file ||
          inp.pattern ||
          inp.glob ||
          stateTitle ||
          inp.description ||
          inp.name ||
          "";

        const cmdText = String(inp.command || inp.cmd || "");
        if (blockedWebsites.length > 0) {
          const toolBlockedRule =
            findMatchingBlockRule(primaryUrl, blockedWebsites) ||
            findBlockedTokenInText(cmdText, blockedWebsites) ||
            findBlockedTokenInText(String(inp.query || inp.search || inp.q || ""), blockedWebsites);
          if (toolBlockedRule) {
            try { child.kill("SIGTERM"); } catch {}
            if (activeChild === child) activeChild = null;
            sendMessage({
              type: "error",
              message: `Stopped: Tool attempted to access blocked website (${toolBlockedRule}).`,
            });
            return;
          }
        }
        const lowerToolName = String(toolName).toLowerCase();
        if (
          /\bardia\b/.test(cmdText) ||
          lowerToolName === "shell" ||
          lowerToolName === "bash" ||
          lowerToolName.includes("browse")
        ) {
          usedArdiaBrowse = true;
        }

        // Collect source URLs for web fetch / web search tools
        const urlSet = new Set();
        if (primaryUrl) urlSet.add(primaryUrl);
        const lowerTool = String(toolName).toLowerCase();
        if (lowerTool.includes("web") || lowerTool.includes("fetch") || lowerTool.includes("search")) {
          const outText = typeof state.output === "string" ? state.output : "";
          const found = outText.match(/https?:\/\/[^\s<>"{}|\\^`[\]()]+/g) || [];
          for (const u of found) {
            const cleaned = u.replace(/[.,;:!?'"`)\]]+$/, "");
            if (cleaned.startsWith("http")) urlSet.add(cleaned);
            if (urlSet.size >= 8) break;
          }
        }
        const urls = Array.from(urlSet);

        sendMessage({
          type: "tool",
          name: toolName,
          status,
          detail: typeof rawDetail === "string" ? rawDetail.trim().slice(0, 220) : "",
          url: primaryUrl || undefined,
          urls: urls.length > 0 ? urls : undefined,
        });
      } else if (ev.type === "step_finish" || ev.type === "usage" || ev.part?.type === "step-finish" || ev.part?.tokens || ev.tokens) {
        const t = ev.part?.tokens || ev.tokens || ev.usage || null;
        if (t) {
          const total =
            (t.input || t.inputTokens || 0) +
            (t.output || t.outputTokens || 0) +
            (t.reasoning || 0) +
            (t.cache?.read || 0);
          if (total > 0) {
            sendMessage({ type: "usage", totalTokens: total, raw: t });
          }
        }
      } else if (ev.type === "error") {
        const errMsg = ev.error?.message || ev.message || JSON.stringify(ev.error || ev);
        sendMessage({ type: "error", message: errMsg });
      }
    }
  });

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderrBuffer += chunk;
  });

  child.on("error", (err) => {
    if (activeChild === child) activeChild = null;
    if (activeBrowseCleanup === triggerBrowseCleanup) activeBrowseCleanup = null;
    triggerBrowseCleanup();
    sendMessage({ type: "error", message: `Failed to spawn opencode: ${err.message}` });
  });

  child.on("close", (code) => {
    if (activeChild === child) activeChild = null;
    if (activeBrowseCleanup === triggerBrowseCleanup) activeBrowseCleanup = null;
    triggerBrowseCleanup();
    if (code !== 0 && !emittedAnyText && stderrBuffer.trim()) {
      sendMessage({ type: "error", message: stderrBuffer.trim() });
    }
    sendMessage({ type: "done", sessionId: detectedSessionId, exitCode: code ?? 0 });
  });
}

// Chrome Native Messaging stdin frame reader
let inputBuffer = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  inputBuffer = Buffer.concat([inputBuffer, chunk]);
  while (inputBuffer.length >= 4) {
    const msgLen = inputBuffer.readUInt32LE(0);
    if (inputBuffer.length < 4 + msgLen) break;
    const msgBytes = inputBuffer.subarray(4, 4 + msgLen);
    inputBuffer = inputBuffer.subarray(4 + msgLen);

    let msg;
    try {
      msg = JSON.parse(msgBytes.toString("utf8"));
    } catch (err) {
      sendMessage({ type: "error", message: `Invalid JSON: ${err.message}` });
      continue;
    }

    switch (msg.type) {
      case "ping":
        handlePing();
        break;
      case "list_models":
        handleListModels();
        break;
      case "list_sessions":
        handleListSessions();
        break;
      case "send_message":
        handleSendMessage(msg);
        break;
      case "abort":
        handleAbort();
        break;
      default:
        sendMessage({ type: "error", message: `Unknown action: ${msg.type}` });
    }
  }
});

process.stdin.on("end", () => {
  handleAbort();
  process.exit(0);
});
