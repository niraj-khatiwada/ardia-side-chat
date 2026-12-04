const HOST_NAME = "com.ardia.opencode_host";

const els = {
  sessionBtn: document.getElementById("sessionBtn"),
  sessionTitle: document.getElementById("sessionTitle"),
  sessionMenu: document.getElementById("sessionMenu"),
  sessionList: document.getElementById("sessionList"),
  contextUsage: document.getElementById("contextUsage"),
  contextRingFill: document.getElementById("contextRingFill"),
  contextMenu: document.getElementById("contextMenu"),
  contextPopTokens: document.getElementById("contextPopTokens"),
  contextPopPct: document.getElementById("contextPopPct"),
  newChatBtn: document.getElementById("newChatBtn"),
  expandBtn: document.getElementById("expandBtn"),
  settingsBtn: document.getElementById("settingsBtn"),
  settingsModal: document.getElementById("settingsModal"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  statusOpencode: document.getElementById("statusOpencode"),
  statusArdia: document.getElementById("statusArdia"),
  settingTheme: document.getElementById("settingTheme"),
  settingDefaultModel: document.getElementById("settingDefaultModel"),
  settingAgent: document.getElementById("settingAgent"),
  settingCwd: document.getElementById("settingCwd"),
  settingAutoApprove: document.getElementById("settingAutoApprove"),
  settingIncludeTab: document.getElementById("settingIncludeTab"),
  settingNotifyDone: document.getElementById("settingNotifyDone"),
  chatCanvas: document.getElementById("chatCanvas"),
  emptyState: document.getElementById("emptyState"),
  connectionBanner: document.getElementById("connectionBanner"),
  messages: document.getElementById("messages"),
  tabPill: document.getElementById("tabPill"),
  tabFavicon: document.getElementById("tabFavicon"),
  tabTitle: document.getElementById("tabTitle"),
  tabDomain: document.getElementById("tabDomain"),
  dismissTabBtn: document.getElementById("dismissTabBtn"),
  reattachTabBtn: document.getElementById("reattachTabBtn"),
  quoteChip: document.getElementById("quoteChip"),
  quoteText: document.getElementById("quoteText"),
  dismissQuoteBtn: document.getElementById("dismissQuoteBtn"),
  mentionMenu: document.getElementById("mentionMenu"),
  mentionList: document.getElementById("mentionList"),
  mentionedTabs: document.getElementById("mentionedTabs"),
  attachmentChips: document.getElementById("attachmentChips"),
  promptInput: document.getElementById("promptInput"),
  fileInput: document.getElementById("fileInput"),
  attachBtn: document.getElementById("attachBtn"),
  modelBtn: document.getElementById("modelBtn"),
  modelLabel: document.getElementById("modelLabel"),
  effortPickerWrap: document.getElementById("effortPickerWrap"),
  effortBtn: document.getElementById("effortBtn"),
  effortLabel: document.getElementById("effortLabel"),
  effortMenu: document.getElementById("effortMenu"),
  effortList: document.getElementById("effortList"),
  modelMenu: document.getElementById("modelMenu"),
  modelSearch: document.getElementById("modelSearch"),
  modelList: document.getElementById("modelList"),
  sendBtn: document.getElementById("sendBtn"),
  sendIcon: document.getElementById("sendIcon"),
  stopIcon: document.getElementById("stopIcon"),
};

const state = {
  port: null,
  connected: false,
  sessionId: null,
  localChatKey: null,
  sessionTitle: "New chat",
  chatMessages: [],
  totalTokens: 0,
  models: [],
  modelQuery: "",
  selectedModel: null,
  selectedEffort: "",
  settings: {
    theme: "system",
    defaultModel: "",
    agent: "",
    cwd: "~/ardia-side-chat",
    autoApprove: true,
    includeTabByDefault: true,
    notifyWhenDone: true,
  },
  sessions: [],
  activeTab: null,
  includeTabContext: true,
  selectedQuote: null,
  mentionedTabs: [],
  openTabsCache: [],
  attachments: [],
  isStreaming: false,
  currentAssistantEl: null,
  currentAssistantText: "",
  currentWork: null,
};

function formatModelName(fullId) {
  if (!fullId) return "Default";
  const parts = fullId.split("/");
  const last = parts[parts.length - 1];
  return last
    .replace(/^claude-/, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const COPY_SVG = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
const CHECK_SVG = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function renderMarkdown(md) {
  const escaped = escapeHtml(md);
  const codeBlocks = [];
  const withPlaceholders = escaped.replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<div class="code-block-wrap"><button type="button" class="code-copy-btn" title="Copy code">${COPY_SVG}</button><pre><code>${code}</code></pre></div>`);
    return `\u0000CODEBLOCK${idx}\u0000`;
  });

  const formatInline = (s) =>
    s
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

  const lines = withPlaceholders.split("\n");
  const out = [];
  let inUl = false;
  let inOl = false;
  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }
    if (trimmed.startsWith("\u0000CODEBLOCK")) {
      closeLists();
      out.push(trimmed);
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeLists();
      out.push("<hr>");
      continue;
    }
    const hMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (hMatch) {
      closeLists();
      const lvl = hMatch[1].length;
      out.push(`<h${lvl}>${formatInline(hMatch[2])}</h${lvl}>`);
      continue;
    }
    if (trimmed.startsWith("&gt; ")) {
      closeLists();
      out.push(`<blockquote>${formatInline(trimmed.slice(5))}</blockquote>`);
      continue;
    }
    const ulMatch = /^[-*]\s+(.*)$/.exec(trimmed);
    if (ulMatch) {
      if (inOl) { out.push("</ol>"); inOl = false; }
      if (!inUl) { out.push("<ul>"); inUl = true; }
      out.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = /^\d+\.\s+(.*)$/.exec(trimmed);
    if (olMatch) {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (!inOl) { out.push("<ol>"); inOl = true; }
      out.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }
    closeLists();
    out.push(`<p>${formatInline(trimmed)}</p>`);
  }
  closeLists();

  let html = out.join("");
  codeBlocks.forEach((block, i) => {
    html = html.replace(`\u0000CODEBLOCK${i}\u0000`, block);
  });
  return html;
}

function scrollToBottom() {
  els.chatCanvas.scrollTop = els.chatCanvas.scrollHeight;
}

function showConnectionError(text) {
  els.connectionBanner.textContent = text;
  els.connectionBanner.classList.remove("hidden");
}

function hideConnectionError() {
  els.connectionBanner.classList.add("hidden");
}

function connectHost() {
  try {
    const port = chrome.runtime.connectNative(HOST_NAME);
    state.port = port;
    state.connected = true;
    hideConnectionError();

    port.onMessage.addListener(handleHostMessage);
    port.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError?.message || "Native host disconnected.";
      state.connected = false;
      state.port = null;
      setStreaming(false);
      showConnectionError(`OpenCode host offline: ${err}\nRun host/install.sh and reload.`);
    });

    port.postMessage({ type: "ping" });
    port.postMessage({ type: "list_models" });
    port.postMessage({ type: "list_sessions" });
  } catch (err) {
    showConnectionError(`Failed to connect to Native Messaging host: ${err.message}`);
  }
}

function handleHostMessage(msg) {
  switch (msg.type) {
    case "pong":
      els.statusOpencode.textContent = msg.opencodeAvailable ? "OpenCode ready" : "OpenCode missing";
      els.statusOpencode.className = `status-pill ${msg.opencodeAvailable ? "ok" : "warn"}`;
      els.statusArdia.textContent = msg.ardiaAvailable ? "Ardia CLI ready" : "Ardia CLI missing";
      els.statusArdia.className = `status-pill ${msg.ardiaAvailable ? "ok" : "warn"}`;
      if (!msg.opencodeAvailable) {
        showConnectionError("OpenCode CLI was not found at ~/.opencode/bin/opencode.");
      }
      break;

    case "models":
      state.models = (msg.models || []).map((m) =>
        typeof m === "string" ? { id: m, name: "", provider: m.split("/")[0], variants: [] } : m
      );
      if (!state.selectedModel && state.models.length > 0) {
        const preferred =
          (state.settings.defaultModel && state.models.find((m) => m.id === state.settings.defaultModel)?.id) ||
          state.models.find((m) => m.id.includes("haiku-5-5"))?.id ||
          state.models.find((m) => m.id.includes("sonnet"))?.id ||
          state.models[0].id;
        selectModel(preferred);
      } else {
        renderEffortOptions();
      }
      renderModelMenu();
      renderSettingsModelOptions();
      break;

    case "sessions":
      state.sessions = msg.sessions || [];
      renderSessionMenu();
      break;

    case "session":
      if (msg.sessionId) {
        const oldKey = state.localChatKey;
        state.sessionId = msg.sessionId;
        state.localChatKey = msg.sessionId;
        persistCurrentChat(oldKey);
      }
      break;

    case "delta":
      if (!state.currentAssistantEl) {
        state.currentAssistantEl = appendMessage("assistant", "");
        state.currentAssistantText = "";
      }
      state.currentAssistantText += msg.text || "";
      state.currentAssistantEl.innerHTML = renderMarkdown(state.currentAssistantText);
      scrollToBottom();
      break;

    case "thinking":
      recordWorkStep("thinking", "", msg.text);
      scrollToBottom();
      break;

    case "tool":
      recordWorkStep(msg.name, msg.status, msg.detail || "");
      scrollToBottom();
      break;

    case "usage":
      if (msg.totalTokens) {
        state.totalTokens = msg.totalTokens;
        renderContextUsage();
        persistCurrentChat();
      }
      break;

    case "done": {
      if (msg.sessionId) {
        const oldKey = state.localChatKey;
        state.sessionId = msg.sessionId;
        state.localChatKey = msg.sessionId;
        if (oldKey && oldKey !== msg.sessionId) persistCurrentChat(oldKey);
      }
      const workMeta = finishWorkGroup();
      const finalReply = state.currentAssistantText;
      if (finalReply) {
        state.chatMessages.push({
          role: "assistant",
          text: finalReply,
          workMeta,
        });
        persistCurrentChat();
      }
      if (
        state.settings.notifyWhenDone !== false &&
        (!document.hasFocus() || document.visibilityState !== "visible")
      ) {
        notifyTaskComplete(finalReply);
      }
      state.currentAssistantEl = null;
      state.currentAssistantText = "";
      setStreaming(false);
      if (state.port) state.port.postMessage({ type: "list_sessions" });
      break;
    }

    case "aborted": {
      const workMeta = finishWorkGroup(true);
      if (state.currentAssistantText) {
        state.chatMessages.push({
          role: "assistant",
          text: state.currentAssistantText,
          workMeta,
        });
        persistCurrentChat();
      }
      state.currentAssistantEl = null;
      state.currentAssistantText = "";
      setStreaming(false);
      break;
    }

    case "error":
      finishWorkGroup(true);
      appendMessage("assistant", `Error: ${msg.message || "Unknown error"}`);
      state.chatMessages.push({ role: "assistant", text: `Error: ${msg.message || "Unknown error"}` });
      persistCurrentChat();
      state.currentAssistantEl = null;
      state.currentAssistantText = "";
      setStreaming(false);
      break;
  }
}

function appendMessage(role, text) {
  els.emptyState.classList.add("hidden");
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  if (role === "user") {
    bubble.textContent = text;
  } else {
    bubble.innerHTML = text ? renderMarkdown(text) : "";
  }
  wrap.appendChild(bubble);
  if (role === "assistant") {
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    actions.innerHTML = `<button type="button" class="msg-copy-btn" title="Copy message">${COPY_SVG}</button>`;
    wrap.appendChild(actions);
  }
  els.messages.appendChild(wrap);
  scrollToBottom();
  return bubble;
}

function startWorkGroup() {
  els.emptyState.classList.add("hidden");
  const root = document.createElement("div");
  root.className = "work-group running";
  root.innerHTML = `
    <button type="button" class="work-toggle">
      <span class="work-dot"></span>
      <span class="work-label">Working · 0s</span>
      <svg class="work-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <div class="work-steps"></div>
  `;
  const toggleBtn = root.querySelector(".work-toggle");
  const labelEl = root.querySelector(".work-label");
  const stepsEl = root.querySelector(".work-steps");
  toggleBtn.addEventListener("click", () => {
    root.classList.toggle("expanded");
  });
  els.messages.appendChild(root);

  const startedAt = Date.now();
  const work = {
    root,
    labelEl,
    stepsEl,
    startedAt,
    steps: [],
    timer: null,
  };
  work.timer = setInterval(() => {
    const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const latest = work.steps[work.steps.length - 1];
    labelEl.textContent = latest ? `Working · ${secs}s · ${latest.name}` : `Working · ${secs}s`;
  }, 500);

  state.currentWork = work;
  scrollToBottom();
}

function recordWorkStep(name, status, detail = "") {
  if (!state.currentWork) startWorkGroup();
  const work = state.currentWork;
  work.steps.push({ name, status, detail });
  const row = document.createElement("div");
  row.className = "work-step";
  const detailHtml = detail ? `<span class="work-step-detail">${escapeHtml(detail)}</span>` : "";
  const statusHtml = status ? `<span class="work-step-badge">${escapeHtml(status)}</span>` : "";
  row.innerHTML = `<span class="work-step-name">${escapeHtml(name)}</span>${detailHtml}${statusHtml}`;
  work.stepsEl.appendChild(row);
  const secs = Math.max(1, Math.round((Date.now() - work.startedAt) / 1000));
  work.labelEl.textContent = `Working · ${secs}s · ${name}`;
}

function finishWorkGroup(wasCancelled = false) {
  const work = state.currentWork;
  if (!work) return null;
  if (work.timer) clearInterval(work.timer);
  work.root.classList.remove("running");

  const secs = Math.max(1, Math.round((Date.now() - work.startedAt) / 1000));
  let summary = "";
  if (work.steps.length === 0 && !wasCancelled) {
    if (secs <= 1) {
      work.root.remove();
    } else {
      summary = `Thought for ${secs}s`;
      work.labelEl.textContent = summary;
    }
  } else {
    const stepText = work.steps.length > 0 ? ` · ${work.steps.length} ${work.steps.length === 1 ? "step" : "steps"}` : "";
    summary = wasCancelled ? `Stopped after ${secs}s${stepText}` : `Worked for ${secs}s${stepText}`;
    work.labelEl.textContent = summary;
  }
  const meta = summary ? { summary, steps: work.steps.slice() } : null;
  state.currentWork = null;
  return meta;
}

function renderSavedWorkGroup(workMeta) {
  if (!workMeta?.summary) return;
  const root = document.createElement("div");
  root.className = "work-group";
  root.innerHTML = `
    <button type="button" class="work-toggle">
      <span class="work-dot"></span>
      <span class="work-label">${escapeHtml(workMeta.summary)}</span>
      <svg class="work-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <div class="work-steps"></div>
  `;
  const stepsEl = root.querySelector(".work-steps");
  for (const s of workMeta.steps || []) {
    const row = document.createElement("div");
    row.className = "work-step";
    const detailHtml = s.detail ? `<span class="work-step-detail">${escapeHtml(s.detail)}</span>` : "";
    const statusHtml = s.status ? `<span class="work-step-badge">${escapeHtml(s.status)}</span>` : "";
    row.innerHTML = `<span class="work-step-name">${escapeHtml(s.name)}</span>${detailHtml}${statusHtml}`;
    stepsEl.appendChild(row);
  }
  root.querySelector(".work-toggle").addEventListener("click", () => root.classList.toggle("expanded"));
  els.messages.appendChild(root);
}

function renderContextUsage() {
  const limit = getModelObj(state.selectedModel)?.contextLimit || 200000;
  const used = state.totalTokens || 0;
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const circumference = 2 * Math.PI * 7; // 43.98
  const offset = circumference * (1 - Math.min(1, used / limit));
  els.contextRingFill.style.strokeDashoffset = String(offset);
  els.contextRingFill.style.stroke = pct >= 80 ? "#ef4444" : pct >= 55 ? "#f59e0b" : "var(--text-secondary)";
  const summary = `${used.toLocaleString()} / ${limit.toLocaleString()} tokens`;
  els.contextUsage.title = `${summary} (${pct}%)`;
  els.contextPopTokens.textContent = summary;
  els.contextPopPct.textContent = `${pct}% of context window used`;
}

function persistCurrentChat(migrateFromKey = null) {
  const key = state.localChatKey;
  if (!key) return;
  chrome.storage.local.get(["chatHistory", "tabSessions"], (res) => {
    const chatHistory = res.chatHistory || {};
    const tabSessions = res.tabSessions || {};
    if (migrateFromKey && migrateFromKey !== key && chatHistory[migrateFromKey]) {
      delete chatHistory[migrateFromKey];
    }
    chatHistory[key] = {
      sessionId: state.sessionId,
      title: state.sessionTitle,
      messages: state.chatMessages,
      totalTokens: state.totalTokens || 0,
      updatedAt: Date.now(),
    };
    if (state.activeTab?.id) {
      tabSessions[String(state.activeTab.id)] = key;
    }
    chrome.storage.local.set({ chatHistory, tabSessions, lastChatKey: key });
  });
}

function loadChatByKey(key, fallbackTitle = "New chat") {
  chrome.storage.local.get(["chatHistory"], (res) => {
    const entry = (res.chatHistory || {})[key];
    els.messages.innerHTML = "";
    state.currentAssistantEl = null;
    state.currentAssistantText = "";
    if (!entry) {
      state.sessionId = key.startsWith("local-") ? null : key;
      state.localChatKey = key;
      state.sessionTitle = fallbackTitle;
      state.chatMessages = [];
      els.sessionTitle.textContent = fallbackTitle;
      els.emptyState.classList.remove("hidden");
      return;
    }
    state.sessionId = entry.sessionId || (key.startsWith("local-") ? null : key);
    state.localChatKey = key;
    state.sessionTitle = entry.title || fallbackTitle;
    state.chatMessages = Array.isArray(entry.messages) ? entry.messages.slice() : [];
    state.totalTokens = entry.totalTokens || 0;
    renderContextUsage();
    els.sessionTitle.textContent = state.sessionTitle;
    if (state.chatMessages.length === 0) {
      els.emptyState.classList.remove("hidden");
    } else {
      els.emptyState.classList.add("hidden");
      for (const m of state.chatMessages) {
        if (m.workMeta) renderSavedWorkGroup(m.workMeta);
        appendMessage(m.role, m.text);
      }
    }
  });
}

function setStreaming(streaming) {
  state.isStreaming = streaming;
  els.sendIcon.classList.toggle("hidden", streaming);
  els.stopIcon.classList.toggle("hidden", !streaming);
  els.sendBtn.title = streaming ? "Stop" : "Send message";
  updateSendButtonState();
}

function updateSendButtonState() {
  if (state.isStreaming) {
    els.sendBtn.disabled = false;
    return;
  }
  const hasText = els.promptInput.value.trim().length > 0;
  els.sendBtn.disabled = !hasText || !state.connected;
}

function getModelObj(modelId) {
  return state.models.find((m) => m.id === modelId) || null;
}

function selectModel(modelId) {
  state.selectedModel = modelId;
  const obj = getModelObj(modelId);
  els.modelLabel.textContent = obj?.name || formatModelName(modelId);
  chrome.storage.local.set({ selectedModel: modelId });
  renderEffortOptions();
  renderModelMenu();
}

function renderEffortOptions() {
  const obj = getModelObj(state.selectedModel);
  const variants = obj?.variants || [];
  if (variants.length === 0) {
    els.effortPickerWrap.classList.add("hidden");
    selectEffort("");
    return;
  }
  els.effortPickerWrap.classList.remove("hidden");
  if (state.selectedEffort && !variants.includes(state.selectedEffort)) {
    state.selectedEffort = "";
  }
  els.effortList.innerHTML = "";
  const allOpts = ["", ...variants];
  for (const v of allOpts) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dropdown-item ${v === state.selectedEffort ? "active" : ""}`;
    btn.textContent = v ? v.charAt(0).toUpperCase() + v.slice(1) : "Auto";
    btn.addEventListener("click", () => {
      selectEffort(v);
      els.effortMenu.classList.add("hidden");
    });
    els.effortList.appendChild(btn);
  }
  selectEffort(state.selectedEffort);
}

function selectEffort(effort) {
  state.selectedEffort = effort || "";
  chrome.storage.local.set({ selectedEffort: state.selectedEffort });
  els.effortLabel.textContent = state.selectedEffort
    ? state.selectedEffort.charAt(0).toUpperCase() + state.selectedEffort.slice(1)
    : "Auto";
  els.effortList.querySelectorAll(".dropdown-item").forEach((btn) => {
    const val = btn.textContent === "Auto" ? "" : btn.textContent.toLowerCase();
    btn.classList.toggle("active", val === state.selectedEffort);
  });
}

function renderModelMenu() {
  els.modelList.innerHTML = "";
  const q = state.modelQuery.trim().toLowerCase();
  const filtered = q
    ? state.models.filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          (m.name || "").toLowerCase().includes(q) ||
          formatModelName(m.id).toLowerCase().includes(q)
      )
    : state.models;

  if (filtered.length === 0) {
    els.modelList.innerHTML = '<div class="dropdown-empty">No matching models</div>';
    return;
  }
  for (const m of filtered) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dropdown-item ${m.id === state.selectedModel ? "active" : ""}`;
    const displayName = m.name || formatModelName(m.id);
    const provider = m.provider || m.id.split("/")[0];
    btn.innerHTML = `<span>${escapeHtml(displayName)}</span><span class="dropdown-item-sub">${escapeHtml(provider)}</span>`;
    btn.addEventListener("click", () => {
      selectModel(m.id);
      els.modelMenu.classList.add("hidden");
    });
    els.modelList.appendChild(btn);
  }
}

function renderSettingsModelOptions() {
  els.settingDefaultModel.innerHTML = "";
  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "Auto (last selected)";
  els.settingDefaultModel.appendChild(autoOpt);
  for (const m of state.models) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.name || formatModelName(m.id)} (${m.provider || m.id.split("/")[0]})`;
    els.settingDefaultModel.appendChild(opt);
  }
  els.settingDefaultModel.value = state.settings.defaultModel || "";
}

