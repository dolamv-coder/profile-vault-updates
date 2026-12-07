// Tests that the newest page (index-X.Y.Z.html) sorts the Dashboard by address, from 1.9.165 (the owner, 2026-12-07: "Add
// feature in Dashboard to be able to sort orders by addresses", then, from a mockup: "just newest first and address A-Z",
// "Apartments should count as one", "Allow search bar feature to be able to sort out addresses"):
// - a Sort row, Newest first (as before, the default) or Address A–Z, this device's own (S.settings.orderSort, a LOCAL_SETTING);
// - with Address A–Z, an address's orders together under its header: the building (Send to buyer's shareAddrKey, so Jig's
//   spellings and the apartments of one building are one), A to Z by the street's name, then the house number, then the city,
//   state and ZIP, the orders with no address last; each header says how many orders, their total (canceled ones not counted),
//   who they ship to and the ways it's written, with Select N, which ticks its orders;
// - the search box finds orders by their address, as written or as its header says it, whatever the case, accents or
//   punctuation.
// The real page runs in Chromium (Playwright), as the web version at app.fafoaco.com, on a vault made with Use this browser only,
// with made-up orders.
//   node .github/scripts/address-sort.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have orderSortOf; a page named on the command line that doesn't is skipped.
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
if (!/const orderSortOf = /.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no orderSortOf: update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no address sort, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "the page ends as the tests expect");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, get UI(){ return UI; }, persist, render, syncPayloadState, orderAddrOf, orderAddrLabel, get ORDER_ADDR_MEMO(){ return ORDER_ADDR_MEMO; }};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const PW = "correct horse battery";

