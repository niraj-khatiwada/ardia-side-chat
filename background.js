chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("setPanelBehavior error:", error));

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === "open_fullpage") {
    const qs = msg.chatKey ? `?chat=${encodeURIComponent(msg.chatKey)}` : "";
    chrome.tabs.create({ url: chrome.runtime.getURL(`fullpage.html${qs}`) }, (tab) => {
      if (tab?.id) {
        chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {});
      }
    });
  } else if (msg?.type === "attach_selection" && msg.text) {
    const selection = { text: msg.text, title: msg.title || "", url: msg.url || "", ts: Date.now() };
    if (sender?.tab?.windowId) {
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {});
    }
    chrome.storage.local.set({ pendingSelection: selection });
    chrome.runtime.sendMessage({ type: "selection_attached", selection }).catch(() => {});
  }
});