function notifyTaskComplete(replyText) {
  if (!chrome.notifications) return;
  const preview = (replyText || "Task completed.")
    .replace(/[#*`>_]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  chrome.notifications.create(`ardia-done-${Date.now()}`, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icon.png"),
    title: state.sessionTitle && state.sessionTitle !== "New chat" ? state.sessionTitle : "Ardia Side Chat",
    message: preview || "OpenCode finished your task.",
  });
}

function applyTheme(theme) {
  try {
    if (theme === "light" || theme === "dark") {
      localStorage.setItem("ardia-theme", theme);
    } else {
      localStorage.removeItem("ardia-theme");
    }
  } catch {}
  if (theme === "light" || theme === "dark") {
    document.documentElement.setAttribute("data-theme", theme);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

function openSettings() {
  renderSettingsModelOptions();
  els.settingTheme.value = state.settings.theme || "system";
  els.settingAgent.value = state.settings.agent || "";
  els.settingCwd.value = state.settings.cwd || "~/ardia-side-chat";
  els.settingAutoApprove.checked = state.settings.autoApprove !== false;
  els.settingIncludeTab.checked = state.settings.includeTabByDefault !== false;
  els.settingNotifyDone.checked = state.settings.notifyWhenDone !== false;
  els.settingsModal.classList.remove("hidden");
}

function saveSettings() {
  state.settings = {
    theme: els.settingTheme.value || "system",
    defaultModel: els.settingDefaultModel.value,
    agent: els.settingAgent.value.trim(),
    cwd: els.settingCwd.value.trim() || "~/ardia-side-chat",
    autoApprove: els.settingAutoApprove.checked,
    includeTabByDefault: els.settingIncludeTab.checked,
    notifyWhenDone: els.settingNotifyDone.checked,
  };
  applyTheme(state.settings.theme);
  chrome.storage.local.set({ settings: state.settings });
  if (state.settings.defaultModel) {
    selectModel(state.settings.defaultModel);
  }
  state.includeTabContext = state.settings.includeTabByDefault;
  renderTabPill();
  els.settingsModal.classList.add("hidden");
}

function renderSessionMenu() {
  els.sessionList.innerHTML = "";
  if (state.sessions.length === 0) {
    els.sessionList.innerHTML = '<div class="dropdown-empty">No recent chats yet</div>';
    return;
  }
  for (const s of state.sessions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dropdown-item ${s.id === state.sessionId ? "active" : ""}`;
    btn.innerHTML = `<span>${escapeHtml(s.title || "Untitled chat")}</span>`;
    btn.addEventListener("click", () => {
      loadChatByKey(s.id, s.title || "Untitled chat");
      els.sessionMenu.classList.add("hidden");
    });
    els.sessionList.appendChild(btn);
  }
}

function startNewChat() {
  state.sessionId = null;
  state.localChatKey = null;
  state.sessionTitle = "New chat";
  state.chatMessages = [];
  state.totalTokens = 0;
  renderContextUsage();
  els.sessionTitle.textContent = "New chat";
  els.messages.innerHTML = "";
  els.emptyState.classList.remove("hidden");
  state.currentAssistantEl = null;
  state.currentAssistantText = "";
  if (state.activeTab?.id) {
    chrome.storage.local.get(["tabSessions"], (res) => {
      const tabSessions = res.tabSessions || {};
      delete tabSessions[String(state.activeTab.id)];
      chrome.storage.local.set({ tabSessions, lastChatKey: null });
    });
  }
}

/* Active Tab Pill */
async function refreshActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("ardia://")) {
      state.activeTab = null;
      els.tabPill.classList.add("hidden");
      els.reattachTabBtn.classList.add("hidden");
      return;
    }
    let domain = "";
    try {
      domain = new URL(tab.url).hostname.replace(/^www\./, "");
    } catch {}
    state.activeTab = {
      id: tab.id,
      title: tab.title || domain || "Current tab",
      url: tab.url,
      domain,
      favIconUrl: tab.favIconUrl || "",
    };
    renderTabPill();
  } catch {}
}

function renderTabPill() {
  if (!state.activeTab) {
    els.tabPill.classList.add("hidden");
    els.reattachTabBtn.classList.add("hidden");
    return;
  }
  if (state.includeTabContext) {
    els.tabTitle.textContent = state.activeTab.title;
    els.tabDomain.textContent = state.activeTab.domain;
    if (state.activeTab.favIconUrl) {
      els.tabFavicon.src = state.activeTab.favIconUrl;
      els.tabFavicon.classList.remove("hidden");
    } else {
      els.tabFavicon.classList.add("hidden");
    }
    els.tabPill.classList.remove("hidden");
    els.reattachTabBtn.classList.add("hidden");
  } else {
    els.tabPill.classList.add("hidden");
    els.reattachTabBtn.classList.remove("hidden");
  }
}

/* Attachments & @ Mentioned Tabs */
function renderMentionedTabs() {
  els.mentionedTabs.innerHTML = "";
  state.mentionedTabs.forEach((t, idx) => {
    const chip = document.createElement("div");
    chip.className = "attach-chip";
    chip.innerHTML = `${t.favIconUrl ? `<img class="attach-thumb" src="${escapeHtml(t.favIconUrl)}" alt="" />` : ""}<span>@${escapeHtml(t.title.slice(0, 24))}</span>`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "pill-close";
    rm.textContent = "×";
    rm.addEventListener("click", () => {
      state.mentionedTabs.splice(idx, 1);
      renderMentionedTabs();
    });
    chip.appendChild(rm);
    els.mentionedTabs.appendChild(chip);
  });
}

async function openMentionMenu(query) {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    state.openTabsCache = tabs.filter((t) => t.url && !t.url.startsWith("chrome://") && !t.url.startsWith("ardia://") && !t.url.startsWith("chrome-extension://"));
  } catch {
    state.openTabsCache = [];
  }
  const q = query.toLowerCase();
  const filtered = state.openTabsCache.filter(
    (t) => !q || (t.title || "").toLowerCase().includes(q) || (t.url || "").toLowerCase().includes(q)
  );
  els.mentionList.innerHTML = "";
  if (filtered.length === 0) {
    els.mentionList.innerHTML = '<div class="dropdown-empty">No matching open tabs</div>';
  } else {
    for (const t of filtered.slice(0, 12)) {
      let domain = "";
      try { domain = new URL(t.url).hostname.replace(/^www\./, ""); } catch {}
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dropdown-item mention-item";
      btn.innerHTML = `
        ${t.favIconUrl ? `<img class="mention-favicon" src="${escapeHtml(t.favIconUrl)}" alt="" />` : ""}
        <div class="mention-text">
          <div class="mention-title">${escapeHtml(t.title || domain)}</div>
          <div class="mention-domain">${escapeHtml(domain)}</div>
        </div>
      `;
      btn.addEventListener("click", () => {
        if (!state.mentionedTabs.some((x) => x.url === t.url)) {
          state.mentionedTabs.push({ title: t.title || domain, url: t.url, domain, favIconUrl: t.favIconUrl || "" });
          renderMentionedTabs();
        }
        // Remove the trailing @query from input
        els.promptInput.value = els.promptInput.value.replace(/(^|\s)@[^\s]*$/, "$1");
        els.mentionMenu.classList.add("hidden");
        els.promptInput.focus();
      });
      els.mentionList.appendChild(btn);
    }
  }
  els.mentionMenu.classList.remove("hidden");
}

function renderAttachments() {
  els.attachmentChips.innerHTML = "";
  state.attachments.forEach((att, idx) => {
    const chip = document.createElement("div");
    chip.className = "attach-chip";
    chip.innerHTML = `${att.previewUrl ? `<img class="attach-thumb" src="${escapeHtml(att.previewUrl)}" alt="" />` : ""}<span>${escapeHtml(att.name)}</span>`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "pill-close";
    rm.textContent = "×";
    rm.addEventListener("click", () => {
      state.attachments.splice(idx, 1);
      renderAttachments();
    });
    chip.appendChild(rm);
    els.attachmentChips.appendChild(chip);
  });
}

function handleFileSelection(fileList) {
  for (const file of fileList) {
    if (file.size > 10 * 1024 * 1024) {
      appendMessage("assistant", `Skipped "${file.name}" (exceeds 10MB attachment limit).`);
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      state.attachments.push({
        name: file.name,
        mime: file.type || "",
        dataBase64: base64,
        previewUrl: file.type?.startsWith("image/") ? result : "",
      });
      renderAttachments();
    };
    reader.readAsDataURL(file);
  }
}

/* Sending */
function sendCurrentPrompt() {
  if (state.isStreaming) {
    state.port?.postMessage({ type: "abort" });
    return;
  }
  const prompt = els.promptInput.value.trim();
  if (!prompt || !state.port) return;

  if (!state.localChatKey) {
    state.localChatKey = state.sessionId || `local-${Date.now()}`;
  }
  if (!state.sessionId && state.sessionTitle === "New chat") {
    state.sessionTitle = prompt.slice(0, 32) + (prompt.length > 32 ? "…" : "");
    els.sessionTitle.textContent = state.sessionTitle;
  }

  appendMessage("user", prompt);
  state.chatMessages.push({
    role: "user",
    text: prompt,
    tabContext: state.includeTabContext && state.activeTab ? { ...state.activeTab } : null,
    extraTabs: state.mentionedTabs.slice(),
    attachments: state.attachments.map((a) => ({
      name: a.name,
      mime: a.mime || "",
      previewUrl: a.previewUrl || "",
    })),
  });
  persistCurrentChat();
  els.promptInput.value = "";
  els.promptInput.style.height = "auto";
  setStreaming(true);
  startWorkGroup();

  const modelWithEffort =
    state.selectedModel && state.selectedEffort
      ? `${state.selectedModel}#${state.selectedEffort}`
      : state.selectedModel;

  const payload = {
    type: "send_message",
    sessionId: state.sessionId,
    model: modelWithEffort,
    prompt,
    files: state.attachments.slice(),
    tabContext: state.includeTabContext ? state.activeTab : null,
    selectedQuote: state.selectedQuote ? state.selectedQuote.text : "",
    extraTabs: state.mentionedTabs.slice(),
    autoApprove: state.settings.autoApprove !== false,
    agent: state.settings.agent || "",
    cwd: state.settings.cwd || "",
  };

  state.attachments = [];
  state.mentionedTabs = [];
  state.selectedQuote = null;
  renderAttachments();
  renderMentionedTabs();
  renderQuoteChip();
  state.port.postMessage(payload);
}

/* Event Listeners */
els.messages.addEventListener("click", (e) => {
  const codeBtn = e.target.closest(".code-copy-btn");
  if (codeBtn) {
    const code = codeBtn.parentElement?.querySelector("code")?.textContent || "";
    navigator.clipboard.writeText(code).then(() => {
      codeBtn.innerHTML = CHECK_SVG;
      setTimeout(() => (codeBtn.innerHTML = COPY_SVG), 1400);
    });
    return;
  }
  const msgBtn = e.target.closest(".msg-copy-btn");
  if (msgBtn) {
    const text = msgBtn.closest(".msg")?.querySelector(".msg-bubble")?.innerText || "";
    navigator.clipboard.writeText(text).then(() => {
      msgBtn.innerHTML = CHECK_SVG;
      setTimeout(() => (msgBtn.innerHTML = COPY_SVG), 1400);
    });
  }
});

els.promptInput.addEventListener("input", () => {
  els.promptInput.style.height = "auto";
  els.promptInput.style.height = `${Math.min(els.promptInput.scrollHeight, 140)}px`;
  updateSendButtonState();

  const match = /(?:^|\s)@([^\s]*)$/.exec(els.promptInput.value);
  if (match) {
    openMentionMenu(match[1]);
  } else {
    els.mentionMenu.classList.add("hidden");
  }
});

els.promptInput.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  const imageFiles = [];
  for (const item of items) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const f = item.getAsFile();
      if (f) {
        const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
        imageFiles.push(new File([f], `pasted-${Date.now()}.${ext}`, { type: f.type }));
      }
    }
  }
  if (imageFiles.length > 0) {
    e.preventDefault();
    handleFileSelection(imageFiles);
  }
});

