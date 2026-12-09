import { isUrlBlocked, normalizeBlockedWebsites } from "../shared/siteBlock";
import { closeCaptureOverlay, openCaptureOverlay } from "./captureOverlay";
import { openPageImageLightbox } from "./imageLightbox";
import { extractPageContextInPage } from "../shared/pageContext";
import { installSelectionPopover } from "./selectionPopover";

declare global {
  interface Window {
    __ardiaContentInstalled?: boolean;
  }
}

if (!window.__ardiaContentInstalled) {
  window.__ardiaContentInstalled = true;
  let blockedWebsites: string[] = [];
  chrome.storage.local.get(["settings"], (res) => {
    blockedWebsites = normalizeBlockedWebsites(
      (res?.settings as { blockedWebsites?: unknown } | undefined)?.blockedWebsites
    );
    if (isUrlBlocked(location.href, blockedWebsites)) closeCaptureOverlay();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      blockedWebsites = normalizeBlockedWebsites(
        (changes.settings.newValue as { blockedWebsites?: unknown } | undefined)?.blockedWebsites
      );
      if (isUrlBlocked(location.href, blockedWebsites)) closeCaptureOverlay();
    }
  });

  installSelectionPopover();

  // On agent-owned background research tabs, keep target="_blank" links in the same tab
  // so clicking links like "View More" never spawns foreground popup tabs that steal focus.
  let agentTabGuardEnabled = false;
  const enableAgentGuard = () => {
    if (agentTabGuardEnabled) return;
    agentTabGuardEnabled = true;
    document.addEventListener(
      "click",
      (e) => {
        const target = e.target as Element | null;
        const anchor = target?.closest?.("a[target]") as HTMLAnchorElement | null;
        if (anchor && anchor.target && anchor.target !== "_self") {
          anchor.setAttribute("target", "_self");
        }
      },
      true
    );
  };

  chrome.runtime.sendMessage({ type: "check_agent_tab_guard" }, (resp?: { isAgentTab?: boolean }) => {
    if (chrome.runtime.lastError) return;
    if (resp?.isAgentTab) enableAgentGuard();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "set_agent_tab_guard" && msg.enabled) {
      enableAgentGuard();
      sendResponse({ ok: true });
    } else if (msg?.type === "get_page_context") {
      if (isUrlBlocked(location.href, blockedWebsites)) {
        sendResponse({ ok: false, blocked: true });
        return;
      }
      sendResponse({ ok: true, ...extractPageContextInPage() });
    } else if (msg?.type === "open_capture_overlay" && typeof msg.imageDataUrl === "string") {
      if (isUrlBlocked(location.href, blockedWebsites)) {
        closeCaptureOverlay();
        sendResponse({ ok: false, blocked: true });
        return;
      }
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