console.log(`Sort by address in ${file.split(/[\\/]/).pop()}`);
const browser = await chromium.launch();
const errors = [];
async function vault(viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, locale: "en-US", timezoneId: "America/New_York", ...extra });
  await ctx.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 404, body: "" });   // no license key here: nothing is asked of the license server
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });   // walkthrough.test.mjs tests the guide
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("https://app.fafoaco.com/");
  await page.waitForSelector("#lock-local");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"], #mnav [data-id="orders"]', { state: "attached", timeout: 30000 });
  return { ctx, page };
}
// Made-up orders: one building written two ways (Dr, and Drive with its unit on a line of its own), two apartments of one
// building (one on line 1, one on line 2), the same street in another ZIP, an address with "&", a name with markup, a canceled
// order, and one with no address.
const ROWS = [
  { id: "o1", item: "Oak ETB", store: "target", at: "2026-12-06", stage: "shipped", shipTo: "Sam Sample", shipAddr: "1234 Oak Ridge Dr\nAustin, TX 78745", total: "$59.98" },
  { id: "o2", item: "Oak Bundle", store: "pokemoncenter", at: "2026-12-06", stage: "placed", shipTo: "Samm Sample", shipAddr: "1234 Oak Ridge Drive\nSte 4\nAustin, TX 78745", total: "$32.39" },
  { id: "o3", item: "Oak Ditto", store: "target", at: "2026-12-02", stage: "delivered", dates: { delivered: "2026-12-04", deliveredSrc: "store" }, shipTo: "Sam Sample", shipAddr: "1234 Oak Ridge Dr\nAustin, TX 78745", total: "$64.18" },
  { id: "o4", item: "Lake Display", store: "target", at: "2026-12-05", stage: "placed", shipTo: "Alex Example", shipAddr: "88 Lakeview Ave\nTampa, FL 33602", total: "$171.42" },
  { id: "o5", item: "Lake Deck", store: "target", at: "2026-12-04", stage: "canceled", dates: { canceled: "2026-12-04T15:00:00.000Z" }, shipTo: "Alex Example", shipAddr: "88 Lakeview Ave\nTampa, FL 33602", total: "$21.39" },
  { id: "o6", item: "Pine Tin", store: "pokemoncenter", at: "2026-12-03", stage: "shipped", shipTo: "Jordan Sample", shipAddr: "501 Pine St Apt 3\nSeattle, WA 98101", total: "$107.99" },
  { id: "o7", item: "Pine Mew", store: "target", at: "2026-12-05", stage: "arriving", shipTo: "Casey Sample", shipAddr: "501 Pine St\nApt 5\nSeattle, WA 98101", total: "$37.44" },
  { id: "o8", item: "Hand typed", store: "target", at: "2026-12-07", stage: "placed", shipTo: "Riley Test", shipAddr: "", total: "$128.39" },
  { id: "o9", item: "Oak other ZIP", store: "target", at: "2026-12-01", stage: "placed", shipTo: "Taylor Sample", shipAddr: "1234 Oak Ridge Dr\nAustin, TX 78701", total: "$10.00" },
  { id: "o10", item: "Ash order", store: "target", at: "2026-11-30", stage: "placed", shipTo: "Lee & <b>Co</b>", shipAddr: "9 Ash & Elm Ct\nBoise, ID 83702", total: "$12.00" },
];
const seed = (page, rows = ROWS) => page.evaluate((rows) => {
  const S = window.__t.S, now = Date.now();
  rows.forEach((r, i) => S.orders.push(Object.assign({ orderNo: "9120000000" + (21000 + i), storeName: r.store === "target" ? "Target" : "Pokémon Center", qty: "1",
    status: r.stage, statusAt: r.at, createdAt: now - i * 1000, updatedAt: now, inbox: "orders.sample@example.com" }, r)));
  window.__t.persist(); window.__t.render();
}, rows);
// What the page shows: each address's header (its words, Select N and whether it's ticked) and the orders under it; without
// headers, one group with no header.
const shown = (page) => page.$$eval("#main .orows > *", (els) => {
  const out = []; let g = null;
  for (const e of els) {
    if (e.classList.contains("o-ahead")) { g = { label: e.querySelector(".o-ahead-addr").textContent, sub: e.querySelector(".o-ahead-sub").textContent, sel: e.querySelector(".o-ahead-sel").textContent.trim(), on: e.querySelector('[data-act="order-sel-addr"]').checked, rows: [] }; out.push(g); }
    else { if (!g) { g = { label: null, rows: [] }; out.push(g); } g.rows.push(e.querySelector(".orow-title").textContent); }
  }
  return out;
});
const titles = async (page) => (await shown(page)).flatMap((g) => g.rows);
const sortBy = async (page, v) => {
  await page.click(`[data-act="order-sort"][data-id="${v}"]`);
  await page.waitForFunction((v) => document.querySelector(`[data-act="order-sort"][data-id="${v}"]`).getAttribute("aria-pressed") === "true", v);
};
const stage = async (page, id) => { await page.click(`[data-act="order-stage"][data-id="${id}"]`); await page.waitForFunction((id) => document.querySelector(`[data-act="order-stage"][data-id="${id}"]`).getAttribute("aria-pressed") === "true", id); };
const search = async (page, text) => { await page.fill("#q", text); await page.waitForFunction((t) => window.__t.UI.q === t, text); };
const NEWEST = ["Hand typed", "Oak ETB", "Oak Bundle", "Lake Display", "Pine Mew", "Lake Deck", "Pine Tin", "Oak Ditto", "Oak other ZIP", "Ash order"];
const BY_ADDR = [
  { label: "9 Ash & Elm Ct, Boise, ID 83702", sub: "1 order · $12.00 · To Lee & <b>Co</b>", sel: "Select 1", on: false, rows: ["Ash order"] },
  { label: "88 Lakeview Ave, Tampa, FL 33602", sub: "2 orders · $171.42 (1 canceled not counted) · To Alex Example", sel: "Select 2", on: false, rows: ["Lake Display", "Lake Deck"] },
  { label: "1234 Oak Ridge Dr, Austin, TX 78701", sub: "1 order · $10.00 · To Taylor Sample", sel: "Select 1", on: false, rows: ["Oak other ZIP"] },
  { label: "1234 Oak Ridge Dr, Austin, TX 78745", sub: "3 orders · $156.55 · To Sam Sample, Samm Sample · written 2 ways", sel: "Select 3", on: false, rows: ["Oak ETB", "Oak Bundle", "Oak Ditto"] },
  { label: "501 Pine St, Seattle, WA 98101", sub: "2 orders · $145.43 · To Casey Sample, Jordan Sample · written 2 ways", sel: "Select 2", on: false, rows: ["Pine Mew", "Pine Tin"] },
  { label: "No address", sub: "1 order · $128.39 · To Riley Test", sel: "Select 1", on: false, rows: ["Hand typed"] },
];