els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendCurrentPrompt();
  }
});

els.sendBtn.addEventListener("click", sendCurrentPrompt);
els.newChatBtn.addEventListener("click", startNewChat);
function renderQuoteChip() {
  if (!state.selectedQuote?.text) {
    els.quoteChip.classList.add("hidden");
    return;
  }
  els.quoteText.textContent = `“${state.selectedQuote.text}”`;
  els.quoteChip.title = state.selectedQuote.text;
  els.quoteChip.classList.remove("hidden");
}

function attachSelection(selection) {
  if (!selection?.text) return;
  state.selectedQuote = selection;
  renderQuoteChip();
  els.promptInput.focus();
  chrome.storage.local.remove("pendingSelection");
}

els.dismissQuoteBtn.addEventListener("click", () => {
  state.selectedQuote = null;
  renderQuoteChip();
});

// Track side panel lifecycle & selection events
chrome.runtime.connect({ name: "sidepanel-lifecycle" });
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "close_sidepanel") {
    window.close();
  } else if (msg?.type === "selection_attached" && msg.selection) {
    attachSelection(msg.selection);
  }
});

els.expandBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "open_fullpage", chatKey: state.localChatKey || "" });
  window.close();
});
els.settingsBtn.addEventListener("click", openSettings);
els.closeSettingsBtn.addEventListener("click", () => els.settingsModal.classList.add("hidden"));
els.saveSettingsBtn.addEventListener("click", saveSettings);
els.settingsModal.addEventListener("click", (e) => {
  if (e.target === els.settingsModal) els.settingsModal.classList.add("hidden");
});

