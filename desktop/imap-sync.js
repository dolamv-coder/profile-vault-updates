// Reads order-confirmation emails straight from an inbox over IMAP.
// Runs in Electron's main process (Node), so it can open the TLS socket a web
// page can't. Returns raw email text; the app parses and de-duplicates orders.
"use strict";
const tls = require("tls");
const net = require("net");
const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const trust = require("./trust");

// Subjects that look like order confirmations, and ones that never are.
// Order-related mail: confirmations AND status updates (canceled, shipped, delivered).
// The app page reads each one and decides whether it's a new order or a status change.
const CONFIRM = /(order|thanks?\s+for\s+(your\s+order|shopping)|here'?s\s+your\s+order|thank\s+you\s+for\s+(your\s+order|placing|shopping)|cancel(l?ed|lation)|shipped|on\s+(its|the)\s+way|out\s+for\s+delivery|delivered|arriv(es|ing|ed)|refund)/i;
const SKIP = /(prescription|pharmacy|survey|write\s+a\s+review|rate\s+your|pre-?order\s+[a-z]+\s+now|%\s*off|\bsale\b|\bdeals?\b)/i;
const GMAIL_QUERY = '(subject:(order OR "thanks for your order" OR "order confirmation" OR "thank you for your order" OR canceled OR cancelled OR cancellation OR shipped OR delivered OR "on its way" OR "out for delivery" OR arriving OR refund) OR "here\'s your order" OR "thank you for placing") -subject:(prescription OR survey)';

function friendlyError(e) {
  const m = String((e && (e.responseText || e.message)) || e || "");
  if (m === "SEARCH_FAILED") return "The mail server couldn't search this inbox, so its emails weren't moved.";
  if (m === "MOVE_FAILED") return "The mail server didn't move the emails to Trash, so they're where they were.";
  if (m === "SEARCH_REFUSED") return "The mail server couldn't search this inbox just now. Try again in a moment.";
  // Outlook OAuth (desktop 17): a refused or expired refresh token. Its own words, not the app-password advice below.
  if (e && e.oauth) return (e.message && e.message.length > 3) ? e.message : "Outlook sign-in failed. Reconnect this inbox in FAFO.";
  if (e && e.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials|authentication failed|LOGIN failed/i.test(m))
    return "Sign-in failed. Use an app password, not your normal password, and check the email address.";
  if (/ENOTFOUND|EAI_AGAIN/i.test(m)) return "Couldn't find that mail server. Check the provider or server name.";
  // A connection that dropped once it was open: the server stopped answering (imapflow's "Socket timeout"), or it closed
  // under a command ("Connection not available"). Pages read "network" as this computer's or the server's trouble, never the
  // inbox's (mailError's "net"), so its light stays as it was. No promise of a retry: Test, Delete canceled's Trash and
  // Find in Spam's Move show these words as they are and don't retry (email sync does, in the page's own words).
  if (e && (e.code === "NoConnection" || e.code === "ETIMEOUT") || /^(Connection not available|Socket timeout)$/.test(m))
    return "The mail server stopped answering partway through (a network hiccup or a busy server). Try again in a moment.";
  if (/ECONNREFUSED|ETIMEDOUT|timed? ?out/i.test(m)) return "Couldn't connect to the mail server. Check your internet connection and the port.";
  if (/certificate|self.signed|TLS/i.test(m)) return CERT_ERROR;
  return m.slice(0, 160) || "Something went wrong talking to the mail server.";
}
const CERT_ERROR = "The mail server's security certificate couldn't be verified.";

// After a certificate error, look at the certificate this computer was given, without signing in
// (nothing is sent), and say what's wrong in plain words. Pages from 1.9.61 build their advice on it.
function certProblem(cfg) {
  return new Promise((resolve) => {
    let s = null;
    const done = (v) => { try { s && s.destroy(); } catch {} resolve(v); };
    try {
      s = tls.connect(Object.assign({ host: cfg.host, port: Number(cfg.port) || 993, servername: net.isIP(cfg.host) ? undefined : cfg.host, rejectUnauthorized: false }, trust.tlsOptions()), () => {
        try {
          const leaf = s.getPeerCertificate(true);
          let top = leaf;
          const seen = new Set();
          while (top && top.issuerCertificate && top.issuerCertificate !== top && !seen.has(top.fingerprint256)) { seen.add(top.fingerprint256); top = top.issuerCertificate; }
          done({ code: String(s.authorizationError || ""), leaf, top });
        } catch { done(null); }
      });
      s.setTimeout(8000, () => done(null));
      s.on("error", () => done(null));
    } catch { done(null); }
  });
}
function certDetail(p, cfg) {
  if (!p || !p.code || !p.leaf || !p.leaf.valid_to) return "";
  const day = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const from = new Date(p.leaf.valid_from), to = new Date(p.leaf.valid_to), now = new Date();
  if (/EXPIRED|NOT_YET_VALID/i.test(p.code) && (now < from || now > to))
    return ` It's valid from ${day(from)} to ${day(to)}, but this computer's clock says ${day(now)}. Check the date and time.`;
  if (/ALTNAME|HOSTNAME|IP_ADDRESS/i.test(p.code)) {
    const names = String(p.leaf.subjectaltname || "").split(/,\s*/).map(n => n.replace(/^(DNS|IP Address):/i, "")).filter(Boolean).slice(0, 3).join(", ")
      || (p.leaf.subject && p.leaf.subject.CN) || "another server";
    return ` It's for ${names}, not ${cfg.host}. Check the server name.`;
  }
  const top = p.top || p.leaf, self = top === p.leaf && top.issuer && top.subject && top.issuer.CN === top.subject.CN;
  if (self) return " It's self-signed. That's usually antivirus email scanning, a VPN or a work network checking secure connections.";
  const who = top.issuer && (top.issuer.CN || top.issuer.O);
  return who ? ` It was issued by “${String(who).slice(0, 80)}”. That's usually antivirus email scanning, a VPN or a work network checking secure connections.` : "";
}
const DROPPED = "The connection to the mail server dropped before it was secure. Check your network connection and try again.";
async function explain(e, cfg) {
  const msg = friendlyError(e);
  if (msg !== CERT_ERROR) return msg;
  try {
    const p = await certProblem(cfg);
    // Any error mentioning TLS lands here, a dropped connection too. A certificate that checks out isn't it.
    if (p && !p.code) return DROPPED;
    return msg + certDetail(p, cfg);
  } catch { return msg; }
}

// How long a connection may wait: a mail server that answers nothing for `socket` ms mid-command is given up on. Tests
// shorten them (_timeouts).
const TIMEOUTS = { socket: 60000, greeting: 20000, connection: 20000 };

// Outlook OAuth (desktop 17, pages from 1.9.178). Some inboxes sign in with Microsoft's OAuth, not an app password: the
// account-manager export carries a Client ID and a refresh token. FAFO trades the refresh token for a short-lived access
// token at Microsoft's endpoint, then signs in to IMAP and SMTP with XOAUTH2 (the IMAP engine is unchanged; only the
// credential differs). The access token is cached per refresh token until shortly before it expires, so one sync run makes
// one token call. Nothing of the token is logged. MS_TOKEN_URL (with {tenant}) overrides the endpoint for tests only.
const MS_TENANTS = new Set(["consumers", "organizations", "common"]);
const msTenant = (t) => (MS_TENANTS.has(t) ? t : "consumers");
const MS_SCOPE = "https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access";   // v2.0 scope host is outlook.office.com, not office365.com (office365.com → AADSTS70011); the IMAP server stays outlook.office365.com
const _msCache = new Map();   // clientId\nrefreshToken\nclientSecret → { token, exp }
function isOauth(cfg) { return !!cfg && (cfg.authMethod === "oauth" || (!!cfg.clientId && !!cfg.refreshToken && !cfg.password)); }
async function msAccessToken(cfg) {
  const clientId = String(cfg.clientId || "").trim(), refreshToken = String(cfg.refreshToken || "").trim();
  const clientSecret = typeof cfg.clientSecret === "string" ? cfg.clientSecret : "";
  if (!clientId || !refreshToken) throw Object.assign(new Error("This inbox's Outlook sign-in isn't set up (no Client ID or refresh token). Reconnect it in FAFO."), { oauth: true, authenticationFailed: true });
  const key = clientId + "\n" + refreshToken + "\n" + clientSecret;
  const hit = _msCache.get(key);
  if (hit && hit.exp > Date.now() + 60000) return hit.token;
  const base = cfg.msTokenUrl || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token";
  const url = base.replace("{tenant}", encodeURIComponent(msTenant(cfg.tenant)));
  const form = new URLSearchParams({ client_id: clientId, grant_type: "refresh_token", refresh_token: refreshToken, scope: MS_SCOPE });
  if (clientSecret) form.set("client_secret", clientSecret);
  let res;
  try { res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { throw Object.assign(new Error("Couldn't reach Microsoft to sign in to this inbox."), { code: "NoConnection" }); }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && typeof j.access_token === "string" && j.access_token) {
    const secs = Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
    _msCache.set(key, { token: j.access_token, exp: Date.now() + secs * 1000 });
    return j.access_token;
  }
  const msg = j && (j.error_description || j.error) ? String(j.error_description || j.error) : ("Microsoft sign-in failed (HTTP " + res.status + ").");
  throw Object.assign(new Error("Outlook sign-in failed: " + msg.replace(/\s+/g, " ").trim().slice(0, 180)), { oauth: true, authenticationFailed: true });
}
// The cfg with an access token filled in (OAuth inboxes), else unchanged. Already-minted tokens (forwardMail does its own)
// are kept, so a run never trades the refresh token twice.
async function withToken(cfg) {
  if (!isOauth(cfg) || cfg.accessToken) return cfg;
  return Object.assign({}, cfg, { accessToken: await msAccessToken(cfg) });
}
const imapAuth = (cfg) => (cfg.accessToken ? { user: cfg.email, accessToken: cfg.accessToken } : { user: cfg.email, pass: cfg.password });
const smtpAuth = (cfg) => (cfg.accessToken ? { type: "OAuth2", user: cfg.email, accessToken: cfg.accessToken } : { user: cfg.email, pass: cfg.password });

// Connect Outlook account (device code flow, 1.9.178): sign in to a mailbox once and keep the refresh token, so there's no
// password and nothing to paste. The desktop polls Microsoft directly (a browser can't, for lack of CORS — the web version
// goes through the license worker). deviceStart gets a short code to show; devicePoll is pending until the user finishes, then
// returns the refresh token. MS_DEVICE_SCOPE asks for offline_access so a refresh token is issued, plus IMAP and SMTP so the
// token it mints works for both. Nothing of the code or token is logged. o.msDeviceUrl / o.msTokenUrl override the endpoints
// for tests only (with {tenant}).
const MS_DEVICE_SCOPE = "offline_access https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send";   // v2.0 scope host is outlook.office.com (office365.com → AADSTS70011)
const msDeviceUrl = (o) => (o.msDeviceUrl || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/devicecode").replace("{tenant}", encodeURIComponent(msTenant(o.tenant)));
const msTokenUrlOf = (o) => (o.msTokenUrl || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token").replace("{tenant}", encodeURIComponent(msTenant(o.tenant)));
const msClean = (s) => String(s).replace(/\s+/g, " ").trim().slice(0, 200);
async function deviceStart(o = {}) {
  const clientId = String(o.clientId || "").trim();
  if (!clientId) return { ok: false, error: "No Client ID for the Outlook sign-in." };
  const form = new URLSearchParams({ client_id: clientId, scope: MS_DEVICE_SCOPE });
  let res;
  try { res = await fetch(msDeviceUrl(o), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { return { ok: false, error: "Couldn't reach Microsoft to start the sign-in. Check this computer's connection." }; }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && j.device_code && j.user_code) {
    return { ok: true, userCode: String(j.user_code), verificationUri: typeof j.verification_uri === "string" ? j.verification_uri : (typeof j.verification_url === "string" ? j.verification_url : "https://microsoft.com/devicelogin"),
      deviceCode: String(j.device_code), interval: Number(j.interval) > 0 ? Number(j.interval) : 5, expiresIn: Number(j.expires_in) > 0 ? Number(j.expires_in) : 900,
      message: typeof j.message === "string" ? j.message.slice(0, 400) : "" };
  }
  const msg = j && (j.error_description || j.error) ? String(j.error_description || j.error) : ("Microsoft device sign-in failed (HTTP " + res.status + ").");
  return { ok: false, error: msClean(msg) };
}
async function devicePoll(o = {}) {
  const clientId = String(o.clientId || "").trim(), deviceCode = String(o.deviceCode || "").trim();
  if (!clientId || !deviceCode) return { status: "error", error: "Missing the Client ID or device code." };
  const form = new URLSearchParams({ client_id: clientId, grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: deviceCode });
  let res;
  try { res = await fetch(msTokenUrlOf(o), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { return { status: "connect" }; }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && typeof j.refresh_token === "string" && j.refresh_token) return { status: "ok", refreshToken: j.refresh_token };
  const err = j && typeof j.error === "string" ? j.error : "";
  if (err === "authorization_pending") return { status: "pending" };
  if (err === "slow_down") return { status: "slow_down" };
  if (err === "expired_token") return { status: "expired" };
  if (err === "authorization_declined" || err === "access_denied") return { status: "denied" };
  const msg = j && (j.error_description || j.error) ? String(j.error_description || j.error) : ("Microsoft sign-in failed (HTTP " + res.status + ").");
  return { status: "error", error: msClean(msg) };
}

function client(cfg) {
  const c = new ImapFlow({
    host: cfg.host, port: Number(cfg.port) || 993,
    secure: cfg.secure !== false,
    auth: imapAuth(cfg),
    logger: false, emitLogs: false,
    socketTimeout: TIMEOUTS.socket, greetingTimeout: TIMEOUTS.greeting, connectionTimeout: TIMEOUTS.connection,
    tls: cfg.insecureTls ? { rejectUnauthorized: false } : trust.tlsOptions()
  });
  // Once connected, imapflow reports a connection that fails (a server that stops answering mid-command for
  // TIMEOUTS.socket, a reset) as an 'error' event and closes it, and the command waiting on it fails with
  // "Connection not available", which every caller here catches. With no listener, Node throws the event as an uncaught
  // exception, and Electron put up "A JavaScript error occurred in the main process … Error: Socket timeout" (the
  // owner's screenshot, 2026-12-02: "im getting more and more of this error"; more inboxes, Find in Spam every 10
  // minutes and forwarding mean more connections). So every connection listens; the command's own error says what
  // happened.
  c.on("error", () => {});
  return c;
}
// Every connection waits until Windows' trusted certificates have been read (once, at startup). An OAuth inbox trades its
// refresh token for an access token first; if that fails, open returns a stub whose connect() rejects, so each caller's own
// try/catch turns it into {ok:false, error} through explain(), exactly as a failed sign-in would.
async function open(cfg) {
  await trust.ready;
  if (isOauth(cfg) && !cfg.accessToken) {
    let token;
    try { token = await msAccessToken(cfg); }
    catch (e) { return { connect() { return Promise.reject(e); }, async logout() {}, close() {}, on() {} }; }
    return client(Object.assign({}, cfg, { accessToken: token }));
  }
  return client(cfg);
}

async function test(cfg) {
  const c = await open(cfg);
  try {
    await c.connect();
    const lock = await c.getMailboxLock("INBOX");
    let count = 0;
    try { count = c.mailbox && c.mailbox.exists || 0; } finally { lock.release(); }
    await c.logout();
    return { ok: true, messages: count };
  } catch (e) {
    try { c.close(); } catch {}
    return { ok: false, error: await explain(e, cfg) };
  }
}

// Product photos from an order email's HTML: skips tracking pixels, logos,
// social icons and banners. The page picks the best match for the item.
// tags: the <img> tags already found (Target drawing wins pass imgTags' list), else they're found in html.
const NOT_PRODUCT = /(logo|icon|spacer|pixel|track|beacon|facebook|twitter|instagram|pinterest|youtube|tiktok|social|badge|app-?store|google-?play|banner|header|footer|divider|arrow|rating|stars?\b|\.gif(\?|$))/i;
function productImages(html, tags) {
  const out = [];
  const attr = (tag, name) => { const m = tag.match(new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i")); return m ? (m[2] ?? m[3] ?? m[4] ?? "") : ""; };
  for (const tag of tags || imgTags(String(html || ""))) {
    const src = attr(tag, "src").replace(/&amp;/g, "&").trim();
    if (!/^https:\/\//i.test(src) || src.length > 1500) continue;
    const alt = attr(tag, "alt").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
    const w = parseInt(attr(tag, "width"), 10), h = parseInt(attr(tag, "height"), 10);
    if ((w && w < 40) || (h && h < 40)) continue;
    if (NOT_PRODUCT.test(src) || NOT_PRODUCT.test(alt)) continue;
    if (!out.some(x => x.src === src)) out.push({ src, alt: alt.slice(0, 200) });
    if (out.length >= 12) break;
  }
  return out;
}

// ---- Linear HTML helpers ----
// An email's HTML is whatever its sender wrote, and it's read on Electron's main process, so these never take more than
// linear time in their input (literal searches with indexOf, never a regex that backtracks over the rest of the string).
// stripTags(s, repl) is s.replace(/<[^>]+>/g, repl), imgTags(s) is s.match(/<img\b[^>]*>/gi) || [], and
// dropScriptStyle(s, repl) is s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, repl), each with the same output: those regexes
// take quadratic time on a "<" with no ">" after it, or on openings with no close (seconds on 600 KB).
function stripTags(s, repl) {
  let out = "", at = 0, from = 0;
  for (;;) {
    const lt = s.indexOf("<", from); if (lt < 0) break;
    const gt = s.indexOf(">", lt + 1); if (gt < 0) break;   // no ">" after this "<": none after a later one either
    if (gt === lt + 1) { from = lt + 1; continue; }        // "<>" isn't a tag
    out += s.slice(at, lt) + repl; at = from = gt + 1;
  }
  return out + s.slice(at);
}
function imgTags(s) {
  const out = [], OPEN = /<img\b/gi;
  let m;
  while ((m = OPEN.exec(s))) {
    const gt = s.indexOf(">", OPEN.lastIndex); if (gt < 0) break;   // an "<img" with no ">" after it: none later has one
    out.push(s.slice(m.index, gt + 1));
    OPEN.lastIndex = gt + 1;
  }
  return out;
}
// A name whose close isn't found after one opening has none after a later one either, so it's never searched for again.
function dropScriptStyle(s, repl) {
  const OPEN = /<(script|style)/gi, none = {};
  let out = "", at = 0, m;
  while ((m = OPEN.exec(s))) {
    const name = m[1].toLowerCase();
    if (none[name] !== undefined && m.index >= none[name]) continue;
    const close = new RegExp("</" + name + ">", "gi");
    close.lastIndex = OPEN.lastIndex;
    const c = close.exec(s);
    if (!c) { none[name] = m.index; continue; }
    out += s.slice(at, m.index) + repl;
    at = OPEN.lastIndex = c.index + c[0].length;
  }
  return out + s.slice(at);
}
// Spans of /<NAME[\s\S]*?<\/NAME>/gi, linear: literal searches only (never toLowerCase, which can change a string's length),
// and no close after one opening means none after any later one.
function blockSpans(s, name) {
  const open = new RegExp("<" + name, "gi"), close = new RegExp("</" + name + ">", "gi"), out = [];
  let m;
  while ((m = open.exec(s))) {
    close.lastIndex = open.lastIndex;
    const c = close.exec(s); if (!c) break;
    out.push([m.index, close.lastIndex]); open.lastIndex = close.lastIndex;
  }
  return out;
}
const dropSpans = (s, spans) => { let out = "", at = 0; for (const [a, b] of spans) { out += s.slice(at, a); at = b; } return out + s.slice(at); };
// forwardOf's: (s.match(/<style[\s\S]*?<\/style>/gi) || []).join("") and s.replace(/<head[\s\S]*?<\/head>/gi, "").
const styleBlocks = (s) => blockSpans(s, "style").map(([a, b]) => s.slice(a, b)).join("");
const dropHead = (s) => dropSpans(s, blockSpans(s, "head"));
// s.replace(new RegExp(OPEN.source + "[^>]*>", "gi"), ""), linear: an opening with no ">" after it means none later has one.
function dropTagsLike(s, OPEN) {
  const re = new RegExp(OPEN.source, "gi"), spans = [];
  let m;
  while ((m = re.exec(s))) { const gt = s.indexOf(">", re.lastIndex); if (gt < 0) break; spans.push([m.index, gt + 1]); re.lastIndex = gt + 1; }
  return dropSpans(s, spans);
}
// s.replace(/<!DOCTYPE[^>]*>/gi, "") and s.replace(/<\/?(?:html|body)\b[^>]*>/gi, "").
const dropDoctype = (s) => dropTagsLike(s, /<!DOCTYPE/), dropHtmlBody = (s) => dropTagsLike(s, /<\/?(?:html|body)\b/);
// Comments and script, style, title and template elements out (Target drawing wins read the rest). A comment ends at the
// first "-->", an element at its close; one with no end drops the rest. <head> and <noscript> stay (an unclosed <head> is
// common), Outlook's <!--[if mso]>…<![endif]--> goes and the content of <!--[if !mso]><!-->…<!--<![endif]--> stays.
const BLOCK_OPEN = /<!--|<(script|style|title|template)\b/gi;
function dropBlocks(s) {
  const open = new RegExp(BLOCK_OPEN.source, "gi");
  let out = "", at = 0, m;
  while ((m = open.exec(s))) {
    out += s.slice(at, m.index) + " ";
    let end = -1, len = 0;
    if (!m[1]) { end = s.indexOf("-->", open.lastIndex); len = 3; }
    else {
      const close = new RegExp("</" + m[1] + "\\s{0,20}>", "gi");
      close.lastIndex = open.lastIndex;
      const c = close.exec(s);
      if (c) { end = c.index; len = c[0].length; }
    }
    if (end < 0) return out;
    at = open.lastIndex = end + len;
  }
  return out + s.slice(at);
}
// The tags from `from` to `until` (each "<" to the next ">"), with their name read from at most 40 characters.
const TAG_NAME = /^<(\/?)([a-z][a-z0-9]*)/i;
function* tagsOf(s, from, until) {
  for (let at = from; at <= until; ) {
    const lt = s.indexOf("<", at); if (lt < 0 || lt > until) return;
    const gt = s.indexOf(">", lt + 1); if (gt < 0) return;
    const m = TAG_NAME.exec(s.slice(lt, Math.min(gt + 1, lt + 40)));
    if (m) yield { lt, gt, close: !!m[1], name: m[2].toLowerCase(), self: s[gt - 1] === "/" };
    at = gt + 1;
  }
}
// What's inside the element whose opening tag ends at `from`: up to its close (nesting counted) within 20,000 characters,
// else the next 20,000.
function innerOf(s, name, from) {
  let depth = 1;
  for (const t of tagsOf(s, from, from + 20000)) {
    if (t.name !== name) continue;
    if (t.close) { if (--depth === 0) return s.slice(from, t.lt); }
    else if (!t.self) depth++;
  }
  return s.slice(from, from + 20000);
}
// An attribute's value, as productImages reads it. Only for tags of 2,000 characters at most.
const ATTR_RE = new Map();
function attrOf(tag, name) {
  let re = ATTR_RE.get(name);
  if (!re) ATTR_RE.set(name, re = new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  const m = String(tag).match(re);
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : "";
}

// Folders to read: the main one (Gmail keeps archived mail out of INBOX, so
// use "All Mail" there), plus Trash and Spam, which "All Mail" leaves out.
// Order and cancellation emails often end up trashed before a sync runs.
// folderPicks: those folders from a LIST, each with its kind (Target drawing wins say where each was found).
function folderPicks(list, isGmail) {
  list = Array.isArray(list) ? list : [];
  const all = isGmail && list.find(b => b.specialUse === "\\All");
  const trash = list.find(b => b.specialUse === "\\Trash") || list.find(b => /(^|\/)(trash|bin|deleted items|deleted messages)$/i.test(b.path));
  const junk = list.find(b => b.specialUse === "\\Junk") || list.find(b => /(^|\/)(spam|junk|junk e-?mail|bulk mail)$/i.test(b.path));
  return [{ path: all ? all.path : "INBOX", kind: "main" }, trash && { path: trash.path, kind: "trash" }, junk && { path: junk.path, kind: "spam" }]
    .filter((b, i, a) => b && b.path && a.findIndex(x => x && x.path === b.path) === i);
}
async function pickMailboxes(c, isGmail) {
  let list = [];
  try { list = await c.list(); } catch {}
  return folderPicks(list, isGmail).map(b => b.path);
}

async function sync(cfg, onProgress) {
  const progress = (p) => { try { onProgress && onProgress(p); } catch {} };
  const c = await open(cfg);
  const out = [];
  try {
    progress({ phase: "connecting" });
    await c.connect();
    const isGmail = /gmail\.com|googlemail\.com/i.test(cfg.host) || c.capabilities?.has?.("X-GM-EXT-1");
    const boxes = await pickMailboxes(c, isGmail);
    const since = new Date(Date.now() - (Number(cfg.days) || 90) * 86400000);
    let scannedTotal = 0, matched = 0, read = 0;
    for (const [bi, box] of boxes.entries()) {
      let lock;
      // Only the main folder is required; skip Trash/Spam if they can't be opened.
      try { lock = await c.getMailboxLock(box); } catch (e) { if (bi === 0) throw e; continue; }
      try {
        progress({ phase: "searching" });
        let uids;
        if (isGmail) {
          uids = await c.search({ gmraw: GMAIL_QUERY + " after:" + since.toISOString().slice(0, 10).replace(/-/g, "/") }, { uid: true });
        } else {
          uids = await c.search({ since }, { uid: true });
        }
        uids = (uids || []).slice(-1500);
        scannedTotal += uids.length;

        // First pass: headers only, to skip anything that isn't order-related.
        const wanted = [];
        let scanned = 0;
        if (uids.length) {
          for await (const m of c.fetch(uids, { uid: true, envelope: true }, { uid: true })) {
            scanned++;
            const subj = m.envelope?.subject || "";
            if (CONFIRM.test(subj) && !SKIP.test(subj)) wanted.push(m.uid);
            if (scanned % 25 === 0) progress({ phase: "scanning", scanned, total: uids.length });
          }
        }
        matched += wanted.length;
        progress({ phase: "reading", read, total: matched, scanned });

        // Second pass: full text of just the likely orders.
        if (wanted.length) {
          for await (const m of c.fetch(wanted, { uid: true, source: true, envelope: true }, { uid: true })) {
            read++;
            try {
              const mail = await simpleParser(m.source);
              const text = mail.text || (mail.html ? stripTags(dropScriptStyle(String(mail.html), " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n"), " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&") : "");
              out.push({
                uid: m.uid,
                mailbox: box,
                from: mail.from?.text || "",
                to: mail.to?.text || "",
                subject: mail.subject || "",
                date: (mail.date || m.envelope?.date || new Date()).toISOString(),
                text: String(text).slice(0, 60000),
                images: productImages(mail.html)
              });
            } catch {}
            if (read % 5 === 0) progress({ phase: "reading", read, total: matched, scanned });
          }
        }
      } finally { lock.release(); }
    }
    progress({ phase: "done", read, total: matched, scanned: scannedTotal });
    return { ok: true, scanned: scannedTotal, matched, emails: out, mailbox: boxes.join(", ") };
  } catch (e) {
    return { ok: false, error: await explain(e, cfg), emails: out };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}

module.exports = { test, sync, friendlyError, CONFIRM, SKIP, CERT_ERROR, deviceStart, devicePoll };
module.exports._cert = { certProblem, certDetail, explain };
module.exports._timeouts = TIMEOUTS;
module.exports._oauth = { msAccessToken, withToken, isOauth, imapAuth, smtpAuth, msTenant, MS_SCOPE, MS_DEVICE_SCOPE, open, deviceStart, devicePoll, cache: _msCache };

// ================= Clean emails =================
// Finds promotional mail (newsletters, sales) so the user can move it to Trash.
// Never selects anything that looks like an order, shipping update, receipt,
// sign-in code or account/security email. Scan only reads; trash only moves
// to the Trash folder (restorable), never permanently deletes.

// Anything matching this is always protected, whoever sent it.
const PROTECT = /(order\s*(#|number|no\.?|confirm|placed|received|status|update|details)|thanks?\s+for\s+(your\s+order|shopping|your\s+purchase)|here'?s\s+your\s+order|thank\s+you\s+for\s+(your\s+order|placing|shopping)|receipt|invoice|your\s+purchase|ship(ped|ping\s+(confirm|update|notice))|has\s+shipped|on\s+(its|the)\s+way|out\s+for\s+delivery|delivered|arriv(es|ing|ed)|tracking|pick\s*up|ready\s+for\s+pickup|refund|return\s+(label|request|received)|cancel(l?ed|lation)|verif(y|ication)|security\s+code|one[\s-]?time|passcode|\bcode\b|sign[\s-]?in|log[\s-]?in|password|2-?step|two[\s-]?factor|account\s+(alert|activity|update|security)|payment|remind(er)?\s+to\s+pay|pay\s+your|\bbill(s|ing)?\b|\bdue\b|past[\s-]?due|overdue|auto[\s-]?pay|statement|polic(y|ies)|premium|renewal|insurance|\bclaim|\bbank|\btax(es)?\b|appointment|reservation|itinerar|prescription)/i;

// In the Spam folder (when the user chooses "clear all of Spam") only these are kept:
// order/shipping mail, so orders aren't lost, and sign-in codes someone may be waiting for.
// Spam is deleted by the provider after 30 days anyway; Trash keeps it restorable just as long.
const SPAM_KEEP = /(order\s*(#|number|no\.?|confirm|placed|received|status|update|details)|here'?s\s+your\s+order|thanks?\s+for\s+(your\s+order|shopping)|has\s+shipped|\bshipped\b|out\s+for\s+delivery|\bdelivered\b|arriv(es|ing|ed)\b|tracking\s+(number|info)|cancel(l?ed|lation)|refund|receipt|verification\s+code|security\s+code|one[\s-]?time\s+(code|pass)|passcode|(log|sign)[\s-]?in\s+code|your\s+code\b|\bOTP\b)/i;

// Senders that send marketing: local part or subdomain says so.
const PROMO_LOCAL = /^(news|newsletter|newsletters|marketing|promo|promos|promotions|offers|deals|sales|specials|email|emails|info|hello|hi|updates|inspiration|shop|store|style|rewards|members|circle|beauty|home)$|news|newsletter|promo|marketing|offers|deals/i;
const PROMO_SUBDOMAIN = /^(em|e|email|emails|mail|mailer|news|newsletter|marketing|promo|offers|click|go|info|m|t|reply|mkt|comms|communications)\./i;

function parseAddr(s) {
  const m = String(s || "").match(/<?([\w.+-]+@[\w-]+(?:\.[\w-]+)+)>?/);
  return m ? m[1].toLowerCase() : "";
}
function looksPromoSender(addr) {
  if (!addr || !addr.includes("@")) return false;
  const [local, domain] = addr.split("@");
  return PROMO_LOCAL.test(local) || PROMO_SUBDOMAIN.test(domain);
}

// Words order mail shares with sales mail ("Your shopping moment has arrived: 48-Hour Flash Sale").
// A subject protected only by one of these is still cleaned when it's plainly a sale naming no order.
const WEAK_PROTECT = /arriv(es|ing|ed)\b|on\s+(its|the)\s+way|pick\s*up/gi;
const PROMO_SUBJECT = /flash\s+sale|\bsale\b|%\s*off|\$\d+\s+off|deals?\s+of\s+the\s+(day|week)|doorbuster|clearance|limited[\s-]time|shop\s+now|shopping\s+moment/i;
const ORDERISH = /\b(orders?|package|parcel|shipment|delivery|purchase|items?)\b/i;
// Survey and review requests, by sender: a survey company, or "survey" in the sender's name or
// address. Cleaned even though they talk about an order ("Your Target Delivery" from Medallia).
const SURVEY_FROM = /(^|[.@])(medallia|qualtrics|surveymonkey|smg360|inmoment|bazaarvoice|powerreviews|yotpo|trustpilot|feefo|questionpro|alchemer)\.com$|survey/i;

// The page can send newer versions of these rules (regex sources), so they can change with a
// page update instead of a new app download. Anything missing or invalid uses the built-in one.
function cleanRules(r) {
  const re = (src, def) => { if (typeof src !== "string" || !src || src.length > 4000) return def; try { return new RegExp(src, "i"); } catch { return def; } };
  r = r || {};
  return { promo: re(r.promoSubject, PROMO_SUBJECT), surveyFrom: re(r.surveyFrom, SURVEY_FROM) };
}
const isSurvey = (name, addr, R) => R.surveyFrom.test(addr || "") || R.surveyFrom.test(name || "");
const isSale = (subject, R) => R.promo.test(subject) && !ORDERISH.test(subject);
// True when the subject is protected by the guard for a reason other than a sale's weak words.
function isProtected(subject, guard, R) {
  if (!guard.test(subject)) return false;
  return guard.test(subject.replace(WEAK_PROTECT, " ")) || !isSale(subject, R);
}
// A forwarded email's body starts with the original "From: Name <addr>" line.
function forwardedFrom(text) {
  const m = String(text || "").match(/From:\s*([^\n<]*?)\s*<\s*([\w.+-]+@[\w-]+(?:\.[\w-]+)+)\s*>/i)
         || String(text || "").match(/From:\s*([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i);
  if (!m) return null;
  return m[2] ? { name: m[1].trim(), addr: m[2].toLowerCase() } : { name: "", addr: m[1].toLowerCase() };
}
const normSubject = (s) => String(s || "").replace(/^\s*((fw|fwd|re)\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();
const displayName = (fromText) => { const m = String(fromText || "").match(/^\s*"?([^"<]+?)"?\s*</); return m ? m[1].trim() : parseAddr(fromText); };

// Moves messages (by UID) out of the open folder and says how many went. imapflow's messageMove answers false when the
// server refuses, and on a server without MOVE it copies and then deletes even when the copy failed, which would lose
// the emails. So there it copies first and deletes only once the copy worked. Throws MOVE_FAILED when nothing moved.
async function moveMail(c, uids, dest) {
  if (c.capabilities && typeof c.capabilities.has === "function" && !c.capabilities.has("MOVE")) {
    const copied = await c.messageCopy(uids, dest, { uid: true });
    if (!copied) throw new Error("MOVE_FAILED");
    await c.messageDelete(uids, { uid: true, silent: true });
    return copied.uidMap && copied.uidMap.size ? copied.uidMap.size : uids.length;
  }
  const res = await c.messageMove(uids, dest, { uid: true });
  if (!res) throw new Error("MOVE_FAILED");
  return res.uidMap && res.uidMap.size ? res.uidMap.size : uids.length;
}

// "inbox" or "spam". Spam is found by its special-use flag, or by its usual names.
async function resolveFolder(c, which) {
  if (String(which || "inbox").toLowerCase() !== "spam") return { path: "INBOX", spam: false };
  const list = await c.list();
  const box = list.find(b => b.specialUse === "\\Junk") || list.find(b => /(^|\/)(spam|junk|junk e-?mail|bulk mail)$/i.test(b.path));
  if (!box) throw Object.assign(new Error("NO_SPAM_FOLDER"), { noSpam: true });
  return { path: box.path, spam: true };
}

async function scanPromos(cfg, onProgress) {
  const progress = (p) => { try { onProgress && onProgress(p); } catch {} };
  const c = await open(cfg);
  try {
    progress({ phase: "connecting" });
    await c.connect();
    const folder = await resolveFolder(c, cfg.folder);
    const lock = await c.getMailboxLock(folder.path);
    try {
      const uidValidity = String(c.mailbox && c.mailbox.uidValidity || "");
      const guard = folder.spam && cfg.loose ? SPAM_KEEP : PROTECT;
      const R = cleanRules(cfg.rules);
      const since = new Date(Date.now() - (Number(cfg.days) || 30) * 86400000);
      progress({ phase: "searching" });
      let uids = await c.search({ since }, { uid: true });
      uids = (uids || []).slice(-3000);
      const groups = new Map();
      const forwarded = [];
      let scanned = 0, protectedCount = 0;
      // own: the email's own sender's name and address and its subject, as it came (a forward's, not the original's):
      // desktop 14 hands them to the page in env, by UID, so Find in Spam's saved searches are judged as Find in Spam sees them.
      const own = (env) => { const f = ((env && env.from) || [])[0] || {}; return [String(f.name || "").slice(0, 200), String(f.address || "").slice(0, 320), String((env && env.subject) || "").slice(0, 300)]; };
      const add = (uid, senderName, senderAddr, subject, env) => {
        const key = senderAddr + "|" + normSubject(subject).toLowerCase();
        let g = groups.get(key);
        if (!g) { g = { key, sender: senderName || senderAddr, senderAddr, subject: normSubject(subject), uids: [], env: {} }; groups.set(key, g); }
        g.uids.push(uid); g.env[uid] = own(env);
      };
      if (uids.length) {
        for await (const m of c.fetch(uids, { uid: true, envelope: true, headers: ["list-unsubscribe", "precedence", "list-id"] }, { uid: true })) {
          scanned++;
          if (scanned % 50 === 0) progress({ phase: "scanning", scanned, total: uids.length });
          const subject = m.envelope?.subject || "";
          const fromObj = (m.envelope?.from || [])[0] || {};
          const fromAddr = String(fromObj.address || "").toLowerCase();
          const survey = isSurvey(fromObj.name, fromAddr, R);
          if (!survey && isProtected(subject, guard, R)) { protectedCount++; continue; }
          const hdr = m.headers ? m.headers.toString("utf8") : "";
          const bulk = /list-unsubscribe:|precedence:\s*(bulk|list)|list-id:/i.test(hdr);
          if (/^\s*(fw|fwd)\s*:/i.test(subject)) { forwarded.push(m.uid); continue; }
          if (survey || folder.spam || bulk || looksPromoSender(fromAddr)) add(m.uid, fromObj.name || fromAddr, fromAddr, subject, m.envelope);
        }
      }
      // Forwarded mail: read the body to find who originally sent it.
      let read = 0;
      if (forwarded.length) {
        for await (const m of c.fetch(forwarded.slice(-800), { uid: true, source: true, envelope: true }, { uid: true })) {
          read++;
          if (read % 10 === 0) progress({ phase: "reading", read, total: Math.min(forwarded.length, 800), scanned });
          try {
            const mail = await simpleParser(m.source);
            const text = mail.text || stripTags(String(mail.html || ""), " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
            const head = String(text).slice(0, 4000);
            const orig = forwardedFrom(head);
            if (!orig) continue;
            const origSubj = (head.match(/Subject:\s*([^\n]+)/i) || [])[1] || m.envelope?.subject || "";
            if (!isSurvey(orig.name, orig.addr, R)) {
              // Protect forwarded orders/shipping/codes by their original subject line and opening text.
              if (isProtected(origSubj, guard, R)) { protectedCount++; continue; }
              // Forwarding drops the mailing-list headers, so a store's plain sale is known by its subject.
              const storeSale = isSale(origSubj, R) && !!retailerOf(orig.addr.split("@")[1]);
              if (!storeSale && guard.test(head.slice(0, 1500))) { protectedCount++; continue; }
              if (!(folder.spam || storeSale || looksPromoSender(orig.addr))) continue;
            }
            add(m.uid, orig.name || orig.addr, orig.addr, origSubj || m.envelope?.subject, m.envelope);
          } catch {}
        }
      }
      const list = Array.from(groups.values()).sort((a, b) => b.uids.length - a.uids.length);
      progress({ phase: "done", scanned });
      return { ok: true, uidValidity, folder: folder.path, spam: folder.spam, scanned: uids.length, protectedCount, groups: list, total: list.reduce((n, g) => n + g.uids.length, 0) };
    } finally { lock.release(); }
  } catch (e) {
    if (e && e.noSpam) return { ok: false, error: "Couldn't find a Spam folder in this inbox." };
    return { ok: false, error: await explain(e, cfg) };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}

async function trashPromos(cfg, uids, uidValidity) {
  uids = (Array.isArray(uids) ? uids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 5000);
  if (!uids.length) return { ok: false, error: "Nothing selected." };
  const c = await open(cfg);
  try {
    await c.connect();
    const list = await c.list();
    const trash = list.find(b => b.specialUse === "\\Trash") || list.find(b => /^(\[gmail\]\/)?(trash|bin|deleted items|deleted messages)$/i.test(b.path));
    if (!trash) return { ok: false, error: "Couldn't find a Trash folder in this inbox, so nothing was moved." };
    const folder = await resolveFolder(c, cfg.folder);
    const lock = await c.getMailboxLock(folder.path);
    try {
      // If the mailbox was rebuilt since the scan, message numbers may point elsewhere. Stop.
      if (uidValidity && String(c.mailbox && c.mailbox.uidValidity || "") !== String(uidValidity))
        return { ok: false, error: "The inbox changed since the scan. Scan again, then retry." };
      const moved = await moveMail(c, uids, trash.path);
      return { ok: true, moved, trash: trash.path };
    } finally { lock.release(); }
  } catch (e) {
    if (e && e.noSpam) return { ok: false, error: "Couldn't find a Spam folder in this inbox." };
    return { ok: false, error: await explain(e, cfg) };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}

module.exports.scanPromos = scanPromos;
module.exports.trashPromos = trashPromos;

// ================= Rescue order emails from Spam =================
// Moves order and shipping emails from Spam back to the Inbox, but only when the
// receiving server verified they really came from the store (DMARC pass for the
// store's own domain). Look-alike phishing ("Your Target order...") from other
// domains fails that check and is left in Spam.
const RETAILER_DOMAINS = ["target.com", "walmart.com", "pokemoncenter.com", "pokemon.com", "bestbuy.com", "amazon.com", "costco.com",
  "samsclub.com", "gamestop.com", "apple.com", "homedepot.com", "lowes.com", "nike.com", "footlocker.com", "kohls.com", "macys.com", "ebay.com"];
const retailerOf = (domain) => { const d = String(domain || "").toLowerCase().replace(/\.$/, ""); return RETAILER_DOMAINS.find(r => d === r || d.endsWith("." + r)) || ""; };

// True when the receiving server's Authentication-Results says DMARC passed for this
// retailer's domain. Only the topmost header counts: it's the one our own mail server
// added. Lower ones could have been written by the sender.
function verifiedFrom(authHeaders, fromDomain) {
  const store = retailerOf(fromDomain);
  const top = (authHeaders || []).find(h => /authentication-results:/i.test(h)) || "";
  if (!store || !top) return false;
  const m = top.match(/dmarc=pass\b[^;]*?header\.from=([\w.-]+)/i);
  return !!m && retailerOf(m[1]) === store;
}

async function rescueSpam(cfg) {
  const c = await open(cfg);
  try {
    await c.connect();
    let folder;
    try { folder = await resolveFolder(c, "spam"); } catch (e) { if (e && e.noSpam) return { ok: true, moved: 0, items: [] }; throw e; }
    const lock = await c.getMailboxLock(folder.path);
    try {
      const since = new Date(Date.now() - (Number(cfg.days) || 30) * 86400000);
      const uids = ((await c.search({ since }, { uid: true })) || []).slice(-2000);
      const pick = [], items = [];
      if (uids.length) {
        for await (const m of c.fetch(uids, { uid: true, envelope: true, headers: ["authentication-results"] }, { uid: true })) {
          const subj = m.envelope?.subject || "";
          if (!CONFIRM.test(subj) || SKIP.test(subj)) continue;
          const from = (m.envelope?.from || [])[0] || {};
          const domain = String(from.address || "").split("@")[1] || "";
          const auth = (m.headers ? m.headers.toString("utf8") : "").split(/\r?\n(?=authentication-results:)/i);
          if (!verifiedFrom(auth, domain)) continue;
          pick.push(m.uid); items.push({ from: from.name || from.address || "", subject: subj.slice(0, 140) });
        }
      }
      if (!pick.length) return { ok: true, moved: 0, items: [] };
      return { ok: true, moved: await moveMail(c, pick, "INBOX"), items };
    } finally { lock.release(); }
  } catch (e) {
    return { ok: false, error: await explain(e, cfg) };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}
module.exports.rescueSpam = rescueSpam;
module.exports._rescue = { verifiedFrom, retailerOf };

// ================= Find in Spam (desktop 14, pages from 1.9.136) =================
// listSpam: the Spam folder's emails from cfg.days back (the newest SPAM_LIST_MAX), each with its UID, sender, subject,
// when it came, and which store the receiving server verified it came from (verifiedBy, or ""). The page decides which
// to move, by a search the person typed or one they saved, so what counts can change with a page update.
// spamToInbox: moves those UIDs from Spam to the Inbox, only while the Spam folder is the one listed (its UIDVALIDITY),
// and only the ones still there (gone: how many were moved or deleted since the list).
const SPAM_LIST_MAX = 3000;
// The page shows "From target.com" for a verified one, so here the header must be the mail provider's own: its authserv-id
// (the name before the first ";") belongs to the provider of the IMAP server, or shares the IMAP server's domain. A server
// that writes no Authentication-Results leaves the sender's own, forged one on top, which verifiedFrom alone would trust.
// Microsoft's header has no authserv-id, so outlook.com and Office 365 mail isn't shown as verified.
const AUTH_IDS = [[/(^|\.)(gmail|googlemail|google)\.com$/i, /(^|\.)google\.com$/i], [/(^|\.)(me|mac|icloud|apple)\.com$/i, /(^|\.)(icloud|apple|me)\.com$/i],
  [/(^|\.)(yahoo|aol)\.com$/i, /(^|\.)(yahoo|aol|yahoodns)\.(com|net)$/i], [/(^|\.)(fastmail|messagingengine)\.com$/i, /(^|\.)(messagingengine|fastmail)\.com$/i],
  [/(^|\.)zoho(mail)?\.(com|eu|in)$/i, /(^|\.)zoho(mail)?\.(com|eu|in)$/i]];
const baseDomain = (h) => String(h || "").toLowerCase().replace(/\.$/, "").split(".").slice(-2).join(".");
// The provider's own headers are the leading run whose authserv-id is the provider's (iCloud writes BIMI's, dmarc's, DKIM's and
// SPF's apart, BIMI's on top), and its DMARC result is the first of them with one: a sender's forged "dmarc=pass" under it, even
// claiming the provider's id, doesn't count. A host FAFO doesn't know counts when the id shares its domain (not an IP address).
function verifiedBy(host, authHeaders, fromDomain) {
  const h = String(host || "").toLowerCase(), known = AUTH_IDS.find(([imap]) => imap.test(h));
  const idOf = (x) => (String(x).replace(/^\s*authentication-results:\s*/i, "").split(";")[0] || "").trim().split(/\s+/)[0].toLowerCase();
  const ip = /^[\d.]+$|:/.test(h);
  const ours = (id) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(id) && (known ? known[1].test(id) : !ip && baseDomain(id) === baseDomain(h));
  const run = [];
  for (const x of (authHeaders || []).filter(x => /authentication-results:/i.test(x))) { if (!ours(idOf(x))) break; run.push(x); }
  const dmarc = run.find(x => /\bdmarc=/i.test(x));
  return dmarc && verifiedFrom([dmarc], fromDomain) ? retailerOf(fromDomain) : "";
}
async function listSpamOn(c, cfg) {
  let folder;
  try { folder = await resolveFolder(c, "spam"); } catch (e) { if (e && e.noSpam) return { ok: true, noSpam: true, uidValidity: "", items: [] }; throw e; }
  const lock = await c.getMailboxLock(folder.path);
  try {
    const uidValidity = String(c.mailbox && c.mailbox.uidValidity || "");
    const since = new Date(Date.now() - (Number(cfg.days) || 30) * 86400000);
    const found = await c.search({ since }, { uid: true });
    if (found === false) throw new Error("SEARCH_FAILED");
    const all = found || [], uids = all.slice(-SPAM_LIST_MAX), items = [];
    if (uids.length) {
      for await (const m of c.fetch(uids, { uid: true, envelope: true, internalDate: true, headers: ["authentication-results"] }, { uid: true })) {
        const from = ((m.envelope && m.envelope.from) || [])[0] || {};
        const address = String(from.address || "").slice(0, 320);
        const auth = (m.headers ? m.headers.toString("utf8") : "").split(/\r?\n(?=authentication-results:)/i);
        const when = m.internalDate || (m.envelope && m.envelope.date);
        const at = when ? new Date(when).getTime() : 0;
        items.push({ uid: m.uid, name: String(from.name || "").slice(0, 200), address, subject: String((m.envelope && m.envelope.subject) || "").slice(0, 300),
          at: Number.isFinite(at) ? at : 0, verified: verifiedBy(cfg.host, auth, address.split("@")[1] || "") });
      }
    }
    return { ok: true, uidValidity, folder: folder.path, items, partial: all.length > uids.length };
  } finally { lock.release(); }
}
async function spamToInboxOn(c, uids, uidValidity) {
  let folder;
  try { folder = await resolveFolder(c, "spam"); } catch (e) { if (e && e.noSpam) return { ok: false, error: "Couldn't find a Spam folder in this inbox." }; throw e; }
  const lock = await c.getMailboxLock(folder.path);
  try {
    // If the folder was rebuilt since the list, message numbers may point elsewhere. Stop.
    if (!uidValidity || String(c.mailbox && c.mailbox.uidValidity || "") !== String(uidValidity))
      return { ok: false, error: "The Spam folder changed since the search. Search again, then retry." };
    // Only the ones still in Spam: moved or deleted since the list (by Clean emails, another computer, the email app), a UID
    // is gone, and a move of it would count as moved on a server that doesn't say which moved.
    const found = await c.search({ uid: uids.join(",") }, { uid: true });
    if (found === false) throw new Error("SEARCH_FAILED");
    const there = new Set((found || []).map(Number)), still = uids.filter(u => there.has(u));
    if (!still.length) return { ok: true, moved: 0, gone: uids.length };
    try { return { ok: true, moved: await moveMail(c, still, "INBOX"), gone: uids.length - still.length }; }
    catch (e) {
      if (String(e && e.message) === "MOVE_FAILED") return { ok: false, error: "The mail server didn't move the emails to your Inbox, so they're still in Spam." };
      throw e;
    }
  } finally { lock.release(); }
}
async function listSpam(cfg) {
  const c = await open(cfg);
  try { await c.connect(); return await listSpamOn(c, cfg); }
  catch (e) { return { ok: false, error: await explain(e, cfg) }; }
  finally { try { await c.logout(); } catch { try { c.close(); } catch {} } }
}
async function spamToInbox(cfg, uids, uidValidity) {
  uids = (Array.isArray(uids) ? uids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 5000);
  if (!uids.length) return { ok: false, error: "Nothing selected." };
  const c = await open(cfg);
  try { await c.connect(); return await spamToInboxOn(c, uids, uidValidity); }
  catch (e) { return { ok: false, error: await explain(e, cfg) }; }
  finally { try { await c.logout(); } catch { try { c.close(); } catch {} } }
}
module.exports.listSpam = listSpam;
module.exports.spamToInbox = spamToInbox;
module.exports._spam = { listSpamOn, spamToInboxOn, SPAM_LIST_MAX, verifiedBy };

// ================= Codes (desktop 19, pages from 1.9.186) =================
// listCodes: recent mail from the Inbox and Spam (cfg.days back, the newest CODE_LIST_MAX each), each with its
// sender, subject and when it came. Read-only (EXAMINE: nothing is marked read, moved or deleted). The page pulls
// the verification / one-time code out of the subject line (where Walmart, Target, Amazon and the rest put it), so
// which subjects count, and how the code is read, can change with a page update. Nothing is kept here.
const CODE_LIST_MAX = 400;
async function listCodesOn(c, cfg) {
  const since = new Date(Date.now() - Math.min(30, Math.max(1, Number(cfg.days) || 3)) * 86400000);
  const which = cfg.spam === false ? ["inbox"] : ["inbox", "spam"];
  const items = [], failed = [];
  let partial = false;
  for (const w of which) {
    let folder;
    try { folder = await resolveFolder(c, w); }
    catch (e) { if (e && e.noSpam) continue; failed.push({ folder: w, error: friendlyError(e) }); continue; }
    let lock;
    try { lock = await c.getMailboxLock(folder.path, { readOnly: true }); }
    catch (e) { if (w === "inbox") throw e; failed.push({ folder: folder.path, error: friendlyError(e) }); continue; }
    try {
      let found;
      try { found = await c.search({ since }, { uid: true }); }
      catch (e) { if (w === "inbox") throw e; failed.push({ folder: folder.path, error: friendlyError(e) }); continue; }
      if (found === false) { if (w === "inbox") throw new Error("SEARCH_FAILED"); failed.push({ folder: folder.path, error: "Search failed." }); continue; }
      const all = found || [], uids = all.slice(-CODE_LIST_MAX);
      if (all.length > uids.length) partial = true;
      if (uids.length) {
        try {
          for await (const m of c.fetch(uids, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
            const from = ((m.envelope && m.envelope.from) || [])[0] || {};
            const when = m.internalDate || (m.envelope && m.envelope.date);
            const at = when ? new Date(when).getTime() : 0;
            items.push({ uid: m.uid, folder: folder.spam ? "spam" : "inbox",
              name: String(from.name || "").slice(0, 200), address: String(from.address || "").slice(0, 320),
              subject: String((m.envelope && m.envelope.subject) || "").slice(0, 300),
              at: Number.isFinite(at) ? at : 0 });
          }
        } catch (e) { if (w === "inbox") throw e; failed.push({ folder: folder.path, error: friendlyError(e) }); continue; }
      }
    } finally { lock.release(); }
  }
  return { ok: true, items, partial, failed };
}
async function listCodes(cfg) {
  const c = await open(cfg);
  try { await c.connect(); return await listCodesOn(c, cfg); }
  catch (e) { return { ok: false, error: await explain(e, cfg), items: [], partial: false, failed: [] }; }
  finally { try { await c.logout(); } catch { try { c.close(); } catch {} } }
}
module.exports.listCodes = listCodes;
module.exports._codes = { listCodesOn, CODE_LIST_MAX };

// ================= A canceled order's emails =================
// Moves every email naming one of the given order numbers (its confirmation, the cancellation, shipping
// notes, forwards) to Trash: from the main folder (All Mail on Gmail) and Spam. The server's search finds
// candidates; each is then read and moved only when its subject or text has one of the numbers as a whole
// word and none of the `keep` numbers (orders still in FAFO, so a note about several orders stays). Trash
// keeps them restorable. Order numbers need 6 to 40 letters, digits or dashes, at least 5 of them digits.
const ORDER_NO = /^(?=(?:[^0-9]*[0-9]){5})[A-Za-z0-9-]{6,40}$/;
const orderNoList = (a, max) => Array.from(new Set((Array.isArray(a) ? a : []).map(x => String(x == null ? "" : x).trim().toUpperCase()).filter(n => ORDER_NO.test(n)))).slice(0, max);
// The words of an email that could be order numbers: runs of letters, digits and dashes, and their parts between dashes.
// The dashes at a run's ends come off by index: /^-+|-+$/ took time with the square of a long run of dashes inside one
// ("A" + 600,000 dashes + "B" held the main process for minutes; the review of the v1.9.167 download).
function orderTokens(text) {
  const out = new Set();
  for (const t of String(text || "").toUpperCase().match(/[A-Z0-9-]{6,}/g) || []) {
    let a = 0, b = t.length;
    while (a < b && t.charCodeAt(a) === 45) a++;
    while (b > a && t.charCodeAt(b - 1) === 45) b--;
    out.add(t.slice(a, b));
    for (const p of t.split("-")) if (p.length >= 6) out.add(p);
  }
  return out;
}
const mailText = (mail) => [mail.subject || "", mail.text || "", stripTags(dropScriptStyle(String(mail.html || ""), " "), " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d))].join("\n");
const gmDate = (d) => d.toISOString().slice(0, 10).replace(/-/g, "/");

// With a connected client: finds and moves. orders [{no, since: "YYYY-MM-DD"}], keep [numbers].
async function moveOrderMail(c, cfg, orders, keep) {
  const want = new Map();
  for (const o of Array.isArray(orders) ? orders : []) {
    const [no] = orderNoList([o && o.no], 1);
    if (!no) continue;
    const at = /^\d{4}-\d{2}-\d{2}$/.test(String(o.since || "")) ? new Date(o.since + "T00:00:00Z") : null;
    const since = at && !isNaN(at) ? new Date(at.getTime() - 3 * 86400000) : new Date(Date.now() - 400 * 86400000);
    if (!want.has(no) || since < want.get(no)) want.set(no, since);
    if (want.size >= 500) break;
  }
  const keepSet = new Set(orderNoList(keep, 50000).filter(n => !want.has(n)));
  const found = {}, empty = { ok: true, moved: 0, found, kept: 0, boxes: [] };
  if (!want.size) return empty;
  const isGmail = /gmail\.com|googlemail\.com/i.test(cfg.host) || c.capabilities?.has?.("X-GM-EXT-1");
  const list = await c.list();
  const trash = list.find(b => b.specialUse === "\\Trash") || list.find(b => /^(\[gmail\]\/)?(trash|bin|deleted items|deleted messages)$/i.test(b.path));
  if (!trash) return { ok: false, error: "Couldn't find a Trash folder in this inbox, so its emails stay where they are." };
  const boxes = (await pickMailboxes(c, isGmail)).filter(p => p !== trash.path);
  const nos = Array.from(want.keys());
  let moved = 0, kept = 0, partial = false;
  const done = [];
  try {
    for (const [bi, box] of boxes.entries()) {
      let lock;
      try { lock = await c.getMailboxLock(box); } catch (e) { if (bi === 0) throw e; continue; }
      try {
        const cand = new Set();
        for (let i = 0; i < nos.length; i += 20) {
          const batch = nos.slice(i, i + 20);
          const since = new Date(Math.min(...batch.map(n => want.get(n).getTime())));
          const uids = isGmail
            ? await c.search({ gmraw: "(" + batch.map(n => '"' + n + '"').join(" OR ") + ") after:" + gmDate(since) }, { uid: true })
            : await c.search({ since, or: batch.flatMap(n => [{ subject: n }, { body: n }]) }, { uid: true });
          if (!Array.isArray(uids)) throw new Error("SEARCH_FAILED");   // imapflow answers false when the server refuses
          for (const u of uids) cand.add(u);
          if (cand.size >= 3000 && i + 20 < nos.length) { partial = true; break; }
        }
        if (cand.size > 3000) partial = true;
        const pick = [];
        if (cand.size) {
          for await (const m of c.fetch(Array.from(cand).slice(0, 3000), { uid: true, source: true }, { uid: true })) {
            try {
              const words = orderTokens(mailText(await simpleParser(m.source)));
              const hits = nos.filter(n => words.has(n));
              if (!hits.length) continue;
              if (keepSet.size && Array.from(words).some(w => keepSet.has(w))) { kept++; continue; }
              pick.push(m.uid);
              hits.forEach(n => { found[n] = (found[n] || 0) + 1; });
            } catch {}
          }
        }
        if (pick.length) moved += await moveMail(c, pick, trash.path);
        done.push(box);
      } finally { lock.release(); }
    }
  } catch (e) {
    // What moved before the failure is said too, so the page counts it.
    return { ok: false, error: await explain(e, cfg), moved, found, kept, boxes: done, partial };
  }
  // partial: more emails matched than one run reads (3000 a folder), so some are left where they were.
  return { ok: true, moved, found, kept, boxes: done, trash: trash.path, partial };
}
async function trashOrderMail(cfg, orders, keep) {
  const c = await open(cfg);
  try {
    await c.connect();
    return await moveOrderMail(c, cfg, orders, keep);
  } catch (e) {
    return { ok: false, error: await explain(e, cfg) };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}
module.exports.trashOrderMail = trashOrderMail;
module.exports._orderMail = { moveOrderMail, orderTokens, orderNoList, ORDER_NO, moveMail };
module.exports._clean = { PROTECT, SPAM_KEEP, looksPromoSender, forwardedFrom, normSubject, cleanRules, isSurvey, isSale, isProtected };

// ================= An order's emails on to a buyer (desktop 15, pages from 1.9.139) =================
// The seller's own FAFO sends orders to one of its buyers' FAFOs (Send to buyer, 1.9.138), and the owner asked for the
// store's emails about each one to go to that buyer's inbox too (2026-11-07: "the email gets forwarded to that specific
// buyer too"; their buyers are close friends who may see the accounts' emails). findOrderMail finds them, as moveOrderMail
// does, in the main folder (All Mail on Gmail, never Sent or Trash) and Spam: read and kept only when one of the numbers is a
// whole word in it and none of `others` is (another buyer's order, or the seller's own, which a note about several orders
// would carry along), never one FAFO forwarded itself (FWD_MARK) or one sent from this mailbox. Each comes with an id from its
// Message-ID (`mailKey`), the same in every folder and on every computer, so the page forwards each email once. forwardMail
// sends the ones the page picked, by folder, UID and UIDVALIDITY, from this mailbox over SMTP with the same app password, as a
// mail app's Forward writes it: "Fwd:", the original's From, Date, Subject and To, then its own HTML with its pictures and
// attachments. The page asks the license worker before each send, so two computers on one mailbox don't both send it.
// Only the store's own emails go: never a reply (a buyer answering a forward, or anyone's "Re:"), an auto-reply or a bounce
// (`notStoreMail`), nor one from an address in `skipFrom` (the buyers' own), which would go back to them or, once an order
// moves to another buyer, to that one; and a bounce quoting a forward (FWD_MARK anywhere in it) never goes again, so a
// mistyped address can't loop. The newest are kept when more match than one call returns, after the ids the buyer has.
const crypto = require("crypto");
const FWD_MARK = "X-FAFO-Forwarded";
// The first line of a forward's text: the buyer's own FAFO reads it and leaves the email to the seller's alerts.
const FWD_NOTE = "Forwarded by FAFO from your seller's inbox.";
const FWD_FIND_MAX = 500, FWD_SEND_MAX = 50, FWD_ATTACH_MAX = 15 * 1024 * 1024;
const FWD_TO = /^[^\s@,;:<>()"'\\]+@[^\s@,;:<>()"'\\]+\.[A-Za-z]{2,}$/;
const fwdAddr = (to) => { const t = String(to || "").trim(); return t.length <= 200 && FWD_TO.test(t) ? t : ""; };
const FWD_REPLY = /^\s*(re|aw|sv|vs|antw|odp|r|ynt|res)\s*(\[\d+\])?\s*:/i;
const FWD_AUTO = /^\s*(automatic reply|auto(matic)?[- ]?(reply|response)|autoreply|out of (the )?office|ooo\b|away from|undeliverable|undelivered|not delivered|delivery (status notification|failure|failed|has failed|incomplete|delayed)|mail delivery (failed|failure|subsystem)|returned mail|returned to sender|failure notice|message (not delivered|delivery failure|blocked)|could not be delivered|warning: could not send)/i;
const headerText = (mail, name) => { const v = mail.headers && mail.headers.get(name); return v == null ? "" : typeof v === "string" ? v : String(v.value || v.text || (Array.isArray(v) ? v.join(" ") : "")); };
// A reply, auto-reply or bounce, not the store's own email.
function notStoreMail(mail, raw) {
  const from = mail.from && mail.from.value && mail.from.value[0] ? String(mail.from.value[0].address || "").toLowerCase() : "";
  if (/^(mailer-daemon|postmaster|mail-daemon|bounces?\+?[^@]*|mailerdaemon)@/.test(from)) return true;
  const subject = String(mail.subject || "");
  if (FWD_REPLY.test(subject) || FWD_AUTO.test(subject)) return true;
  const ct = mail.headers && mail.headers.get("content-type");
  if (ct && /^multipart\/report$/i.test(String(ct.value || ct))) return true;
  if (/^auto-(replied|notified)/i.test(headerText(mail, "auto-submitted").trim())) return true;
  if (mail.headers && (mail.headers.has("x-autoreply") || mail.headers.has("x-autorespond") || mail.headers.has("x-autoresponse"))) return true;
  if (/^auto[_-]?reply$/i.test(headerText(mail, "precedence").trim())) return true;
  if (/fafo-fwd\./i.test(headerText(mail, "in-reply-to") + " " + headerText(mail, "references"))) return true;   // answers a forward
  if (raw && /x-fafo-forwarded\s*:/i.test(raw)) return true;   // one FAFO forwarded, or a bounce quoting one
  return false;
}
function mailKey(mail) {
  const from = mail.from && mail.from.value && mail.from.value[0] ? String(mail.from.value[0].address || "").toLowerCase() : "";
  const k = String(mail.messageId || "").trim() || [from, mail.date ? mail.date.toISOString() : "", mail.subject || ""].join("|");
  return crypto.createHash("sha256").update(k).digest("hex").slice(0, 24);
}
// opts: skipFrom [addresses] (the buyers' own, whose mail never goes), skip [ids] (the ones the buyer has, left out before
// FWD_FIND_MAX counts). orders come newest first, so the 500 kept are the newest.
async function findOrderMailOn(c, cfg, orders, others, opts) {
  const want = new Map();
  const skipFrom = new Set((Array.isArray(opts && opts.skipFrom) ? opts.skipFrom : []).slice(0, 5000).map(a => String(a || "").trim().toLowerCase()).filter(Boolean));
  const skipIds = new Set((Array.isArray(opts && opts.skip) ? opts.skip : []).slice(0, 20000).map(String));
  for (const o of Array.isArray(orders) ? orders : []) {
    const [no] = orderNoList([o && o.no], 1);
    if (!no) continue;
    const at = /^\d{4}-\d{2}-\d{2}$/.test(String(o.since || "")) ? new Date(o.since + "T00:00:00Z") : null;
    const since = at && !isNaN(at) ? new Date(at.getTime() - 3 * 86400000) : new Date(Date.now() - 120 * 86400000);
    if (!want.has(no) || since < want.get(no)) want.set(no, since);
    if (want.size >= 500) break;
  }
  const otherSet = new Set(orderNoList(others, 50000).filter(n => !want.has(n)));
  const found = [], seen = new Set(), checked = [], self = String(cfg.email || "").trim().toLowerCase();
  let mixed = 0, partial = false;
  if (!want.size) return { ok: true, found, mixed, partial, boxes: [], checked };
  const isGmail = /gmail\.com|googlemail\.com/i.test(cfg.host) || c.capabilities?.has?.("X-GM-EXT-1");
  const list = await c.list();
  const trash = list.find(b => b.specialUse === "\\Trash") || list.find(b => /(^|\/)(trash|bin|deleted items|deleted messages)$/i.test(b.path));
  const boxes = (await pickMailboxes(c, isGmail)).filter(p => !trash || p !== trash.path);
  const nos = Array.from(want.keys()), done = [];
  for (const [bi, box] of boxes.entries()) {
    let lock;
    try { lock = await c.getMailboxLock(box); } catch (e) { if (bi === 0) throw e; continue; }
    try {
      const cand = new Set();
      for (let i = 0; i < nos.length; i += 20) {
        const batch = nos.slice(i, i + 20);
        const since = new Date(Math.min(...batch.map(n => want.get(n).getTime())));
        const uids = isGmail
          ? await c.search({ gmraw: "(" + batch.map(n => '"' + n + '"').join(" OR ") + ") after:" + gmDate(since) + " -in:sent" }, { uid: true })
          : await c.search({ since, or: batch.flatMap(n => [{ subject: n }, { body: n }]) }, { uid: true });
        if (!Array.isArray(uids)) throw new Error("SEARCH_FAILED");
        for (const u of uids) cand.add(u);
        if (cand.size >= 3000 && i + 20 < nos.length) { partial = true; break; }
      }
      if (cand.size > 3000) partial = true;
      const uidValidity = String(c.mailbox && c.mailbox.uidValidity || "");
      if (cand.size) {
        // The newest 3000 (UIDs grow as mail comes in). Their headers first: what the buyer has, what isn't the store's, and
        // what this mailbox or a buyer sent is never downloaded, so a run every few minutes reads only what's new (Gmail
        // stops IMAP for a day past 2.5 GB downloaded).
        const uids = Array.from(cand).map(Number).sort((a, b) => b - a).slice(0, 3000), need = [];
        for await (const m of c.fetch(uids, { uid: true, headers: true }, { uid: true })) {
          try {
            const raw = Buffer.isBuffer(m.headers) ? m.headers.toString("latin1") : String(m.headers || "");
            const head = await simpleParser(raw.replace(/(\r?\n)*$/, "\r\n\r\n"));
            if (head.headers && head.headers.has(FWD_MARK.toLowerCase())) continue;   // one FAFO forwarded
            const from = head.from && head.from.value && head.from.value[0] ? String(head.from.value[0].address || "").toLowerCase() : "";
            if (from && (from === self || skipFrom.has(from))) continue;   // sent from this mailbox, or by a buyer
            if (notStoreMail(head, raw)) continue;
            const id = mailKey(head);
            if (seen.has(id) || skipIds.has(id)) continue;   // found in a folder before, or the buyer has it
            need.push(m.uid);
          } catch {}
        }
        if (need.length) for await (const m of c.fetch(need, { uid: true, source: true }, { uid: true })) {
          let id = "";
          try {
            const mail = await simpleParser(m.source);
            id = mailKey(mail);
            if (seen.has(id) || skipIds.has(id)) continue;
            const from = mail.from && mail.from.value && mail.from.value[0] ? String(mail.from.value[0].address || "").toLowerCase() : "";
            // A bounce quoting a forward in its body: said (checked), so the page leaves it out of the next searches. One that
            // names no order here as a whole word, or another order too, isn't: that can change (its other order sent to this
            // buyer too), and the next search reads it again.
            if (notStoreMail(mail, Buffer.isBuffer(m.source) ? m.source.toString("latin1") : String(m.source || ""))) { checked.push(id); continue; }
            const words = orderTokens(mailText(mail));
            const hits = nos.filter(n => words.has(n));
            if (!hits.length) continue;
            if (otherSet.size && Array.from(words).some(w => otherSet.has(w))) { mixed++; continue; }
            seen.add(id);
            found.push({ id, no: hits, folder: box, uid: m.uid, uidValidity, subject: String(mail.subject || "").slice(0, 200), date: mail.date && !isNaN(mail.date) ? mail.date.toISOString() : "", from, bi });
          } catch {}
        }
      }
      done.push(box);
    } finally { lock.release(); }
  }
  // The newest FWD_FIND_MAX, then oldest first, so the buyer's inbox reads in order.
  const older = (a, b) => String(a.date).localeCompare(String(b.date)) || a.bi - b.bi || a.uid - b.uid;
  found.sort((a, b) => older(b, a));
  if (found.length > FWD_FIND_MAX) { partial = true; found.length = FWD_FIND_MAX; }
  found.sort(older);
  found.forEach(f => { delete f.bi; });
  return { ok: true, found, mixed, partial, boxes: done, checked: Array.from(new Set(checked)).slice(0, 3000) };
}
// The email as a mail app forwards it.
const fwdEsc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
function forwardOf(mail, from, to, id) {
  const who = (a) => (a && a.text) || "";
  const head = [["From", who(mail.from)], ["Date", mail.date && !isNaN(mail.date) ? mail.date.toUTCString() : ""], ["Subject", mail.subject || ""], ["To", who(mail.to)]].filter(([, v]) => v);
  const subject = /^\s*fwd?\s*:/i.test(mail.subject || "") ? String(mail.subject) : "Fwd: " + (mail.subject || "");
  let body = mail.html ? String(mail.html) : `<pre style="white-space:pre-wrap;font-family:inherit">${fwdEsc(mail.text || "")}</pre>`;
  const styles = styleBlocks(body);
  body = dropHtmlBody(dropHead(dropDoctype(body)));
  const html = `${styles}<div style="font-family:Arial,sans-serif;font-size:13px">---------- Forwarded message ---------<br>${head.map(([k, v]) => `${k}: ${fwdEsc(v)}`).join("<br>")}</div><br>${body}`;
  const plain = mail.text || stripTags(dropScriptStyle(String(mail.html || ""), " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n"), " ")
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&amp;/gi, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
  const text = `${FWD_NOTE}\n\n---------- Forwarded message ---------\n${head.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${plain}`;
  let size = 0;
  const attachments = [];
  for (const a of mail.attachments || []) {
    const n = a.content ? a.content.length : 0;
    if (size + n > FWD_ATTACH_MAX) continue;   // a mailbox takes about 25 MB a message
    size += n;
    attachments.push({ filename: a.filename || undefined, content: a.content, contentType: a.contentType, cid: a.cid || undefined, contentDisposition: a.contentDisposition === "inline" ? "inline" : "attachment" });
  }
  // Its own Message-ID says it's a forward, so a reply to it (In-Reply-To, References) is never forwarded.
  const domain = (String(from || "").split("@")[1] || "fafo.invalid").replace(/[^A-Za-z0-9.-]/g, "") || "fafo.invalid";
  const messageId = `<fafo-fwd.${String(id).replace(/[^0-9a-f]/gi, "")}.${crypto.randomBytes(6).toString("hex")}@${domain}>`;
  return { from, to, subject, html, text, attachments, messageId, headers: { [FWD_MARK]: id }, references: mail.messageId || undefined };
}
// The SMTP server of the IMAP server's provider: its known one, or smtp. in place of imap., on 465 then 587.
function smtpServers(host) {
  const h = String(host || "").toLowerCase();
  const known = [[/gmail\.com$|googlemail\.com$/, "smtp.gmail.com", 465], [/(^|\.)mail\.me\.com$|icloud\.com$/, "smtp.mail.me.com", 587],
    [/yahoo\.com$/, "smtp.mail.yahoo.com", 465], [/aol\.com$/, "smtp.aol.com", 465], [/outlook\.com$|office365\.com$|hotmail\.com$|live\.com$/, "smtp-mail.outlook.com", 587],
    [/fastmail\.com$/, "smtp.fastmail.com", 465], [/zoho\.com$/, "smtp.zoho.com", 465], [/gmx\.(com|net)$/, "mail.gmx.com", 587]];
  for (const [re, server, port] of known) if (re.test(h)) return [{ host: server, port }];
  const server = /^imap\./.test(h) ? h.replace(/^imap\./, "smtp.") : h;
  return [{ host: server, port: 465 }, { host: server, port: 587 }];
}
// One connection and one sign-in for the whole call (pool), not one a message. maxRequeues: a pooled transport puts a message
// back in its queue whenever its connection closes without an error, with no limit unless this is set, and a server that
// closes before its greeting (antivirus mail scanning, a provider's connection limit) does that every time: forwardMail then
// never returned, holding its inbox's lock and reconnecting several times a second (the review of desktop 1.9.161). One
// requeue, then the message fails and the call says so.
function smtpOptions(cfg, s) {
  return { host: s.host, port: s.port, secure: s.port === 465, requireTLS: s.port !== 465, pool: true, maxConnections: 1, maxMessages: 100, maxRequeues: 1,
    auth: smtpAuth(cfg), connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 60000,
    tls: cfg.insecureTls ? { rejectUnauthorized: false } : Object.assign({ servername: s.host }, trust.tlsOptions()) };
}
function smtpTransport(cfg, s) { return require("nodemailer").createTransport(smtpOptions(cfg, s)); }
const smtpAuthFailed = (e) => !!e && (e.code === "EAUTH" || /\b535\b|authentication|Username and Password not accepted/i.test(String(e.response || e.message || "")));
// Sending limits and throttling (Gmail's daily quota, 421 and 45x answers, "too many"), as opposed to one email the server
// won't take: the rest would be refused the same way, and trying each one only keeps the mailbox throttled longer.
const SMTP_LIMIT = /\b5\.4\.5\b|\b4\.7\.\d+\b|quota|rate.?limit|too many|limit exceeded|sending limit|try again later|temporarily (deferred|rejected|blocked)/i;
const smtpLimited = (e) => !!e && (Number(e.responseCode) === 421 || (Number(e.responseCode) >= 450 && Number(e.responseCode) < 460) || SMTP_LIMIT.test(String(e.response || "")));
// What stops the rest of a call: signing in, the connection, the buyer's address refused (every one goes there), a limit.
const smtpStops = (e) => smtpAuthFailed(e) || smtpLimited(e) || !!e && (e.code === "EENVELOPE" || /ECONNREFUSED|ECONNRESET|ECONNECTION|ETIMEDOUT|ESOCKET|ENOTFOUND|EAI_AGAIN|ETLS/i.test(String(e.code || e.message || "")));
function smtpError(e) {
  const m = String((e && (e.response || e.message)) || e || "");
  if (/basic authentication is disabled|5\.7\.139/i.test(m)) return "This mail provider doesn't let apps send email with an app password, so FAFO can't forward from this inbox.";
  if (smtpLimited(e)) return "The mail server is limiting how much this inbox sends, so FAFO stopped forwarding from it for now: " + m.slice(0, 120);
  if (e && e.code === "EENVELOPE") return "The mail server refused the buyer's address: " + m.slice(0, 120);
  if (smtpAuthFailed(e)) return "The mail server didn't let FAFO send from this inbox. Use an app password, not your normal password.";
  if (/ENOTFOUND|EAI_AGAIN/i.test(m)) return "Couldn't find this inbox's outgoing mail server.";
  if (/ECONNREFUSED|ETIMEDOUT|ESOCKET|timed? ?out/i.test(m)) return "Couldn't connect to this inbox's outgoing mail server.";
  if (/certificate|self.signed|TLS/i.test(m)) return CERT_ERROR;
  return m.slice(0, 160) || "The mail server didn't send the email.";
}
// With a connected IMAP client and send(message) (one SMTP connection, opened by the caller): items [{id, folder, uid,
// uidValidity}], each sent only while its folder's UIDVALIDITY is the one found and the email there is still that one. res
// ({sent, failed, gone}) fills as it goes, so what was sent before a failure that stops the rest is still said.
async function forwardMailOn(c, cfg, items, to, send, res) {
  const out = res || { sent: [], failed: [], gone: [] }, { sent, failed, gone } = out;
  const byFolder = new Map();
  for (const it of (Array.isArray(items) ? items : []).slice(0, FWD_SEND_MAX)) {
    if (!it || !it.id || !it.folder || !(Number(it.uid) > 0)) continue;
    if (!byFolder.has(it.folder)) byFolder.set(it.folder, []);
    byFolder.get(it.folder).push(it);
  }
  for (const [folder, list] of byFolder) {
    let lock;
    try { lock = await c.getMailboxLock(folder); } catch { list.forEach(it => gone.push(it.id)); continue; }
    try {
      const uv = String(c.mailbox && c.mailbox.uidValidity || "");
      const ok = list.filter(it => String(it.uidValidity) === uv);
      list.filter(it => String(it.uidValidity) !== uv).forEach(it => gone.push(it.id));
      const byUid = new Map(), seen = new Set();
      for (const it of ok) { if (byUid.has(Number(it.uid))) gone.push(it.id); else byUid.set(Number(it.uid), it); }   // one email a UID
      if (byUid.size) {
        const sources = [];
        for await (const m of c.fetch(Array.from(byUid.keys()), { uid: true, source: true }, { uid: true })) sources.push(m);
        for (const m of sources) {
          const it = byUid.get(Number(m.uid)); if (!it) continue;
          seen.add(it.id);
          let mail;
          try { mail = await simpleParser(m.source, { keepCidLinks: true }); } catch { failed.push({ id: it.id, error: "FAFO couldn't read this email." }); continue; }
          if (mailKey(mail) !== it.id) { gone.push(it.id); continue; }   // another email has that number now
          try { await send(forwardOf(mail, cfg.email, to, it.id)); sent.push(it.id); }
          catch (e) {
            failed.push({ id: it.id, error: smtpError(e) });
            if (smtpStops(e)) { if (e && typeof e === "object") e.fafoSmtp = true; throw e; }   // the rest would fail the same way
          }
        }
      }
      Array.from(byUid.values()).filter(it => !seen.has(it.id)).forEach(it => gone.push(it.id));   // deleted or moved since
    } finally { lock.release(); }
  }
  return Object.assign(out, { ok: true });
}
async function findOrderMail(cfg, orders, others, opts) {
  const c = await open(cfg);
  try {
    await c.connect();
    return await findOrderMailOn(c, cfg, orders, others, opts);
  } catch (e) {
    return { ok: false, error: await explain(e, cfg) };
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
  }
}
// opts.transport (tests only): nodemailer transport options in place of the inbox's SMTP server.
async function forwardMail(cfg, items, to, opts) {
  const dest = fwdAddr(to);
  if (!dest) return { ok: false, error: "That isn't an email address FAFO can forward to." };
  if (!Array.isArray(items) || !items.length) return { ok: true, sent: [], failed: [], gone: [] };
  await trust.ready;
  // An OAuth inbox: trade the refresh token for an access token once, for both SMTP (here) and IMAP (open, below) to use.
  if (isOauth(cfg) && !cfg.accessToken) {
    try { cfg = await withToken(cfg); }
    catch (e) { return { ok: false, error: friendlyError(e), smtp: true, limited: smtpLimited(e) || undefined }; }
  }
  // The SMTP server first: one that can't be reached or signed in to stops here, before the mailbox is read.
  let tx = null, lastErr = null;
  for (const s of opts && opts.transport ? [null] : smtpServers(cfg.host)) {
    const t = s ? smtpTransport(cfg, s) : require("nodemailer").createTransport(opts.transport);
    // As for the mail reader's connections (client): a transport error with no listener would be thrown in the main process.
    // Each send's own callback says what went wrong.
    t.on("error", () => {});
    try { if (s) await t.verify(); tx = t; break; }
    catch (e) { lastErr = e; try { t.close(); } catch {} if (smtpAuthFailed(e)) break; }
  }
  if (!tx) return { ok: false, error: smtpError(lastErr), smtp: true, limited: smtpLimited(lastErr) || undefined };
  const c = await open(cfg);
  const out = { sent: [], failed: [], gone: [] };
  try {
    await c.connect();
    await forwardMailOn(c, cfg, items, dest, (msg) => tx.sendMail(msg), out);
  } catch (e) {
    const smtp = !!(e && e.fafoSmtp);
    return Object.assign(out, { ok: false, error: smtp ? smtpError(e) : await explain(e, cfg), limited: smtpLimited(e) || undefined });
  } finally {
    try { await c.logout(); } catch { try { c.close(); } catch {} }
    try { tx.close(); } catch {}
  }
  return out;
}
module.exports.findOrderMail = findOrderMail;
module.exports.forwardMail = forwardMail;
module.exports._forward = { smtpOptions, findOrderMailOn, forwardMailOn, forwardOf, mailKey, smtpServers, smtpError, smtpStops, smtpLimited, notStoreMail, fwdAddr, FWD_MARK, FWD_NOTE, FWD_SEND_MAX };

// ================= Target drawing wins (desktop 16, pages from 1.9.167) =================
// Target Raffle (the owner, 2026-12-07: "check what emails in each inbox won the raffle from Target"). findRaffleWins finds
// Target's "You were selected in the drawing!" emails in an inbox and hands each one's parts to the page, which decides what a
// win is and reads the product, the deadline and the account that won: a change to Target's email needs only a page update.
// It only reads: every folder is opened with EXAMINE and every email fetched with BODY.PEEK, so nothing is marked read, moved,
// copied, flagged or deleted. It reads the main folder (Gmail's All Mail), Trash and Spam (pickMailboxes' folders), by the
// rules the page sends (RAFFLE_RULES; the built-ins below only for a rule that's missing or refused), searching for wins only
// (Gmail: X-GM-RAW; elsewhere every SUBJECT match plus the newest emails, as a server's search index can lag), in three stages
// that read as little as possible: the envelopes the search found (sender and subject), then those emails' headers (the id,
// who it went to, the mail provider's own Authentication-Results), then the new ones whole, 200 a call, within 120 seconds.
// Ids the page already has (opts.skip) stop at the headers and come back in `skipped`, with the folder and verification they
// were met with, so a win moved out of Spam loses its warning. Entities are decoded with `he` (mailparser's own), required on
// first use: clean-rules.test.mjs loads this file with imapflow, mailparser and ./trust mocked.
let heLib = null;
const he = () => heLib || (heLib = require("he"));
const RAFFLE_FROM = /^(?:[^@\s]+@(?:[a-z0-9-]+\.)*target\.com|[^@\s]+?_at_(?:[a-z0-9-]+_)*target_com_[a-z0-9]{12,16}_[a-z0-9]{6,10}@icloud\.com)$/i;
const RAFFLE_SUBJECT = /\bselected\s+in\s+(?:the|today['\u2019]?s)\s+drawing\b/i;
const RAFFLE_GMAIL = "subject:(selected drawing)";
const RAFFLE_WORDS = ["selected"];
const RAFFLE_HEADERS = ["message-id", "from", "to", "date", "subject", "delivered-to", "x-original-to", "authentication-results"];
// Tests shrink these.
const RAFFLE_LIMITS = { scan: 3000, find: 200, recent: 200, envBatch: 500, headBatch: 500, batch: 25, sourceMax: 4 * 1024 * 1024, budgetMs: 120000,
  html: 600000, scanHtml: 200000, text: 12000, plain: 4000, pre: 600, head: 200, subject: 300, to: 20, deliveredTo: 5, skipped: 5000 };
const RAFFLE_RANK = { main: 0, trash: 1, spam: 2 };
// mailparser without the work these readers don't need: no text made from the HTML (`plain` is the email's own text part),
// no HTML made from the text, and cid: pictures left as links (never inlined as data: addresses).
const RAFFLE_PARSE = { skipHtmlToText: true, skipTextToHtml: true, skipTextLinks: true, skipImageLinks: true, keepCidLinks: true };

// The page's rules, each kept whole or not at all; a rule that's missing or refused takes the built-in and is named in fallback.
function raffleRules(r) {
  r = r && typeof r === "object" ? r : {};
  const fallback = [];
  const re = (key, def) => {
    const src = r[key];
    if (typeof src === "string" && src.length >= 1 && src.length <= 2000) { try { return new RegExp(src, "i"); } catch {} }
    fallback.push(key);
    return def;
  };
  const from = re("from", RAFFLE_FROM), subject = re("subject", RAFFLE_SUBJECT);
  // Gmail's query, with control characters as spaces; the date is the desktop's own (after:), so none of the page's.
  const q = typeof r.gmail === "string" ? r.gmail.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim() : "";
  const gmail = q.length >= 1 && q.length <= 500 && !/\b(?:after|before|older|newer|older_than|newer_than):/i.test(q) ? q : (fallback.push("gmail"), RAFFLE_GMAIL);
  const ws = (Array.isArray(r.words) ? r.words : []).slice(0, 3).filter(w => typeof w === "string" && /^[a-z0-9][a-z0-9 '-]{1,38}[a-z0-9]$/i.test(w));
  const words = ws.length ? ws : (fallback.push("words"), RAFFLE_WORDS.slice());
  return { from, subject, gmail, words, fallback };
}

// ---- Text, read in linear time ----
const ENTITY = /&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/i;
// The page's invisible characters (removed) and spaces (made " "), as \u escapes: soft hyphen, combining grapheme joiner,
// Arabic letter mark, Hangul fillers, Khmer vowel inherents, Mongolian vowel separator, zero width space and non-joiner,
// LRM/RLM, bidi embeddings and isolates, word joiner and invisible operators, BOM, halfwidth Hangul filler; the zero width
// joiner (\u200D) stays, for emoji.
const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]/g;
const SPACES = /[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g;
// Entities decoded, up to 3 passes (Target's preheader is encoded twice), then the invisible characters out.
function decodeAll(s) {
  s = String(s == null ? "" : s);
  for (let i = 0; i < 3 && ENTITY.test(s); i++) s = he().decode(s);
  return s.replace(INVISIBLE, "").replace(SPACES, " ");
}
const EDGE = /[\s\u200D]/;
function trimEdges(s) {   // spaces and zero width joiners off both ends, one character at a time (a regex would backtrack)
  let a = 0, b = s.length;
  while (a < b && EDGE.test(s[a])) a++;
  while (b > a && EDGE.test(s[b - 1])) b--;
  return s.slice(a, b);
}
function cutText(s, max) {   // at most max characters, never half of a surrogate pair
  if (s.length <= max) return s;
  const end = max > 0 && s.charCodeAt(max - 1) >= 0xd800 && s.charCodeAt(max - 1) <= 0xdbff ? max - 1 : max;
  return trimEdges(s.slice(0, end));
}
// One line: a subject, a name (no tags taken out: they aren't HTML).
const lineText = (s, max) => cutText(trimEdges(decodeAll(s).replace(/\s+/g, " ")), max);
// One line of HTML: tags out, entities decoded, spaces collapsed.
const oneLine = (s, max) => cutText(trimEdges(decodeAll(stripTags(String(s == null ? "" : s), " ")).replace(/\s+/g, " ")), max);
// Text keeping its single line breaks, and at most one empty line in a row.
const tidyText = (s, max) => cutText(trimEdges(decodeAll(stripTags(String(s == null ? "" : s), " ")).replace(/[ \t\f\v\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n")), max);
// HTML (dropBlocks' already) as text: <br> and the ends of blocks, rows and cells as line breaks.
const BR = /<br\b[^<>]{0,200}>/gi;
const BLOCK_END = /<\/(?:p|div|tr|li|h[1-6]|table|ul|ol|blockquote|center|section|header|footer|td|th)\s{0,20}>/gi;
const htmlText = (h, max) => tidyText(String(h == null ? "" : h).replace(BR, "\n").replace(BLOCK_END, "\n"), max);
// The preheader (the line an inbox shows after the subject): the first div, span, td, p or table whose class says so and that
// has text, else the first hidden one (display:none) with 8 characters or more; 20 tries, in the first 200,000 characters.
const PRE_OPEN = /^<(?:div|span|td|p|table)\b/i, PRE_CLASS = /pre-?header|preview-?text/i, PRE_HIDDEN = /\bdisplay\s*:\s*none\b/i;
function preheaderOf(h) {
  h = String(h == null ? "" : h).slice(0, RAFFLE_LIMITS.scanHtml);
  let hidden = "", tries = 0;
  for (const t of tagsOf(h, 0, h.length)) {
    if (t.close || t.self || t.gt - t.lt > 2000) continue;
    const tag = h.slice(t.lt, t.gt + 1);
    if (!PRE_OPEN.test(tag)) continue;
    const cls = PRE_CLASS.test(attrOf(tag, "class")), hid = PRE_HIDDEN.test(attrOf(tag, "style"));
    if (!cls && !hid) continue;
    if (++tries > 20) break;
    const text = oneLine(innerOf(h, t.name, t.gt + 1), RAFFLE_LIMITS.pre);
    if (cls && text) return text;
    if (hid && !hidden && text.length >= 8) hidden = text;
  }
  return hidden;
}
// The first h1 to h3 with text.
function headingOf(h) {
  h = String(h == null ? "" : h).slice(0, RAFFLE_LIMITS.scanHtml);
  let tries = 0;
  for (const t of tagsOf(h, 0, h.length)) {
    if (t.close || t.self || !/^h[1-3]$/.test(t.name)) continue;
    const text = oneLine(innerOf(h, t.name, t.gt + 1).slice(0, 2000), RAFFLE_LIMITS.head);
    if (text || ++tries >= 20) return text;
  }
  return "";
}

// ---- Addresses ----
// mailparser's address objects (groups walked): lowercase, with "@", 320 characters at most, each once, in header order.
function addrList(field, max) {
  const out = [], seen = new Set();
  const walk = (list, depth) => {
    for (const a of Array.isArray(list) ? list : []) {
      if (out.length >= max) return;
      if (a && Array.isArray(a.group)) { if (depth < 5) walk(a.group, depth + 1); continue; }
      const v = a && typeof a.address === "string" ? a.address.trim().toLowerCase() : "";
      if (!v || !v.includes("@") || v.length > 320 || seen.has(v)) continue;
      seen.add(v); out.push(v);
    }
  };
  for (const f of [].concat(field || [])) walk(f && f.value, 0);
  return out;
}
// The addresses in those header lines (the first 2,000 characters of each, 50 lines at most), in header order: split at
// what can't be in an address, then each word with one "@" and a domain is one.
const ADDR_SPLIT = /[\s<>()"',;:[\]\\]+/, ADDR_OK = /^[^@]+@[^@]+\.[a-z]{2,63}$/i;
function headerAddrs(mail, names, max) {
  const out = [], seen = new Set();
  let lines = 0;
  for (const h of (mail && Array.isArray(mail.headerLines)) ? mail.headerLines : []) {
    if (out.length >= max) break;
    if (!h || !names.includes(h.key)) continue;
    if (++lines > 50) break;
    const line = String(h.line || "").slice(0, 2000);
    for (const w of line.slice(line.indexOf(":") + 1).split(ADDR_SPLIT)) {
      if (!w || w.length > 320 || !ADDR_OK.test(w)) continue;
      const a = w.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a); out.push(a);
      if (out.length >= max) break;
    }
  }
  return out;
}

// ---- Folders, search, ids ----
async function raffleFolders(c, isGmail) {
  let list = [];
  try { list = await c.list(); } catch {}
  return folderPicks(list, isGmail);
}
const newestFirst = (a) => Array.from(new Set((Array.isArray(a) ? a : []).map(Number).filter(n => Number.isInteger(n) && n > 0))).sort((x, y) => y - x);
// imapflow answers a search false both when the server refuses it and when the connection is gone; the second is said as such.
function searchGone(c) { if (c && c.usable === false) throw Object.assign(new Error("Connection not available"), { code: "NoConnection" }); }
// The UIDs to read in one folder, newest first. Gmail's main folder: every X-GM-RAW match (refused: "x-gm-raw", then as
// elsewhere). Elsewhere: every SUBJECT match, plus the newest RAFFLE_LIMITS.recent of SINCE (a safety net for a search index
// that lags); SUBJECT refused: "subject-search", and the newest RAFFLE_LIMITS.scan of SINCE (over: there were more). SINCE
// refused: SEARCH_REFUSED.
async function raffleSearch(c, gmailMain, since, R, note) {
  const L = RAFFLE_LIMITS;
  if (gmailMain) {
    let g = false;
    try { g = await c.search({ gmraw: "(" + R.gmail + ") after:" + gmDate(since) }, { uid: true }); }
    catch (e) { if (!e || e.code !== "MissingServerExtension") throw e; }   // a Gmail address on a server without X-GM-EXT-1
    if (Array.isArray(g)) return { uids: newestFirst(g), over: false };
    searchGone(c);
    note("x-gm-raw");
  }
  const s = await c.search({ since }, { uid: true });
  if (!Array.isArray(s)) { searchGone(c); throw new Error("SEARCH_REFUSED"); }
  const recent = newestFirst(s);
  const w = await c.search(R.words.length === 1 ? { since, subject: R.words[0] } : { since, or: R.words.map(x => ({ subject: x })) }, { uid: true });
  if (!Array.isArray(w)) { searchGone(c); note("subject-search"); return { uids: recent.slice(0, L.scan), over: recent.length > L.scan }; }
  return { uids: newestFirst(w.concat(recent.slice(0, L.recent))), over: false };
}
// A win email's id: its Message-ID's, as mailKey makes it (the same in every folder, on every computer); without one, a hash
// of who sent it, its Date, subject, To and INTERNALDATE, so two accounts' wins sent in the same second get two ids.
function raffleId(head, x) {
  if (String(head && head.messageId || "").trim()) return mailKey(head);
  const k = "noid|" + x.from + "|" + (x.date || "") + "|" + (x.subject || "") + "|" + (x.to || []).join(",") + "|" + (x.at || 0);
  return crypto.createHash("sha256").update(k).digest("hex").slice(0, 24);
}
// The Date header as ISO, "" when there's none or it isn't a date (mailparser would give the time it was read).
function headerDate(head) {
  const lines = (head && Array.isArray(head.headerLines) ? head.headerLines : []).filter(h => h && h.key === "date");
  if (!lines.length) return "";
  const line = String(lines[lines.length - 1].line || "").slice(0, 400);   // mailparser keeps the last
  const d = new Date(line.slice(line.indexOf(":") + 1).replace(/\s+/g, " ").trim());
  try { return isNaN(d.getTime()) ? "" : d.toISOString(); } catch { return ""; }
}
// Header lines as received, trimmed (bytes, so 8-bit headers keep their UTF-8), then a blank line, for mailparser.
function headerSource(h) {
  const b = Buffer.isBuffer(h) ? h : Buffer.from(String(h == null ? "" : h), "latin1");
  let end = b.length;
  while (end > 0 && (b[end - 1] === 0x20 || (b[end - 1] >= 0x09 && b[end - 1] <= 0x0d))) end--;
  return Buffer.concat([b.subarray(0, end), Buffer.from("\r\n\r\n")]);
}
// The subject passes as it came, or as plain text (entities decoded, invisible characters out), as the page reads it.
const raffleSubjectOk = (s, R) => { s = String(s == null ? "" : s); return R.subject.test(s.slice(0, RAFFLE_LIMITS.subject)) || R.subject.test(lineText(s.slice(0, 4 * RAFFLE_LIMITS.subject), RAFFLE_LIMITS.subject)); };
// A NO or BAD answer, on a connection that's still there.
const imapRefused = (c, e) => !!e && (e.responseStatus === "NO" || e.responseStatus === "BAD") && !(c && c.usable === false);

// One win, from its envelope and headers (x) and its whole source parsed (mail).
function raffleWin(x, mail, folder, uidValidity) {
  const L = RAFFLE_LIMITS;
  const h = mail && mail.html ? dropBlocks(String(mail.html).slice(0, L.html)) : "";
  return {
    id: x.id, folder: folder.path, kind: folder.kind, uid: x.uid, uidValidity: String(uidValidity || ""),
    date: x.date || "", at: x.at || 0,
    from: x.from, fromName: x.fromName || "",
    to: x.to || [], deliveredTo: x.deliveredTo || [], originalTo: x.originalTo || [],
    subject: x.subject || "", verified: x.verified || "",
    preheader: h ? preheaderOf(h) : "", heading: h ? headingOf(h) : "",
    text: h ? htmlText(h, L.text) : "", plain: tidyText(String(mail && mail.text || "").slice(0, L.html), L.plain),
    images: h ? productImages(null, imgTags(h)).map(i => ({ src: i.src, alt: lineText(i.alt, 200) })) : []
  };
}

// With a connected client. cfg {host, days}; opts {rules, skip}.
async function findRaffleWinsOn(c, cfg, opts) {
  const L = RAFFLE_LIMITS, o = opts && typeof opts === "object" ? opts : {};
  const R = raffleRules(o.rules), fallback = R.fallback.slice();
  const note = (k) => { if (!fallback.includes(k)) fallback.push(k); };
  const skip = new Set((Array.isArray(o.skip) ? o.skip : []).slice(0, 20000).map(x => String(x == null ? "" : x)).filter(x => /^[0-9a-f]{24}$/.test(x)));
  const host = String(cfg && cfg.host || "");
  const days = Math.min(365, Math.max(1, Number(cfg && cfg.days) || 90));
  const start = Date.now(), since = new Date(start - days * 86400000), deadline = start + L.budgetMs;
  // The first of each stage always runs; after that, the budget. Checked only between fetches: imapflow keeps streaming one.
  const ran = {}, late = (k) => { if (!ran[k]) { ran[k] = true; return false; } return Date.now() > deadline; };
  const isGmail = /gmail\.com|googlemail\.com/i.test(host) || !!(c.capabilities && typeof c.capabilities.has === "function" && c.capabilities.has("X-GM-EXT-1"));
  const wins = [], skipped = [], checked = [], missed = [], boxes = [], met = new Set();
  let known = 0, scanned = 0, partial = false;
  const answer = () => ({
    wins: wins.sort((a, b) => b.at - a.at || RAFFLE_RANK[a.kind] - RAFFLE_RANK[b.kind] || b.uid - a.uid),
    skipped, known, scanned, partial, boxes, missed, checked: Array.from(new Set(checked)), fallback
  });
  try {
    const folders = await raffleFolders(c, isGmail);
    for (const [fi, f] of folders.entries()) {
      if (fi > 0 && Date.now() > deadline) { partial = true; break; }
      const main = f.kind === "main";
      let lock;
      try { lock = await c.getMailboxLock(f.path, { readOnly: true }); }
      catch (e) { if (main || c.usable === false) throw e; missed.push({ folder: f.path, error: friendlyError(e) }); continue; }
      try {
        const uidValidity = String(c.mailbox && c.mailbox.uidValidity || "");
        let found;
        try { found = await raffleSearch(c, isGmail && main, since, R, note); }
        catch (e) { if (main || String(e && e.message) !== "SEARCH_REFUSED") throw e; missed.push({ folder: f.path, error: friendlyError(e) }); continue; }
        if (found.over) partial = true;
        try {
          // 1: the envelopes of what the search found: Target's sender and a win's subject.
          const cands = [];
          for (let i = 0; i < found.uids.length; i += L.envBatch) {
            if (late("env")) { partial = true; break; }
            for await (const m of c.fetch(found.uids.slice(i, i + L.envBatch), { uid: true, envelope: true, internalDate: true, size: true }, { uid: true })) {
              scanned++;
              const env = m.envelope || {}, fr = (Array.isArray(env.from) ? env.from : [])[0] || {};
              const addr = String(fr.address || "").trim().toLowerCase();
              if (!addr || addr.length > 320 || !R.from.test(addr) || !raffleSubjectOk(env.subject, R)) continue;
              const when = m.internalDate ? new Date(m.internalDate).getTime() : 0;
              cands.push({ uid: m.uid, at: Number.isFinite(when) && when > 0 ? when : 0, size: Number(m.size) || 0, from: addr, fromName: lineText(fr.name, 200), envSubject: String(env.subject || "") });
            }
          }
          // 2: their headers: the id, who it went to, and the mail provider's own Authentication-Results. Known ids stop here.
          const fresh = [];
          for (let i = 0; i < cands.length; i += L.headBatch) {
            if (late("head")) { partial = true; break; }
            const byUid = new Map(cands.slice(i, i + L.headBatch).map(x => [x.uid, x]));
            for await (const m of c.fetch(Array.from(byUid.keys()), { uid: true, headers: RAFFLE_HEADERS }, { uid: true })) {
              const x = byUid.get(m.uid); if (!x) continue;
              let head;
              try { head = await simpleParser(headerSource(m.headers), RAFFLE_PARSE); } catch { continue; }
              const lines = Array.isArray(head.headerLines) ? head.headerLines : [];
              // Each line cut at 8,000 characters (verifiedFrom's search runs over it); real ones are well under 2,000.
              const auth = lines.filter(h => h && h.key === "authentication-results").slice(0, 50).map(h => String(h.line || "").slice(0, 8000));
              x.verified = verifiedBy(host, auth, x.from.split("@")[1] || "");
              x.date = headerDate(head);
              x.subject = lineText(head.subject != null ? head.subject : x.envSubject, L.subject);
              x.to = addrList(head.to, L.to);
              x.deliveredTo = headerAddrs(head, ["delivered-to"], L.deliveredTo);
              x.originalTo = headerAddrs(head, ["x-original-to"], L.deliveredTo);
              x.id = raffleId(head, x);
              if (met.has(x.id)) continue;   // met in this call already (a folder before, or a copy)
              met.add(x.id);
              if (skip.has(x.id)) { known++; if (skipped.length < L.skipped) skipped.push({ id: x.id, kind: f.kind, verified: x.verified }); continue; }
              fresh.push(x);
            }
          }
          // 3: the new ones whole, newest first, as many as this call has room for.
          fresh.sort((a, b) => b.at - a.at || b.uid - a.uid);
          const room = Math.max(0, L.find - wins.length);
          if (fresh.length > room) partial = true;
          const take = [];
          for (const x of fresh.slice(0, room)) { if (x.size > L.sourceMax) checked.push(x.id); else take.push(x); }
          for (let i = 0; i < take.length; i += L.batch) {
            if (late("src")) { partial = true; break; }
            const byUid = new Map(take.slice(i, i + L.batch).map(x => [x.uid, x]));
            for await (const m of c.fetch(Array.from(byUid.keys()), { uid: true, source: true }, { uid: true })) {
              const x = byUid.get(m.uid); if (!x) continue;
              const src = m.source;
              if (!src || !(src.length <= L.sourceMax)) { checked.push(x.id); continue; }
              let mail;
              try { mail = await simpleParser(src, RAFFLE_PARSE); } catch { checked.push(x.id); continue; }
              try { wins.push(raffleWin(x, mail, f, uidValidity)); } catch { checked.push(x.id); }
            }
          }
        } catch (e) {
          // A server that won't fetch from Trash or Spam (NO, BAD) doesn't stop the check; the main folder's, or a lost
          // connection, does.
          if (main || !imapRefused(c, e)) throw e;
          missed.push({ folder: f.path, error: friendlyError(e) });
          continue;
        }
        boxes.push(f.path);
      } finally { lock.release(); }
    }
  } catch (e) {
    return Object.assign({ ok: false, error: await explain(e, cfg) }, answer(), { partial: true });
  }
  return Object.assign({ ok: true }, answer());
}
const raffleNone = () => ({ wins: [], skipped: [], known: 0, scanned: 0, partial: true, boxes: [], missed: [], checked: [], fallback: [] });
// cfg {email, password, host, port, days} as syncInbox takes it; opts {rules: {from, subject, gmail, words}, skip: [ids]}.
async function findRaffleWins(cfg, opts) {
  let c = null;
  try {
    c = await open(cfg);
    await c.connect();
    return await findRaffleWinsOn(c, cfg, opts);
  } catch (e) {
    return Object.assign({ ok: false, error: await explain(e, cfg) }, raffleNone());
  } finally {
    if (c) { try { await c.logout(); } catch { try { c.close(); } catch {} } }
  }
}
module.exports.findRaffleWins = findRaffleWins;
module.exports._raffle = { findRaffleWinsOn, raffleRules, raffleFolders, raffleSearch, raffleId, raffleWin, preheaderOf, headingOf, htmlText, tidyText, decodeAll,
  stripTags, dropBlocks, imgTags, dropScriptStyle, addrList, headerAddrs, RAFFLE_LIMITS, RAFFLE_FROM, RAFFLE_SUBJECT, RAFFLE_GMAIL, RAFFLE_WORDS, RAFFLE_HEADERS,
  oneLine, lineText, tagsOf, innerOf, attrOf, headerDate, headerSource, folderPicks, pickMailboxes, productImages };

// The linear helpers that replaced the quadratic HTML regexes (the v1.9.167 download), for test/linear-html.test.cjs.
module.exports._linear = { stripTags, imgTags, dropScriptStyle, blockSpans, dropSpans, styleBlocks, dropHead, dropTagsLike, dropDoctype, dropHtmlBody, productImages, mailText };
