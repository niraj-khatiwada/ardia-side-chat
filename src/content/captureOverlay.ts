// Iris-inspired Capture & Annotation Overlay for Ardia Chat (Shadow DOM + Native Canvas)

type Point = { x: number; y: number };
type Rect = { x: number; y: number; width: number; height: number };
type Tool = "pen" | "arrow" | "line" | "rect" | "circle";
type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface Annotation {
  tool: Tool;
  color: string;
  points: Point[];
}

const COLORS = [
  { label: "Blue", value: "#4285f4" },
  { label: "Red", value: "#ff5c5c" },
  { label: "Green", value: "#34d399" },
  { label: "White", value: "#ffffff" },
] as const;

const HANDLES: Array<{ id: Handle; rx: number; ry: number; cursor: string }> = [
  { id: "nw", rx: 0, ry: 0, cursor: "nwse-resize" },
  { id: "n", rx: 0.5, ry: 0, cursor: "ns-resize" },
  { id: "ne", rx: 1, ry: 0, cursor: "nesw-resize" },
  { id: "e", rx: 1, ry: 0.5, cursor: "ew-resize" },
  { id: "se", rx: 1, ry: 1, cursor: "nwse-resize" },
  { id: "s", rx: 0.5, ry: 1, cursor: "ns-resize" },
  { id: "sw", rx: 0, ry: 1, cursor: "nesw-resize" },
  { id: "w", rx: 0, ry: 0.5, cursor: "ew-resize" },
];

