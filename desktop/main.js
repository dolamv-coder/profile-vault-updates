const { app, BrowserWindow, shell, Menu, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const imap = require("./imap-sync");
const bridge = require("./imap-bridge");
const { Updater } = require("./updater");
const { ensureShortcuts } = require("./shortcuts");
const appDownload = require("./app-download");

// The app was called Profile Vault, then Orbit, before it became FAFO. Keep using that first data
// folder so the vault, saved inboxes, license and page updates carry over. (Must run before anything touches it.)
app.setPath("userData", path.join(app.getPath("appData"), "Profile Vault"));

if (!app.requestSingleInstanceLock()) app.quit();

// A connection that fails in the background (a mail server that stops answering, a reset, a network that goes away) must
// never put up Electron's "A JavaScript error occurred in the main process" box (the owner's screenshot, 2026-12-02: "Error:
// Socket timeout"): every email call fails on its own and the page says why. imap-sync.js listens for its connections'
// errors; this catches one that slips past, by its code. Anything else still gets the box Electron would show, and the app
// carries on as it did with Electron's own.
const NET_CODES = /^(ETIMEOUT|ETIMEDOUT|ESOCKET|ECONNECTION|ECONNRESET|ECONNREFUSED|ECONNABORTED|EPIPE|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|ENETRESET|EHOSTUNREACH|EHOSTDOWN|EADDRNOTAVAIL|EPROTO|ETLS|EDNS|EPROTOCOL|NoConnection|EConnectionClosed|ClosedAfterConnect(TLS|Text)|ERR_STREAM_PREMATURE_CLOSE|ERR_SOCKET_CLOSED|ERR_SSL_[A-Z0-9_]+|ERR_TLS_[A-Z0-9_]+)$/;
const netError = (e) => !!e && (NET_CODES.test(String(e.code || "")) || /^(Socket timeout|Connection not available)$/.test(String(e.message || "")));
process.on("uncaughtException", (e) => {
  console.error("Uncaught exception in the main process:", e);
  if (netError(e)) return;
  try { dialog.showErrorBox("A JavaScript error occurred in the main process", "Uncaught Exception:\n" + String((e && e.stack) || e)); } catch {}
});

// Windows shows a notification's app name and icon from the app's ID, which it looks up
// on a Start menu shortcut. Set the ID and keep a Start menu shortcut pointing at this copy
// (shortcuts.js, which also moves shortcuts to an older Orbit or Profile Vault copy over to this one).
const APP_ID = "com.profilevault.app";
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
function ensureStartMenuShortcut() {
  if (process.platform !== "win32") return;
  ensureShortcuts({
    shell, fs, path, execPath: process.execPath, appId: APP_ID,
    startMenu: path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs"),
    desktop: app.getPath("desktop"),
    pinned: path.join(app.getPath("appData"), "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar")
  });
}

let updater = null;
let win = null;

const clean = (cfg) => ({
  email: String(cfg && cfg.email || "").trim(),
  password: String(cfg && cfg.password || ""),
  host: String(cfg && cfg.host || "").trim(),
  port: Number(cfg && cfg.port) || 993,
  // Outlook OAuth (desktop 17): an inbox signs in with a Client ID + refresh token instead of an app password. These must
  // reach imap-sync (isOauth / msAccessToken read them), so clean() carries them through.
  authMethod: (cfg && cfg.authMethod) === "oauth" ? "oauth" : "imap",
  clientId: String(cfg && cfg.clientId || "").trim(),
  refreshToken: String(cfg && cfg.refreshToken || ""),
  clientSecret: String(cfg && cfg.clientSecret || ""),
  tenant: String(cfg && cfg.tenant || ""),
  days: Math.min(365, Math.max(1, Number(cfg && cfg.days) || 90)),
  id: String(cfg && cfg.id || ""),
  folder: String(cfg && cfg.folder || "inbox") === "spam" ? "spam" : "inbox",
  loose: !!(cfg && cfg.loose),   // Spam folder: keep only orders and sign-in codes
  // Clean emails rules from the page (regex sources); imap-sync checks them and falls back to its own.
  rules: { promoSubject: String(cfg && cfg.rules && cfg.rules.promoSubject || "").slice(0, 4000), surveyFrom: String(cfg && cfg.rules && cfg.rules.surveyFrom || "").slice(0, 4000) }
});
// An inbox is ready to sign in with either an app password or Outlook OAuth (Client ID + refresh token).
const haveCreds = (c) => !!(c.email && c.host && (c.password || (c.authMethod === "oauth" && c.clientId && c.refreshToken)));
const credErr = (c) => ({ ok: false, error: c.authMethod === "oauth" ? "Email, Client ID, refresh token and server are all needed." : "Email, app password and server are all needed." });

ipcMain.handle("imap:test", async (_e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  return imap.test(c);
});
ipcMain.handle("imap:sync", async (e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  return imap.sync(c, (p) => { if (!e.sender.isDestroyed()) e.sender.send("imap:progress", Object.assign({ id: c.id }, p)); });
});

ipcMain.handle("imap:scan-promos", async (e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  c.days = Math.min(365, Math.max(1, Number(cfg && cfg.days) || 30));
  return imap.scanPromos(c, (p) => { if (!e.sender.isDestroyed()) e.sender.send("imap:progress", Object.assign({ id: c.id, clean: true }, p)); });
});
ipcMain.handle("imap:trash-promos", async (_e, cfg, uids, uidValidity) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  return imap.trashPromos(c, uids, uidValidity);
});

