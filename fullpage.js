const HOST_NAME = "com.ardia.opencode_host";

const els = {
  workspace: document.querySelector(".workspace"),
  settingsBtn: document.getElementById("settingsBtn"),
  newChatBtn: document.getElementById("newChatBtn"),
  settingsModal: document.getElementById("settingsModal"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  settingTheme: document.getElementById("settingTheme"),
  settingDefaultModel: document.getElementById("settingDefaultModel"),
  settingAgent: document.getElementById("settingAgent"),
  settingCwd: document.getElementById("settingCwd"),
  settingAutoApprove: document.getElementById("settingAutoApprove"),
  settingIncludeTab: document.getElementById("settingIncludeTab"),
  settingNotifyDone: document.getElementById("settingNotifyDone"),
  historySearch: document.getElementById("historySearch"),
  historyList: document.getElementById("historyList"),
  chatTitle: document.getElementById("chatTitle"),
  statusBadge: document.getElementById("statusBadge"),
  toggleRefsBtn: document.getElementById("toggleRefsBtn"),
  chatCanvas: document.getElementById("chatCanvas"),
  emptyState: document.getElementById("emptyState"),
  messages: document.getElementById("messages"),
  attachmentChips: document.getElementById("attachmentChips"),
  promptInput: document.getElementById("promptInput"),
  fileInput: document.getElementById("fileInput"),
  attachBtn: document.getElementById("attachBtn"),
  modelBtn: document.getElementById("modelBtn"),
  modelLabel: document.getElementById("modelLabel"),
  modelMenu: document.getElementById("modelMenu"),
  modelSearch: document.getElementById("modelSearch"),
  modelList: document.getElementById("modelList"),
  effortPickerWrap: document.getElementById("effortPickerWrap"),
  effortBtn: document.getElementById("effortBtn"),
  effortLabel: document.getElementById("effortLabel"),
  effortMenu: document.getElementById("effortMenu"),
  effortList: document.getElementById("effortList"),
  sendBtn: document.getElementById("sendBtn"),
  sendIcon: document.getElementById("sendIcon"),
  stopIcon: document.getElementById("stopIcon"),
  refsTabs: document.getElementById("refsTabs"),
  refsMedia: document.getElementById("refsMedia"),
  refsTools: document.getElementById("refsTools"),
};

const state = {
  port: null,
  connected: false,
  chatHistory: {},
  currentKey: null,
  sessionId: null,
  sessionTitle: "New chat",
  chatMessages: [],
  models: [],
  modelQuery: "",
  selectedModel: null,
  selectedEffort: "",
  settings: { cwd: "~/ardia-side-chat", autoApprove: true, agent: "" },
  attachments: [],
  isStreaming: false,
  currentAssistantEl: null,
  currentAssistantText: "",
  currentWork: null,
};

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatModelName(id) {
  if (!id) return "Default";
  const last = id.split("/").pop();
  return last.replace(/^claude-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderMarkdown(md) {
  const escaped = escapeHtml(md);
  const withBlocks = escaped.replace(/```(\w*)\n([\s\S]*?)```/g, (_, _l, code) => `<pre><code>${code}</code></pre>`);
  const inline = withBlocks
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  return inline
    .split(/\n{2,}/)
    .map((p) => (p.startsWith("<pre>") ? p : `<p>${p.replace(/\n/g, "<br>")}</p>`))
    .join("");
}

function connectHost() {
  try {
    const port = chrome.runtime.connectNative(HOST_NAME);
    state.port = port;
    state.connected = true;
    els.statusBadge.classList.add("hidden");

    port.onMessage.addListener(handleHostMessage);
    port.onDisconnect.addListener(() => {
      state.connected = false;
      state.port = null;
      els.statusBadge.textContent = "Host offline";
      els.statusBadge.className = "status-pill warn";
      setStreaming(false);
    });
    port.postMessage({ type: "list_models" });
  } catch {
    els.statusBadge.textContent = "Host offline";
    els.statusBadge.className = "status-pill warn";
  }
}

function handleHostMessage(msg) {
  switch (msg.type) {
    case "models":
      state.models = (msg.models || []).map((m) =>
        typeof m === "string" ? { id: m, name: "", provider: m.split("/")[0], variants: [] } : m
      );
      if (!state.selectedModel && state.models.length > 0) {
        selectModel(state.models[0].id);
      } else {
        renderEffortOptions();
      }
      renderModelMenu();
      break;
    case "session":
      if (msg.sessionId) {
        const oldKey = state.currentKey;
        state.sessionId = msg.sessionId;
        state.currentKey = msg.sessionId;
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
      els.chatCanvas.scrollTop = els.chatCanvas.scrollHeight;
      break;
    case "thinking":
      recordWorkStep("thinking", "", msg.text);
      break;
    case "tool":
      recordWorkStep(msg.name, msg.status, msg.detail || "");
      break;
    case "done": {
      const workMeta = finishWorkGroup();
      if (state.currentAssistantText) {
        state.chatMessages.push({ role: "assistant", text: state.currentAssistantText, workMeta });
        persistCurrentChat();
      }
      state.currentAssistantEl = null;
      state.currentAssistantText = "";
      setStreaming(false);
      renderReferences();
      break;
    }
    case "error":
      finishWorkGroup(true);
      appendMessage("assistant", `Error: ${msg.message || "Unknown error"}`);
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
  if (role === "user") bubble.textContent = text;
  else bubble.innerHTML = text ? renderMarkdown(text) : "";
  wrap.appendChild(bubble);
  els.messages.appendChild(wrap);
  els.chatCanvas.scrollTop = els.chatCanvas.scrollHeight;
  return bubble;
}

function startWorkGroup() {
  els.emptyState.classList.add("hidden");
  const root = document.createElement("div");
  root.className = "work-group running";
  root.innerHTML = `<button type="button" class="work-toggle"><span class="work-dot"></span><span class="work-label">Working · 0s</span></button><div class="work-steps"></div>`;
  root.querySelector(".work-toggle").addEventListener("click", () => root.classList.toggle("expanded"));
  els.messages.appendChild(root);
  const startedAt = Date.now();
  const work = { root, labelEl: root.querySelector(".work-label"), stepsEl: root.querySelector(".work-steps"), startedAt, steps: [], timer: null };
  work.timer = setInterval(() => {
    const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    work.labelEl.textContent = `Working · ${secs}s`;
  }, 500);
  state.currentWork = work;
}

function recordWorkStep(name, status, detail = "") {
  if (!state.currentWork) startWorkGroup();
  state.currentWork.steps.push({ name, status, detail });
  const row = document.createElement("div");
  row.className = "work-step";
  row.textContent = detail ? `${name}: ${detail}` : `${name}${status ? ` (${status})` : ""}`;
  state.currentWork.stepsEl.appendChild(row);
}

function finishWorkGroup(cancelled = false) {
  const work = state.currentWork;
  if (!work) return null;
  if (work.timer) clearInterval(work.timer);
  work.root.classList.remove("running");
  const secs = Math.max(1, Math.round((Date.now() - work.startedAt) / 1000));
  const stepText = work.steps.length ? ` · ${work.steps.length} steps` : "";
  const summary = cancelled ? `Stopped after ${secs}s${stepText}` : `Worked for ${secs}s${stepText}`;
  work.labelEl.textContent = summary;
  state.currentWork = null;
  return { summary, steps: work.steps.slice() };
}

function renderSavedWork(workMeta) {
  if (!workMeta?.summary) return;
  const root = document.createElement("div");
  root.className = "work-group";
  root.innerHTML = `<button type="button" class="work-toggle"><span class="work-dot"></span><span class="work-label">${escapeHtml(workMeta.summary)}</span></button><div class="work-steps"></div>`;
  const stepsEl = root.querySelector(".work-steps");
  for (const s of workMeta.steps || []) {
    const row = document.createElement("div");
    row.className = "work-step";
    row.textContent = s.detail ? `${s.name}: ${s.detail}` : `${s.name}${s.status ? ` (${s.status})` : ""}`;
    stepsEl.appendChild(row);
  }
  root.querySelector(".work-toggle").addEventListener("click", () => root.classList.toggle("expanded"));
  els.messages.appendChild(root);
}

function renderHistoryList() {
  const q = els.historySearch.value.trim().toLowerCase();
  const entries = Object.entries(state.chatHistory)
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .filter((e) => !q || (e.title || "").toLowerCase().includes(q));

  els.historyList.innerHTML = "";
  if (entries.length === 0) {
    els.historyList.innerHTML = '<div class="empty-muted" style="padding:10px">No matching chats</div>';
    return;
  }

  for (const e of entries) {
    const item = document.createElement("div");
    item.className = `history-item ${e.key === state.currentKey ? "active" : ""}`;
    item.innerHTML = `
      <span class="history-item-title">${escapeHtml(e.title || "Untitled chat")}</span>
      <button class="history-more" type="button" title="Chat options">⋯</button>
      <div class="row-menu hidden">
        <button class="row-menu-item rename-btn" type="button">Rename</button>
        <button class="row-menu-item danger delete-btn" type="button">Delete</button>
      </div>
    `;
    const menu = item.querySelector(".row-menu");
    item.addEventListener("click", () => loadChat(e.key));
    item.querySelector(".history-more").addEventListener("click", (ev) => {
      ev.stopPropagation();
      document.querySelectorAll(".row-menu").forEach((m) => {
        if (m !== menu) m.classList.add("hidden");
      });
      document.querySelectorAll(".history-item.menu-open").forEach((el) => {
        if (el !== item) el.classList.remove("menu-open");
      });
      const willOpen = menu.classList.toggle("hidden") === false;
      item.classList.toggle("menu-open", willOpen);
    });
    item.querySelector(".rename-btn").addEventListener("click", (ev) => {
      ev.stopPropagation();
      menu.classList.add("hidden");
      item.classList.remove("menu-open");
      const next = window.prompt("Rename chat:", e.title || "Untitled chat");
      if (next && next.trim()) {
        state.chatHistory[e.key].title = next.trim();
        chrome.storage.local.set({ chatHistory: state.chatHistory });
        if (state.currentKey === e.key) {
          state.sessionTitle = next.trim();
          els.chatTitle.textContent = state.sessionTitle;
        }
        renderHistoryList();
      }
    });
    item.querySelector(".delete-btn").addEventListener("click", (ev) => {
      ev.stopPropagation();
      delete state.chatHistory[e.key];
      chrome.storage.local.set({ chatHistory: state.chatHistory });
      if (state.currentKey === e.key) startNewChat();
      renderHistoryList();
    });
    els.historyList.appendChild(item);
  }
}

function loadChat(key) {
  const entry = state.chatHistory[key];
  els.messages.innerHTML = "";
  if (!entry) {
    startNewChat();
    return;
  }
  state.currentKey = key;
  state.sessionId = entry.sessionId || (key.startsWith("local-") ? null : key);
  state.sessionTitle = entry.title || "Untitled chat";
  state.chatMessages = Array.isArray(entry.messages) ? entry.messages.slice() : [];
  els.chatTitle.textContent = state.sessionTitle;

  if (state.chatMessages.length === 0) {
    els.emptyState.classList.remove("hidden");
  } else {
    els.emptyState.classList.add("hidden");
    for (const m of state.chatMessages) {
      if (m.workMeta) renderSavedWork(m.workMeta);
      appendMessage(m.role, m.text);
    }
  }
  renderHistoryList();
  renderReferences();
}

function startNewChat() {
  state.currentKey = null;
  state.sessionId = null;
  state.sessionTitle = "New chat";
  state.chatMessages = [];
  els.chatTitle.textContent = "New chat";
  els.messages.innerHTML = "";
  els.emptyState.classList.remove("hidden");
  renderHistoryList();
  renderReferences();
}

function persistCurrentChat(migrateFromKey = null) {
  if (!state.currentKey) return;
  if (migrateFromKey && migrateFromKey !== state.currentKey) {
    delete state.chatHistory[migrateFromKey];
  }
  state.chatHistory[state.currentKey] = {
    sessionId: state.sessionId,
    title: state.sessionTitle,
    messages: state.chatMessages,
    updatedAt: Date.now(),
  };
  chrome.storage.local.set({ chatHistory: state.chatHistory, lastChatKey: state.currentKey });
  renderHistoryList();
}

function renderReferences() {
  const tabs = new Map();
  const media = [];
  const tools = [];

  for (const m of state.chatMessages) {
    if (m.tabContext?.url) {
      tabs.set(m.tabContext.url, m.tabContext);
    }
    for (const et of m.extraTabs || []) {
      if (et?.url) tabs.set(et.url, et);
    }
    const urlMatches = (m.text || "").match(/https?:\/\/[^\s)]+/g) || [];
    for (const u of urlMatches) {
      if (!tabs.has(u)) tabs.set(u, { title: u, url: u, domain: u });
    }
    for (const att of m.attachments || []) {
      media.push(att);
    }
    for (const st of m.workMeta?.steps || []) {
      tools.push(st);
    }
  }

  els.refsTabs.innerHTML = tabs.size
    ? [...tabs.values()]
        .map(
          (t) => `<a class="ref-tab-card" href="${escapeHtml(t.url)}" target="_blank" rel="noreferrer">
            ${t.favIconUrl ? `<img class="ref-tab-icon" src="${escapeHtml(t.favIconUrl)}" alt="" />` : ""}
            <div class="ref-tab-meta">
              <div class="ref-tab-title">${escapeHtml(t.title || t.domain)}</div>
              <div class="ref-tab-url">${escapeHtml(t.domain || t.url)}</div>
            </div>
          </a>`
        )
        .join("")
    : '<div class="empty-muted">No tabs or links in this chat</div>';

  els.refsMedia.innerHTML = media.length
    ? media
        .map(
          (a) => `<div class="ref-media-card">
            ${a.previewUrl ? `<img class="ref-media-thumb" src="${escapeHtml(a.previewUrl)}" alt="" />` : ""}
            <div>${escapeHtml(a.name)}</div>
          </div>`
        )
        .join("")
    : '<div class="empty-muted">No attachments in this chat</div>';

  els.refsTools.innerHTML = tools.length
    ? tools
        .map((t) => `<div class="ref-tool-item"><span>${escapeHtml(t.name)}</span><span class="empty-muted">${escapeHtml(t.status)}</span></div>`)
        .join("")
    : '<div class="empty-muted">No tool calls recorded</div>';
}

function getModelObj(id) {
  return state.models.find((m) => m.id === id) || null;
}

function selectModel(id) {
  state.selectedModel = id;
  const obj = getModelObj(id);
  els.modelLabel.textContent = obj?.name || formatModelName(id);
  chrome.storage.local.set({ selectedModel: id });
  renderEffortOptions();
  renderModelMenu();
}

function renderEffortOptions() {
  const variants = getModelObj(state.selectedModel)?.variants || [];
  if (variants.length === 0) {
    els.effortPickerWrap.classList.add("hidden");
    selectEffort("");
    return;
  }
  els.effortPickerWrap.classList.remove("hidden");
  if (state.selectedEffort && !variants.includes(state.selectedEffort)) state.selectedEffort = "";
  els.effortList.innerHTML = "";
  for (const v of ["", ...variants]) {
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

function selectEffort(eff) {
  state.selectedEffort = eff || "";
  chrome.storage.local.set({ selectedEffort: state.selectedEffort });
  els.effortLabel.textContent = state.selectedEffort
    ? state.selectedEffort.charAt(0).toUpperCase() + state.selectedEffort.slice(1)
    : "Auto";
}

function renderModelMenu() {
  const q = state.modelQuery.trim().toLowerCase();
  const list = q
    ? state.models.filter((m) => m.id.toLowerCase().includes(q) || (m.name || "").toLowerCase().includes(q))
    : state.models;
  els.modelList.innerHTML = "";
  for (const m of list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dropdown-item ${m.id === state.selectedModel ? "active" : ""}`;
    btn.innerHTML = `<span>${escapeHtml(m.name || formatModelName(m.id))}</span><span class="dropdown-item-sub">${escapeHtml(m.provider)}</span>`;
    btn.addEventListener("click", () => {
      selectModel(m.id);
      els.modelMenu.classList.add("hidden");
    });
    els.modelList.appendChild(btn);
  }
}

function setStreaming(s) {
  state.isStreaming = s;
  els.sendIcon.classList.toggle("hidden", s);
  els.stopIcon.classList.toggle("hidden", !s);
  els.sendBtn.disabled = !s && (!els.promptInput.value.trim() || !state.connected);
}

function sendPrompt() {
  if (state.isStreaming) {
    state.port?.postMessage({ type: "abort" });
    return;
  }
  const prompt = els.promptInput.value.trim();
  if (!prompt || !state.port) return;
  if (!state.currentKey) state.currentKey = state.sessionId || `local-${Date.now()}`;
  if (state.sessionTitle === "New chat") {
    state.sessionTitle = prompt.slice(0, 36) + (prompt.length > 36 ? "…" : "");
    els.chatTitle.textContent = state.sessionTitle;
  }

  appendMessage("user", prompt);
  state.chatMessages.push({
    role: "user",
    text: prompt,
    attachments: state.attachments.map((a) => ({ name: a.name, mime: a.mime || "", previewUrl: a.previewUrl || "" })),
  });
  persistCurrentChat();
  renderReferences();

  els.promptInput.value = "";
  els.promptInput.style.height = "auto";
  setStreaming(true);
  startWorkGroup();

  const modelWithEffort = state.selectedModel && state.selectedEffort ? `${state.selectedModel}#${state.selectedEffort}` : state.selectedModel;
  state.port.postMessage({
    type: "send_message",
    sessionId: state.sessionId,
    model: modelWithEffort,
    prompt,
    files: state.attachments.slice(),
    autoApprove: state.settings.autoApprove !== false,
    agent: state.settings.agent || "",
    cwd: state.settings.cwd || "~/ardia-side-chat",
  });
  state.attachments = [];
  els.attachmentChips.innerHTML = "";
}

function applyTheme(theme) {
  try {
    if (theme === "light" || theme === "dark") localStorage.setItem("ardia-theme", theme);
    else localStorage.removeItem("ardia-theme");
  } catch {}
  if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
  else document.documentElement.removeAttribute("data-theme");
}

function openSettings() {
  els.settingDefaultModel.innerHTML = '<option value="">Auto (last selected)</option>';
  for (const m of state.models) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.name || formatModelName(m.id)} (${m.provider || m.id.split("/")[0]})`;
    els.settingDefaultModel.appendChild(opt);
  }
  els.settingTheme.value = state.settings.theme || "system";
  els.settingDefaultModel.value = state.settings.defaultModel || "";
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
  chrome.storage.local.set({ settings: state.settings });
  applyTheme(state.settings.theme);
  if (state.settings.defaultModel) selectModel(state.settings.defaultModel);
  els.settingsModal.classList.add("hidden");
}

els.settingsBtn.addEventListener("click", openSettings);
els.closeSettingsBtn.addEventListener("click", () => els.settingsModal.classList.add("hidden"));
els.saveSettingsBtn.addEventListener("click", saveSettings);
els.settingsModal.addEventListener("click", (e) => {
  if (e.target === els.settingsModal) els.settingsModal.classList.add("hidden");
});

els.newChatBtn.addEventListener("click", startNewChat);
els.historySearch.addEventListener("input", renderHistoryList);
els.toggleRefsBtn.addEventListener("click", () => {
  els.workspace.classList.toggle("refs-collapsed");
  els.toggleRefsBtn.classList.toggle("active");
});
els.promptInput.addEventListener("input", () => {
  els.promptInput.style.height = "auto";
  els.promptInput.style.height = `${Math.min(els.promptInput.scrollHeight, 160)}px`;
  els.sendBtn.disabled = !els.promptInput.value.trim() || !state.connected;
});
els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendPrompt();
  }
});
els.sendBtn.addEventListener("click", sendPrompt);
els.attachBtn.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => {
  for (const file of e.target.files) {
    if (file.size > 700_000) continue;
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      state.attachments.push({
        name: file.name,
        mime: file.type || "",
        dataBase64: res.includes(",") ? res.split(",")[1] : res,
        previewUrl: file.type?.startsWith("image/") ? res : "",
      });
      els.attachmentChips.innerHTML = state.attachments.map((a) => `<span class="attach-chip">${escapeHtml(a.name)}</span>`).join("");
    };
    reader.readAsDataURL(file);
  }
  e.target.value = "";
});

els.modelBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.effortMenu.classList.add("hidden");
  const open = els.modelMenu.classList.toggle("hidden") === false;
  if (open) {
    state.modelQuery = "";
    els.modelSearch.value = "";
    renderModelMenu();
    setTimeout(() => els.modelSearch.focus(), 0);
  }
});
els.effortBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.modelMenu.classList.add("hidden");
  els.effortMenu.classList.toggle("hidden");
});
els.modelMenu.addEventListener("click", (e) => e.stopPropagation());
els.modelSearch.addEventListener("input", (e) => {
  state.modelQuery = e.target.value;
  renderModelMenu();
});
document.addEventListener("click", () => {
  els.modelMenu.classList.add("hidden");
  els.effortMenu.classList.add("hidden");
  document.querySelectorAll(".row-menu").forEach((m) => m.classList.add("hidden"));
  document.querySelectorAll(".history-item.menu-open").forEach((el) => el.classList.remove("menu-open"));
});

/* Init */
chrome.storage.local.get(["chatHistory", "selectedModel", "selectedEffort", "settings", "lastChatKey"], (res) => {
  state.chatHistory = res.chatHistory || {};
  if (res.settings) state.settings = { ...state.settings, ...res.settings };
  const theme = state.settings.theme || "system";
  if (theme === "light" || theme === "dark") {
    document.documentElement.setAttribute("data-theme", theme);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  if (res.selectedModel) {
    state.selectedModel = res.selectedModel;
    els.modelLabel.textContent = formatModelName(res.selectedModel);
  }
  selectEffort(res.selectedEffort || "");
  connectHost();

  const paramKey = new URLSearchParams(location.search).get("chat");
  const initialKey = (paramKey && state.chatHistory[paramKey] ? paramKey : null) || res.lastChatKey;
  if (initialKey && state.chatHistory[initialKey]) {
    loadChat(initialKey);
  } else {
    renderHistoryList();
    renderReferences();
  }
});
