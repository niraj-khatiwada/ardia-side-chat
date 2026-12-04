import React, { useEffect, useRef, useState } from "react";
import type { ModelInfo } from "../shared/types";
import { formatModelName } from "../shared/constants";
import { BrainIcon, ChevronDownIcon, ModelIcon } from "./Icons";

interface ModelEffortPickerProps {
  models: ModelInfo[];
  selectedModel: string;
  selectedEffort: string;
  onSelectModel: (modelId: string) => void;
  onSelectEffort: (effort: string) => void;
  totalTokens?: number;
  showContextRing?: boolean;
}

export const ModelEffortPicker: React.FC<ModelEffortPickerProps> = ({
  models,
  selectedModel,
  selectedEffort,
  onSelectModel,
  onSelectEffort,
  totalTokens = 0,
  showContextRing = false,
}) => {
  const [openMenu, setOpenMenu] = useState<"model" | "effort" | "context" | null>(null);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = () => setOpenMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  useEffect(() => {
    if (openMenu === "model") {
      setQuery("");
      setTimeout(() => searchRef.current?.focus(), 0);
    }
  }, [openMenu]);

  const currentObj = models.find((m) => m.id === selectedModel) || null;
  const variants = currentObj?.variants || [];
  const limit = currentObj?.contextLimit || 200000;
  const pct = Math.min(100, Math.round((totalTokens / limit) * 100));
  const circumference = 2 * Math.PI * 7;
  const dashOffset = circumference * (1 - Math.min(1, totalTokens / limit));
  const ringColor = pct >= 80 ? "#ef4444" : pct >= 55 ? "#f59e0b" : "var(--text-secondary)";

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
    <>
      <div className="model-picker-wrap">
        <button
          className="model-btn"
          type="button"
          title="Select OpenCode model"
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenu(openMenu === "model" ? null : "model");
          }}
        >
          <ModelIcon />
          <span className="model-label">{currentObj?.name || formatModelName(selectedModel)}</span>
          <ChevronDownIcon />
        </button>

        {openMenu === "model" && (
          <div className="dropdown-menu dropdown-up" role="menu" onClick={(e) => e.stopPropagation()}>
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
              {filtered.length === 0 ? (
                <div className="dropdown-empty">No matching models</div>
              ) : (
                filtered.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`dropdown-item ${m.id === selectedModel ? "active" : ""}`}
                    onClick={() => {
                      onSelectModel(m.id);
                      setOpenMenu(null);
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

      {variants.length > 0 && (
        <div className="effort-picker-wrap">
          <button
            className="effort-btn"
            type="button"
            title="Reasoning effort"
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenu(openMenu === "effort" ? null : "effort");
            }}
          >
            <BrainIcon />
            <span>{selectedEffort ? selectedEffort.charAt(0).toUpperCase() + selectedEffort.slice(1) : "Auto"}</span>
          </button>

          {openMenu === "effort" && (
            <div className="dropdown-menu dropdown-up effort-menu" role="menu" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-list">
                {["", ...variants].map((v) => (
                  <button
                    key={v || "auto"}
                    type="button"
                    className={`dropdown-item ${v === selectedEffort ? "active" : ""}`}
                    onClick={() => {
                      onSelectEffort(v);
                      setOpenMenu(null);
                    }}
                  >
                    {v ? v.charAt(0).toUpperCase() + v.slice(1) : "Auto"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {showContextRing && (
        <div className="context-picker-wrap">
          <button
            className="context-ring-wrap"
            type="button"
            title={`${totalTokens.toLocaleString()} / ${limit.toLocaleString()} tokens (${pct}%)`}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenu(openMenu === "context" ? null : "context");
            }}
          >
            <svg className="context-ring" viewBox="0 0 20 20" aria-hidden="true">
              <circle className="context-ring-bg" cx="10" cy="10" r="7" />
              <circle
                className="context-ring-fill"
                cx="10"
                cy="10"
                r="7"
                style={{ strokeDashoffset: dashOffset, stroke: ringColor }}
              />
            </svg>
          </button>

          {openMenu === "context" && (
            <div className="dropdown-menu dropdown-up context-menu" role="dialog" onClick={(e) => e.stopPropagation()}>
              <div className="context-pop-title">Context Window</div>
              <div className="context-pop-value">
                {totalTokens.toLocaleString()} / {limit.toLocaleString()} tokens
              </div>
              <div className="context-pop-sub">{pct}% of context window used</div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
