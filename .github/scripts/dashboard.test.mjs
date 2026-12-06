// Tests that the newest page (index-X.Y.Z.html) calls its orders page Dashboard, from 1.9.152 (the owner's request, 2026-11-16,
// with a screenshot of the sidebar's Orders: "Change orders to Dashboard"): the sidebar, the phone's tabs and the page's
// heading say Dashboard, and so does the help that sends someone there. Its id stays "orders" (data-id, UI.view), so saved
// views, notifications and the tests that click it are as before. The real page runs in Chromium (Playwright), as the web
// version at app.fafoaco.com, on a vault made with Use this browser only.
// From 1.9.163 (the owner's request, 2026-12-06, with a screenshot of the Dashboard on Delivered: "When delivered is
// selected… I should see the recent ones first") Delivered lists the most recently delivered first, by the day each row
// shows ("Delivered Fri, Dec 4"), then the time within it, with orders that have no delivered day last; every other
// filter keeps the newest order first; and an order moved to Delivered in the order editor gets that day. A page without
// byDelivered skips those tests.
//   node .github/scripts/dashboard.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have the Dashboard heading and byDelivered; a page named on the command line that doesn't is skipped.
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
if (!/<h1 class="view-title">Dashboard<\/h1>/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no Dashboard heading: update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no Dashboard heading, skipped`); process.exit(0);
}
const SORTS = /function byDelivered\(/.test(HTML);
if (!SORTS && !process.argv[2]) { console.error(`${file} has no byDelivered: update this test if that's on purpose`); process.exit(1); }
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "the page ends as the tests expect");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, needsAttention, shareDatesOf, forwardPlan: typeof forwardPlan === \"function\" ? forwardPlan : null};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };

