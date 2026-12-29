// Exposes a small, fixed API to the page. The page never gets Node access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pvDesktop", {
  version: 20,
  focusApp: () => ipcRenderer.invoke("app:focus"),
  attention: () => ipcRenderer.invoke("app:attention"),
  rescueSpam: (cfg) => ipcRenderer.invoke("imap:rescue-spam", cfg),
  testInbox: (cfg) => ipcRenderer.invoke("imap:test", cfg),
  syncInbox: (cfg) => ipcRenderer.invoke("imap:sync", cfg),
  onSyncProgress: (fn) => {
    const h = (_e, p) => fn(p);
    ipcRenderer.on("imap:progress", h);
    return () => ipcRenderer.removeListener("imap:progress", h);
  },
  scanPromos: (cfg) => ipcRenderer.invoke("imap:scan-promos", cfg),
  trashPromos: (cfg, uids, uidValidity) => ipcRenderer.invoke("imap:trash-promos", cfg, uids, uidValidity),
  trashOrderMail: (cfg, orders, keep) => ipcRenderer.invoke("imap:trash-order-mail", cfg, orders, keep),
  listSpam: (cfg) => ipcRenderer.invoke("imap:list-spam", cfg),
  spamToInbox: (cfg, uids, uidValidity) => ipcRenderer.invoke("imap:spam-to-inbox", cfg, uids, uidValidity),
  listCodes: (cfg) => ipcRenderer.invoke("imap:list-codes", cfg),
  findOrderMail: (cfg, orders, others, opts) => ipcRenderer.invoke("imap:find-order-mail", cfg, orders, others, opts),
  forwardMail: (cfg, items, to) => ipcRenderer.invoke("imap:forward-mail", cfg, items, to),
  findRaffleWins: (cfg, opts) => ipcRenderer.invoke("imap:find-raffle-wins", cfg, opts),
  connectOutlookStart: (opts) => ipcRenderer.invoke("imap:device-start", opts),
  connectOutlookPoll: (opts) => ipcRenderer.invoke("imap:device-poll", opts),
  // IMAP bridge (desktop 18): a bot on this PC reads verification codes through FAFO.
  bridgeStart: (opts) => ipcRenderer.invoke("bridge:start", opts),
  bridgeStop: () => ipcRenderer.invoke("bridge:stop"),
  bridgeStatus: () => ipcRenderer.invoke("bridge:status"),
  bridgeTest: (opts) => ipcRenderer.invoke("bridge:test", opts),
  appReady: () => ipcRenderer.invoke("app:ready"),
  // Download a newer FAFO desktop app (desktop 20): fetches the zip to Downloads and reveals it; the page shows progress.
  downloadApp: () => ipcRenderer.invoke("app:download"),
  showDownload: (p) => ipcRenderer.invoke("app:download-show", p),
  onAppDownloadProgress: (fn) => {
    const h = (_e, p) => fn(p);
    ipcRenderer.on("app:download-progress", h);
    return () => ipcRenderer.removeListener("app:download-progress", h);
  },
  updateInfo: () => ipcRenderer.invoke("update:info"),
  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  setUpdateSource: (url) => ipcRenderer.invoke("update:set-source", url),
  restartToUpdate: () => ipcRenderer.invoke("update:restart"),
  onUpdateStatus: (fn) => {
    const h = (_e, s) => fn(s);
    ipcRenderer.on("update:status", h);
    return () => ipcRenderer.removeListener("update:status", h);
  }
});
