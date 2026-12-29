// Tests the Codes view (1.9.186): the desktop reader (listCodes in desktop/imap-sync.js, against a pretend mail server) and
// the page (the real index-X.Y.Z.html in Chromium): code extraction from the subject, the Inbox / From / search filters, the
// per-row copy, that it's desktop-only (hidden on the web and on desktops before 19), and that codes are cleared at lock.
// Run with a page path as argv[2] to check an older page (it skips if that page has no Codes view); the newest page must have it.
import { createRequire } from "node:module";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import Module from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const newest = readdirSync(root).filter((f) => /^index-\d+\.\d+\.\d+\.html$/.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
const file = process.argv[2] || join(root, newest);
const HTML = readFileSync(file, "utf8");
const HAS_CODES = /function codeFromSubject\(/.test(HTML) && /function listCodesOn\(/.test(readFileSync(join(root, "desktop", "imap-sync.js"), "utf8"));
if (!HAS_CODES) {
  if (!process.argv[2]) { console.error(`${file} / imap-sync has no Codes view (codeFromSubject / listCodesOn): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no Codes view, skipped`); process.exit(0);
}

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };

// ============ Part A: the desktop reader (listCodes), the real one, against a pretend mail server ============
const NOW = Date.UTC(2026, 11, 29, 12, 0, 0);
const SRV = { accounts: {} };
const box = (v, msgs) => ({ v, msgs });
const msg = (uid, subject, from, at) => ({ uid, subject, name: from.split("@")[0], address: from, at });
class FakeImap {
  constructor(opts) { this.capabilities = new Map(); this.mailbox = null; this.open = null; this.acct = SRV.accounts[(opts && opts.auth && opts.auth.user) || ""]; }
  async connect() { if (!this.acct) throw Object.assign(new Error("Invalid credentials (Failure)"), { authenticationFailed: true, responseText: "Invalid credentials" }); }
  async logout() {} close() {} on() { return this; }
  async list() { return Object.keys(this.acct.boxes).map((path) => ({ path, specialUse: /spam|junk/i.test(path) ? "\\Junk" : "" })); }
  async getMailboxLock(path) { const b = this.acct.boxes[path]; if (!b) throw new Error("no box " + path); this.open = b; this.mailbox = { uidValidity: b.v || "1" }; return { release() {} }; }
  async search(q) { if (q.uid) { const want = String(q.uid).split(",").map(Number); return this.open.msgs.filter((m) => want.includes(m.uid)).map((m) => m.uid); } const since = q.since ? q.since.getTime() : 0; return this.open.msgs.filter((m) => m.at >= since).map((m) => m.uid); }
  async *fetch(uids, query) { for (const m of this.open.msgs.filter((x) => uids.includes(x.uid))) { const out = { uid: m.uid, envelope: { subject: m.subject, from: [{ name: m.name, address: m.address }] } }; if (query.internalDate) out.internalDate = new Date(m.at); yield out; } }
}
const mocks = { imapflow: { ImapFlow: FakeImap }, mailparser: { simpleParser: async (s) => ({ text: String(s) }) }, "./trust": { ready: Promise.resolve(), tlsOptions: () => ({}) } };
const load0 = Module._load;
Module._load = function (req, parent, ...rest) { return Object.prototype.hasOwnProperty.call(mocks, req) ? mocks[req] : load0.call(this, req, parent, ...rest); };
const imap = createRequire(import.meta.url)(join(root, "desktop", "imap-sync.js"));
Module._load = load0;

const cfg = (email, extra) => Object.assign({ email, password: "pw", host: "imap.example.com", port: "993", days: 3 }, extra || {});

await test("listCodes reads the Inbox and Spam, newest mail, each with its sender, subject, when and folder", async () => {
  SRV.accounts["a@x.com"] = { boxes: {
    INBOX: box("10", [msg(1, "Your verification code is 783461", "no-reply@walmart.com", NOW - 4 * 60000), msg(2, "SO happy you're here — major savings", "news@bestbuy.com", NOW - 12 * 60000)]),
    Spam: box("20", [msg(3, "214402 is your Amazon OTP", "account@amazon.com", NOW - 5 * 60000)]),
  } };
  const r = await imap.listCodes(cfg("a@x.com"));
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 3, "all recent mail returned (the page filters to codes)");
  const bySub = Object.fromEntries(r.items.map((i) => [i.subject, i]));
  assert.equal(bySub["Your verification code is 783461"].folder, "inbox");
  assert.equal(bySub["214402 is your Amazon OTP"].folder, "spam");
  assert.equal(bySub["Your verification code is 783461"].address, "no-reply@walmart.com");
  assert.equal(bySub["214402 is your Amazon OTP"].at, NOW - 5 * 60000);
  assert.deepEqual(r.failed, []);
});

await test("spam:false reads only the Inbox", async () => {
  const r = await imap.listCodes(cfg("a@x.com", { spam: false }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.items.map((i) => i.folder).sort(), ["inbox", "inbox"]);
});

await test("an inbox with no Spam folder still returns its Inbox, with no failure", async () => {
  SRV.accounts["nospam@x.com"] = { boxes: { INBOX: box("1", [msg(1, "Your code is 111111", "x@y.com", NOW - 60000)]) } };
  const r = await imap.listCodes(cfg("nospam@x.com"));
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 1);
  assert.deepEqual(r.failed, []);
});

await test("days bounds the window: mail older than cfg.days is left out", async () => {
  SRV.accounts["old@x.com"] = { boxes: { INBOX: box("1", [msg(1, "code 222222 recent", "x@y.com", NOW - 2 * 86400000), msg(2, "code 333333 old", "x@y.com", NOW - 10 * 86400000)]) } };
  const r = await imap.listCodes(cfg("old@x.com", { days: 3 }));
  assert.deepEqual(r.items.map((i) => i.uid), [1]);
});

await test("bad credentials: ok false, an error, no items", async () => {
  const r = await imap.listCodes(cfg("missing@x.com"));
  assert.equal(r.ok, false);
  assert.ok(r.error && typeof r.error === "string");
  assert.deepEqual(r.items, []);
});

// ============ Part B: the page (Chromium) ============
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, get UI(){ return UI; }, get DESK(){ return DESK; }, get CAN_CODES(){ return CAN_CODES; }, get CODES(){ return CODES; }, codeFromSubject, persist, render, renderLock, lock};" + END);
const LIC = "PVLT-TEST-TEST-TEST-TEST", PW = "sample-pass-codes", N = Date.now();
const ITEMS = {
  "a@outlook.com": [
    { uid: 1, folder: "inbox", name: "Walmart.com", address: "no-reply@walmart.com", subject: "Your verification code is 783461", at: N - 4 * 60000 },
    { uid: 2, folder: "spam", name: "Amazon.com", address: "account@amazon.com", subject: "214402 is your Amazon OTP", at: N - 5 * 60000 },
    { uid: 3, folder: "inbox", name: "Best Buy", address: "news@bestbuy.com", subject: "SO happy you're here — major savings are on the way", at: N - 12 * 60000 },
  ],
  "b@outlook.com": [
    { uid: 4, folder: "inbox", name: "Pokémon Center", address: "help@pokemoncenter.com", subject: "Pokémon Center sign-in code 723303", at: N - 8 * 60000 },
  ],
};
const browser = await chromium.launch();
const errors = [];
async function context(desktop, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] }, opts || {}));
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 404, body: "" });
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
  await ctx.addInitScript((k) => { try { localStorage.setItem("pv-license", JSON.stringify({ key: k, list: null, src: "gh", checkedAt: 0 })); } catch (e) {} }, LIC);
  if (desktop) await ctx.addInitScript((d) => {
    const none = async () => null, noop = () => {};
    window.__codeCalls = [];
    window.pvDesktop = { version: d.ver, onSyncProgress: noop, onUpdateStatus: noop, updateInfo: none, checkForUpdates: none, setUpdateSource: none, restartToUpdate: none, appReady: noop, focusApp: noop, attention: noop, scanPromos: none, trashPromos: none, rescueSpam: none, listSpam: none, spamToInbox: none, trashOrderMail: none, findOrderMail: none, forwardMail: none, testInbox: none, syncInbox: none };
    if (d.codes) window.pvDesktop.listCodes = async (cfg) => { window.__codeCalls.push({ email: cfg.email, days: cfg.days, spam: cfg.spam }); return { ok: true, items: d.items[cfg.email] || [], partial: false, failed: [] }; };
  }, desktop);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  return page;
}
async function unlock(page) {
  await page.goto("https://app.fafoaco.com/");
  await page.waitForFunction(() => window.__t && !!window.__t.renderLock);
  await page.waitForSelector("#lic-retry, #lic-key, #pw1");
  await page.evaluate(() => { if (!document.getElementById("pw2")) window.__t.renderLock(); });
  await page.waitForSelector("#pw2");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { timeout: 30000 });
}
const toCodes = async (page) => {
  await page.evaluate(() => { const T = window.__t; T.S.inboxes = [
    { id: "ia", email: "a@outlook.com", password: "pw", provider: "outlook", host: "outlook.office365.com", port: "993" },
    { id: "ib", email: "b@outlook.com", password: "pw", provider: "outlook", host: "outlook.office365.com", port: "993" } ]; T.persist(); T.render(); });
  await page.click('#side [data-id="codes"]');
  await page.waitForFunction(() => { const h = document.querySelector("#main .view-title"); return h && h.textContent === "Codes"; });
  await page.waitForFunction(() => !window.__t.CODES.running && window.__t.CODES.rows.length > 0, { timeout: 10000 });
};
const codesShown = (page) => page.$$eval("#main .codes-code", (bs) => bs.map((b) => b.textContent.trim()));

