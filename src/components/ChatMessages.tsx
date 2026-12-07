import React, { useState } from "react";
import type { ChatMessage, TabContext, WorkStep } from "../shared/types";
import { CHECK_SVG, COPY_SVG, renderMarkdown } from "../shared/markdown";
import { CheckIcon, ChevronRightIcon, CopyIcon, FocusTabIcon, PencilIcon, RefreshIcon } from "./Icons";

interface WorkGroupViewProps {
  summary: string;
  steps: WorkStep[];
  running?: boolean;
}

export const WorkGroupView: React.FC<WorkGroupViewProps> = ({ summary, steps, running = false }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`work-group ${running ? "running" : ""} ${expanded ? "expanded" : ""}`}>
      <button type="button" className="work-toggle" onClick={() => setExpanded((v) => !v)}>
        <span className="work-dot" />
        <span className="work-label">{summary}</span>
        <ChevronRightIcon />
      </button>
      <div className="work-steps">
        {steps.map((s, idx) => {
          const cleanDetail =
            s.detail && s.detail.trim().toLowerCase() !== s.name.trim().toLowerCase() ? s.detail.trim() : "";
          const extraUrls = (s.urls || []).filter((u) => u !== s.url);
          return (
            <div key={idx} className="work-step-block">
              <div className="work-step">
                <span className="work-step-name">{s.name}</span>
                {s.url ? (
                  <a
                    className="work-step-detail work-step-link"
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    title={s.url}
                  >
                    {s.url.replace(/^https?:\/\//i, "")}
                  </a>
                ) : cleanDetail ? (
                  <span className="work-step-detail" title={cleanDetail}>
                    {cleanDetail}
                  </span>
                ) : null}
                {s.status && <span className="work-step-badge">{s.status}</span>}
              </div>
              {extraUrls.length > 0 && (
                <div className="work-step-sources">
                  {extraUrls.map((u) => {
                    let label = u.replace(/^https?:\/\//i, "");
                    try {
                      label = new URL(u).hostname.replace(/^www\./, "");
                    } catch {}
                    return (
                      <a key={u} className="work-step-source-pill" href={u} target="_blank" rel="noreferrer" title={u}>
                        {label}
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface ChatMessagesProps {
  messages: ChatMessage[];
  liveWork?: { summary: string; steps: WorkStep[] } | null;
  streamingText?: string | null;
  isStreaming?: boolean;
  onPreviewImage?: (src: string, name?: string) => void;
  onRegenerate?: (assistantMsgIndex: number) => void;
  onEditMessage?: (userMsgIndex: number, newText: string) => void;
  isTabOpen?: (tab: TabContext) => boolean;
  onFocusTab?: (tab: TabContext) => boolean | void;
}

export const ChatMessages: React.FC<ChatMessagesProps> = ({
  messages,
  liveWork,
  streamingText,
  isStreaming = false,
  onPreviewImage,
  onRegenerate,
  onEditMessage,
  isTabOpen,
  onFocusTab,
}) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const handleBubbleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const codeBtn = (e.target as HTMLElement).closest(".code-copy-btn") as HTMLButtonElement | null;
    if (codeBtn) {
      const code = codeBtn.parentElement?.querySelector("code")?.textContent || "";
      navigator.clipboard.writeText(code).then(() => {
        codeBtn.innerHTML = CHECK_SVG;
        setTimeout(() => {
          codeBtn.innerHTML = COPY_SVG;
        }, 1400);
      });
    }
  };

  const getAttachedTabs = (m: ChatMessage): TabContext[] => {
    const list: TabContext[] = [];
    if (m.tabContext?.url) list.push(m.tabContext);
    for (const et of m.extraTabs || []) {
      if (et?.url && !list.some((x) => x.url === et.url)) list.push(et);
    }
    return list;
  };

  return (
    <div className="messages" onClick={handleBubbleClick}>
      {messages.map((m, idx) => {
        const attachedTabs = m.role === "user" ? getAttachedTabs(m) : [];
        return (
          <React.Fragment key={idx}>
            {m.workMeta && m.workMeta.summary && (
              <WorkGroupView summary={m.workMeta.summary} steps={m.workMeta.steps || []} />
            )}
            <div className={`msg ${m.role}`}>
              {m.role === "user" ? (
                <>
                  {attachedTabs.length > 0 && (
                    <div className="msg-sent-tabs">
                      {attachedTabs.slice(0, 2).map((t) => {
                        const open = Boolean(isTabOpen?.(t));
                        return (
                          <div key={t.url} className="msg-sent-tab-group">
                            {open && onFocusTab && (
                              <button
                                type="button"
                                className="msg-sent-tab-focus"
                                title={`Focus open tab: ${t.title || t.domain}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onFocusTab(t);
                                }}
                              >
                                <FocusTabIcon />
                              </button>
                            )}
                            <a
                              className="msg-sent-tab-pill"
                              href={t.url}
                              target="_blank"
                              rel="noreferrer"
                              title={open ? `Focus open tab: ${t.title || t.url}` : (t.title || t.url)}
                              onClick={(e) => {
                                if (open && onFocusTab && onFocusTab(t)) {
                                  e.preventDefault();
                                }
                              }}
                            >
                              {t.favIconUrl && <img src={t.favIconUrl} alt="" />}
                              <span>{t.title || t.domain}</span>
                            </a>
                          </div>
                        );
                      })}
                      {attachedTabs.length > 2 && (
                        <span className="msg-sent-tab-pill" title={attachedTabs.slice(2).map((t) => t.title).join("\n")}>
                          +{attachedTabs.length - 2} tabs
                        </span>
                      )}
                    </div>
                  )}

                  {editingIdx === idx ? (
                    <div className="msg-edit-box">
                      <textarea
                        className="msg-edit-textarea"
                        value={editDraft}
                        autoFocus
                        rows={2}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setEditingIdx(null);
                          } else if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            const trimmed = editDraft.trim();
                            if (trimmed && onEditMessage) {
                              setEditingIdx(null);
                              onEditMessage(idx, trimmed);
                            }
                          }
                        }}
                      />
                      <div className="msg-edit-actions">
                        <button type="button" className="mini-ghost-btn" onClick={() => setEditingIdx(null)}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="mini-save-btn"
                          onClick={() => {
                            const trimmed = editDraft.trim();
                            if (trimmed && onEditMessage) {
                              setEditingIdx(null);
                              onEditMessage(idx, trimmed);
                            }
                          }}
                        >
                          Save & Send
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="msg-bubble">
                        {m.attachments && m.attachments.some((a) => a.previewUrl) && (
                          <div className="msg-image-grid">
                            {m.attachments
                              .filter((a) => a.previewUrl)
                              .map((a, i) => (
                                <img
                                  key={i}
                                  src={a.previewUrl}
                                  alt={a.name}
                                  className="msg-attached-img"
                                  style={{ cursor: "zoom-in" }}
                                  onClick={() => a.previewUrl && onPreviewImage?.(a.previewUrl, a.displayName || a.name)}
                                />
                              ))}
                          </div>
                        )}
                        {m.text}
                      </div>
                      <div className="msg-actions">
                        <button
                          type="button"
                          className="msg-copy-btn"
                          title={copiedIdx === idx ? "Copied" : "Copy message"}
                          onClick={() => {
                            navigator.clipboard.writeText(m.text || "").then(() => {
                              setCopiedIdx(idx);
                              setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1400);
                            });
                          }}
                        >
                          {copiedIdx === idx ? <CheckIcon /> : <CopyIcon />}
                        </button>
                        {onEditMessage && !isStreaming && (
                          <button
                            type="button"
                            className="msg-copy-btn"
                            title="Edit & re-run prompt"
                            onClick={() => {
                              setEditingIdx(idx);
                              setEditDraft(m.text);
                            }}
                          >
                            <PencilIcon />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="msg-bubble" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />
                  <div className="msg-actions">
                    <button
                      type="button"
                      className="msg-copy-btn"
                      title="Copy message"
                      onClick={() => {
                        navigator.clipboard.writeText(m.text);
                        setCopiedIdx(idx);
                        setTimeout(() => setCopiedIdx(null), 1400);
                      }}
                    >
                      {copiedIdx === idx ? <CheckIcon /> : <CopyIcon />}
                    </button>
                    {onRegenerate && !isStreaming && (
                      <button
                        type="button"
                        className="msg-copy-btn"
                        title="Regenerate with current model & effort"
                        onClick={() => onRegenerate(idx)}
                      >
                        <RefreshIcon />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </React.Fragment>
        );
      })}

      {liveWork && <WorkGroupView summary={liveWork.summary} steps={liveWork.steps} running />}

      {streamingText !== null && streamingText !== undefined && (
        <div className="msg assistant">
          <div
            className="msg-bubble is-streaming"
            dangerouslySetInnerHTML={{ __html: streamingText ? renderMarkdown(streamingText) : "" }}
          />
        </div>
      )}
    </div>
  );
};