els.dismissTabBtn.addEventListener("click", () => {
  state.includeTabContext = false;
  renderTabPill();
});

els.reattachTabBtn.addEventListener("click", () => {
  state.includeTabContext = true;
  renderTabPill();
});

els.attachBtn.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => {
  handleFileSelection(e.target.files);
  e.target.value = "";
});

els.sessionBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.modelMenu.classList.add("hidden");
  els.effortMenu.classList.add("hidden");
  els.sessionMenu.classList.toggle("hidden");
});

els.modelBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.sessionMenu.classList.add("hidden");
  els.effortMenu.classList.add("hidden");
  const willOpen = els.modelMenu.classList.toggle("hidden") === false;
  if (willOpen) {
    state.modelQuery = "";
    els.modelSearch.value = "";
    renderModelMenu();
    setTimeout(() => els.modelSearch.focus(), 0);
  }
});

els.effortBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.sessionMenu.classList.add("hidden");
  els.modelMenu.classList.add("hidden");
  els.contextMenu.classList.add("hidden");
  els.effortMenu.classList.toggle("hidden");
});

els.contextUsage.addEventListener("click", (e) => {
  e.stopPropagation();
  els.sessionMenu.classList.add("hidden");
  els.modelMenu.classList.add("hidden");
  els.effortMenu.classList.add("hidden");
  els.contextMenu.classList.toggle("hidden");
});

