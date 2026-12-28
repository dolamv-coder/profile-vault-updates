// Tests the Outlook (OAuth) + Stacked inbox support in the newest page (index-X.Y.Z.html), from 1.9.178 (the owner's
// request: read Outlook mailboxes via Microsoft OAuth, and Stacked's IMAP bridge). The standalone Add/Edit inbox editor
// gets an App password (IMAP) / Outlook (OAuth) toggle; OAuth stores Client ID / refresh token / client secret / account
// type. A "Stacked (IMAP bridge)" provider preset prefills imap.stacked.supply. Import inboxes reads an account-manager
// export (CSV) and adds each mailbox as an inbox, method per row. The real page runs in Chromium (Playwright) as the web
// version on a vault made with Use this browser only. Sample data only — never a real Client ID, token or password.
//   node .github/scripts/graph-inbox.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have the OAuth toggle (data-i-auth); a page named on the command line that doesn't is skipped.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const newest = readdirSync(root).map((f) => /^index-(\d+\.\d+\.\d+)\.html$/.exec(f)).filter(Boolean).map((m) => m[1]).sort(cmp).pop();
const file = process.argv[2] || join(root, `index-${newest}.html`);
const HTML = readFileSync(file, "utf8");
if (!/data-i-auth/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no data-i-auth (OAuth toggle): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no OAuth inbox toggle, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, openInboxEditor, openImportInboxes, parseAccountExport, openConnectOutlook, keepTypedLic, uid};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const PW = "sample-pass-178";
const LAYER = "#layers .layer:not([inert]) ";

// A sample account-manager export (CSV). Sample data only.
const exportCsv = [
  "Category,Provider,Username,Password,App Password,Host,Port,Login Type,OAuth2 Refresh Token,OAuth2 Client ID,OAuth2 Client Secret,Full Name",
  "Uncategorized,Outlook,mariana.sample@outlook.com,Pw-1,,,,OAuth2,M.SAMPLE-refresh-A,11111111-1111-1111-1111-111111111111,,Mariana Sample",
  "Uncategorized,Outlook,alex.sample@outlook.com,Pw-2,,,,OAuth2,M.SAMPLE-refresh-B,11111111-1111-1111-1111-111111111111,secret-x,Alex Sample",
  ",,sjn4ljbxjt@stacked.supply,Stacked-Pw,,imap.stacked.supply,993,,,,,Stacked Bridge",
  ",Gmail,sam.sample@gmail.com,,abcd efgh ijkl mnop,,,,,,,Sam Sample",
  ",,bad-not-email,Pw,,,,,,,,Bad Row",
].join("\r\n");