try {
  let page = await context({ ver: 19, codes: true, items: ITEMS });
  await unlock(page);

  await test("codeFromSubject: pulls the code from the subject, and ignores non-code mail and order numbers", async () => {
    const r = await page.evaluate(() => ({
      walmart: window.__t.codeFromSubject("Your verification code is 783461"),
      amazon: window.__t.codeFromSubject("214402 is your Amazon OTP"),
      target: window.__t.codeFromSubject("Your Target one-time code: 128803"),
      passcode: window.__t.codeFromSubject("Your passcode is 9042"),
      promo: window.__t.codeFromSubject("SO happy you're here — major savings are on the way"),
      order: window.__t.codeFromSubject("Your order 1234567 has shipped"),
      ship: window.__t.codeFromSubject("Order #112-9988776 is on its way"),
      yearNearCode: window.__t.codeFromSubject("Your 2026 verification code is 550123"),
    }));
    assert.deepEqual(r, { walmart: "783461", amazon: "214402", target: "128803", passcode: "9042", promo: "", order: "", ship: "", yearNearCode: "550123" });
  });

  await test("the view lists code emails from all inboxes, newest first, and leaves out mail with no code", async () => {
    await toCodes(page);
    assert.deepEqual(await codesShown(page), ["783461", "214402", "723303"]);
    assert.deepEqual(await page.evaluate(() => window.__codeCalls.map((c) => [c.email, c.days, c.spam])), [["a@outlook.com", 3, true], ["b@outlook.com", 3, true]]);
  });

  await test("the Inbox filter narrows to one inbox; the From filter narrows to one sender", async () => {
    await page.selectOption("#codes-inbox", "ib");
    await page.waitForFunction(() => window.__t.CODES.inbox === "ib");
    assert.deepEqual(await codesShown(page), ["723303"]);
    await page.selectOption("#codes-inbox", "all");
    await page.waitForFunction(() => window.__t.CODES.inbox === "all");
    await page.selectOption("#codes-from", "Walmart.com");
    await page.waitForFunction(() => window.__t.CODES.from === "Walmart.com");
    assert.deepEqual(await codesShown(page), ["783461"]);
    await page.selectOption("#codes-from", "all");
  });

  await test("the top-bar search matches a code, a sender or a mailbox", async () => {
    await page.fill("#q", "amazon");
    await page.waitForFunction(() => window.__t.UI.q === "amazon");
    assert.deepEqual(await codesShown(page), ["214402"]);
    await page.fill("#q", "723303");
    assert.deepEqual(await codesShown(page), ["723303"]);
    await page.fill("#q", "");
  });

  await test("clicking a code copies it", async () => {
    await page.click('#main .codes-code[data-code="783461"]');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "783461");
  });

  await test("Refresh re-reads the inboxes", async () => {
    await page.evaluate(() => { window.__codeCalls.length = 0; });
    await page.click('#main [data-act="codes-refresh"]');
    await page.waitForFunction(() => window.__codeCalls.length >= 2);
    assert.deepEqual(await codesShown(page), ["783461", "214402", "723303"]);
  });

  await test("locking clears the codes (they aren't kept)", async () => {
    await page.evaluate(() => window.__t.lock());
    assert.deepEqual(await page.evaluate(() => window.__t.CODES.rows), []);
    await page.context().close();
  });

  await test("a desktop before 19 (no listCodes) shows no Codes tab", async () => {
    page = await context({ ver: 18, codes: false, items: {} });
    await unlock(page);
    assert.equal(await page.evaluate(() => window.__t.CAN_CODES), false);
    assert.equal(await page.$('#side [data-id="codes"]'), null);
    await page.context().close();
  });

  await test("the web version shows no Codes tab, and the view says it's desktop-only", async () => {
    page = await context(null);   // no pvDesktop → web
    await page.goto("https://app.fafoaco.com/");
    await page.waitForFunction(() => window.__t && !!window.__t.renderLock);
    await page.click("#lock-local");   // Use this browser only
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
    await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
    await page.waitForSelector('#side [data-id="orders"]', { timeout: 30000 });
    assert.equal(await page.evaluate(() => window.__t.DESK), false);
    assert.equal(await page.$('#side [data-id="codes"]'), null);
    const note = await page.evaluate(() => { const T = window.__t; T.UI.view = "codes"; T.render(); return document.querySelector("#main").textContent; });
    assert.match(note, /desktop app/i);
    await page.context().close();
  });

  await test("the page threw nothing", () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
}
console.log(`${passed} passed`);
