// Tests the "download a newer desktop app if required" feature (1.9.187): the page nudges only when a feature on the
// current page needs a newer desktop app than the one running (DESK_WANT), via a banner (top + lock screen) and a
// Settings → Updates card. With the desktop downloader (desktop 20) it fetches the zip in-app and shows progress +
// the saved path; older apps and the web fall back to opening the download page. Runs the real page in Chromium.
// Run with a page path as argv[2] to check an older page (skips if it has no feature); the newest page must have it.
import { createRequire } from "node:module";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const newest = readdirSync(root).filter((f) => /^index-\d+\.\d+\.\d+\.html$/.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
const file = process.argv[2] || join(root, newest);
const HTML = readFileSync(file, "utf8");
const HAS = /const DESK_WANT =/.test(HTML) && /function deskBanner/.test(HTML);
if (!HAS) {
  if (!process.argv[2]) { console.error(`${file} has no desktop-update feature (DESK_WANT): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no desktop-update feature, skipped`); process.exit(0);
}

let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, render, renderLock, DESK_WANT, deskBehind, paintDeskBanner, setUpdateIndicators, get UPD(){ return UPD; }};" + END);
const LIC = "PVLT-TEST-TEST-TEST-TEST", PW = "sample-pass-deskupd";
const errors = [];
const browser = await chromium.launch();

// opts.ver: pvDesktop.version (null = web, no pvDesktop). opts.dl: "none" | "ctl" (a controllable in-app downloader).
async function context(opts) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 404, body: "" });
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
  await ctx.addInitScript((k) => { try { localStorage.setItem("pv-license", JSON.stringify({ key: k, list: null, src: "gh", checkedAt: 0 })); } catch (e) {} }, LIC);
  await ctx.addInitScript((o) => {
    window.__opened = [];
    const realOpen = window.open; window.open = (u) => { window.__opened.push(u); return null; };
    if (o.ver === null) return; // web: no pvDesktop
    const none = async () => null, noop = () => {};
    window.pvDesktop = { version: o.ver, onSyncProgress: noop, onUpdateStatus: noop, updateInfo: none, checkForUpdates: none, setUpdateSource: none, restartToUpdate: none, appReady: noop, focusApp: noop, attention: noop, scanPromos: none, trashPromos: none, rescueSpam: none, listSpam: none, spamToInbox: none, trashOrderMail: none, findOrderMail: none, forwardMail: none, testInbox: none, syncInbox: none, listCodes: none };
    if (o.dl === "ctl") {
      window.__dl = { resolve: null, reject: null, progress: null, shown: [] };
      window.pvDesktop.downloadApp = () => new Promise((res, rej) => { window.__dl.resolve = res; window.__dl.reject = rej; });
      window.pvDesktop.onAppDownloadProgress = (cb) => { window.__dl.progress = cb; return noop; };
      window.pvDesktop.showDownload = (p) => { window.__dl.shown.push(p); };
    }
  }, opts);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${JSON.stringify(opts)}: ` + String(e)));
  return page;
}
async function boot(page) {
  await page.goto("https://app.fafoaco.com/");
  await page.waitForFunction(() => window.__t && !!window.__t.renderLock);
  // The web version with no vault opens on "Continue with Discord"; switch to "Use this browser only" for the password form.
  if (await page.evaluate(() => !!document.getElementById("lock-local"))) {
    await page.click("#lock-local");
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  } else {
    await page.waitForSelector("#lic-retry, #lic-key, #pw1");
    await page.evaluate(() => { if (!document.getElementById("pw2")) window.__t.renderLock(); });
    await page.waitForSelector("#pw2");
  }
}
async function unlock(page) {
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { timeout: 30000 });
}
const banner = (page) => page.evaluate(() => { const e = document.getElementById("desk-banner"); return { hidden: e.hidden, text: e.textContent.replace(/\s+/g, " ").trim(), acts: [...e.querySelectorAll("[data-act]")].map((b) => b.dataset.act), labels: [...e.querySelectorAll("[data-act]")].map((b) => b.textContent.trim()) }; });

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };

try {
  await test("web (no desktop app): no banner, no lock banner, no Settings card", async () => {
    const page = await context({ ver: null });
    await boot(page);
    assert.equal(await page.evaluate(() => document.getElementById("lock-desk").hidden), true, "lock banner hidden");
    await unlock(page);
    assert.equal((await banner(page)).hidden, true, "no top banner");
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#main");
    // Open the Updates section if the settings nav splits sections; the card only exists when behind, which web isn't.
    assert.equal(await page.evaluate(() => !!document.getElementById("desk-card")), false, "no Settings desk card on web");
    await page.context().close();
  });

  await test("desktop up to date (version == DESK_WANT): no banner", async () => {
    const page = await context({ ver: 99 });
    await boot(page); await unlock(page);
    assert.equal((await banner(page)).hidden, true);
    await page.context().close();
  });

  await test("desktop behind, no in-app downloader: banner names the version + feature, 'Get it' opens the browser", async () => {
    const page = await context({ ver: 18, dl: "none" });
    await boot(page);
    assert.equal(await page.evaluate(() => document.getElementById("lock-desk").hidden), false, "lock banner shows before unlock");
    await unlock(page);
    const b = await banner(page);
    assert.equal(b.hidden, false, "banner shows");
    assert.ok(/you have v18/.test(b.text), "names the running version: " + b.text);
    assert.ok(/the Codes tab/.test(b.text), "names the missing feature: " + b.text);
    assert.deepEqual(b.acts, ["desk-get", "desk-dismiss"]);
    assert.equal(b.labels[0], "Get it", "no in-app downloader => Get it");
    await page.click('#desk-banner [data-act="desk-get"]');
    assert.deepEqual(await page.evaluate(() => window.__opened), ["https://fafoaco.com/download"], "opened the download page");
    await page.context().close();
  });

  await test("Not now dismisses the banner (and stays dismissed), but the Settings card still shows", async () => {
    const page = await context({ ver: 18, dl: "none" });
    await boot(page); await unlock(page);
    await page.click('#desk-banner [data-act="desk-dismiss"]');
    assert.equal((await banner(page)).hidden, true, "dismissed hides the banner");
    await page.evaluate(() => window.__t.render());
    assert.equal((await banner(page)).hidden, true, "still hidden after a re-render");
    // The Settings card ignores the dismissal.
    await page.click('#side [data-id="settings-view"]');
    await page.waitForFunction(() => { const d = document.getElementById("desk-card"); return d && !d.hidden; }, { timeout: 5000 });
    const card = await page.evaluate(() => { const d = document.getElementById("desk-card"); return { hidden: d.hidden, acts: [...d.querySelectorAll("[data-act]")].map((b) => b.dataset.act) }; });
    assert.equal(card.hidden, false, "Settings card shows while behind");
    assert.ok(!card.acts.includes("desk-dismiss"), "Settings card has no Not now");
    await page.context().close();
  });

  await test("desktop behind, older version: lists up to three features newest-first then 'and more'", async () => {
    const page = await context({ ver: 13, dl: "none" });
    await boot(page); await unlock(page);
    const b = await banner(page);
    assert.ok(/the Codes tab, the IMAP bridge and Outlook sign-in and more/.test(b.text), "newest three + more: " + b.text);
    await page.context().close();
  });

  await test("in-app downloader: Download it -> progress -> Downloaded + Show in folder", async () => {
    const page = await context({ ver: 18, dl: "ctl" });
    await boot(page); await unlock(page);
    const b0 = await banner(page);
    assert.equal(b0.labels[0], "Download it", "downloader present => Download it");
    await page.click('#desk-banner [data-act="desk-get"]');
    await page.waitForFunction(() => /Downloading/.test(document.getElementById("desk-banner").textContent));
    await page.evaluate(() => window.__dl.progress(42));
    await page.waitForFunction(() => /42% done/.test(document.getElementById("desk-banner").textContent), { timeout: 5000 });
    await page.evaluate(() => window.__dl.resolve({ path: "C:\\Users\\sam\\Downloads\\FAFO-Windows-1.9.187.zip", name: "FAFO-Windows-1.9.187.zip", version: "1.9.187" }));
    await page.waitForFunction(() => /Downloaded FAFO 1\.9\.187/.test(document.getElementById("desk-banner").textContent), { timeout: 5000 });
    const b = await banner(page);
    assert.ok(/replace your FAFO-win32-x64 folder/.test(b.text), "shows how to swap the folder: " + b.text);
    assert.ok(b.acts.includes("desk-show"), "has Show in folder");
    await page.click('#desk-banner [data-act="desk-show"]');
    assert.deepEqual(await page.evaluate(() => window.__dl.shown), ["C:\\Users\\sam\\Downloads\\FAFO-Windows-1.9.187.zip"], "Show in folder reveals the saved path");
    await page.context().close();
  });

  await test("a pending feed update takes priority: the desktop-behind banner stays hidden", async () => {
    const page = await context({ ver: 18, dl: "none" });
    await boot(page); await unlock(page);
    assert.equal((await banner(page)).hidden, false, "shown before the feed update");
    await page.evaluate(() => { window.__t.UPD.status = { state: "needs-installer", version: "1.9.999" }; window.__t.setUpdateIndicators(); });
    assert.equal((await banner(page)).hidden, true, "hidden while a feed update needs a download");
    assert.equal(await page.evaluate(() => !document.getElementById("upd-banner").hidden || !!document.querySelector("#top-update:not([hidden])")), true, "the feed update is what shows");
    await page.context().close();
  });

  if (errors.length) { console.log("\nPAGE ERRORS:\n" + errors.join("\n")); process.exit(1); }
  console.log(`\n${passed} passed`);
} finally { await browser.close(); }