// A canceled order's emails to Trash (pages from 1.9.105): orders [{no, since}], keep [order numbers that stay].
ipcMain.handle("imap:trash-order-mail", async (_e, cfg, orders, keep) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  const list = (Array.isArray(orders) ? orders : []).slice(0, 500).map(o => ({ no: String(o && o.no || "").slice(0, 40), since: String(o && o.since || "").slice(0, 10) }));
  return imap.trashOrderMail(c, list, (Array.isArray(keep) ? keep : []).slice(0, 50000).map(n => String(n || "").slice(0, 40)));
});

ipcMain.handle("imap:rescue-spam", async (_e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  c.days = Math.min(90, Math.max(1, Number(cfg && cfg.days) || 30));
  return imap.rescueSpam(c);
});

// Find in Spam (pages from 1.9.136): Spam's emails for the page to search, and the ones it picked moved to the Inbox.
ipcMain.handle("imap:list-spam", async (_e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  c.days = Math.min(90, Math.max(1, Number(cfg && cfg.days) || 30));
  return imap.listSpam(c);
});
ipcMain.handle("imap:spam-to-inbox", async (_e, cfg, uids, uidValidity) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  return imap.spamToInbox(c, uids, String(uidValidity || "").slice(0, 40));
});

// Codes (pages from 1.9.186): recent Inbox + Spam mail for the page to pull verification codes from. Read-only.
ipcMain.handle("imap:list-codes", async (_e, cfg) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  c.days = Math.min(30, Math.max(1, Number(cfg && cfg.days) || 3));
  c.spam = (cfg && cfg.spam) !== false;
  return imap.listCodes(c);
});

// An order's emails on to a buyer (pages from 1.9.139): found by order number, then the ones the page picked forwarded by SMTP.
ipcMain.handle("imap:find-order-mail", async (_e, cfg, orders, others, opts) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  const list = (Array.isArray(orders) ? orders : []).slice(0, 500).map(o => ({ no: String(o && o.no || "").slice(0, 40), since: String(o && o.since || "").slice(0, 10) }));
  const strs = (a, max, len) => (Array.isArray(a) ? a : []).slice(0, max).map(x => String(x || "").slice(0, len));
  const o = opts && typeof opts === "object" ? opts : {};
  return imap.findOrderMail(c, list, strs(others, 50000, 40), { skipFrom: strs(o.skipFrom, 5000, 200), skip: strs(o.skip, 20000, 64) });
});
ipcMain.handle("imap:forward-mail", async (_e, cfg, items, to) => {
  const c = clean(cfg);
  if (!haveCreds(c)) return credErr(c);
  const list = (Array.isArray(items) ? items : []).slice(0, 50).map(x => ({ id: String(x && x.id || "").slice(0, 64), folder: String(x && x.folder || "").slice(0, 300),
    uid: Math.max(0, Math.floor(Number(x && x.uid) || 0)), uidValidity: String(x && x.uidValidity || "").slice(0, 40) }));
  return imap.forwardMail(c, list, String(to || "").slice(0, 200));
});
// Target Raffle (pages from 1.9.167): Target's drawing-win emails in an inbox, for the page to read. Read-only.
ipcMain.handle("imap:find-raffle-wins", async (_e, cfg, opts) => {
  const c = clean(cfg);   // days 1–365, default 90
  if (!haveCreds(c)) return credErr(c);
  const o = opts && typeof opts === "object" ? opts : {}, r = o.rules && typeof o.rules === "object" ? o.rules : {};
  const whole = (x, max) => typeof x === "string" && x.length <= max ? x : "";   // a rule cut short could match something else
  return imap.findRaffleWins(c, {
    rules: { from: whole(r.from, 2000), subject: whole(r.subject, 2000), gmail: whole(r.gmail, 500),
      words: (Array.isArray(r.words) ? r.words : []).slice(0, 3).map((w) => whole(w, 40)) },
    skip: (Array.isArray(o.skip) ? o.skip : []).slice(0, 20000).map((x) => String(x || "")).filter((x) => /^[0-9a-f]{24}$/.test(x)) });
});