els.modelMenu.addEventListener("click", (e) => e.stopPropagation());
els.modelSearch.addEventListener("input", (e) => {
  state.modelQuery = e.target.value;
  renderModelMenu();
});

document.addEventListener("click", () => {
  els.sessionMenu.classList.add("hidden");
  els.modelMenu.classList.add("hidden");
  els.effortMenu.classList.add("hidden");
  els.contextMenu.classList.add("hidden");
  els.mentionMenu.classList.add("hidden");
});

chrome.tabs.onActivated.addListener(refreshActiveTab);
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.status === "complete" || info.title || info.url) {
    refreshActiveTab();
  }
});

/* Init */
chrome.storage.local.get(["selectedModel", "selectedEffort", "settings", "tabSessions", "lastChatKey", "pendingSelection"], async (res) => {
  if (res.settings) {
    state.settings = { ...state.settings, ...res.settings };
    state.includeTabContext = state.settings.includeTabByDefault !== false;
  }
  applyTheme(state.settings.theme || "system");
  const initialModel = state.settings.defaultModel || res.selectedModel;
  if (initialModel) {
    state.selectedModel = initialModel;
    els.modelLabel.textContent = formatModelName(initialModel);
  }
  selectEffort(res.selectedEffort || "");
  connectHost();
  await refreshActiveTab();
  const tabKey = state.activeTab?.id ? (res.tabSessions || {})[String(state.activeTab.id)] : null;
  const restoreKey = tabKey || res.lastChatKey;
  if (restoreKey) {
    loadChatByKey(restoreKey);
  }
  if (res.pendingSelection?.text) {
    attachSelection(res.pendingSelection);
  }
});
