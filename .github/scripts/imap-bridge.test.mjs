// Tests the IMAP bridge Settings panel in the newest page (index-X.Y.Z.html), from 1.9.179: on the desktop app a bot on
// this PC reads verification codes through FAFO. The desktop server itself is tested in desktop/test/imap-bridge.test.cjs;
// this checks the page: the panel renders, Turn on/off calls pvDesktop.bridgeStart/stop with the bridge password and the
// saved inboxes, Regenerate and Test work, the setting is per-device (not synced), an older desktop is told to update, and
// the web version shows no bridge. Sample data only. Needs Chromium (Playwright). Runs against the built page.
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
if (!HTML.includes("function bridgeSectionHTML(")) { if (process.argv[2]) { console.log(`${file} has no IMAP bridge (bridgeSectionHTML).`); process.exit(0); } assert.fail(`${file} has no bridgeSectionHTML: the IMAP bridge is missing`); }
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, get UI(){ return UI; }, get BRIDGE(){ return BRIDGE; }, get LOCAL(){ return LOCAL_SETTINGS; }, get DESK(){ return DESK; }, persist, render, renderLock, uid};" + END);
const LIC = "PVLT-TEST-TEST-TEST-TEST";

const { chromium } = createRequire(import.meta.url)("playwright");
const PW = "sample-pass-179";
const INIT_DESK = (ver) => `window.__desktopVersion = ${ver};`;
const browser = await chromium.launch();
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("  ok  " + name); } catch (e) { fail++; console.log("  FAIL " + name + "\n      " + (e && e.stack || e)); } };

// Launch a page with a chosen "desktop" (version 18 / 17) or none (web). Returns {page, ctx, errs}.
async function launch({ desktopVersion = 18, web = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 404, body: "" });
  });
  await ctx.addInitScript((arg) => {
    try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {}
    if (!arg.web) {
      try { localStorage.setItem("pv-license", JSON.stringify({ key: arg.lic, list: null, src: "gh", checkedAt: 0 })); } catch (e) {}   // desktop license gate: seed a key, then renderLock() past it (as inbox-lights does)
      const calls = [];
      window.pvDesktop = {
        version: arg.ver, _calls: calls, appReady: () => {}, onFocusChange: () => {}, updateInfo: async () => null, checkForUpdates: async () => null, setUpdateSource: async () => null, restartToUpdate: async () => null,
        syncInbox: async () => ({ ok: true, emails: [], scanned: 0 }), testInbox: async () => ({ ok: true }), onSyncProgress: () => () => {}, onUpdateStatus: () => () => {}, focusApp: () => {}, attention: () => {},
        bridgeStart: async (o) => { calls.push(["start", o]); return { ok: true, port: o.port || 1143 }; },
        bridgeStop: async () => { calls.push(["stop"]); return { ok: true }; },
        bridgeStatus: async () => ({ running: true, port: 1143 }),
        bridgeTest: async (o) => { calls.push(["test", o]); return { ok: true }; },
      };
    }
  }, { web, ver: desktopVersion, lic: LIC });
  const errs = [];
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto("https://app.fafoaco.com/");
  if (web) {
    await page.waitForSelector("#lock-local", { timeout: 30000 });   // "Use this browser only" (wait for the lock screen to paint)
    await page.click("#lock-local");
  } else {
    await page.waitForFunction(() => window.__t && window.__t.DESK === true, null, { timeout: 60000 });
    await page.waitForSelector("#lic-retry, #lic-key", { timeout: 60000 });   // desktop license screen (offline, can't verify in the test)
    await page.evaluate(() => window.__t.renderLock());        // jump to the vault form, past the gate
  }
  await page.waitForSelector("#pw1", { timeout: 60000 });
  await page.fill("#pw1", PW);
  if (await page.$("#pw2")) await page.fill("#pw2", PW);
  await page.click("#lock-go");
  await page.waitForSelector("#mnav", { state: "attached", timeout: 60000 });
  return { page, ctx, errs };
}
const calls = (page) => page.evaluate(() => (window.pvDesktop && window.pvDesktop._calls) || []);
const setInboxes = (page) => page.evaluate(() => {
  window.__t.S.inboxes = [
    { id: "ib1", email: "sam.sample@gmail.com", provider: "gmail", host: "imap.gmail.com", port: "993", password: "x" },
    { id: "ib2", email: "mari.sample@outlook.com", provider: "outlook", host: "outlook.office365.com", port: "993", authMethod: "oauth", clientId: "11111111-1111-1111-1111-111111111111", refreshToken: "r" },
    { id: "ib3", email: "no.creds@example.com", provider: "custom", host: "", port: "993", password: "" },   // not usable → not served
  ];
  window.__t.persist(); window.__t.UI.view = "settings-view"; window.__t.render();
});
const panelText = (page) => page.$eval("#s-bridge", (el) => el.textContent);

// Warm up Chromium and the cold 1.4 MB page parse so the first real test isn't the slow one.
try { const w = await launch({}); await w.ctx.close(); } catch (e) {}

// One desktop context for all the desktop sub-tests — far cheaper and far less flaky than a context per test.
const D = await launch({});
const dpage = D.page;
const resetBridge = async () => {
  await dpage.evaluate(() => { window.__t.S.settings.bridge = {}; const B = window.__t.BRIDGE; B.running = false; B.error = ""; B.test = null; B.testing = false; B.sig = ""; if (window.pvDesktop) window.pvDesktop._calls.length = 0; });
  await setInboxes(dpage);
};
const turnOn = async () => { await dpage.click('#s-bridge [data-act="bridge-toggle"]'); await dpage.waitForFunction(() => /listening on/.test(document.querySelector("#s-bridge").textContent), { timeout: 15000 }); };

