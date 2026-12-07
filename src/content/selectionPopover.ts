import { DEFAULT_QUICK_PROMPTS } from "../shared/constants";
import { CHECK_SVG, COPY_SVG, escapeHtml, renderMarkdown } from "../shared/markdown";
import { isUrlBlocked, normalizeBlockedWebsites } from "../shared/siteBlock";
import type { QuickPrompt } from "../shared/types";

const CONTINUE_SVG = `<svg viewBox="0 0 24 24" fill="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2.75C6.89137 2.75 2.75 6.89137 2.75 12C2.75 13.4811 3.09753 14.8788 3.7148 16.1181C3.96254 16.6155 4.05794 17.2103 3.90163 17.7945L3.30602 20.0205C3.19663 20.4293 3.57066 20.8034 3.97949 20.694L6.20553 20.0984C6.78973 19.9421 7.38451 20.0375 7.88191 20.2852C9.12121 20.9025 10.5189 21.25 12 21.25C17.1086 21.25 21.25 17.1086 21.25 12C21.25 6.89137 17.1086 2.75 12 2.75ZM1.25 12C1.25 6.06294 6.06294 1.25 12 1.25C17.9371 1.25 22.75 6.06294 22.75 12C22.75 17.9371 17.9371 22.75 12 22.75C10.2817 22.75 8.65552 22.3463 7.21315 21.6279C6.99791 21.5207 6.77814 21.4979 6.59324 21.5474L4.3672 22.143C2.84337 22.5507 1.44927 21.1566 1.857 19.6328L2.4526 17.4068C2.50208 17.2219 2.47933 17.0021 2.37213 16.7869C1.65371 15.3445 1.25 13.7183 1.25 12ZM13.5574 8.77428L13.6652 8.84049C14.5468 9.38223 15.2815 9.8336 15.788 10.2603C16.3147 10.7039 16.75 11.2479 16.75 12C16.75 12.7521 16.3147 13.2961 15.788 13.7397C15.2815 14.1664 14.5469 14.6178 13.6652 15.1595L13.5574 15.2257C12.6647 15.7744 11.9203 16.2318 11.3103 16.4898C10.6827 16.7552 9.97712 16.905 9.31231 16.5028C8.66252 16.1096 8.4409 15.4216 8.34481 14.7348C8.24994 14.0568 8.24997 13.1547 8.25 12.0599V11.9401C8.24997 10.8453 8.24994 9.94316 8.34481 9.26518C8.4409 8.57844 8.66252 7.89039 9.31231 7.49723C9.97712 7.09498 10.6827 7.24485 11.3103 7.51022C11.9203 7.76818 12.6647 8.22564 13.5574 8.77428ZM10.0888 8.7806C10.038 8.81132 9.90939 8.90807 9.83033 9.47304C9.75178 10.0344 9.75 10.8303 9.75 12C9.75 13.1697 9.75178 13.9656 9.83033 14.527C9.90939 15.0919 10.038 15.1887 10.0888 15.2194C10.1255 15.2416 10.2427 15.3126 10.7261 15.1082C11.2182 14.9001 11.8651 14.5051 12.8269 13.9141C13.7753 13.3313 14.4116 12.9379 14.8217 12.5924C15.2219 12.2554 15.25 12.0924 15.25 12C15.25 11.9076 15.2219 11.7446 14.8217 11.4076C14.4116 11.0621 13.7753 10.6687 12.8269 10.0859C11.8651 9.49491 11.2182 9.0999 10.7261 8.89178C10.2427 8.68738 10.1255 8.75837 10.0888 8.7806Z" fill="currentColor"/></svg>`;

