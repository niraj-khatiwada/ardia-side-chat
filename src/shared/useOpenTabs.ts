import { useCallback, useEffect, useState } from "react";
import type { TabContext } from "./types";

interface LiveTab {
  id: number;
  windowId: number;
  url: string;
}

function normalizeNoHash(url: string): string {
  const idx = url.indexOf("#");
  return idx >= 0 ? url.slice(0, idx) : url;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function useOpenTabs() {
  const [openTabs, setOpenTabs] = useState<LiveTab[]>([]);

  const refreshOpenTabs = useCallback(async () => {
    try {
      const tabs = await chrome.tabs.query({});
      const mapped: LiveTab[] = tabs
        .filter((t): t is chrome.tabs.Tab & { id: number; windowId: number; url: string } =>
          typeof t.id === "number" && typeof t.windowId === "number" && typeof t.url === "string"
        )
        .map((t) => ({ id: t.id, windowId: t.windowId, url: t.url }));
      setOpenTabs(mapped);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshOpenTabs();
    const onCreated = () => { void refreshOpenTabs(); };
    const onRemoved = () => { void refreshOpenTabs(); };
    const onUpdated = (_tabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.url || info.status === "complete") void refreshOpenTabs();
    };
    chrome.tabs.onCreated.addListener(onCreated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onCreated.removeListener(onCreated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [refreshOpenTabs]);

  const findOpenTab = useCallback(
    (target: TabContext): LiveTab | null => {
      if (!target?.url) return null;
      if (typeof target.id === "number") {
        const exactBoth = openTabs.find((t) => t.id === target.id && t.url === target.url);
        if (exactBoth) return exactBoth;
      }
      const exactUrl = openTabs.find((t) => t.url === target.url);
      if (exactUrl) return exactUrl;

      const noHash = normalizeNoHash(target.url);
      const hashMatch = openTabs.find((t) => normalizeNoHash(t.url) === noHash);
      if (hashMatch) return hashMatch;

      if (typeof target.id === "number") {
        const targetHost = getHostname(target.url);
        const idHostMatch = openTabs.find((t) => t.id === target.id && targetHost && getHostname(t.url) === targetHost);
        if (idHostMatch) return idHostMatch;
      }
      return null;
    },
    [openTabs]
  );

  const isTabOpen = useCallback((target: TabContext) => Boolean(findOpenTab(target)), [findOpenTab]);

  const focusTab = useCallback(
    (target: TabContext): boolean => {
      const found = findOpenTab(target);
      if (!found) return false;
      chrome.tabs.update(found.id, { active: true }).catch(() => {});
      chrome.windows.update(found.windowId, { focused: true }).catch(() => {});
      return true;
    },
    [findOpenTab]
  );

  return { isTabOpen, focusTab };
}
