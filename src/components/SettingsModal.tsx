import React, { useEffect, useRef, useState } from "react";
import type { AppSettings, HostStatus, ModelInfo, QuickPrompt, ThemeMode } from "../shared/types";
import { formatModelName } from "../shared/constants";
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
  const [activeTab, setActiveTab] = useState<"general" | "ai">("general");
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [qpLabel, setQpLabel] = useState("");
  const [qpPrompt, setQpPrompt] = useState("");
  const [dragFrom, setDragFrom] = useState<number>(-1);
  const [dragOver, setDragOver] = useState<number>(-1);

  React.useEffect(() => {
    if (open) {
      setDraft(settings);
      setEditingIdx(null);
    }
  }, [open, settings]);

  if (!open) return null;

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
            {showStatusPills && hostStatus && (
              <div className="setting-status-row">
                <span className={`status-pill ${hostStatus.opencodeAvailable ? "ok" : "warn"}`}>
                  {hostStatus.opencodeAvailable ? "OpenCode ready" : "OpenCode missing"}
                </span>
                <span className={`status-pill ${hostStatus.ardiaAvailable ? "ok" : "warn"}`}>
                  {hostStatus.ardiaAvailable ? "Ardia CLI ready" : "Ardia CLI missing"}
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
        </div>

        <div className="settings-body">
          {activeTab === "general" ? (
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

              {showDeleteAll && onDeleteAllChats && (
                <div className="danger-zone">
                  <button
                    className="danger-full-btn"
                    type="button"
                    onClick={() => {
                      if (window.confirm("Delete all saved conversations in Ardia Chat? This cannot be undone.")) {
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
          ) : (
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
