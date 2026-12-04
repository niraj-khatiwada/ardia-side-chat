import React, { useState } from "react";
import type { ChatMessage, WorkMeta, WorkStep } from "../shared/types";
import { CHECK_SVG, COPY_SVG, renderMarkdown } from "../shared/markdown";
import { CheckIcon, ChevronRightIcon, CopyIcon } from "./Icons";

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
        {steps.map((s, idx) => (
          <div key={idx} className="work-step">
            <span className="work-step-name">{s.name}</span>
            {s.detail && <span className="work-step-detail">{s.detail}</span>}
            {s.status && <span className="work-step-badge">{s.status}</span>}
          </div>
        ))}
      </div>
    </div>
  );
};

interface ChatMessagesProps {
  messages: ChatMessage[];
  liveWork?: { summary: string; steps: WorkStep[] } | null;
  streamingText?: string | null;
  onPreviewImage?: (src: string, name?: string) => void;
}

export const ChatMessages: React.FC<ChatMessagesProps> = ({ messages, liveWork, streamingText, onPreviewImage }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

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

  return (
    <div className="messages" onClick={handleBubbleClick}>
      {messages.map((m, idx) => (
        <React.Fragment key={idx}>
          {m.workMeta && m.workMeta.summary && (
            <WorkGroupView summary={m.workMeta.summary} steps={m.workMeta.steps || []} />
          )}
          <div className={`msg ${m.role}`}>
            {m.role === "user" ? (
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
                          onClick={() => a.previewUrl && onPreviewImage?.(a.previewUrl, a.name)}
                        />
                      ))}
                  </div>
                )}
                {m.text}
              </div>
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
                </div>
              </>
            )}
          </div>
        </React.Fragment>
      ))}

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
