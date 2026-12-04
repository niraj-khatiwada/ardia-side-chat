(() => {
  if (window.__ardiaSelectionInstalled) return;
  window.__ardiaSelectionInstalled = true;

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    .btn {
      position: fixed;
      display: none;
      align-items: center;
      gap: 5px;
      padding: 5px 9px 5px 7px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(24, 24, 27, 0.92);
      backdrop-filter: blur(12px);
      color: #f4f4f5;
      font: 500 12px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
      cursor: pointer;
      pointer-events: auto;
      user-select: none;
      transition: transform 0.12s ease, background 0.12s ease;
    }
    .btn:hover {
      background: rgba(39, 39, 42, 0.98);
      transform: translateY(-1px);
    }
    .btn img {
      width: 15px;
      height: 15px;
      display: block;
    }
  `;

  const btn = document.createElement("button");
  btn.className = "btn";
  btn.type = "button";
  btn.title = "Attach to Ardia Side Chat";
  btn.innerHTML = `<img src="${chrome.runtime.getURL("icon.svg")}" alt="" /><span>Ask</span>`;

  shadow.appendChild(style);
  shadow.appendChild(btn);
  document.documentElement.appendChild(host);

  let currentText = "";

  function hideBtn() {
    btn.style.display = "none";
    currentText = "";
  }

  function updateFromSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideBtn();
      return;
    }
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable)) {
      hideBtn();
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 3) {
      hideBtn();
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideBtn();
      return;
    }
    currentText = text.slice(0, 4000);
    const left = Math.min(window.innerWidth - 76, Math.max(8, rect.right + 6));
    const top = Math.min(window.innerHeight - 36, Math.max(8, rect.bottom + 6));
    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;
    btn.style.display = "inline-flex";
  }

  document.addEventListener("mouseup", () => setTimeout(updateFromSelection, 10));
  document.addEventListener("keyup", () => setTimeout(updateFromSelection, 10));
  document.addEventListener("scroll", hideBtn, true);
  document.addEventListener("mousedown", (e) => {
    if (e.target !== host) hideBtn();
  });

  btn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentText) return;
    chrome.runtime.sendMessage({
      type: "attach_selection",
      text: currentText,
      title: document.title || "",
      url: location.href,
    });
    hideBtn();
    window.getSelection()?.removeAllRanges();
  });
})();