const LIC = "PVLT-TEST-TEST-TEST-TEST";
// A pretend license worker for Connect Outlook account (the device-code proxy). start returns a code; poll is ok at once.
const CORS = { "access-control-allow-origin": "https://app.fafoaco.com" };
const wjson = (route, status, body) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
const deviceCalls = [];
const worker = async (route, req, u) => {
  const m = req.method(), p = u.pathname, auth = req.headers().authorization || "";
  if (m === "OPTIONS") return route.fulfill({ status: 204, headers: { ...CORS, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization, content-type" } });
  if (auth !== "Bearer " + LIC) return wjson(route, 401, { error: "license not recognized" });
  if (p === "/oauth/device/start" && m === "POST") {
    deviceCalls.push(JSON.parse(req.postData() || "{}"));
    return wjson(route, 200, { userCode: "WXYZ-7788", verificationUri: "https://microsoft.com/devicelogin", deviceCode: "dev-sample-not-real", interval: 1, expiresIn: 900, message: "Open https://microsoft.com/devicelogin and enter WXYZ-7788." });
  }
  if (p === "/oauth/device/poll" && m === "POST") return wjson(route, 200, { status: "ok", refreshToken: "M.SAMPLE-connected-refresh-not-real" });
  return wjson(route, 404, { error: "not found" });
};
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route("**/*", async (route) => {
  const req = route.request(), u = new URL(req.url());
  if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
  if (u.origin === "https://license.fafoaco.com" || u.origin === "https://orbit-license.orbit-app.workers.dev") return worker(route, req, u);
  return route.fulfill({ status: 404, body: "" });
});
await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
const ev = (fn, arg) => page.evaluate(fn, arg);
const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());
const closeLayers = async () => { for (let i = 0; i < 10; i++) { if (!(await page.$("#layers .layer"))) return; const c = await page.$(LAYER + "[data-close]"); if (!c) return; await page.$eval(LAYER + "[data-close]", (e) => e.click()).catch(() => {}); await page.waitForTimeout(160); } };
const addInbox = async () => { await closeLayers(); await ev(() => window.__t.openInboxEditor({ id: window.__t.uid(), createdAt: Date.now(), email: "", provider: "", host: "", port: "993", password: "", _new: true })); await page.waitForSelector(LAYER + '[name="i_auth"]', { state: "attached" }); };

try {
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });

  await test("the inbox editor has the App password / Outlook toggle; IMAP is the default", async () => {
    await addInbox();
    assert.equal(await page.$eval(LAYER + '[name="i_auth"]', (e) => e.value), "imap");
    assert.deepEqual(await page.$$eval(LAYER + "[data-i-auth]", (bs) => bs.map((b) => b.dataset.iAuth)), ["imap", "oauth"], "two toggle buttons");
    assert.ok(await page.$(LAYER + '[name="i_password"]'), "IMAP password shown");
    assert.equal(await page.$eval(LAYER + "#i-oauth", (e) => getComputedStyle(e).display), "none", "OAuth group hidden");
  });

  await test("the Stacked provider preset prefills imap.stacked.supply", async () => {
    await addInbox();
    const opts = await page.$$eval(LAYER + '[name="i_provider"] option', (os) => os.map((o) => o.value));
    assert.ok(opts.includes("stacked"), "Stacked in the provider list: " + opts.join());
    await page.selectOption(LAYER + '[name="i_provider"]', "stacked");
    await page.fill(LAYER + '[name="i_email"]', "sjn4ljbxjt@stacked.supply");
    await page.fill(LAYER + '[name="i_password"]', "Stacked-Pw");
    await page.click(LAYER + "#i-save");
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    const got = await ev(() => { const i = window.__t.S.inboxes.at(-1); return [i.provider, i.host, i.authMethod || "imap"]; });
    assert.deepEqual(got, ["stacked", "imap.stacked.supply", "imap"]);
  });

  await test("Outlook (OAuth): the toggle shows the OAuth fields and Save stores them", async () => {
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    assert.equal(await page.$eval(LAYER + "#i-imap", (e) => getComputedStyle(e).display), "none", "IMAP group hidden");
    assert.ok(await page.$(LAYER + '[name="i_clientid"]'), "Client ID field shown");
    await page.fill(LAYER + '[name="i_email"]', "mariana.sample@outlook.com");
    await page.fill(LAYER + '[name="i_clientid"]', "11111111-1111-1111-1111-111111111111");
    await page.fill(LAYER + '[name="i_refresh"]', "M.SAMPLE-refresh-A");
    await page.fill(LAYER + '[name="i_secret"]', "secret-x");
    await page.selectOption(LAYER + '[name="i_tenant"]', "consumers");
    await page.click(LAYER + "#i-save");
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    const got = await ev(() => { const i = window.__t.S.inboxes.find((x) => x.email === "mariana.sample@outlook.com"); return i && { a: i.authMethod, c: i.clientId, r: i.refreshToken, s: i.clientSecret, t: i.tenant, h: i.host, p: i.provider }; });
    assert.deepEqual(got, { a: "oauth", c: "11111111-1111-1111-1111-111111111111", r: "M.SAMPLE-refresh-A", s: "secret-x", t: "consumers", h: "outlook.office365.com", p: "outlook" });
  });

  await test("editing an OAuth inbox: blank refresh keeps the saved one; switching to IMAP clears the OAuth fields", async () => {
    // Blank refresh token keeps the stored one.
    await ev(() => { const i = window.__t.S.inboxes.find((x) => x.email === "mariana.sample@outlook.com"); window.__t.openInboxEditor(i); });
    await page.waitForSelector(LAYER + '[name="i_refresh"]');
    assert.equal(await page.$eval(LAYER + '[name="i_auth"]', (e) => e.value), "oauth", "opens in OAuth mode");
    await page.fill(LAYER + '[name="i_clientid"]', "22222222-2222-2222-2222-222222222222");
    await page.click(LAYER + "#i-save");
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    let got = await ev(() => { const i = window.__t.S.inboxes.find((x) => x.email === "mariana.sample@outlook.com"); return [i.clientId, i.refreshToken]; });
    assert.deepEqual(got, ["22222222-2222-2222-2222-222222222222", "M.SAMPLE-refresh-A"], "blank refresh kept, client id changed");
    // Switch to IMAP: oauth fields cleared, authMethod imap.
    await ev(() => { const i = window.__t.S.inboxes.find((x) => x.email === "mariana.sample@outlook.com"); window.__t.openInboxEditor(i); });
    await page.waitForSelector(LAYER + '[data-i-auth="imap"]');
    await page.click(LAYER + '[data-i-auth="imap"]');
    await page.selectOption(LAYER + '[name="i_provider"]', "outlook");
    await page.fill(LAYER + '[name="i_password"]', "Pw-now");
    await page.click(LAYER + "#i-save");
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    got = await ev(() => { const i = window.__t.S.inboxes.find((x) => x.email === "mariana.sample@outlook.com"); return { a: i.authMethod, c: i.clientId, r: i.refreshToken, pw: i.password }; });
    assert.deepEqual(got, { a: "imap", c: "", r: "", pw: "Pw-now" }, "OAuth fields cleared, now an IMAP inbox");
  });

  await test("the OAuth field links open the Client ID and Refresh Token guides", async () => {
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    await page.$eval(LAYER + '[data-i-guide="clientid"]', (e) => e.click());
    await page.waitForFunction(() => /App registrations/.test(document.querySelector("#layers").textContent));
    assert.match(await page.$eval("#layers", (e) => e.textContent), /Get your Client ID/);
    await closeLayers();
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    await page.$eval(LAYER + '[data-i-guide="refresh"]', (e) => e.click());
    await page.waitForFunction(() => /Or make one yourself/.test(document.querySelector("#layers").textContent));
    assert.match(await page.$eval("#layers", (e) => e.textContent), /Get your Refresh Token/);
    await closeLayers();
  });

  await test("the refresh-token guide points at Connect Outlook account", async () => {
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    await page.$eval(LAYER + '[data-i-guide="refresh"]', (e) => e.click());
    await page.waitForFunction(() => /Connect Outlook account/.test(document.querySelector("#layers").textContent));
    await closeLayers();
  });

  await test("Connect Outlook account: the device-code window shows the code, then fills in the refresh token", async () => {
    deviceCalls.length = 0;
    await ev((lic) => { window.__t.keepTypedLic(lic); window.__t.persist(); }, LIC);
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    await page.fill(LAYER + '[name="i_clientid"]', "33333333-3333-3333-3333-333333333333");
    await page.click(LAYER + "[data-i-connect]");
    await page.waitForFunction(() => /WXYZ-7788/.test(document.querySelector("#layers").textContent), { timeout: 10000 });
    const said = await page.$eval("#layers", (e) => e.textContent);
    assert.match(said, /Waiting for you to finish signing in/);
    assert.ok(await page.$('#layers a[href="https://microsoft.com/devicelogin"]'), "the Open the page link");
    // polls, fills the editor's refresh token + client id, and closes the Connect window
    await page.waitForFunction(() => { const v = document.querySelector('#layers [name="i_refresh"]'); return v && v.value === "M.SAMPLE-connected-refresh-not-real"; }, { timeout: 15000 });
    const got = await page.$eval(LAYER, (l) => ({ r: l.querySelector('[name="i_refresh"]').value, c: l.querySelector('[name="i_clientid"]').value }));
    assert.deepEqual(got, { r: "M.SAMPLE-connected-refresh-not-real", c: "33333333-3333-3333-3333-333333333333" });
    assert.equal(deviceCalls.length, 1, "one device start");
    assert.deepEqual(deviceCalls[0], { clientId: "33333333-3333-3333-3333-333333333333", tenant: "consumers" });
    await closeLayers();
  });

  await test("Connect Outlook account: with no Client ID typed, it uses FAFO's own app (FAFO_MS_CLIENT_ID)", async () => {
    // From 1.9.182 the page ships FAFO's own Entra app in FAFO_MS_CLIENT_ID, so Connect works with nothing pasted.
    deviceCalls.length = 0;
    await ev((lic) => { window.__t.keepTypedLic(lic); window.__t.persist(); }, LIC);
    await addInbox();
    await page.click(LAYER + '[data-i-auth="oauth"]');
    await page.click(LAYER + "[data-i-connect]");
    await page.waitForFunction(() => /WXYZ-7788/.test(document.querySelector("#layers").textContent), { timeout: 10000 });
    assert.equal(deviceCalls.length, 1, "started with FAFO's own app");
    assert.deepEqual(deviceCalls[0], { clientId: "b2b84d69-f0e2-462c-b4d6-1beec16178b9", tenant: "consumers" });
    await closeLayers();
  });

  await test("parseAccountExport reads the account-manager CSV: OAuth, Stacked and IMAP rows; a non-email row skipped", async () => {
    const res = await ev((csv) => window.__t.parseAccountExport(csv), exportCsv);
    assert.ok(res, "recognized as an export");
    assert.equal(res.inboxes.length, 4);
    assert.deepEqual(res.skipped, [6], "the bad-not-email row");
    const by = Object.fromEntries(res.inboxes.map((i) => [i.email, i]));
    assert.equal(by["mariana.sample@outlook.com"].authMethod, "oauth");
    assert.equal(by["mariana.sample@outlook.com"].clientId, "11111111-1111-1111-1111-111111111111");
    assert.equal(by["mariana.sample@outlook.com"].refreshToken, "M.SAMPLE-refresh-A");
    assert.equal(by["alex.sample@outlook.com"].clientSecret, "secret-x");
    assert.equal(by["sjn4ljbxjt@stacked.supply"].provider, "stacked");
    assert.equal(by["sjn4ljbxjt@stacked.supply"].host, "imap.stacked.supply");
    assert.equal(by["sam.sample@gmail.com"].provider, "gmail");
    assert.equal(by["sam.sample@gmail.com"].authMethod, "imap");
    assert.equal(by["sam.sample@gmail.com"].password, "abcdefghijklmnop", "gmail app password spaces stripped");
    const notExport = await ev(() => window.__t.parseAccountExport("just,some,random\n1,2,3"));
    assert.equal(notExport, null, "not an export");
  });

  await test("Import inboxes adds each mailbox, deduped; the summary counts the methods", async () => {
    await closeLayers();
    const before = await ev(() => { window.__t.S.inboxes.length = 0; window.__t.persist(); return window.__t.S.inboxes.length; });
    await ev(() => window.__t.openImportInboxes());
    await page.waitForSelector(LAYER + "#ii-lines");
    await page.fill(LAYER + "#ii-lines", exportCsv);
    await page.waitForFunction((s) => /inboxes ready/.test((document.querySelector(s + "#ii-sum") || {}).textContent || ""), LAYER);
    const sum = await text(LAYER + "#ii-sum");
    assert.match(sum, /4 inboxes ready/);
    assert.match(sum, /2 Outlook \(OAuth\) · 1 Stacked · 1 app password/);
    await page.click(LAYER + "#ii-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    const got = await ev(() => { const S = window.__t.S; const f = (e) => S.inboxes.find((x) => x.email === e); return { n: S.inboxes.length, oauth: !!(f("alex.sample@outlook.com") || {}).refreshToken, stacked: (f("sjn4ljbxjt@stacked.supply") || {}).provider }; });
    assert.equal(got.n, before + 4, "4 new inboxes");
    assert.ok(got.oauth); assert.equal(got.stacked, "stacked");
    // Re-importing the same export adds nothing (deduped by mailbox).
    await ev(() => window.__t.openImportInboxes());
    await page.waitForSelector(LAYER + "#ii-lines");
    await page.fill(LAYER + "#ii-lines", exportCsv);
    await page.waitForFunction((s) => /already saved|No inboxes ready/.test((document.querySelector(s + "#ii-sum") || {}).textContent || ""), LAYER);
    assert.match(await text(LAYER + "#ii-sum"), /No inboxes ready/);
    await closeLayers();
  });

  await test("the Store logins page has the Import inboxes button", async () => {
    await closeLayers();
    await page.click('#side [data-id="logins"]');
    await page.waitForFunction(() => !!document.querySelector('[data-act="import-inboxes"]'));
    assert.ok(await page.$('[data-act="import-inboxes"]'));
  });

  await test("the page threw nothing", async () => { assert.deepEqual(errors, []); });

  console.log(`\n${passed} passed`);
  await browser.close();
} catch (e) {
  console.error(e);
  console.error("page errors:", errors);
  await browser.close();
  process.exit(1);
}