// The help that sends someone to the page, as the page writes it; none still says the Orders page.
test.source = () => {
  assert.equal(/\bthe Orders page\b|\bOrders page\b|\bin <strong>Orders<\/strong>|\badds it to Orders\b|Pick orders on Orders\b/.test(HTML.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")), false,
    "no help text names the Orders page");
};

console.log(`Dashboard in ${file.split(/[\\/]/).pop()}`);
const browser = await chromium.launch();
const errors = [];
async function vault(viewport, extra = {}, fixed) {
  const ctx = await browser.newContext({ viewport, locale: "en-US", ...extra });
  await ctx.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 404, body: "" });   // no license key here: nothing is asked of the license server
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });   // walkthrough.test.mjs tests the guide
  const page = await ctx.newPage();
  if (fixed) await page.clock.setFixedTime(fixed);   // before it loads: a clock that jumps later trips its idle lock
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("https://app.fafoaco.com/");
  await page.waitForSelector("#lock-local");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", "correct horse battery"); await page.fill("#pw2", "correct horse battery"); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  return { ctx, page };
}
try {
  await test("no help text still names the Orders page", async () => test.source());

  await test("a desktop: the sidebar's first item and the page's heading say Dashboard, with the orders' count", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 860 });
    assert.equal(await page.$eval('#side [data-id="orders"] span', (e) => e.textContent), "Dashboard");
    assert.equal(await page.$eval('#side [data-id="orders"] .n', (e) => e.textContent), "0");
    assert.equal(await page.$eval('#side [data-id="orders"]', (e) => e.getAttribute("aria-current")), "true", "FAFO opens on it");
    assert.equal(await page.$eval("#main .view-title", (e) => e.textContent), "Dashboard");
    // Elsewhere and back: the same item, the same heading.
    await page.click('#side [data-id="profiles"]');
    await page.waitForFunction(() => document.querySelector("#main .view-title") && document.querySelector("#main .view-title").textContent !== "Dashboard");
    await page.click('#side [data-id="orders"]');
    await page.waitForFunction(() => document.querySelector("#main .view-title").textContent === "Dashboard");
    assert.equal(await page.$$eval("#side .nav-item span:first-child", (l) => l.filter((s) => s.textContent === "Orders").length), 0, "no sidebar item says Orders");
    await ctx.close();
  });

  await test("a phone: the first of the tabs along the top says Dashboard", async () => {
    const { ctx, page } = await vault({ width: 375, height: 667 }, { isMobile: true, hasTouch: true });
    const first = await page.$eval("#mnav [data-id]", (b) => ({ id: b.dataset.id, text: b.textContent.trim() }));
    assert.equal(first.id, "orders");
    assert.match(first.text, /^Dashboard\d*$/, "the label, then the count");
    assert.equal(await page.$$eval("#mnav [data-id]", (l) => l.filter((b) => /^Orders(\d|$)/.test(b.textContent.trim())).length), 0, "no tab says Orders");
    await ctx.close();
  });

  // Delivered, most recently delivered first (1.9.163). New York's time zone, so a time just after midnight UTC is the
  // evening before there, as the row says.
  const delivered = async (page) => page.$$eval("#main .orow", (l) => l.map((e) => {
    const w = (e.textContent.match(/Delivered ([A-Z][a-z]{2}, [A-Z][a-z]{2} \d+)/) || [])[1] || "";
    return e.querySelector(".orow-title").textContent + (w ? " · " + w : "");
  }));
  const seed = (page, rows) => page.evaluate((rows) => {
    const S = window.__t.S, now = Date.now();
    rows.forEach((r, i) => S.orders.push(Object.assign({ id: "t" + i, orderNo: "9020000000" + (11000 + i), store: "target", storeName: "Target", qty: "1", total: "$10.00",
      stage: "delivered", status: "delivered", createdAt: now - i * 1000, updatedAt: now, inbox: "orders.sample@example.com" }, r)));
    window.__t.persist(); window.__t.render();
  }, rows);
  const stage = async (page, id) => { await page.click(`[data-act="order-stage"][data-id="${id}"]`); await page.waitForFunction((id) => document.querySelector(`[data-act="order-stage"][data-id="${id}"]`).getAttribute("aria-pressed") === "true", id); };
  const ROWS = [
    { item: "A store's day", at: "2026-11-20", dates: { delivered: "2026-11-24", deliveredSrc: "store" }, statusAt: "2026-11-25" },
    { item: "Late order, early delivery", at: "2026-11-28", dates: { delivered: "2026-11-29", deliveredSrc: "store" } },
    { item: "Old order, newest delivery", at: "2026-11-10", dates: { delivered: "2026-12-04", deliveredSrc: "store" } },
    { item: "Email time, evening in New York", at: "2026-11-22", dates: { delivered: "2026-12-02T03:30:00.000Z", deliveredSrc: "email" } },
    { item: "Email time, morning", at: "2026-11-23", dates: { delivered: "2026-12-01T14:00:00.000Z", deliveredSrc: "email" } },
    { item: "Status day only", at: "2026-11-26", statusAt: "2026-11-30" },
    { item: "Store day, reported later in the day", at: "2026-11-15", dates: { delivered: "2026-12-01", deliveredSrc: "store", deliveredReported: "2026-12-02T04:10:00.000Z" } },
    { item: "No delivered day, newer order", at: "2026-11-27" },
    { item: "No delivered day, older order", at: "2026-11-12" },
    { item: "Shipped, not delivered", at: "2026-11-29", stage: "shipped", status: "shipped", dates: { shipped: "2026-11-30T15:00:00.000Z" } },
  ];
  if (SORTS) await test("Delivered: the most recently delivered first, by the day each row shows, then its time; none last", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 860 }, { timezoneId: "America/New_York" });
    await seed(page, ROWS);
    await page.click('[data-act="order-period"][data-id="all"]');
    await stage(page, "delivered");
    assert.deepEqual(await delivered(page), [
      "Old order, newest delivery · Fri, Dec 4",
      "Store day, reported later in the day · Tue, Dec 1",
      "Email time, evening in New York · Tue, Dec 1",
      "Email time, morning · Tue, Dec 1",
      "Status day only · Mon, Nov 30",
      "Late order, early delivery · Sun, Nov 29",
      "A store's day · Tue, Nov 24",
      "No delivered day, newer order",
      "No delivered day, older order",
    ]);
    // Shift+click goes by the order shown: the first to the third ticks those three.
    await page.locator("#main .orow").nth(0).locator(".o-pick").click();
    await page.locator("#main .orow").nth(2).locator(".o-pick").click({ modifiers: ["Shift"] });
    assert.deepEqual(await page.$$eval("#main .orow", (l) => l.map((e) => e.querySelector(".o-pick").checked)), [true, true, true, false, false, false, false, false, false]);
    // A search keeps the order.
    await page.fill("#q", "email time");
    await page.waitForFunction(() => document.querySelectorAll("#main .orow").length === 2);
    assert.deepEqual(await delivered(page), ["Email time, evening in New York · Tue, Dec 1", "Email time, morning · Tue, Dec 1"]);
    await page.fill("#q", "");
    await page.waitForFunction(() => document.querySelectorAll("#main .orow").length === 9);
    // All, and another stage: the newest order first, as before.
    await stage(page, "all");
    assert.deepEqual(await page.$$eval("#main .orow .orow-title", (l) => l.map((e) => e.textContent)), [
      "Shipped, not delivered", "Late order, early delivery", "No delivered day, newer order", "Status day only", "Email time, morning",
      "Email time, evening in New York", "A store's day", "Store day, reported later in the day", "No delivered day, older order", "Old order, newest delivery",
    ]);
    await stage(page, "shipped");
    assert.deepEqual(await page.$$eval("#main .orow .orow-title", (l) => l.map((e) => e.textContent)), ["Shipped, not delivered"]);
    await ctx.close();
  });

  if (SORTS) await test("Delivered: an order moved to Delivered in the order editor shows and sorts by that day, not its last email status's", async () => {
    // Today is Sun, Dec 6 in New York, whatever the real clock says.
    const { ctx, page } = await vault({ width: 1280, height: 860 }, { timezoneId: "America/New_York" }, new Date("2026-12-06T12:00:00-05:00"));
    await seed(page, [
      { item: "Delivered by the store", at: "2026-11-20", dates: { delivered: "2026-12-04", deliveredSrc: "store" } },
      { item: "Delivered then canceled here", at: "2026-12-03", stage: "placed", status: "placed" },
      { item: "Shipped by email, then marked here", at: "2026-11-14", stage: "shipped", status: "shipped", statusAt: "2026-11-18", dates: { shipped: "2026-11-18T15:00:00.000Z" } },
      { item: "Placed, then marked here", at: "2026-11-12", stage: "placed", status: "placed" },
      { item: "Already delivered, renamed here", at: "2026-11-10", statusAt: "2026-11-30" },
    ]);
    const edit = async (item, fn) => {
      const id = await page.evaluate((item) => window.__t.S.orders.find((o) => o.item === item).id, item);
      await page.click(`#main [data-act="edit-order"][data-id="${id}"]`);
      const P = "#layers .layer:not([inert]) .panel";
      await page.waitForSelector(`${P} #o-save`);
      await fn(P);
      await page.click(`${P} #o-save`);
      await page.waitForFunction(() => !document.querySelector("#layers .layer:not([inert])"));
    };
    await page.click('[data-act="order-period"][data-id="all"]');
    await edit("Shipped by email, then marked here", (P) => page.selectOption(`${P} [name="stage"]`, "delivered"));
    await edit("Placed, then marked here", (P) => page.selectOption(`${P} [name="stage"]`, "delivered"));
    await edit("Already delivered, renamed here", (P) => page.fill(`${P} [name="item"]`, "Already delivered, renamed"));
    await stage(page, "delivered");
    assert.deepEqual(await delivered(page), ["Shipped by email, then marked here · Sun, Dec 6", "Placed, then marked here · Sun, Dec 6",
      "Delivered by the store · Fri, Dec 4", "Already delivered, renamed · Mon, Nov 30"], "the two marked today first, with today's day; a save that doesn't move one to Delivered keeps its day");
    const o = (item) => page.evaluate((item) => { const x = window.__t.S.orders.find((y) => y.item === item); return { statusAt: x.statusAt, marked: x.markedDelivered, share: window.__t.shareDatesOf(x), attention: window.__t.needsAttention(x) }; }, item);
    assert.deepEqual(await o("Shipped by email, then marked here"), { statusAt: "2026-11-18", marked: "2026-12-06", share: { placed: "2026-11-14", shipped: "2026-11-18T15:00:00.000Z", delivered: "2026-12-06" }, attention: false },
      "the day goes in its own field, and a buyer it's sent to gets it as the delivered day");
    // Its details say so too.
    const id = await page.evaluate(() => window.__t.S.orders.find((y) => y.item === "Placed, then marked here").id);
    await page.click(`#main [data-act="order-addr"][data-id="${id}"]`);
    await page.waitForSelector(`#main [data-oid="${id}"] .o-drop`);
    assert.match(await page.$eval(`#main [data-oid="${id}"] .o-drop`, (e) => e.textContent.replace(/\s+/g, " ")), /Delivered\s*Dec 6, 2026/);
    // Set to Delivered, then Canceled, here: canceled as it always was by hand, with no day (no Needs attention, no
    // "Canceled <day>", nothing sent to a buyer as the day it was canceled).
    await stage(page, "all");
    await edit("Delivered then canceled here", (P) => page.selectOption(`${P} [name="stage"]`, "delivered"));
    await edit("Delivered then canceled here", (P) => page.selectOption(`${P} [name="stage"]`, "canceled"));
    assert.deepEqual(await o("Delivered then canceled here"), { statusAt: undefined, marked: "", share: { placed: "2026-12-03" }, attention: false });
    assert.equal(await page.evaluate(() => /✕ Canceled/.test(document.querySelector("#main").textContent)), false);
    await stage(page, "delivered");
    // A store's delivery email's day still comes first for one marked by hand.
    await page.evaluate(() => { const o = window.__t.S.orders.find((x) => x.item === "Placed, then marked here"); o.dates = { delivered: "2026-11-25", deliveredSrc: "store" }; window.__t.persist(); window.__t.render(); });
    await page.waitForFunction(() => /Delivered Wed, Nov 25/.test(document.querySelector("#main").textContent));
    assert.deepEqual((await delivered(page)).slice(1), ["Delivered by the store · Fri, Dec 4", "Already delivered, renamed · Mon, Nov 30", "Placed, then marked here · Wed, Nov 25"]);
    await ctx.close();
  });

  if (SORTS) await test("Delivered: marked on a US evening after that evening's email, it's that evening's day, not UTC's next one; an older mark loses to a later status", async () => {
    // Fri, Dec 4, 9 PM in New York: an email at 8:30 PM there is Dec 5 in UTC (statusAt).
    const { ctx, page } = await vault({ width: 1280, height: 860 }, { timezoneId: "America/New_York" }, new Date("2026-12-04T21:00:00-05:00"));
    await seed(page, [
      { item: "Shipped this evening", at: "2026-12-01", stage: "shipped", status: "shipped", statusAt: "2026-12-05", dates: { shipped: "2026-12-05T01:30:00.000Z" } },
      // A FAFO before 1.9.163 moved it off Delivered without clearing its mark, an email moved it on days later (statusAt), and
      // that FAFO's editor moved it back to Delivered, writing no day: the status 2 or more days after the mark wins.
      { item: "Old mark, later alert", at: "2026-11-20", statusAt: "2026-12-03", markedDelivered: "2026-11-28" },
      // A mark that isn't a real day reads as none, never a throw.
      { item: "Not a real day", at: "2026-11-18", statusAt: "2026-11-26", markedDelivered: "2026-13-01" },
    ]);
    const id = await page.evaluate(() => window.__t.S.orders.find((y) => y.item === "Shipped this evening").id);
    await page.click('[data-act="order-period"][data-id="all"]');
    await page.click(`#main [data-act="edit-order"][data-id="${id}"]`);
    const P = "#layers .layer:not([inert]) .panel";
    await page.waitForSelector(`${P} #o-save`);
    await page.selectOption(`${P} [name="stage"]`, "delivered");
    await page.click(`${P} #o-save`);
    await page.waitForFunction(() => !document.querySelector("#layers .layer:not([inert])"));
    await stage(page, "delivered");
    assert.deepEqual(await delivered(page), ["Shipped this evening · Fri, Dec 4", "Old mark, later alert · Thu, Dec 3", "Not a real day · Thu, Nov 26"]);
    assert.equal(await page.evaluate((id) => window.__t.shareDatesOf(window.__t.S.orders.find((y) => y.id === id)).delivered, id), "2026-12-04");
    await ctx.close();
  });

  assert.deepEqual(errors, [], "no page errors");
} finally {
  await browser.close();
}
console.log(`\n${passed} passed`);