try {
  const { ctx, page } = await vault({ width: 1280, height: 900 });
  await seed(page);
  await page.click('[data-act="order-period"][data-id="all"]');
  await page.waitForFunction(() => document.querySelectorAll("#main .orow").length === 10);

  await test("Newest first to start: the Sort row's two choices, no headers, the orders as before", async () => {
    assert.deepEqual(await page.$$eval('[data-act="order-sort"]', (l) => l.map((b) => [b.dataset.id, b.textContent, b.getAttribute("aria-pressed")])),
      [["newest", "Newest first", "true"], ["addr", "Address A–Z", "false"]]);
    assert.equal(await page.$eval("#main .o-sort", (e) => e.closest(".o-toolbar") !== null), true, "in the toolbar");
    assert.equal(await page.$$eval("#main .o-ahead", (l) => l.length), 0);
    assert.deepEqual(await titles(page), NEWEST);
    assert.equal(await page.evaluate(() => window.__t.S.settings.orderSort), undefined, "nothing saved until a choice is made");
    assert.equal(await page.$eval("#q", (e) => e.placeholder), "Search orders or addresses");
  });

  await test("Address A–Z: each building's orders under its header, A to Z by street, no address last; its words", async () => {
    await sortBy(page, "addr");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.dataset.id), "addr", "the cursor stays on the choice");
    assert.deepEqual(await shown(page), BY_ADDR);
    assert.equal(await page.evaluate(() => window.__t.S.settings.orderSort), "addr");
    // The header names the building, a heading for screen readers; Select N says which orders.
    assert.deepEqual(await page.$$eval("#main .o-ahead", (l) => l.map((h) => [h.querySelector(".o-ahead-addr").getAttribute("role"), h.querySelector(".o-ahead-addr").getAttribute("aria-level"), h.querySelector("input").getAttribute("aria-label")])), [
      ["heading", "2", "Select 1 order to 9 Ash & Elm Ct, Boise, ID 83702"],
      ["heading", "2", "Select 2 orders to 88 Lakeview Ave, Tampa, FL 33602"],
      ["heading", "2", "Select 1 order to 1234 Oak Ridge Dr, Austin, TX 78701"],
      ["heading", "2", "Select 3 orders to 1234 Oak Ridge Dr, Austin, TX 78745"],
      ["heading", "2", "Select 2 orders to 501 Pine St, Seattle, WA 98101"],
      ["heading", "2", "Select 1 order with no address"],
    ]);
    // Its name starts with what it shows (WCAG's label in name): "Select 3" finds it.
    assert.equal(await page.getByRole("checkbox", { name: "Select 3", exact: false }).count(), 1);
    assert.match(await page.getByRole("checkbox", { name: "Select 3" }).getAttribute("aria-label"), /^Select 3 orders to 1234 Oak Ridge Dr, Austin, TX 78745$/);
    // Markup in a name or an address is text.
    assert.deepEqual(await page.$$eval("#main .o-ahead-main *", (l) => l.map((e) => e.tagName + (e.tagName === "B" ? ":" + e.textContent : ""))),
      ["DIV", "DIV", "B:1 order", "DIV", "DIV", "B:2 orders", "DIV", "DIV", "B:1 order", "DIV", "DIV", "B:3 orders", "DIV", "DIV", "B:2 orders", "DIV", "DIV", "B:1 order"]);
  });

  await test("the page's order is the shown one: Shift+click across headers, Select all, and each header's Select N", async () => {
    const ids = await page.evaluate(() => [...document.querySelectorAll("#main .orow")].map((e) => e.dataset.oid));
    assert.deepEqual(ids, ["o10", "o4", "o5", "o9", "o1", "o2", "o3", "o7", "o6", "o8"]);
    // Shift+click from the second to the fifth ticks those four, across two headers.
    await page.locator("#main .orow").nth(1).locator(".o-pick").click();
    await page.locator("#main .orow").nth(4).locator(".o-pick").click({ modifiers: ["Shift"] });
    assert.deepEqual(await page.$$eval("#main .orow .o-pick", (l) => l.map((c) => c.checked)), [false, true, true, true, true, false, false, false, false, false]);
    // A header's box shows whether all of its orders are ticked: Lakeview's both, Oak 78701's one.
    assert.deepEqual((await shown(page)).map((g) => g.on), [false, true, true, false, false, false]);
    // Select 3 on Oak 78745 ticks its three, and only those; the bar counts them.
    await page.locator("#main .o-ahead").nth(3).locator(".o-ahead-sel").click();
    assert.deepEqual(await page.$$eval("#main .orow .o-pick", (l) => l.map((c) => c.checked)), [false, true, true, true, true, true, true, false, false, false]);
    assert.deepEqual((await shown(page)).map((g) => g.on), [false, true, true, true, false, false]);
    assert.equal(await page.evaluate(() => window.__t.UI.orderSel.size), 6);
    assert.match(await page.$eval("#bulkbar", (b) => b.textContent), /6 selected/);
    // Unticking one of its orders unticks the header; ticking it again ticks it.
    await page.locator("#main .orow").nth(5).locator(".o-pick").click();
    assert.deepEqual((await shown(page)).map((g) => g.on), [false, true, true, false, false, false]);
    await page.locator("#main .orow").nth(5).locator(".o-pick").click();
    assert.equal((await shown(page))[3].on, true);
    // Unticking the header unticks its orders only.
    await page.locator("#main .o-ahead").nth(3).locator('[data-act="order-sel-addr"]').click();
    assert.deepEqual(await page.$$eval("#main .orow .o-pick", (l) => l.map((c) => c.checked)), [false, true, true, true, false, false, false, false, false, false]);
    // Select all ticks every order and every header; unticked, none.
    await page.click('[data-act="order-sel-all"]');
    assert.deepEqual((await shown(page)).map((g) => g.on), [true, true, true, true, true, true]);
    await page.click('[data-act="order-sel-all"]');
    assert.deepEqual((await shown(page)).map((g) => g.on), [false, false, false, false, false, false]);
    assert.equal(await page.evaluate(() => window.__t.UI.orderSel.size), 0);
  });

  await test("dragging a box across rows and headers ticks the rows it covers", async () => {
    await page.evaluate(() => { window.__t.UI.orderSel.clear(); window.__t.render(); });
    // Away from the window's edges, where a drag scrolls the page.
    await page.evaluate(() => window.scrollBy(0, document.querySelectorAll("#main .orow")[2].getBoundingClientRect().top - 160));
    const a = await page.locator("#main .orow").nth(2).boundingBox(), b = await page.locator("#main .orow").nth(4).boundingBox();
    assert.ok(a.y > 100 && b.y + 20 < 900 - 60, JSON.stringify([a.y, b.y]));
    await page.mouse.move(a.x + a.width - 30, a.y + 8); await page.mouse.down();
    await page.mouse.move(b.x + b.width - 40, b.y + 20, { steps: 8 }); await page.mouse.up();
    assert.deepEqual(await page.$$eval("#main .orow .o-pick", (l) => l.map((c) => c.checked)), [false, false, true, true, true, false, false, false, false, false]);
    assert.deepEqual((await shown(page)).map((g) => g.on), [false, false, true, false, false, false]);
    await page.evaluate(() => { window.__t.UI.orderSel.clear(); window.__t.render(); });
  });

  await test("the filters first: a status keeps each header's words; a store narrows them", async () => {
    await stage(page, "placed");
    assert.deepEqual(await shown(page), [
      { label: "9 Ash & Elm Ct, Boise, ID 83702", sub: "1 order · $12.00 · To Lee & <b>Co</b>", sel: "Select 1", on: false, rows: ["Ash order"] },
      { label: "88 Lakeview Ave, Tampa, FL 33602", sub: "1 order · $171.42 · To Alex Example", sel: "Select 1", on: false, rows: ["Lake Display"] },
      { label: "1234 Oak Ridge Dr, Austin, TX 78701", sub: "1 order · $10.00 · To Taylor Sample", sel: "Select 1", on: false, rows: ["Oak other ZIP"] },
      // Only the Drive spelling is placed: the header still says the building as most of its orders write it.
      { label: "1234 Oak Ridge Dr, Austin, TX 78745", sub: "1 order · $32.39 · To Samm Sample", sel: "Select 1", on: false, rows: ["Oak Bundle"] },
      { label: "No address", sub: "1 order · $128.39 · To Riley Test", sel: "Select 1", on: false, rows: ["Hand typed"] },
    ]);
    await stage(page, "canceled");
    assert.deepEqual(await shown(page), [{ label: "88 Lakeview Ave, Tampa, FL 33602", sub: "1 order · 1 canceled · To Alex Example", sel: "Select 1", on: false, rows: ["Lake Deck"] }]);
    await stage(page, "delivered");
    assert.deepEqual((await shown(page)).map((g) => [g.label, g.rows]), [["1234 Oak Ridge Dr, Austin, TX 78745", ["Oak Ditto"]]]);
    await stage(page, "all");
    await page.click('#main [data-act="store"][data-id="pokemoncenter"]');
    await page.waitForFunction(() => document.querySelectorAll("#main .orow").length === 2);
    // The period, inbox and store are where a header's words come from: here only the Drive spelling is there.
    assert.deepEqual((await shown(page)).map((g) => [g.label, g.sub, g.rows]), [
      ["1234 Oak Ridge Drive, Austin, TX 78745", "1 order · $32.39 · To Samm Sample", ["Oak Bundle"]],
      ["501 Pine St, Seattle, WA 98101", "1 order · $107.99 · To Jordan Sample", ["Pine Tin"]],
    ]);
    await page.click('#main [data-act="store"][data-id="all"]');
    await page.waitForFunction(() => document.querySelectorAll("#main .orow").length === 10);
  });

  await test("the search box finds orders by address: as written, as its header says it, any case, accents or punctuation", async () => {
    const find = async (text) => { await search(page, text); return titles(page); };
    assert.deepEqual(await find("lakeview"), ["Lake Display", "Lake Deck"]);
    assert.deepEqual(await find("78745"), ["Oak ETB", "Oak Bundle", "Oak Ditto"], "not the same street in 78701");
    // What the header says finds every order under it, the Drive spelling with its suite too.
    assert.deepEqual(await find("1234 oak ridge dr, austin tx 78745"), ["Oak ETB", "Oak Bundle", "Oak Ditto"]);
    assert.deepEqual(await find("1234 Oak Ridge Dr Austin, TX 78745"), ["Oak ETB", "Oak Bundle", "Oak Ditto"]);
    // As written finds that spelling, and an apartment its own orders.
    assert.deepEqual(await find("1234 Oak Ridge Drive"), ["Oak Bundle"]);
    assert.deepEqual(await find("apt 5"), ["Pine Mew"]);
    assert.deepEqual(await find("Seattle"), ["Pine Mew", "Pine Tin"]);
    assert.deepEqual(await find("ÁUSTIN"), ["Oak other ZIP", "Oak ETB", "Oak Bundle", "Oak Ditto"]);
    assert.deepEqual(await find("ash & elm"), ["Ash order"]);
    assert.deepEqual(await find("aus"), ["Oak other ZIP", "Oak ETB", "Oak Bundle", "Oak Ditto"], "from the start of a word, by address");
    // Not inside a word: the rows don't show the address, so "tin" finding Austin would look random; nor inside a ZIP.
    assert.deepEqual(await find("tin"), ["Pine Tin"]);
    assert.deepEqual(await find("8745"), []);
    // Everything else as before: an item, an order number, a name.
    assert.deepEqual(await find("ditto"), ["Oak Ditto"]);
    assert.deepEqual(await find("912000000021008"), ["Oak other ZIP"]);
    assert.deepEqual(await find("riley"), ["Hand typed"]);
    // Punctuation alone finds no address: it isn't a search for every order.
    assert.deepEqual(await find(","), []);
    assert.match(await page.$eval("#main", (m) => m.textContent), /Nothing matches/);
    assert.equal(await page.$$eval("#main .o-sort", (l) => l.length), 0, "nothing shown, nothing to sort");
    assert.deepEqual(await find("tin"), ["Pine Tin"]);
    // With Newest first too.
    await search(page, "");
    await sortBy(page, "newest");
    assert.deepEqual(await find("austin"), ["Oak ETB", "Oak Bundle", "Oak Ditto", "Oak other ZIP"]);
    assert.equal(await page.$$eval("#main .o-ahead", (l) => l.length), 0);
    await search(page, "");
    await sortBy(page, "addr");
  });

  await test("an order's address changed: its group and its header follow", async () => {
    await page.evaluate(() => { const o = window.__t.S.orders.find((x) => x.id === "o9"); o.shipAddr = "501 Pine Street\nUnit 9\nSeattle, WA 98101"; window.__t.persist(); window.__t.render(); });
    const g = (await shown(page)).find((x) => x.label === "501 Pine St, Seattle, WA 98101");
    assert.deepEqual(g.rows, ["Pine Mew", "Pine Tin", "Oak other ZIP"]);
    assert.equal(g.sub, "3 orders · $155.43 · To Casey Sample, Jordan Sample, Taylor Sample · written 3 ways");
    assert.equal((await shown(page)).some((x) => /78701/.test(x.label || "")), false);
    await page.evaluate(() => { const o = window.__t.S.orders.find((x) => x.id === "o9"); o.shipAddr = "1234 Oak Ridge Dr\nAustin, TX 78701"; window.__t.persist(); window.__t.render(); });
    assert.deepEqual(await shown(page), BY_ADDR);
  });

  await test("a header names three people at most", async () => {
    await page.evaluate(() => { const S = window.__t.S, now = Date.now();
      ["Ana Sample", "Ben Sample", "Cy Sample"].forEach((n, i) => S.orders.push({ id: "x" + i, item: "Extra " + i, orderNo: "91200000003100" + i, store: "target", storeName: "Target", qty: "1", total: "$1.00", stage: "placed", status: "placed", at: "2026-11-29", statusAt: "2026-11-29", createdAt: now - 90000 - i, updatedAt: now, shipTo: n, shipAddr: "501 Pine St Apt " + (20 + i) + "\nSeattle, WA 98101" }));
      window.__t.persist(); window.__t.render(); });
    const g = (await shown(page)).find((x) => x.label === "501 Pine St, Seattle, WA 98101");
    assert.equal(g.sub, "5 orders · $148.43 · To Casey Sample, Jordan Sample, Ana Sample and 2 others · written 5 ways");
    await page.evaluate(() => { const S = window.__t.S; S.orders = S.orders.filter((o) => !/^x/.test(o.id)); window.__t.persist(); window.__t.render(); });
    assert.deepEqual(await shown(page), BY_ADDR);
  });

  await test("this device's own: kept across a lock and a reload, never in what sync sends; locking forgets the addresses", async () => {
    assert.ok(/const LOCAL_SETTINGS = \[[^\]]*"orderSort"/.test(HTML), "a local setting");
    assert.equal(await page.evaluate(() => "orderSort" in window.__t.syncPayloadState(window.__t.S).settings), false, "not sent");
    assert.ok(await page.evaluate(() => window.__t.ORDER_ADDR_MEMO.size) > 0);
    await page.click('[data-act="lock"]');
    await page.waitForSelector("#pw1");
    assert.equal(await page.evaluate(() => window.__t.ORDER_ADDR_MEMO.size), 0, "no address kept while locked");
    await page.fill("#pw1", PW);
    await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
    await page.click('[data-act="order-period"][data-id="all"]').catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll("#main .o-ahead").length === 6);
    assert.deepEqual(await shown(page), BY_ADDR);
    await page.reload();
    await page.waitForSelector("#pw1");
    await page.fill("#pw1", PW);
    await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
    await page.waitForFunction(() => document.querySelectorAll("#main .o-ahead").length === 6);
    assert.equal(await page.$eval('[data-act="order-sort"][data-id="addr"]', (b) => b.getAttribute("aria-pressed")), "true");
    // Newest first is kept too.
    await sortBy(page, "newest");
    assert.equal(await page.evaluate(() => window.__t.S.settings.orderSort), "newest");
    assert.deepEqual(await titles(page), NEWEST);
    await sortBy(page, "addr");
  });

  await test("the words' contrast is 4.5:1 or more in all five themes", async () => {
    const CONTRAST = () => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 1;
      const x = cv.getContext("2d", { willReadFrequently: true });
      const rgba = (c) => { x.clearRect(0, 0, 1, 1); x.fillStyle = "#000"; x.fillStyle = c; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
      const bgOf = (el) => {
        const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e);
        let c = rgba(getComputedStyle(document.documentElement).getPropertyValue("--desk").trim()).slice(0, 3);
        for (const e of chain) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > 0) c = c.map((v, k) => b[k] * b[3] + v * (1 - b[3])); }
        return c;
      };
      return [...document.querySelectorAll("#main .o-ahead-addr, #main .o-ahead-sub, #main .o-ahead-sub b, #main .o-ahead-sel, #main .o-sort-l")].map((el) => ({ what: el.className + " " + el.textContent.trim().slice(0, 24), r: Math.round(ratio(rgba(getComputedStyle(el).color), bgOf(el)) * 100) / 100 }));
    };
    const lowest = {};
    for (const [name, attr] of [["default", null], ["light", "light"], ["space", "space"], ["space-light", "space-light"], ["space-blue", "space-blue"]]) {
      await page.evaluate((attr) => { const d = document.documentElement; if (attr) d.setAttribute("data-theme", attr); else d.removeAttribute("data-theme"); if (attr && /^space/.test(attr)) d.setAttribute("data-stars", ""); else d.removeAttribute("data-stars"); }, attr);
      const all = await page.evaluate(`(${CONTRAST})()`);
      assert.ok(all.length >= 25, name);
      assert.deepEqual(all.filter((x) => x.r < 4.5), [], name);
      lowest[name] = Math.min(...all.map((x) => x.r));
    }
    console.log("    (lowest: " + Object.entries(lowest).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ") + ")");
    await page.evaluate(() => { const d = document.documentElement; d.removeAttribute("data-theme"); d.removeAttribute("data-stars"); });
  });
  await ctx.close();

  // The shapes addresses come in (the review of 1.9.165): the header is the building the key reads, never a unit, a company line
  // or a unit taken for the city; one the key can't read goes by its header; a half number is the house number's.
  await test("every shape of address: the building as its header, apartments and spellings one, in A–Z order", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 900 });
    const A = (id, item, shipAddr, shipTo = "Pat Sample") => ({ id, item, store: "target", at: "2026-12-0" + (1 + (id.length % 7)), stage: "placed", shipTo, shipAddr, total: "$5.00" });
    await seed(page, [
      A("g1", "Grid apt 4", "350 S 400 E Apt 4\nSalt Lake City, UT 84111"), A("g2", "Grid apt 9", "350 S 400 E\nApt 9\nSalt Lake City, UT 84111"),
      A("j1", "Jig bare 219", "1234 Oak Ridge Dr 219\nAustin, TX 78745"), A("j2", "Jig bare 220", "1234 Oak Ridge Dr 220\nAustin, TX 78745"), A("j3", "Suite 412", "1234 Oak Ridge Dr\nSte 412\nAustin, TX 78745"),
      A("c1", "No comma apt 3", "501 Pine St\nApt 3\nSEATTLE WA 98101"), A("c2", "No comma apt 5", "501 Pine St Apt 5, Seattle WA 98101"),
      A("k1", "Company line", "Acme Corp\n77 Birch Ln\nBoise, ID 83702"), A("k2", "Birch plain", "77 Birch Lane\nBoise, ID 83702"),
      A("p1", "PR Gladiolas", "150 Calle A\nUrb Las Gladiolas\nSan Juan, PR 00926"), A("p2", "PR Santa Rita", "150 Calle A\nUrb Santa Rita\nSan Juan, PR 00926"),
      A("u1", "Country line apt", "88 Lakeview Ave Apt 4\nTampa, FL 33602\nUnited States"), A("u2", "Lakeview plain", "88 Lakeview Ave\nTampa, FL 33602"),
      A("h1", "Half", "123 1/2 Main St\nAustin, TX 78745"), A("h2", "Whole", "123 Main St\nAustin, TX 78745"), A("h3", "Next", "125 Main St\nAustin, TX 78745"),
      A("b1", "Broadway apt 3", "100 Broadway Apt 3\nNew York, NY 10006"), A("b2", "Broadway apt 5", "100 Broadway Apt 5\nNew York, NY 10006"),
      // The second review: what the key can't read keeps what tells two buildings apart (a street after a floor line, an
      // urbanization with the state written out), its apartments still one; a city on the state's line; condominium lines.
      A("f1", "Floor 100 Broadway", "2 Floor\n100 Broadway\nNew York, NY 10006"), A("f2", "Floor 250 Broadway", "2 Floor\n250 Broadway\nNew York, NY 10006"),
      A("p3", "PR spelled Gladiolas", "150 Calle A, Urb Las Gladiolas, San Juan, Puerto Rico 00926"), A("p4", "PR spelled Santa Rita", "150 Calle A, Urb Santa Rita, San Juan, Puerto Rico 00926"),
      A("a2", "Unreadable apt 2", "150 Calle A\nApt 2\nSan Juan, Puerto Rico 00926"), A("a3", "Unreadable apt 3", "150 Calle A\nApt 3\nSan Juan, Puerto Rico 00926"),
      A("m1", "Boston apt 4", "One Main St\nApt 4\nBOSTON MA 02110"), A("m2", "Boston apt 5", "One Main St\nApt 5\nBOSTON MA 02110-1234"),
      A("d1", "Condo 1105", "Cond Ashford Apt 1105\n1555 Ave Ashford\nSan Juan, PR 00911"), A("d2", "Condo 902", "1555 Ave Ashford\nCond Ashford Apt 902\nSan Juan, PR 00911"),
      A("d3", "Condo street apt", "1555 Ave Ashford Apt 3\nCond Ashford\nSan Juan, PR 00911"), A("n1", "Urb no city", "150 Calle B\nUrb Villa Sol, PR 00926"),
      A("ba1", "Birch apt 1", "77 Birch Ln Apt 1\nBoise, ID 83702"), A("ba12", "Birch apt 12", "77 Birch Ln Apt 12\nBoise, ID 83702"),
    ]);
    await page.click('[data-act="order-period"][data-id="all"]');
    await sortBy(page, "addr");
    const got = (await shown(page)).map((g) => [g.label, g.sel, g.rows.slice().sort()]);
    assert.deepEqual(got, [
      // A condominium line with its apartment, first or second, or the apartment on the street line: one condominium.
      ["1555 Ave Ashford, Cond Ashford, San Juan, PR 00911", "Select 3", ["Condo 1105", "Condo 902", "Condo street apt"]],
      ["77 Birch Ln, Boise, ID 83702", "Select 4", ["Birch apt 1", "Birch apt 12", "Birch plain", "Company line"]],
      // A street with no type keeps a unit on line 1, as Send to buyer's key does (it can't tell 12000 N RM 620 from a room).
      ["100 Broadway Apt 3, New York, NY 10006", "Select 1", ["Broadway apt 3"]],
      ["100 Broadway Apt 5, New York, NY 10006", "Select 1", ["Broadway apt 5"]],
      // The state written out: the key can't read it, so its apartments go by the header, and its urbanizations stay apart.
      ["150 Calle A, San Juan, PUERTO RICO 00926", "Select 2", ["Unreadable apt 2", "Unreadable apt 3"]],
      ["150 Calle A, Urb Las Gladiolas, San Juan, PR 00926", "Select 1", ["PR Gladiolas"]],
      ["150 Calle A, Urb Las Gladiolas, San Juan, PUERTO RICO 00926", "Select 1", ["PR spelled Gladiolas"]],
      ["150 Calle A, Urb Santa Rita, San Juan, PR 00926", "Select 1", ["PR Santa Rita"]],
      ["150 Calle A, Urb Santa Rita, San Juan, PUERTO RICO 00926", "Select 1", ["PR spelled Santa Rita"]],
      ["150 Calle B, Urb Villa Sol, PR 00926", "Select 1", ["Urb no city"]],
      // Two streets after the same floor line: two buildings.
      ["2 Floor, 100 Broadway, New York, NY 10006", "Select 1", ["Floor 100 Broadway"]],
      ["2 Floor, 250 Broadway, New York, NY 10006", "Select 1", ["Floor 250 Broadway"]],
      ["88 Lakeview Ave, Tampa, FL 33602", "Select 2", ["Country line apt", "Lakeview plain"]],
      ["123 Main St, Austin, TX 78745", "Select 1", ["Whole"]],
      ["123 1/2 Main St, Austin, TX 78745", "Select 1", ["Half"]],
      ["125 Main St, Austin, TX 78745", "Select 1", ["Next"]],
      ["1234 Oak Ridge Dr, Austin, TX 78745", "Select 3", ["Jig bare 219", "Jig bare 220", "Suite 412"]],
      // A house number written as a word: the key can't read it; the city on the state's line is the city, the apartments one.
      ["One Main St, Boston, MA 02110", "Select 2", ["Boston apt 4", "Boston apt 5"]],
      ["501 Pine St, Seattle, WA 98101", "Select 2", ["No comma apt 3", "No comma apt 5"]],
      ["350 S 400 E, Salt Lake City, UT 84111", "Select 2", ["Grid apt 4", "Grid apt 9"]],
    ]);
    // Searching one apartment doesn't bring in the rest of its building, as its header doesn't name it; a number typed last also
    // finds the longer ones it starts (apt 1: Apt 12, Apt 1105) until more is typed after it.
    const find = async (text) => { await search(page, text); return (await titles(page)).slice().sort(); };
    assert.deepEqual(await find("apt 4"), ["Boston apt 4", "Country line apt", "Grid apt 4"]);
    assert.deepEqual(await find("apt 3"), ["Broadway apt 3", "Condo street apt", "No comma apt 3", "Unreadable apt 3"]);
    assert.deepEqual(await find("apt 1"), ["Birch apt 1", "Birch apt 12", "Condo 1105"]);
    assert.deepEqual(await find("apt 1 boise"), ["Birch apt 1"]);
    assert.deepEqual(await find("219"), ["Jig bare 219"]);
    assert.deepEqual(await find("acme"), ["Company line"]);
    assert.deepEqual(await find("77 birch ln boise"), ["Birch apt 1", "Birch apt 12", "Birch plain", "Company line"], "the header's words find the building");
    assert.deepEqual(await find("urb santa rita"), ["PR Santa Rita", "PR spelled Santa Rita"]);
    assert.deepEqual(await find("cond ashford"), ["Condo 1105", "Condo 902", "Condo street apt"]);
    await search(page, "");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test("a phone: the Sort row and every header fit the screen, nothing scrolls sideways", async () => {
    for (const width of [375, 320]) {
      const { ctx, page } = await vault({ width, height: 740 }, { isMobile: true, hasTouch: true });
      await seed(page);
      await page.click('[data-act="order-period"][data-id="all"]');
      await sortBy(page, "addr");
      assert.deepEqual(await shown(page), BY_ADDR);
      const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth,
        out: [...document.querySelectorAll("#main .o-sort, #main .o-sort .chip, #main .o-ahead, #main .o-ahead-addr, #main .o-ahead-sel, #main .o-toolbar > *")].filter((e) => { const b = e.getBoundingClientRect(); return b.left < -0.5 || b.right > window.innerWidth + 0.5; }).map((e) => e.className) }));
      assert.ok(r.sw <= r.vw, `${width}: ${r.sw} wide`);
      assert.deepEqual(r.out, [], String(width));
      // A header's Select N is pressed with a finger, and its orders follow.
      await page.locator("#main .o-ahead").nth(1).locator(".o-ahead-sel").tap();
      assert.equal(await page.evaluate(() => window.__t.UI.orderSel.size), 2);
      await ctx.close();
    }
  });

  assert.deepEqual(errors, [], "no errors on the page");
} finally {
  await browser.close();
}
console.log(`${passed} passed`);