export function installSelectionPopover(): void {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:0;left:0;z-index:2147483646;pointer-events:none;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    :host {
      --brand-primary: #4285f4;
      --brand-hover: #3367d6;
      --brand-mid: #669df6;
      --brand-soft: #aecbfa;
      --brand-glow: rgba(66, 133, 244, 0.28);
    }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
    *::-webkit-scrollbar { width: 4px; height: 4px; }
    *::-webkit-scrollbar-track { background: transparent; }
    *::-webkit-scrollbar-thumb { background: rgba(128, 128, 136, 0.28); border-radius: 999px; }
    *::-webkit-scrollbar-thumb:hover { background: rgba(128, 128, 136, 0.48); }

    .dot-btn {
      position: fixed;
      display: none;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border-radius: 999px;
      border: 1px solid rgba(15, 23, 42, 0.14);
      background: rgba(255, 255, 255, 0.96);
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.16);
      cursor: pointer;
      pointer-events: auto;
      transform: scale(0.68);
      opacity: 0.9;
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease, box-shadow 0.2s ease;
    }
    .dot-btn:hover { transform: scale(1.12); opacity: 1; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.24); }
    .dot-btn img { width: 15px; height: 15px; display: block; }

    @keyframes popIn { from { opacity: 0; transform: translateY(-4px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes ardiaGradientFlow { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
    @keyframes ardiaStreamFade { from { opacity: 0.45; filter: blur(0.4px); } to { opacity: 1; filter: blur(0); } }
    @keyframes ardiaCaretPulse { 0%, 100% { opacity: 0.3; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.1); } }

    .popover {
      position: fixed;
      display: none;
      flex-direction: column;
      width: 310px;
      max-width: calc(100vw - 16px);
      background: rgba(255, 255, 255, 0.97);
      backdrop-filter: blur(20px);
      border: 1px solid rgba(15, 23, 42, 0.1);
      border-radius: 20px;
      box-shadow: 0 18px 44px rgba(15, 23, 42, 0.18);
      padding: 12px;
      color: #18181b;
      pointer-events: auto;
      gap: 8px;
      transform-origin: top left;
      animation: popIn 0.18s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .actions { display: flex; flex-direction: column; gap: 2px; }
    .action-item {
      display: flex; align-items: center; gap: 9px; width: 100%; border: none; background: transparent;
      color: #18181b; font-size: 13.5px; font-weight: 500; padding: 8px 9px; border-radius: 10px; cursor: pointer; text-align: left;
    }
    .action-item:hover { background: rgba(15, 23, 42, 0.06); }
    .action-item.primary { font-weight: 600; }
    .action-divider { height: 1px; background: rgba(15, 23, 42, 0.07); margin: 4px 6px; }
    .action-icon { width: 15px; height: 15px; opacity: 0.78; flex-shrink: 0; }

    .result-box { display: none; flex-direction: column; max-height: 260px; overflow-y: auto; gap: 10px; padding: 2px 4px; }
    .mini-msg { display: flex; flex-direction: column; gap: 3px; }
    .mini-msg.user { align-items: flex-end; }
    .mini-msg.assistant { align-items: flex-start; }
    .mini-bubble { font-size: 13px; line-height: 1.5; word-break: break-word; }
    .mini-msg.user .mini-bubble {
      background: var(--brand-primary); color: #ffffff; padding: 7px 11px;
      border-radius: 14px; border-bottom-right-radius: 4px; max-width: 88%; white-space: pre-wrap;
    }
    .mini-msg.assistant .mini-bubble { color: #18181b; max-width: 100%; }
    .mini-bubble p { margin: 0 0 6px; }
    .mini-bubble p:last-child { margin-bottom: 0; }
    .mini-bubble h1, .mini-bubble h2, .mini-bubble h3 { margin: 6px 0 4px; font-size: 13.5px; font-weight: 600; }
    .mini-bubble ul, .mini-bubble ol { margin: 4px 0 6px; padding-left: 16px; }
    .mini-bubble code { font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; background: rgba(15,23,42,0.07); padding: 1px 4px; border-radius: 4px; }
    .mini-bubble pre { background: #18181b; color: #f4f4f5; padding: 24px 10px 8px; border-radius: 8px; overflow-x: auto; font-size: 11.5px; margin: 6px 0; }
    .mini-bubble pre code { background: transparent; padding: 0; color: inherit; }
    .mini-bubble .code-block-wrap { position: relative; margin: 6px 0; }
    .mini-bubble .code-lang { position: absolute; top: 6px; left: 10px; font-family: ui-monospace, Menlo, monospace; font-size: 10px; color: #a1a1aa; }
    .mini-bubble .code-copy-btn { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; border: none; background: rgba(255,255,255,0.12); color: #e4e4e7; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
    .mini-bubble .code-copy-btn svg { width: 12px; height: 12px; }
    .mini-bubble blockquote { margin: 6px 0; padding: 3px 10px; border-left: 3px solid var(--brand-primary); background: rgba(66,133,244,0.06); border-radius: 0 6px 6px 0; color: #52525b; }
    .mini-bubble hr { border: none; border-top: 1px solid rgba(15,23,42,0.12); margin: 8px 0; }
    .mini-bubble a { color: var(--brand-primary); text-decoration: none; }
    .mini-bubble a:hover { text-decoration: underline; }
    .mini-bubble .md-table-wrap { width: 100%; overflow-x: auto; margin: 6px 0; border: 1px solid rgba(15,23,42,0.12); border-radius: 8px; }
    .mini-bubble table { width: 100%; border-collapse: collapse; font-size: 11.5px; text-align: left; }
    .mini-bubble thead { background: rgba(15,23,42,0.05); }
    .mini-bubble th, .mini-bubble td { padding: 5px 8px; border-bottom: 1px solid rgba(15,23,42,0.08); vertical-align: top; }
    .mini-bubble tbody tr:last-child td { border-bottom: none; }
    .mini-bubble.is-streaming > :last-child { animation: ardiaStreamFade 0.16s ease-out; }
    .mini-bubble.is-streaming:empty::after,
    .mini-bubble.is-streaming > :last-child::after {
      content: ""; display: inline-block; width: 7px; height: 7px; margin-left: 5px; border-radius: 50%; vertical-align: middle;
      background: linear-gradient(135deg, var(--brand-primary), var(--brand-soft));
      box-shadow: 0 0 8px var(--brand-glow); animation: ardiaCaretPulse 0.95s ease-in-out infinite;
    }
    .mini-bubble.is-streaming:empty::after { margin-left: 2px; }
    .copy-icon-btn {
      width: 22px; height: 22px; border: none; background: transparent; color: #71717a;
      display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; cursor: pointer;
    }
    .copy-icon-btn:hover { background: rgba(15, 23, 42, 0.06); color: #18181b; }
    .copy-icon-btn svg { width: 13px; height: 13px; }
    .copy-icon-btn.hidden { display: none; }

    .input-row {
      position: relative; display: flex; align-items: center; gap: 6px; background: #f4f4f5;
      border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 999px; padding: 4px 4px 4px 10px;
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .input-row.is-loading {
      border-color: rgba(66, 133, 244, 0.5);
      box-shadow: 0 0 0 2px rgba(66, 133, 244, 0.16), 0 4px 14px rgba(66, 133, 244, 0.18);
      background: linear-gradient(90deg, #f4f4f5, #eef4ff, #f4f4f5);
      background-size: 220% 100%; animation: ardiaGradientFlow 1.6s ease-in-out infinite;
    }
    .continue-btn {
      width: 26px; height: 26px; border-radius: 999px; border: none; background: rgba(66, 133, 244, 0.1);
      color: var(--brand-primary); display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0; padding: 0; transition: background 0.15s ease, transform 0.12s ease;
    }
    .continue-btn.hidden { display: none; }
    .continue-btn:hover { background: rgba(66, 133, 244, 0.18); transform: scale(1.06); }
    .continue-btn svg { width: 16px; height: 16px; display: block; }
    .input-row input { flex: 1; border: none; outline: none; background: transparent; font-size: 13px; color: #18181b; min-width: 0; }
    .input-row input::placeholder { color: #8c8c96; }
    .send-btn {
      width: 28px; height: 28px; border-radius: 999px; border: none; background: var(--brand-primary);
      color: #ffffff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0;
    }
    .send-btn:hover { background: var(--brand-hover); }
    .send-btn svg { width: 14px; height: 14px; }
  `;

  const dotBtn = document.createElement("button");
  dotBtn.className = "dot-btn";
  dotBtn.type = "button";
  dotBtn.title = "Ardia Chat";
  dotBtn.innerHTML = `<img src="${chrome.runtime.getURL("icon.svg")}" alt="" />`;

  const popover = document.createElement("div");
  popover.className = "popover";
  popover.innerHTML = `
    <div class="actions"></div>
    <div class="result-box"></div>
    <div class="input-row">
      <button type="button" class="continue-btn hidden" title="Continue in Ardia Chat">${CONTINUE_SVG}</button>
      <input type="text" class="inline-input" placeholder="What would you like to do?" />
      <button type="button" class="send-btn" title="Run">
        <svg viewBox="0 0 20 20" fill="none"><path d="M10 15V5.5m0 0L6 9.5m4-4 4 4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    </div>
  `;

  shadow.appendChild(style);
  shadow.appendChild(dotBtn);
  shadow.appendChild(popover);
  document.documentElement.appendChild(host);

  const actionsEl = popover.querySelector(".actions") as HTMLDivElement;
  const resultBox = popover.querySelector(".result-box") as HTMLDivElement;
  const inputRow = popover.querySelector(".input-row") as HTMLDivElement;
  const continueBtn = popover.querySelector(".continue-btn") as HTMLButtonElement;
  const inlineInput = popover.querySelector(".inline-input") as HTMLInputElement;
  const sendBtn = popover.querySelector(".send-btn") as HTMLButtonElement;

  let currentText = "";
  let anchorRect: DOMRect | null = null;
  let inlinePort: chrome.runtime.Port | null = null;
  let inlineSessionId: string | null = null;
  let inlineMessages: Array<{ role: "user" | "assistant"; text: string; tabContext?: unknown }> = [];
  let featureEnabled = true;
  let blockedWebsites: string[] = [];

  const isPageBlocked = () => isUrlBlocked(location.href, blockedWebsites);

  chrome.storage.local.get(["settings"], (res) => {
    const s = res?.settings as { textSelectionPopup?: boolean; blockedWebsites?: unknown } | undefined;
    featureEnabled = s?.textSelectionPopup !== false;
    blockedWebsites = normalizeBlockedWebsites(s?.blockedWebsites);
    if (!featureEnabled || isPageBlocked()) hideAll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      const s = changes.settings.newValue as { textSelectionPopup?: boolean; blockedWebsites?: unknown } | undefined;
      featureEnabled = s?.textSelectionPopup !== false;
      blockedWebsites = normalizeBlockedWebsites(s?.blockedWebsites);
      if (!featureEnabled || isPageBlocked()) hideAll();
    }
  });

  function hideAll() {
    dotBtn.style.display = "none";
    popover.style.display = "none";
    inputRow.classList.remove("is-loading");
    continueBtn.classList.add("hidden");
    inlineSessionId = null;
    inlineMessages = [];
    if (inlinePort) {
      try { inlinePort.postMessage({ type: "abort" }); inlinePort.disconnect(); } catch {}
      inlinePort = null;
    }
  }

  function appendMiniMsg(role: "user" | "assistant", text: string) {
    const wrap = document.createElement("div");
    wrap.className = `mini-msg ${role}`;
    const bubble = document.createElement("div");
    bubble.className = "mini-bubble";
    if (role === "user") bubble.textContent = text;
    else bubble.innerHTML = text ? renderMarkdown(text) : "";
    wrap.appendChild(bubble);
    let copyBtn: HTMLButtonElement | null = null;
    if (role === "assistant") {
      copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = `copy-icon-btn${text ? "" : " hidden"}`;
      copyBtn.title = "Copy";
      copyBtn.innerHTML = COPY_SVG;
      copyBtn.addEventListener("click", () => {
        navigator.clipboard.writeText(bubble.innerText || "");
        if (copyBtn) {
          copyBtn.innerHTML = CHECK_SVG;
          setTimeout(() => { if (copyBtn) copyBtn.innerHTML = COPY_SVG; }, 1200);
        }
      });
      wrap.appendChild(copyBtn);
    }
    resultBox.appendChild(wrap);
    resultBox.scrollTop = resultBox.scrollHeight;
    return { bubble, copyBtn };
  }

  function attachToSideChat() {
    if (!currentText || isPageBlocked()) return;
    chrome.runtime.sendMessage({
      type: "attach_selection",
      text: currentText,
      title: document.title || "",
      url: location.href,
    });
    hideAll();
    window.getSelection()?.removeAllRanges();
  }

  function runInlinePrompt(promptText: string, displayLabel?: string) {
    if (!promptText || !currentText || isPageBlocked()) return;
    actionsEl.style.display = "none";
    resultBox.style.display = "flex";
    inlineInput.value = "";

    const userLabel = displayLabel || promptText;
    const isFirstTurn = inlineMessages.length === 0;
    appendMiniMsg("user", userLabel);
    let domain = "";
    try { domain = new URL(location.href).hostname.replace(/^www\./, ""); } catch {}
    const storedUserText = isFirstTurn && currentText ? `${promptText}\n\n“${currentText}”` : promptText;
    inlineMessages.push({
      role: "user",
      text: storedUserText,
      tabContext: isFirstTurn ? { title: document.title || domain, url: location.href, domain } : null,
    });

    const { bubble: assistantBubble, copyBtn } = appendMiniMsg("assistant", "");
    assistantBubble.classList.add("is-streaming");
    inputRow.classList.add("is-loading");
    let targetText = "";
    let shownLen = 0;
    let rafId: number | null = null;

    const tickReveal = () => {
      rafId = null;
      if (shownLen >= targetText.length) return;
      const rem = targetText.length - shownLen;
      const step = Math.max(8, Math.ceil(rem * 0.16));
      shownLen = Math.min(targetText.length, shownLen + step);
      assistantBubble.innerHTML = renderMarkdown(targetText.slice(0, shownLen));
      resultBox.scrollTop = resultBox.scrollHeight;
      if (shownLen < targetText.length) rafId = requestAnimationFrame(tickReveal);
    };

    const flushAll = () => {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      shownLen = targetText.length;
      if (targetText) {
        assistantBubble.innerHTML = renderMarkdown(targetText);
        resultBox.scrollTop = resultBox.scrollHeight;
      }
    };

    if (inlinePort) {
      try { inlinePort.disconnect(); } catch {}
    }
    inlinePort = chrome.runtime.connect({ name: "ardia-inline-prompt" });
    inlinePort.onMessage.addListener((msg) => {
      if (msg.type === "session" && msg.sessionId) {
        inlineSessionId = msg.sessionId;
      } else if (msg.type === "delta") {
        targetText += msg.text || "";
        if (rafId === null && shownLen < targetText.length) rafId = requestAnimationFrame(tickReveal);
      } else if (msg.type === "done") {
        flushAll();
        assistantBubble.classList.remove("is-streaming");
        inputRow.classList.remove("is-loading");
        if (targetText) {
          inlineMessages.push({ role: "assistant", text: targetText });
          if (copyBtn) copyBtn.classList.remove("hidden");
          continueBtn.classList.remove("hidden");
        }
      } else if (msg.type === "error") {
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        assistantBubble.classList.remove("is-streaming");
        inputRow.classList.remove("is-loading");
        assistantBubble.innerHTML = `<p style="color:#b91c1c;">Error: ${escapeHtml(msg.message || "Failed")}</p>`;
      }
    });
    inlinePort.postMessage({
      type: "run_inline",
      sessionId: inlineSessionId,
      prompt: promptText,
      selectedText: currentText,
      tabContext: { title: document.title || "", url: location.href },
    });
  }

  function openPopover() {
    if (!featureEnabled || isPageBlocked()) { hideAll(); return; }
    dotBtn.style.display = "none";
    actionsEl.style.display = "flex";
    resultBox.style.display = "none";
    resultBox.innerHTML = "";
    continueBtn.classList.add("hidden");
    inlineSessionId = null;
    inlineMessages = [];
    inlineInput.value = "";

    chrome.storage.local.get(["quickPrompts"], (res) => {
      const prompts: QuickPrompt[] =
        Array.isArray(res.quickPrompts) && res.quickPrompts.length > 0
          ? (res.quickPrompts as QuickPrompt[])
          : DEFAULT_QUICK_PROMPTS;

      actionsEl.innerHTML = "";
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "action-item primary";
      addBtn.innerHTML = `<img class="action-icon" src="${chrome.runtime.getURL("icon.svg")}" alt="" /><span>Add to chat</span>`;
      addBtn.addEventListener("click", attachToSideChat);
      actionsEl.appendChild(addBtn);

      const div = document.createElement("div");
      div.className = "action-divider";
      actionsEl.appendChild(div);

      for (const qp of prompts) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "action-item";
        b.innerHTML = `<svg class="action-icon" viewBox="0 0 20 20" fill="none"><path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6L10 3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><span>${escapeHtml(qp.label)}</span>`;
        b.addEventListener("click", () => runInlinePrompt(qp.prompt, qp.label));
        actionsEl.appendChild(b);
      }
    });

    const left = Math.min(window.innerWidth - 322, Math.max(8, (anchorRect?.right || 100) - 40));
    const top = Math.min(window.innerHeight - 260, Math.max(8, (anchorRect?.bottom || 100) + 8));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.style.display = "flex";
  }

  function updateFromSelection() {
    if (!featureEnabled || isPageBlocked()) { dotBtn.style.display = "none"; return; }
    if (popover.style.display === "flex") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) { dotBtn.style.display = "none"; return; }
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable)) {
      dotBtn.style.display = "none";
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 3) { dotBtn.style.display = "none"; return; }
    const range = sel.getRangeAt(0);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    const rect = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) { dotBtn.style.display = "none"; return; }
    currentText = text.slice(0, 4000);
    anchorRect = rect;
    dotBtn.style.left = `${Math.min(window.innerWidth - 32, Math.max(8, rect.right + 2))}px`;
    dotBtn.style.top = `${Math.min(window.innerHeight - 32, Math.max(8, rect.bottom - 6))}px`;
    dotBtn.style.display = "inline-flex";
  }

  document.addEventListener("mouseup", () => setTimeout(updateFromSelection, 10));
  document.addEventListener("keyup", () => setTimeout(updateFromSelection, 10));
  document.addEventListener("mousedown", (e) => { if (e.target !== host) hideAll(); });
  dotBtn.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
  dotBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); openPopover(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && popover.style.display === "flex") hideAll(); });

  continueBtn.addEventListener("click", () => {
    if (isPageBlocked()) { hideAll(); return; }
    const firstUser = inlineMessages.find((m) => m.role === "user")?.text || "Continued chat";
    const title = firstUser.slice(0, 32) + (firstUser.length > 32 ? "…" : "");
    chrome.runtime.sendMessage({
      type: "continue_in_chat",
      sessionId: inlineSessionId,
      title,
      messages: inlineMessages.slice(),
    });
    hideAll();
    window.getSelection()?.removeAllRanges();
  });

  const submitInline = () => {
    const q = inlineInput.value.trim();
    if (q) runInlinePrompt(q);
  };
  sendBtn.addEventListener("click", submitInline);
  inlineInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submitInline(); } });
}
