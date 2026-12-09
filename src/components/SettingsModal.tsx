import React, { useEffect, useRef, useState } from "react";
import type {
  AppSettings,
  BrowserModePreference,
  HostStatus,
  ModelInfo,
  QuickPrompt,
  ThemeMode,
} from "../shared/types";
import { formatModelName } from "../shared/constants";
import {
  DEFAULT_SHORTCUTS,
  eventToShortcut,
  formatShortcutKeys,
  type ShortcutAction,
} from "../shared/shortcuts";
import { normalizeBlockedWebsites } from "../shared/siteBlock";
import { ChevronDownIcon, CloseIcon, PencilIcon } from "./Icons";

interface SearchableModelSelectProps {
  models: ModelInfo[];
  value: string;
  emptyLabel: string;
  onChange: (nextId: string) => void;
}

const SearchableModelSelect: React.FC<SearchableModelSelectProps> = ({
  models,
  value,
  emptyLabel,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTimeout(() => searchRef.current?.focus(), 0);
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const current = models.find((m) => m.id === value);
  const triggerText = value
    ? `${current?.name || formatModelName(value)} (${current?.provider || value.split("/")[0]})`
    : emptyLabel;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? models.filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          formatModelName(m.id).toLowerCase().includes(q)
      )
    : models;

  return (
    <div ref={wrapRef} className="settings-model-select">
      <button
        type="button"
        className="setting-input settings-model-trigger"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="settings-model-trigger-text">{triggerText}</span>
        <ChevronDownIcon />
      </button>

      {open && (
        <div className="dropdown-menu settings-model-menu" role="menu">
          <div className="dropdown-search-wrap">
            <input
              ref={searchRef}
              className="dropdown-search"
              type="text"
              placeholder="Search models..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="dropdown-list">
            {(!q || emptyLabel.toLowerCase().includes(q)) && (
              <button
                type="button"
                className={`dropdown-item ${value === "" ? "active" : ""}`}
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                <span>{emptyLabel}</span>
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="dropdown-empty">No matching models</div>
            ) : (
              filtered.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`dropdown-item ${m.id === value ? "active" : ""}`}
                  onClick={() => {
                    onChange(m.id);
                    setOpen(false);
                  }}
                >
                  <span>{m.name || formatModelName(m.id)}</span>
                  <span className="dropdown-item-sub">{m.provider || m.id.split("/")[0]}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: "general" | "ai" | "shortcuts" | "blocked";
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  quickPrompts: QuickPrompt[];
  onUpdateQuickPrompts: (next: QuickPrompt[]) => void;
  models: ModelInfo[];
  hostStatus?: HostStatus;
  showStatusPills?: boolean;
  showDeleteAll?: boolean;
  onDeleteAllChats?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  initialTab,
  settings,
  onSaveSettings,
  quickPrompts,
  onUpdateQuickPrompts,
  models,
  hostStatus,
  showStatusPills = false,
  showDeleteAll = false,
  onDeleteAllChats,
}) => {
  const [activeTab, setActiveTab] = useState<"general" | "ai" | "shortcuts" | "blocked">(initialTab || "general");
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [qpLabel, setQpLabel] = useState("");
  const [qpPrompt, setQpPrompt] = useState("");
  const [dragFrom, setDragFrom] = useState<number>(-1);
  const [dragOver, setDragOver] = useState<number>(-1);
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);
  const [blockInput, setBlockInput] = useState("");

  React.useEffect(() => {
    if (open) {
      setDraft(settings);
      setEditingIdx(null);
      setRecordingAction(null);
      setBlockInput("");
      if (initialTab) setActiveTab(initialTab);
    }
  }, [open, settings, initialTab]);

  useEffect(() => {
    if (!open || !recordingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingAction(null);
        return;
      }
      const captured = eventToShortcut(e);
      if (!captured) return;
      setDraft((prev) => ({
        ...prev,
        shortcuts: {
          ...prev.shortcuts,
          [recordingAction]: captured,
        },
      }));
      setRecordingAction(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, recordingAction]);

  if (!open) return null;

  // Effective browser group: host-confirmed status wins, then explicit preference.
  // Unknown (host offline, auto) keeps legacy Ardia UI visible.
  const effectiveBrowserGroup =
    hostStatus?.browserGroup ??
    (draft.browserMode === "non-ardia" || draft.browserMode === "ardia" ? draft.browserMode : null);
  const showAutoCloseBrowseTabs = effectiveBrowserGroup !== "non-ardia";

  const chatModelObj = models.find((m) => m.id === draft.defaultModel) || null;
  const chatVariants = draft.defaultModel ? chatModelObj?.variants || [] : [];
  const selModelObj = models.find((m) => m.id === draft.selectionModel) || null;
  const selVariants = draft.selectionModel ? selModelObj?.variants || [] : [];

  const openEditor = (idx: number) => {
    setEditingIdx(idx);
    if (idx >= 0 && quickPrompts[idx]) {
      setQpLabel(quickPrompts[idx].label);
      setQpPrompt(quickPrompts[idx].prompt);
    } else {
      setQpLabel("");
      setQpPrompt("");
    }
  };

  const saveQuickPrompt = () => {
    const label = qpLabel.trim();
    const prompt = qpPrompt.trim();
    if (!label || !prompt) return;
    const next = quickPrompts.slice();
    if (editingIdx !== null && editingIdx >= 0 && next[editingIdx]) {
      next[editingIdx] = { ...next[editingIdx], label, prompt };
    } else {
      next.push({ id: `qp-${Date.now()}`, label, prompt });
    }
    onUpdateQuickPrompts(next);
    setEditingIdx(null);
  };

  const deleteQuickPrompt = (idx: number) => {
    const next = quickPrompts.filter((_, i) => i !== idx);
    onUpdateQuickPrompts(next);
    if (editingIdx === idx) setEditingIdx(null);
  };

  const addBlockedRules = () => {
    const added = normalizeBlockedWebsites(blockInput);
    if (added.length === 0) return;
    const merged = normalizeBlockedWebsites([...(draft.blockedWebsites || []), ...added]);
    setDraft({ ...draft, blockedWebsites: merged });
    setBlockInput("");
  };

  const removeBlockedRule = (rule: string) => {
    setDraft({
      ...draft,
      blockedWebsites: (draft.blockedWebsites || []).filter((r) => r !== rule),
    });
  };

  const handleDrop = (targetIdx: number) => {
    setDragOver(-1);
    if (dragFrom < 0 || dragFrom === targetIdx) return;
    const next = quickPrompts.slice();
    const [moved] = next.splice(dragFrom, 1);
    next.splice(targetIdx, 0, moved);
    onUpdateQuickPrompts(next);
    setDragFrom(-1);
  };

  return (
    <div
      className="settings-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-sheet">
        <div className="settings-header">
          <span className="settings-title">Settings</span>
          <div className="settings-header-right">
            {showStatusPills &&
              hostStatus?.connected &&
              (!hostStatus.opencodeAvailable || !hostStatus.browserToolsAvailable) && (
                <div className="setting-status-row">
                  <span
                    className={`status-pill ${
                      !hostStatus.opencodeAvailable || hostStatus.browserGroup === "ardia" ? "warn" : ""
                    }`}
                    title={
                      !hostStatus.opencodeAvailable
                        ? "OpenCode CLI was not found — chat cannot run until it is installed."
                        : hostStatus.browserGroup === "ardia"
                          ? "Ardia CLI was not found — live browser control is unavailable; chat still works."
                          : "Live browser control (ardia CLI) is only available in the Ardia browser; chat, selection and capture work normally."
                    }
                  >
                    CLI is not available
                  </span>
                </div>
              )}
            <button className="icon-btn" type="button" title="Close settings" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            className={`settings-tab ${activeTab === "general" ? "active" : ""}`}
            onClick={() => setActiveTab("general")}
          >
            General
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === "ai" ? "active" : ""}`}
            onClick={() => setActiveTab("ai")}
          >
            AI & Prompts
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === "shortcuts" ? "active" : ""}`}
            onClick={() => setActiveTab("shortcuts")}
          >
            Shortcuts
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === "blocked" ? "active" : ""}`}
            onClick={() => setActiveTab("blocked")}
          >
            Blocked Sites
          </button>
        </div>

        <div className="settings-body">
          {activeTab === "general" && (
            <div className="settings-pane">
              <label className="setting-field">
                <span className="setting-label">Theme</span>
                <select
                  className="setting-input setting-select"
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemeMode })}
                >
                  <option value="system">System (Default)</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="setting-field">
                <span className="setting-label">Browser Mode</span>
                <select
                  className="setting-input setting-select"
                  value={draft.browserMode || "auto"}
                  onChange={(e) => setDraft({ ...draft, browserMode: e.target.value as BrowserModePreference })}
                >
                  <option value="auto">Auto (detect)</option>
                  <option value="ardia">Ardia</option>
                  <option value="non-ardia">Non-Ardia (other Chromium browsers)</option>
                </select>
                <span className="setting-hint">
                  Ardia group gets live browser control via the ardia CLI. Non-Ardia browsers use chat, selection, and capture only.
                </span>
              </label>

              <label className="setting-field">
                <span className="setting-label">Working Directory</span>
                <input
                  className="setting-input"
                  type="text"
                  placeholder="~/ardia-side-chat"
                  value={draft.cwd}
                  onChange={(e) => setDraft({ ...draft, cwd: e.target.value })}
                />
              </label>

              <label className="setting-toggle">
                <span>
                  <span className="setting-label">Attach Active Tab by Default</span>
                  <span className="setting-hint">Include current page title & URL with new chats</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.includeTabByDefault}
                  onChange={(e) => setDraft({ ...draft, includeTabByDefault: e.target.checked })}
                />
              </label>

              <label className="setting-toggle">
                <span>
                  <span className="setting-label">Text Selection Quick Prompt UI</span>
                  <span className="setting-hint">Show floating icon when highlighting text on webpages</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.textSelectionPopup}
                  onChange={(e) => setDraft({ ...draft, textSelectionPopup: e.target.checked })}
                />
              </label>

              <label className="setting-toggle">
                <span>
                  <span className="setting-label">Notify When Done in Background</span>
                  <span className="setting-hint">Send a macOS notification if the chat isn&apos;t focused</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.notifyWhenDone}
                  onChange={(e) => setDraft({ ...draft, notifyWhenDone: e.target.checked })}
                />
              </label>

              {showAutoCloseBrowseTabs && (
                <label className="setting-toggle">
                  <span>
                    <span className="setting-label">Auto-Close Research Tabs</span>
                    <span className="setting-hint">Automatically close background tabs opened by ardia browse when done</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.autoCloseBrowseTabs !== false}
                    onChange={(e) => setDraft({ ...draft, autoCloseBrowseTabs: e.target.checked })}
                  />
                </label>
              )}

              <label className="setting-toggle">
                <span>
                  <span className="setting-label">Isolate Chat per Tab</span>
                  <span className="setting-hint">Keep a separate conversation for each tab while replies run in the background</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.isolateChatPerTab !== false}
                  onChange={(e) => setDraft({ ...draft, isolateChatPerTab: e.target.checked })}
                />
              </label>

              {showDeleteAll && onDeleteAllChats && (
                <div className="danger-zone">
                  <button
                    className="danger-full-btn"
                    type="button"
                    onClick={() => {
                      if (window.confirm("Delete all saved conversations in Chat? This cannot be undone.")) {
                        onDeleteAllChats();
                        onClose();
                      }
                    }}
                  >
                    Delete All Conversations
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "ai" && (
            <div className="settings-pane">
              <div className="setting-field">
                <span className="setting-label">Default Model (Chat)</span>
                <div className="model-effort-row">
                  <SearchableModelSelect
                    models={models}
                    value={draft.defaultModel}
                    emptyLabel="Auto (Last Selected)"
                    onChange={(nextId) => {
                      const nextVars = models.find((m) => m.id === nextId)?.variants || [];
                      setDraft({
                        ...draft,
                        defaultModel: nextId,
                        defaultEffort: nextVars.includes(draft.defaultEffort) ? draft.defaultEffort : "",
                      });
                    }}
                  />
                  {draft.defaultModel && chatVariants.length > 0 && (
                    <select
                      className="setting-input setting-select effort-inline-select"
                      title="Default Reasoning Effort"
                      value={draft.defaultEffort}
                      onChange={(e) => setDraft({ ...draft, defaultEffort: e.target.value })}
                    >
                      <option value="">Auto</option>
                      {chatVariants.map((v) => (
                        <option key={v} value={v}>
                          {v.charAt(0).toUpperCase() + v.slice(1)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="setting-field">
                <span className="setting-label">Default Model (Text Selection UI)</span>
                <div className="model-effort-row">
                  <SearchableModelSelect
                    models={models}
                    value={draft.selectionModel}
                    emptyLabel="Default Model (Chat)"
                    onChange={(nextId) => {
                      const nextVars = models.find((m) => m.id === nextId)?.variants || [];
                      setDraft({
                        ...draft,
                        selectionModel: nextId,
                        selectionEffort: nextVars.includes(draft.selectionEffort) ? draft.selectionEffort : "",
                      });
                    }}
                  />
                  {draft.selectionModel && selVariants.length > 0 && (
                    <select
                      className="setting-input setting-select effort-inline-select"
                      title="Text Selection Reasoning Effort"
                      value={draft.selectionEffort}
                      onChange={(e) => setDraft({ ...draft, selectionEffort: e.target.value })}
                    >
                      <option value="">Auto</option>
                      {selVariants.map((v) => (
                        <option key={v} value={v}>
                          {v.charAt(0).toUpperCase() + v.slice(1)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <label className="setting-field">
                <span className="setting-label">OpenCode Agent (Optional)</span>
                <input
                  className="setting-input"
                  type="text"
                  placeholder="Leave blank for default"
                  value={draft.agent}
                  onChange={(e) => setDraft({ ...draft, agent: e.target.value })}
                />
              </label>

              <div className="setting-field">
                <span className="setting-label">Quick Prompts</span>
                <div className="qp-list">
                  {quickPrompts.map((qp, idx) => (
                    <div
                      key={qp.id}
                      className={`qp-item ${dragFrom === idx ? "dragging" : ""} ${dragOver === idx ? "drag-over" : ""}`}
                      draggable
                      onDragStart={(e) => {
                        setDragFrom(idx);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDragFrom(-1);
                        setDragOver(-1);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragFrom !== idx) setDragOver(idx);
                      }}
                      onDragLeave={() => setDragOver(-1)}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDrop(idx);
                      }}
                    >
                      <span className="qp-drag-handle" title="Drag to reorder">⋮⋮</span>
                      <div className="qp-item-meta">
                        <div className="qp-item-label">{qp.label}</div>
                        <div className="qp-item-prompt">{qp.prompt}</div>
                      </div>
                      <div className="qp-item-actions">
                        <button type="button" className="qp-edit-btn" title="Edit quick prompt" onClick={() => openEditor(idx)}>
                          <PencilIcon />
                        </button>
                        <button type="button" className="pill-close" title="Delete quick prompt" onClick={() => deleteQuickPrompt(idx)}>
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {editingIdx !== null ? (
                  <div className="qp-editor-card">
                    <div className="qp-editor-heading">{editingIdx >= 0 ? "Edit Quick Prompt" : "New Quick Prompt"}</div>
                    <input
                      className="setting-input"
                      type="text"
                      placeholder="Title (e.g. Fix grammar)"
                      value={qpLabel}
                      autoFocus
                      onChange={(e) => setQpLabel(e.target.value)}
                    />
                    <textarea
                      className="setting-input qp-textarea"
                      rows={2}
                      placeholder="Prompt instruction..."
                      value={qpPrompt}
                      onChange={(e) => setQpPrompt(e.target.value)}
                    />
                    <div className="qp-editor-actions">
                      <button className="mini-ghost-btn" type="button" onClick={() => setEditingIdx(null)}>
                        Cancel
                      </button>
                      <button className="mini-save-btn" type="button" onClick={saveQuickPrompt}>
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <button className="mini-add-btn" type="button" onClick={() => openEditor(-1)}>
                    + Add Quick Prompt
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === "shortcuts" && (
            <div className="settings-pane">
              <div className="shortcut-section">
                <div className="shortcut-section-header">
                  <span className="setting-label">Browser Shortcut (Managed by Browser)</span>
                </div>
                <div className="shortcut-row">
                  <div className="shortcut-meta">
                    <div className="shortcut-name">Open Side Panel</div>
                    <div className="shortcut-desc">
                      Your browser controls this global shortcut in Extension Shortcuts or browser settings.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="shortcut-link-btn"
                    onClick={() => {
                      chrome.tabs.create({ url: "chrome://extensions/shortcuts" }).catch(() => {});
                    }}
                  >
                    Open Shortcut Settings
                  </button>
                </div>
              </div>

              <div className="shortcut-section">
                <div className="shortcut-section-header">
                  <span className="setting-label">App Shortcuts</span>
                  <button
                    type="button"
                    className="shortcut-reset-btn"
                    onClick={() => {
                      setRecordingAction(null);
                      setDraft({ ...draft, shortcuts: { ...DEFAULT_SHORTCUTS } });
                    }}
                  >
                    Reset Defaults
                  </button>
                </div>
                {(
                  [
                    {
                      action: "newChat" as const,
                      label: "New Chat",
                      desc: "Start a fresh conversation in SidePanel or Full-Page",
                    },
                    {
                      action: "openFullPage" as const,
                      label: "Open in Full Page",
                      desc: "Expand the current SidePanel chat into a full workspace tab",
                    },
                    {
                      action: "switchConversation" as const,
                      label: "Switch Conversation",
                      desc: "Toggle recent chats (↑ / ↓ / Enter) or focus chat search",
                    },
                    {
                      action: "capture" as const,
                      label: "Capture & Annotate Area",
                      desc: "Start or cancel region capture on the active webpage",
                    },
                  ]
                ).map((item) => {
                  const isRec = recordingAction === item.action;
                  const keys = formatShortcutKeys(draft.shortcuts?.[item.action] || DEFAULT_SHORTCUTS[item.action]);
                  return (
                    <div key={item.action} className="shortcut-row">
                      <div className="shortcut-meta">
                        <div className="shortcut-name">{item.label}</div>
                        <div className="shortcut-desc">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        className={`shortcut-record-btn ${isRec ? "recording" : ""}`}
                        title={isRec ? "Press modifier + key (Esc to cancel)" : "Click to change shortcut"}
                        onClick={() => setRecordingAction(isRec ? null : item.action)}
                      >
                        {isRec ? (
                          <span>Press shortcut…</span>
                        ) : (
                          <span className="shortcut-kbd-group">
                            {keys.map((k, idx) => (
                              <kbd key={idx} className="shortcut-kbd">{k}</kbd>
                            ))}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="shortcut-section">
                <div className="shortcut-section-header">
                  <span className="setting-label">Composer & Capture Reference</span>
                </div>
                {(
                  [
                    { name: "Send / New Line", desc: "Send message or insert a line break", keys: ["Return", "⇧ Return"] },
                    { name: "Quick Prompts", desc: "Insert a saved prompt template at start", keys: ["/", "↑ ↓", "Return"] },
                    { name: "Attach Open Tabs", desc: "Attach specific open tabs or @all", keys: ["@", "↑ ↓", "Return"] },
                    { name: "Paste Image", desc: "Attach an image from your clipboard", keys: ["⌘", "V"] },
                    { name: "Capture Overlay Tools", desc: "Pen, Arrow, Line, Rect, Circle · Undo · Attach", keys: ["P A L R C", "⌘ Z", "Return"] },
                  ]
                ).map((ref) => (
                  <div key={ref.name} className="shortcut-row">
                    <div className="shortcut-meta">
                      <div className="shortcut-name">{ref.name}</div>
                      <div className="shortcut-desc">{ref.desc}</div>
                    </div>
                    <span className="shortcut-kbd-group">
                      {ref.keys.map((k, idx) => (
                        <kbd key={idx} className="shortcut-kbd muted">{k}</kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "blocked" && (
            <div className="settings-pane">
              <div className="setting-field">
                <span className="setting-label">Block the Website</span>
                <span className="setting-hint">
                  Completely disables AI Chat, CLI access, Screen Capture, and Text Selection AI on matching sites.
                  Supports wildcards like <code>*.google.com</code> (blocks <code>drive.google.com</code>,{" "}
                  <code>maps.google.com</code>, etc.) or <code>*bank*</code>.
                </span>
                <div className="block-add-row">
                  <input
                    className="setting-input"
                    type="text"
                    placeholder="e.g. *.google.com or chase.com"
                    value={blockInput}
                    onChange={(e) => setBlockInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addBlockedRules();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="primary-btn block-add-btn"
                    disabled={!blockInput.trim()}
                    onClick={addBlockedRules}
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="blocked-list">
                {(draft.blockedWebsites || []).length === 0 ? (
                  <div className="blocked-empty">
                    No blocked websites yet. Add a domain or wildcard above, then click Save.
                  </div>
                ) : (
                  (draft.blockedWebsites || []).map((rule) => (
                    <div key={rule} className="blocked-item">
                      <div className="blocked-item-meta">
                        <span className="blocked-item-rule">{rule}</span>
                        <span className="blocked-item-kind">
                          {rule.startsWith("*.")
                            ? "Domain & all subdomains"
                            : rule.includes("*") || rule.includes("?")
                              ? "Wildcard pattern"
                              : "Exact site"}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="pill-close"
                        title={`Remove ${rule}`}
                        onClick={() => removeBlockedRule(rule)}
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="settings-footer">
          <button
            className="primary-btn"
            type="button"
            onClick={() => {
              onSaveSettings({
                ...draft,
                agent: draft.agent.trim(),
                cwd: draft.cwd.trim() || "~/ardia-side-chat",
              });
              onClose();
            }}
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
