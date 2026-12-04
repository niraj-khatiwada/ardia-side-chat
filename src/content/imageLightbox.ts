let activeLightboxCleanup: (() => void) | null = null;

export function openPageImageLightbox(src: string, name = "Preview"): void {
  if (activeLightboxCleanup) {
    activeLightboxCleanup();
    activeLightboxCleanup = null;
  }

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
    @keyframes lbFade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes lbZoom { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
    .backdrop {
      position: fixed; inset: 0;
      background: rgba(12, 13, 18, 0.78);
      backdrop-filter: blur(14px);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 28px; cursor: zoom-out;
      animation: lbFade 0.16s ease-out;
    }
    .frame {
      position: relative; max-width: 90vw; max-height: 86vh;
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      cursor: default;
      animation: lbZoom 0.18s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .img {
      max-width: 90vw; max-height: 80vh;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
      object-fit: contain;
      display: block;
    }
    .caption {
      font-size: 12px; color: rgba(244, 244, 245, 0.78);
      background: rgba(24, 24, 27, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 999px; padding: 4px 12px;
    }
  `;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  const frame = document.createElement("div");
  frame.className = "frame";
  const img = document.createElement("img");
  img.className = "img";
  img.src = src;
  img.alt = name;
  const caption = document.createElement("div");
  caption.className = "caption";
  caption.textContent = `${name} · Click outside or press Esc to close`;

  frame.appendChild(img);
  frame.appendChild(caption);
  backdrop.appendChild(frame);
  shadow.appendChild(style);
  shadow.appendChild(backdrop);
  document.documentElement.appendChild(host);

  const cleanup = () => {
    window.removeEventListener("keydown", onKey, true);
    host.remove();
    activeLightboxCleanup = null;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    }
  };

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) cleanup();
  });
  window.addEventListener("keydown", onKey, true);
  activeLightboxCleanup = cleanup;
}
