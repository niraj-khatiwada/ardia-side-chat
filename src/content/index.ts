import { closeCaptureOverlay, openCaptureOverlay } from "./captureOverlay";
import { openPageImageLightbox } from "./imageLightbox";
import { installSelectionPopover } from "./selectionPopover";

declare global {
  interface Window {
    __ardiaContentInstalled?: boolean;
  }
}

if (!window.__ardiaContentInstalled) {
  window.__ardiaContentInstalled = true;
  installSelectionPopover();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "open_capture_overlay" && typeof msg.imageDataUrl === "string") {
      openCaptureOverlay(msg.imageDataUrl);
      sendResponse({ ok: true });
    } else if (msg?.type === "close_capture_overlay") {
      closeCaptureOverlay();
      sendResponse({ ok: true });
    } else if (msg?.type === "open_image_lightbox" && typeof msg.src === "string") {
      openPageImageLightbox(msg.src, typeof msg.name === "string" ? msg.name : "Preview");
      sendResponse({ ok: true });
    }
  });
}