await t("desktop: nav has the IMAP bridge link; panel starts Off", async () => {
  await resetBridge();
  assert.ok(await dpage.$('.set-nav [data-id="s-bridge"]'), "nav link present");
  const txt = await panelText(dpage);
  assert.ok(/IMAP bridge/.test(txt) && /Off/.test(txt), "shows Off: " + txt.slice(0, 80));
  assert.ok(await dpage.$('#s-bridge [data-act="bridge-toggle"]'), "Turn on button");
});

await t("Turn on calls bridgeStart with the bridge password and the usable inboxes; panel shows On + details", async () => {
  await resetBridge();
  await turnOn();
  const c = await calls(dpage);
  const start = c.find((x) => x[0] === "start");
  assert.ok(start, "bridgeStart called");
  assert.equal(start[1].port, 1143, "port 1143");
  assert.match(start[1].password, /^fafo-ibx-/, "bridge password generated");
  const emails = start[1].inboxes.map((i) => i.email).sort();
  assert.deepEqual(emails, ["mari.sample@outlook.com", "sam.sample@gmail.com"], "both usable inboxes sent, the no-creds one skipped");
  assert.ok(start[1].inboxes.some((i) => i.authMethod === "oauth"), "the Outlook inbox is sent as oauth");
  const txt = await panelText(dpage);
  assert.ok(txt.includes("127.0.0.1") && txt.includes("1143") && txt.includes(start[1].password), "connection details shown");
  assert.ok(txt.includes("sam.sample@gmail.com") && txt.includes("mari.sample@outlook.com") && txt.includes("Outlook sign-in"), "inbox list + oauth pill");
  assert.ok(!txt.includes("no.creds@example.com"), "no-creds inbox not listed");
  const st = await dpage.evaluate(() => window.__t.S.settings.bridge);
  assert.equal(st.on, true); assert.match(st.pass, /^fafo-ibx-/);
  assert.ok(await dpage.evaluate(() => window.__t.LOCAL.includes("bridge")), "bridge is in LOCAL_SETTINGS (not synced)");
});

await t("Regenerate changes the password and restarts; Test calls bridgeTest and shows the result", async () => {
  await resetBridge();
  await turnOn();
  const pass1 = (await calls(dpage)).find((x) => x[0] === "start")[1].password;
  await dpage.click('#s-bridge [data-act="bridge-regen"]');
  await dpage.waitForSelector("#cf-go");
  await dpage.click("#cf-go");
  await dpage.waitForFunction((p1) => { const c = (window.pvDesktop._calls || []).filter((x) => x[0] === "start"); return c.length >= 2 && c[c.length - 1][1].password !== p1; }, pass1, { timeout: 8000 });
  const starts = (await calls(dpage)).filter((x) => x[0] === "start");
  assert.notEqual(starts[starts.length - 1][1].password, pass1, "password changed on regenerate");
  assert.ok((await panelText(dpage)).includes(starts[starts.length - 1][1].password), "new password shown");
  await dpage.click('#s-bridge [data-act="bridge-test"]');
  await dpage.waitForFunction(() => /answered and signed in/.test(document.querySelector("#s-bridge").textContent), { timeout: 8000 });
  const test = (await calls(dpage)).find((x) => x[0] === "test");
  assert.ok(test && test[1].email === "sam.sample@gmail.com", "bridgeTest called for the first inbox");
});

await t("Copy doesn't crash; Turn off calls bridgeStop and returns to Off", async () => {
  await resetBridge();
  await turnOn();
  await dpage.click('#s-bridge [data-act="bridge-copy"]');
  await dpage.waitForTimeout(100);
  await dpage.click('#s-bridge [data-act="bridge-toggle"]');   // turn off
  await dpage.waitForFunction(() => /Off/.test(document.querySelector("#s-bridge").textContent) && document.querySelector('#s-bridge [data-act="bridge-toggle"]').textContent === "Turn on", { timeout: 8000 });
  assert.ok((await calls(dpage)).some((x) => x[0] === "stop"), "bridgeStop called");
  assert.equal(await dpage.evaluate(() => window.__t.S.settings.bridge.on), false, "setting off");
  assert.deepEqual(D.errs, [], "no page errors across the desktop tests: " + D.errs.join(" | "));
});

await D.ctx.close();

await t("an older desktop (v17) is told to get the newest FAFO, with no Turn on", async () => {
  const { page, ctx } = await launch({ desktopVersion: 17 });
  await setInboxes(page);
  await page.waitForSelector("#s-bridge");
  const txt = await panelText(page);
  assert.ok(/Get the newest FAFO/.test(txt), "update note shown");
  assert.ok(!(await page.$('#s-bridge [data-act="bridge-toggle"]')), "no Turn on");
  await ctx.close();
});

await t("the web version shows no IMAP bridge (it can't host a server)", async () => {
  const { page, ctx } = await launch({ web: true });
  await page.evaluate(() => { window.__t.UI.view = "settings-view"; window.__t.render(); });
  await page.waitForSelector(".set-nav");
  assert.ok(!(await page.$('.set-nav [data-id="s-bridge"]')), "no nav link on web");
  assert.ok(!(await page.$("#s-bridge")), "no bridge section on web");
  await ctx.close();
});

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