const STROKE_WIDTH = 3;
const MIN_SEL = 16;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function drawAnnotation(ctx: CanvasRenderingContext2D, ann: Annotation, scale = 1): void {
  const pts = ann.points;
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = STROKE_WIDTH * scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const a = pts[0];
  const b = pts[pts.length - 1];

  if (ann.tool === "pen") {
    ctx.beginPath();
    ctx.moveTo(pts[0].x * scale, pts[0].y * scale);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * scale, pts[i].y * scale);
    }
    ctx.stroke();
  } else if (ann.tool === "line") {
    ctx.beginPath();
    ctx.moveTo(a.x * scale, a.y * scale);
    ctx.lineTo(b.x * scale, b.y * scale);
    ctx.stroke();
  } else if (ann.tool === "rect") {
    const x = Math.min(a.x, b.x) * scale;
    const y = Math.min(a.y, b.y) * scale;
    const w = Math.abs(b.x - a.x) * scale;
    const h = Math.abs(b.y - a.y) * scale;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4 * scale);
    ctx.stroke();
  } else if (ann.tool === "circle") {
    const cx = ((a.x + b.x) / 2) * scale;
    const cy = ((a.y + b.y) / 2) * scale;
    const rx = (Math.abs(b.x - a.x) / 2) * scale;
    const ry = (Math.abs(b.y - a.y) / 2) * scale;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ann.tool === "arrow") {
    const x1 = a.x * scale;
    const y1 = a.y * scale;
    const x2 = b.x * scale;
    const y2 = b.y * scale;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 12 * scale;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

let activeOverlayCleanup: (() => void) | null = null;

export function closeCaptureOverlay(): void {
  if (activeOverlayCleanup) {
    activeOverlayCleanup();
    activeOverlayCleanup = null;
  }
}

export function openCaptureOverlay(imageDataUrl: string): void {
  closeCaptureOverlay();

  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; user-select: none; }
    .root { position: fixed; inset: 0; cursor: crosshair; overflow: hidden; }
    .bg-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
    .scrim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.48); pointer-events: none; }
    .draw-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .hint {
      position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
      background: rgba(20, 21, 26, 0.88); backdrop-filter: blur(14px); color: #f4f4f5;
      border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 999px;
      padding: 7px 14px; font-size: 12.5px; font-weight: 500; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      pointer-events: none;
    }
    .sel-box {
      position: absolute; display: none; border: 1.5px solid #4285f4;
      box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.45) inset;
      pointer-events: none;
    }
    .dim-badge {
      position: absolute; top: -24px; left: 0;
      background: rgba(20, 21, 26, 0.9); color: #e4e4e7; font-size: 11px; font-weight: 600;
      padding: 2px 7px; border-radius: 6px; white-space: nowrap;
    }
    .handle {
      position: absolute; width: 10px; height: 10px; border-radius: 999px;
      background: #ffffff; border: 2px solid #4285f4; transform: translate(-50%, -50%);
      pointer-events: auto;
    }
    .toolbar {
      position: fixed; display: none; align-items: center; gap: 4px;
      background: rgba(22, 23, 28, 0.94); backdrop-filter: blur(18px);
      border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 14px;
      padding: 6px 8px; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
      pointer-events: auto;
    }
    .t-btn {
      width: 30px; height: 30px; border: none; border-radius: 8px; background: transparent;
      color: #d4d4d8; display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; transition: background 0.12s ease, color 0.12s ease;
    }
    .t-btn:hover { background: rgba(255, 255, 255, 0.1); color: #ffffff; }
    .t-btn.active { background: rgba(66, 133, 244, 0.25); color: #669df6; }
    .t-btn svg { width: 16px; height: 16px; }
    .t-sep { width: 1px; height: 18px; background: rgba(255, 255, 255, 0.14); margin: 0 3px; }
    .c-dot {
      width: 18px; height: 18px; border-radius: 999px; border: 2px solid transparent;
      cursor: pointer; padding: 0; margin: 0 2px; transition: transform 0.12s ease;
    }
    .c-dot:hover { transform: scale(1.12); }
    .c-dot.active { border-color: #ffffff; box-shadow: 0 0 0 2px rgba(66, 133, 244, 0.7); }
    .attach-btn {
      border: none; background: #4285f4; color: #ffffff; font-size: 12px; font-weight: 600;
      padding: 6px 12px; border-radius: 9px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
      margin-left: 2px;
    }
    .attach-btn:hover { background: #3367d6; }
    .attach-btn svg { width: 14px; height: 14px; }
  `;

  const root = document.createElement("div");
  root.className = "root";
  root.innerHTML = `
    <img class="bg-img" src="${imageDataUrl}" alt="" />
    <div class="scrim"></div>
    <div class="sel-box"><div class="dim-badge"></div></div>
    <canvas class="draw-canvas"></canvas>
    <div class="hint">Drag to select area · Esc to cancel</div>
    <div class="toolbar">
      <button class="t-btn active" data-tool="pen" title="Pen (P)">
        <svg viewBox="0 0 20 20" fill="none"><path d="M13.5 3.5l3 3-9.5 9.5H4v-3l9.5-9.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
      </button>
      <button class="t-btn" data-tool="arrow" title="Arrow (A)">
        <svg viewBox="0 0 20 20" fill="none"><path d="M5 15L15 5m0 0H8.5m6.5 0v6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="t-btn" data-tool="line" title="Line (L)">
        <svg viewBox="0 0 20 20" fill="none"><path d="M4.5 15.5l11-11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button class="t-btn" data-tool="rect" title="Rectangle (R)">
        <svg viewBox="0 0 20 20" fill="none"><rect x="4" y="5" width="12" height="10" rx="1.8" stroke="currentColor" stroke-width="1.5"/></svg>
      </button>
      <button class="t-btn" data-tool="circle" title="Circle (C)">
        <svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="6" stroke="currentColor" stroke-width="1.5"/></svg>
      </button>
      <div class="t-sep"></div>
      <div class="colors" style="display:flex;align-items:center;"></div>
      <div class="t-sep"></div>
      <button class="t-btn" data-action="undo" title="Undo (Cmd+Z)">
        <svg viewBox="0 0 20 20" fill="none"><path d="M6 8.5H3.5V6M4 8.5a6 6 0 1 1 1.5 6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="t-btn" data-action="cancel" title="Cancel (Esc)">
        <svg viewBox="0 0 20 20" fill="none"><path d="M5.5 5.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <button class="attach-btn" data-action="attach" title="Attach to Ardia Chat (Enter)">
        <svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>Attach</span>
      </button>
    </div>
  `;

  shadow.appendChild(style);
  shadow.appendChild(root);
  document.documentElement.appendChild(host);

  const scrim = root.querySelector(".scrim") as HTMLDivElement;
  const selBox = root.querySelector(".sel-box") as HTMLDivElement;
  const dimBadge = root.querySelector(".dim-badge") as HTMLDivElement;
  const canvas = root.querySelector(".draw-canvas") as HTMLCanvasElement;
  const hint = root.querySelector(".hint") as HTMLDivElement;
  const toolbar = root.querySelector(".toolbar") as HTMLDivElement;
  const colorsEl = root.querySelector(".colors") as HTMLDivElement;

  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d")!;

  let phase: "select" | "annotate" = "select";
  let selection: Rect | null = null;
  let currentTool: Tool = "pen";
  let currentColor: string = COLORS[0].value;
  const annotations: Annotation[] = [];
  let activeAnn: Annotation | null = null;

  let dragStart: Point | null = null;
  let resizeState: { handle: Handle; pointer: Point; start: Rect } | null = null;

  // Add color dots
  for (const c of COLORS) {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `c-dot ${c.value === currentColor ? "active" : ""}`;
    dot.style.background = c.value;
    dot.title = c.label;
    dot.addEventListener("click", (e) => {
      e.stopPropagation();
      currentColor = c.value;
      colorsEl.querySelectorAll(".c-dot").forEach((el) => el.classList.toggle("active", el === dot));
    });
    colorsEl.appendChild(dot);
  }

  // Add 8 resize handles
  for (const h of HANDLES) {
    const el = document.createElement("div");
    el.className = "handle";
    el.style.left = `${h.rx * 100}%`;
    el.style.top = `${h.ry * 100}%`;
    el.style.cursor = h.cursor;
    el.addEventListener("mousedown", (e) => {
      if (!selection) return;
      e.stopPropagation();
      e.preventDefault();
      resizeState = { handle: h.id, pointer: { x: e.clientX, y: e.clientY }, start: { ...selection } };
    });
    selBox.appendChild(el);
  }

  function redrawCanvas() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const ann of annotations) {
      drawAnnotation(ctx, ann, dpr);
    }
  }

  function updateSelectionUI() {
    if (!selection) {
      selBox.style.display = "none";
      scrim.style.display = "block";
      toolbar.style.display = "none";
      return;
    }
    scrim.style.display = "none";
    selBox.style.display = "block";
    selBox.style.left = `${selection.x}px`;
    selBox.style.top = `${selection.y}px`;
    selBox.style.width = `${selection.width}px`;
    selBox.style.height = `${selection.height}px`;
    dimBadge.textContent = `${Math.round(selection.width)} × ${Math.round(selection.height)}`;

    if (phase === "annotate") {
      hint.style.display = "none";
      toolbar.style.display = "flex";
      const tbW = toolbar.offsetWidth || 360;
      const tbH = toolbar.offsetHeight || 44;
      const left = clamp(selection.x + selection.width - tbW, 12, W - tbW - 12);
      const below = selection.y + selection.height + 10;
      const top = below + tbH < H - 10 ? below : Math.max(12, selection.y - tbH - 10);
      toolbar.style.left = `${left}px`;
      toolbar.style.top = `${top}px`;
    }
  }

  function setTool(t: Tool) {
    currentTool = t;
    toolbar.querySelectorAll("[data-tool]").forEach((el) => {
      el.classList.toggle("active", (el as HTMLElement).dataset.tool === t);
    });
  }

  function cleanup() {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    host.remove();
    activeOverlayCleanup = null;
    chrome.runtime.sendMessage({ type: "capture_closed" }, () => {
      void chrome.runtime.lastError;
    });
  }

  async function attachCapture() {
    if (!selection || selection.width < MIN_SEL || selection.height < MIN_SEL) return;
    const img = new Image();
    img.onload = () => {
      const scaleX = img.naturalWidth / W;
      const scaleY = img.naturalHeight / H;
      const rawW = Math.max(1, Math.round(selection!.width * scaleX));
      const rawH = Math.max(1, Math.round(selection!.height * scaleY));
      // Keep captures crisp while staying comfortably under Chrome Native Messaging's 1MB limit
      const maxDim = 1600;
      const downscale = Math.min(1, maxDim / Math.max(rawW, rawH));
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(rawW * downscale));
      out.height = Math.max(1, Math.round(rawH * downscale));
      const octx = out.getContext("2d")!;
      octx.drawImage(
        img,
        Math.round(selection!.x * scaleX),
        Math.round(selection!.y * scaleY),
        rawW,
        rawH,
        0,
        0,
        out.width,
        out.height
      );
      octx.save();
      octx.scale(downscale, downscale);
      octx.translate(-selection!.x * scaleX, -selection!.y * scaleY);
      for (const ann of annotations) {
        drawAnnotation(octx, ann, scaleX);
      }
      octx.restore();

      const dataUrl = out.toDataURL("image/jpeg", 0.85);
      chrome.runtime.sendMessage({ type: "capture_complete", dataUrl });
      cleanup();
    };
    img.src = imageDataUrl;
  }

  toolbar.addEventListener("mousedown", (e) => e.stopPropagation());
  toolbar.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => setTool((btn as HTMLElement).dataset.tool as Tool));
  });
  toolbar.querySelector('[data-action="undo"]')?.addEventListener("click", () => {
    annotations.pop();
    redrawCanvas();
  });
  toolbar.querySelector('[data-action="cancel"]')?.addEventListener("click", cleanup);
  toolbar.querySelector('[data-action="attach"]')?.addEventListener("click", () => { void attachCapture(); });

  root.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const p = { x: e.clientX, y: e.clientY };
    if (phase === "select") {
      dragStart = p;
      selection = { x: p.x, y: p.y, width: 0, height: 0 };
      updateSelectionUI();
    } else if (phase === "annotate" && selection) {
      const inside =
        p.x >= selection.x &&
        p.x <= selection.x + selection.width &&
        p.y >= selection.y &&
        p.y <= selection.y + selection.height;
      if (inside) {
        activeAnn = { tool: currentTool, color: currentColor, points: [p, p] };
        annotations.push(activeAnn);
        redrawCanvas();
      }
    }
  });

  function onMouseMove(e: MouseEvent) {
    const p = { x: clamp(e.clientX, 0, W), y: clamp(e.clientY, 0, H) };
    if (resizeState) {
      const { handle, pointer, start } = resizeState;
      const dx = p.x - pointer.x;
      const dy = p.y - pointer.y;
      let { x, y, width, height } = start;
      if (handle.includes("w")) {
        const nx = clamp(x + dx, 0, x + width - MIN_SEL);
        width += x - nx;
        x = nx;
      }
      if (handle.includes("e")) {
        width = clamp(width + dx, MIN_SEL, W - x);
      }
      if (handle.includes("n")) {
        const ny = clamp(y + dy, 0, y + height - MIN_SEL);
        height += y - ny;
        y = ny;
      }
      if (handle.includes("s")) {
        height = clamp(height + dy, MIN_SEL, H - y);
      }
      selection = { x, y, width, height };
      updateSelectionUI();
      return;
    }

    if (phase === "select" && dragStart) {
      selection = {
        x: Math.min(dragStart.x, p.x),
        y: Math.min(dragStart.y, p.y),
        width: Math.abs(p.x - dragStart.x),
        height: Math.abs(p.y - dragStart.y),
      };
      updateSelectionUI();
      return;
    }

    if (phase === "annotate" && activeAnn) {
      if (activeAnn.tool === "pen") {
        activeAnn.points.push(p);
      } else {
        activeAnn.points[1] = p;
      }
      redrawCanvas();
    }
  }

  function onMouseUp() {
    if (resizeState) {
      resizeState = null;
      return;
    }
    if (phase === "select" && dragStart) {
      dragStart = null;
      if (selection && selection.width >= MIN_SEL && selection.height >= MIN_SEL) {
        phase = "annotate";
        updateSelectionUI();
      } else {
        selection = null;
        updateSelectionUI();
      }
      return;
    }
    if (activeAnn) {
      activeAnn = null;
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      annotations.pop();
      redrawCanvas();
      return;
    }
    if (phase !== "annotate") return;
    const k = e.key.toLowerCase();
    if (k === "p" || k === "d") { e.preventDefault(); setTool("pen"); }
    else if (k === "a") { e.preventDefault(); setTool("arrow"); }
    else if (k === "l") { e.preventDefault(); setTool("line"); }
    else if (k === "r") { e.preventDefault(); setTool("rect"); }
    else if (k === "c") { e.preventDefault(); setTool("circle"); }
    else if (e.key === "Enter") { e.preventDefault(); void attachCapture(); }
  }

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("keydown", onKeyDown, true);
  activeOverlayCleanup = cleanup;
}