// Connect Outlook account (device code flow, 1.9.178): the desktop polls Microsoft directly. The page drives the two steps
// and shows the code; these just forward the Client ID, tenant and device code. Production always uses Microsoft's own
// endpoints (no override from the renderer).
ipcMain.handle("imap:device-start", async (_e, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  return imap.deviceStart({ clientId: String(o.clientId || "").trim().slice(0, 200), tenant: String(o.tenant || "") });
});
ipcMain.handle("imap:device-poll", async (_e, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  return imap.devicePoll({ clientId: String(o.clientId || "").trim().slice(0, 200), deviceCode: String(o.deviceCode || "").slice(0, 4000), tenant: String(o.tenant || "") });
});

// --- IMAP bridge (desktop 18): a bot on this PC reads verification codes through FAFO. The renderer, which holds the
// unlocked vault, starts it after unlock (if on) with the saved inboxes' credentials and a bridge password, and stops it
// on lock; main runs the localhost server (127.0.0.1 only) and proxies to each real account (app password or OAuth). ---
ipcMain.handle("bridge:start", async (_e, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  const inboxes = (Array.isArray(o.inboxes) ? o.inboxes : []).slice(0, 500).map(clean).filter(haveCreds);
  return bridge.start({ port: Number(o.port) || 1143, password: String(o.password || ""), inboxes });
});
ipcMain.handle("bridge:stop", async () => bridge.stop());
ipcMain.handle("bridge:status", async () => bridge.status());
ipcMain.handle("bridge:test", async (_e, opts) => bridge.test(opts && typeof opts === "object" ? opts : {}));

// --- updates ---
ipcMain.handle("update:info", () => ({ appVersion: app.getVersion(), version: updater.currentVersion(), source: updater.manifestUrl(), builtInSource: !!updater.cfg.manifestUrl, signed: !!updater.pubKey, status: updater.status }));
ipcMain.handle("update:check", () => updater.check(true));
ipcMain.handle("update:set-source", (_e, url) => { try { updater.setManifestUrl(url); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
ipcMain.handle("update:restart", () => { app.relaunch(); app.exit(0); });
ipcMain.handle("app:ready", () => { updater.confirmStarted(); return true; });
// Download a newer FAFO desktop app (desktop 20): fetch the Windows zip to the user's Downloads folder, reporting
// progress to the page. The page nudges only when a feature needs a newer app; the saved zip is swapped in by hand.
ipcMain.handle("app:download", async (e) => {
  return appDownload.downloadApp({
    downloadsDir: app.getPath("downloads"),
    onProgress: (pct) => { try { if (!e.sender.isDestroyed()) e.sender.send("app:download-progress", pct); } catch (err) {} }
  });
});
ipcMain.handle("app:download-show", (e, p) => { try { if (p && typeof p === "string") shell.showItemInFolder(p); } catch (err) {} return true; });
// Bring the window forward (clicking a notification), and flash the taskbar button for attention.
ipcMain.handle("app:focus", () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } return true; });
ipcMain.handle("app:attention", () => { if (win && !win.isDestroyed() && !win.isFocused()) win.flashFrame(true); return true; });

function createWindow(){
  // The background shows until the page paints: Deep space blue's, the default theme from page 1.9.70.
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, minHeight: 560,
    title: "FAFO", backgroundColor: "#040A1C", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  const page = updater.pageToLoad();
  win.loadFile(page);
  // If an updated page can't even load, fall back to the built-in one right away.
  win.webContents.on("did-fail-load", () => { if (page !== path.join(__dirname, "index.html")) { app.relaunch(); app.exit(0); } });
  // Web links open in the browser; mailto: opens the email app (Share → Email…).
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) || /^mailto:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (ev, url) => { if (!url.startsWith("file:")) { ev.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  updater.onStatus((s) => { if (win && !win.isDestroyed()) win.webContents.send("update:status", s); });
  win.on("focus", () => win.flashFrame(false));
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  updater = new Updater(__dirname);
  createWindow();
  updater.start();
  ensureStartMenuShortcut();
});
app.on("will-quit", () => { try { bridge.stop(); } catch {} });
app.on("window-all-closed", () => app.quit());
