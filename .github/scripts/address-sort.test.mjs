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
if (!process.argv[2] && cmp(newest, "1.9.166") >= 0 && !/const orderStreetish = /.test(HTML)) { console.error(`${file} has no orderStreetish (1.9.166's address rules): update this test if that's on purpose`); process.exit(1); }
if (!/const orderSortOf = /.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no orderSortOf: update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no address sort, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "the page ends as the tests expect");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, get UI(){ return UI; }, persist, render, syncPayloadState, orderAddrOf, orderAddrLabel, shareAddrKey, get ORDER_ADDR_MEMO(){ return ORDER_ADDR_MEMO; }};" + END);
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

  // The shapes addresses come in (the reviews of 1.9.165): the header is the building the key reads, never a unit, a company line
  // or a unit taken for the city; a state written out is its code, a line that's only a unit isn't part of the building, and a half
  // number is the house number's.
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
      // The second review: a street after a floor line, an urbanization with the state written out, its apartments one; a city on
      // the state's line; condominium lines.
      A("f1", "Floor 100 Broadway", "2 Floor\n100 Broadway\nNew York, NY 10006"), A("f2", "Floor 250 Broadway", "2 Floor\n250 Broadway\nNew York, NY 10006"),
      A("p3", "PR spelled Gladiolas", "150 Calle A, Urb Las Gladiolas, San Juan, Puerto Rico 00926"), A("p4", "PR spelled Santa Rita", "150 Calle A, Urb Santa Rita, San Juan, Puerto Rico 00926"),
      A("a2", "Spelled-out apt 2", "150 Calle A\nApt 2\nSan Juan, Puerto Rico 00926"), A("a3", "Spelled-out apt 3", "150 Calle A\nApt 3\nSan Juan, Puerto Rico 00926"),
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
      // Two streets after the same floor line: two buildings, and the floor isn't part of either.
      ["100 Broadway, New York, NY 10006", "Select 1", ["Floor 100 Broadway"]],
      ["250 Broadway, New York, NY 10006", "Select 1", ["Floor 250 Broadway"]],
      // A street with no type keeps a unit on line 1, as Send to buyer's key does (it can't tell 12000 N RM 620 from a room).
      ["100 Broadway Apt 3, New York, NY 10006", "Select 1", ["Broadway apt 3"]],
      ["100 Broadway Apt 5, New York, NY 10006", "Select 1", ["Broadway apt 5"]],
      // Puerto Rico written out is PR: with no urbanization, its street and city alone are read, its apartments one; its
      // urbanizations stay apart, each with the same building written PR.
      ["150 Calle A, San Juan, PR 00926", "Select 2", ["Spelled-out apt 2", "Spelled-out apt 3"]],
      ["150 Calle A, Urb Las Gladiolas, San Juan, PR 00926", "Select 2", ["PR Gladiolas", "PR spelled Gladiolas"]],
      ["150 Calle A, Urb Santa Rita, San Juan, PR 00926", "Select 2", ["PR Santa Rita", "PR spelled Santa Rita"]],
      ["150 Calle B, Urb Villa Sol, PR 00926", "Select 1", ["Urb no city"]],
      ["88 Lakeview Ave, Tampa, FL 33602", "Select 2", ["Country line apt", "Lakeview plain"]],
      // A house number written as a word: read as its number, written as the address writes it, and sorted under Main as 1.
      ["One Main St, Boston, MA 02110", "Select 2", ["Boston apt 4", "Boston apt 5"]],
      ["123 Main St, Austin, TX 78745", "Select 1", ["Whole"]],
      ["123 1/2 Main St, Austin, TX 78745", "Select 1", ["Half"]],
      ["125 Main St, Austin, TX 78745", "Select 1", ["Next"]],
      ["1234 Oak Ridge Dr, Austin, TX 78745", "Select 3", ["Jig bare 219", "Jig bare 220", "Suite 412"]],
      ["501 Pine St, Seattle, WA 98101", "Select 2", ["No comma apt 3", "No comma apt 5"]],
      ["350 S 400 E, Salt Lake City, UT 84111", "Select 2", ["Grid apt 4", "Grid apt 9"]],
    ]);
    // Searching one apartment doesn't bring in the rest of its building, as its header doesn't name it; a number typed last also
    // finds the longer ones it starts (apt 1: Apt 12, Apt 1105) until more is typed after it.
    const find = async (text) => { await search(page, text); return (await titles(page)).slice().sort(); };
    assert.deepEqual(await find("apt 4"), ["Boston apt 4", "Country line apt", "Grid apt 4"]);
    assert.deepEqual(await find("apt 3"), ["Broadway apt 3", "Condo street apt", "No comma apt 3", "Spelled-out apt 3"]);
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

  // The third review: what the key can't read (a house number after the street, by the kilometre, on its own line, Wisconsin's
  // grid, no ZIP) goes by its parts as written, never with another house's, and a part that's only a unit isn't one of them; Spanish
  // unit words, a state written out, D.C., a private mailbox and a number written as a word are read; a Puerto Rico address with
  // no urbanization is read when it's only its street and city (a line beside them could be an urbanization written without Urb).
  await test("the third review's shapes: every house apart, every apartment and spelling one, no unit or company in a header", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 900 });
    const A = (id, shipAddr) => ({ id, item: id, store: "target", at: "2026-12-05", stage: "placed", shipTo: "Pat Sample", shipAddr, total: "$5.00" });
    await seed(page, [
      A("bv12", "Calle Buena Vista #12\nUrb Villa Sol\nSan Juan, PR 00926"), A("bv14", "Calle Buena Vista #14\nUrb Villa Sol\nSan Juan, PR 00926"),
      A("dv12", "Calle Dr. Veve #12\nBayamon, PR 00961"), A("dv30", "Calle Dr. Veve #30\nBayamon, PR 00961"),
      A("vm12", "Avenida Vista Del Mar #12\nLaredo, TX 78046"), A("vm48", "Avenida Vista Del Mar #48\nLaredo, TX 78046"),
      A("bvs", "Calle Bella Vista #12\nApto 3\nUrb Santa Rita\nSan Juan, PR 00926"),
      A("ns1", "100 North St Apt 4\nAustin, Texas 78701"), A("ns2", "100 North St\nApt 4\nAustin, Texas 78701"), A("ns3", "100 N St\nAustin, Texas 78701"),
      A("km1", "Carr 2 Km 1.3\nBo Sabana Seca\nToa Baja, PR 00949"), A("km2", "Carr 2 Km 13\nBo Sabana Seca\nToa Baja, PR 00949"),
      A("hf1", "123½ Main St\nAustin, Texas 78745"), A("hf2", "123 Main St\nAustin, Texas 78745"), A("hf3", "123 1/2 Main St\nAustin, TX 78745"),
      A("ca1", "1555 Ave Ashford\nCond Ashford Apto 1105\nSan Juan, PR 00911"), A("ca2", "1555 Ave Ashford\nCond Ashford Apto 902\nSan Juan, PR 00911"),
      A("ca3", "1555 Ave Ashford Apto 5B\nCond Ashford\nSan Juan, PR 00911"), A("ca4", "Cond Ashford Apt 704\n1555 Ave Ashford\nSan Juan, PR 00911"),
      A("cp1", "Cond Parque Bldg 1 Apt 4\n100 Calle A\nSan Juan, PR 00926"), A("cp2", "Cond Parque Bldg 1\n100 Calle A\nSan Juan, PR 00926"), A("cp3", "Cond Parque Bldg 2\n100 Calle A\nSan Juan, PR 00926"),
      A("lz1", "1555 Calle Loiza\nApto 1105\nSan Juan, PR 00911"), A("lz2", "1555 Calle Loiza\nEdif 5 Apt 2\nSan Juan, PR 00911"), A("lz3", "1555 Calle Loiza Piso 2\nSan Juan, PR 00911"),
      A("lz4", "Acme Corp\n1555 Calle Loiza\nSan Juan, PR 00911"),
      A("as1", "Apt 5\n1555 Ave Ashford\nSan Juan, PR 00907"), A("as2", "1555 Ave Ashford Ste 300\nSan Juan, PR 00907"),
      A("al1", "150 Calle A\nAlturas de Monte Brisas\nFajardo, PR 00738"), A("al2", "150 Calle A\nMansiones de Monte Brisas\nFajardo, PR 00738"), A("al3", "150 Calle A\nFajardo, PR 00738"),
      A("om1", "One Main St\nApt 4\nBoston Massachusetts 02110"), A("om2", "One Main St\nBldg 3 Apt 4\nBoston, Massachusetts 02110"), A("om3", "One Main St\nApt 4\nBoston MA"),
      A("tw1", "Acme Corp\nTwo Oak Ridge Dr Apt 4B\nAustin, Texas 78745"), A("tw2", "Two Oak Ridge Dr\nAustin, TX 78745"),
      A("bi1", "Beta LLC\n77 Birch Ln\nBoise, Idaho 83702"), A("bi2", "77 Birch Ln\nPMB 45\nBoise, Idaho 83702"), A("bi3", "77 Birch Ln PMB 46\nBoise, ID 83702"),
      A("bs1", "77 Birch Ln\nSte 4\nBoise ID"), A("bs2", "77 Birch Ln Ste 5\nBoise ID"),
      A("ck1", "24 Cardinal Ct\nApt 4 B\nSaint Paul, Minnesota 55101"), A("ck2", "24 Cardinal Ct\n2nd Floor\nSt Paul, MN 55101-1234"),
      A("dc1", "1600 Main St NW\nPMB 45\nWashington, D.C. 20001"), A("dc2", "1600 Main St NW\nWashington, DC 20001"),
      A("wi1", "N85W16110 Appleton Ave Apt 3\nMenomonee Falls, WI"), A("wi2", "N85W16110 Appleton Ave\nMenomonee Falls, WI"),
      A("hc1", "HC 1\n#15\nSpringfield, IL 62701"), A("hc2", "HC 1\n#16\nSpringfield, IL 62701"),
      A("lt1", "Lot 5\nSunset Acres\nSpringfield, IL 62701"), A("lt2", "Lot 7\nSunset Acres\nSpringfield, IL 62701"),
    ]);
    await page.click('[data-act="order-period"][data-id="all"]');
    await sortBy(page, "addr");
    const got = (await shown(page)).map((g) => [g.label, g.rows.slice().sort().join(" ")]);
    assert.deepEqual(got, [
      // Only in Puerto Rico, with no urbanization: a line before the street could be one written without Urb, so it stays.
      ["Acme Corp, 1555 Calle Loiza, San Juan, PR 00911", "lz4"],
      // Wisconsin's grid number is the house number's: under Appleton.
      ["N85W16110 Appleton Ave, Menomonee Falls, WI", "wi1 wi2"],
      ["1555 Ave Ashford, Cond Ashford, San Juan, PR 00911", "ca1 ca2 ca3 ca4"],
      ["1555 Ave Ashford, San Juan, PR 00907", "as1 as2"],
      ["Avenida Vista Del Mar #12, Laredo, TX 78046", "vm12"],
      ["Avenida Vista Del Mar #48, Laredo, TX 78046", "vm48"],
      ["77 Birch Ln, Boise ID", "bs1 bs2"],
      ["77 Birch Ln, Boise, ID 83702", "bi1 bi2 bi3"],
      ["100 Calle A, Cond Parque, San Juan, PR 00926", "cp1 cp2 cp3"],
      ["150 Calle A, Alturas de Monte Brisas, Fajardo, PR 00738", "al1"],
      ["150 Calle A, Fajardo, PR 00738", "al3"],
      ["150 Calle A, Mansiones de Monte Brisas, Fajardo, PR 00738", "al2"],
      ["Calle Bella Vista #12, Urb Santa Rita, San Juan, PR 00926", "bvs"],
      ["Calle Buena Vista #12, Urb Villa Sol, San Juan, PR 00926", "bv12"],
      ["Calle Buena Vista #14, Urb Villa Sol, San Juan, PR 00926", "bv14"],
      ["Calle Dr. Veve #12, Bayamon, PR 00961", "dv12"],
      ["Calle Dr. Veve #30, Bayamon, PR 00961", "dv30"],
      ["1555 Calle Loiza, San Juan, PR 00911", "lz1 lz2 lz3"],
      ["24 Cardinal Ct, St Paul, MN 55101", "ck1 ck2"],   // Saint Paul and St Paul, one each: the shorter
      ["Carr 2 Km 1.3, Bo Sabana Seca, Toa Baja, PR 00949", "km1"],
      ["Carr 2 Km 13, Bo Sabana Seca, Toa Baja, PR 00949", "km2"],
      ["HC 1, #15, Springfield, IL 62701", "hc1"],
      ["HC 1, #16, Springfield, IL 62701", "hc2"],
      ["Lot 5, Sunset Acres, Springfield, IL 62701", "lt1"],
      ["Lot 7, Sunset Acres, Springfield, IL 62701", "lt2"],
      ["One Main St, Boston MA", "om3"],
      ["One Main St, Boston, MA 02110", "om1 om2"],
      ["123 Main St, Austin, TX 78745", "hf2"],
      ["123 1/2 Main St, Austin, TX 78745", "hf1 hf3"],
      ["1600 Main St NW, Washington, DC 20001", "dc1 dc2"],
      ["100 N St, Austin, TX 78701", "ns3"],
      ["100 North St, Austin, TX 78701", "ns1 ns2"],
      ["Two Oak Ridge Dr, Austin, TX 78745", "tw1 tw2"],
    ]);
    // Send to buyer's key is as it was: a Puerto Rico street address with no urbanization still waits there.
    assert.deepEqual(await page.evaluate(() => [window.__t.shareAddrKey("1555 Calle Loiza\nSan Juan, PR 00911"), window.__t.shareAddrKey("100 North St\nAustin, Texas 78701")]), ["", ""]);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  // The fourth review: a town, park, mall or company named One, Two or Three is never the street, and a road's # (Hwy #59) or
  // kilometre is never the house's number, so a park's Lot line stays; #N on its own line stays where no street with its type
  // starts with a number (2do Piso, 1-A and 7 Seas aren't one); a number before Calle that's the street's name keeps the # after it;
  // two lines that could each be the street go as written; units the key doesn't read at the end of the street's line (2nd Fl,
  // Upper, PH 2) come off; and a city named like a state after the street, with no state, stays as written.
  await test("the fourth review's shapes: no town, park or company taken for the street, every house apart, units on line 1 one", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 900 });
    const A = (id, shipAddr) => ({ id, item: id, store: "target", at: "2026-12-05", stage: "placed", shipTo: "Pat Sample", shipAddr, total: "$5.00" });
    await seed(page, [
      A("th1", "Box 12\nTwo Harbors, MN 55616"), A("th2", "Box 340\nTwo Harbors, MN 55616"), A("th3", "Lot 5\nSunset Acres\nTwo Harbors, MN 55616"),
      A("th4", "Spc 9\nPine Haven MHP\nTwo Harbors, MN 55616"), A("th5", "Main St 123\nTwo Harbors, MN 55616"), A("th6", "W1234 County Rd K\nTwo Harbors, MN 55616"),
      A("th7", "PO Box 12\nTwo Harbors, MN 55616"),
      A("tp1", "Spc 12, Desert Palms RV Park\nThree Points, AZ 85736"), A("tp2", "Spc 30, Saguaro MHP\nThree Points, AZ 85736"),
      A("ow1", "One Way Courier\nN85W16110 Appleton Ave\nMenomonee Falls, WI 53051"), A("ow2", "One Way Courier\nW156N8480 Pilgrim Rd\nMenomonee Falls, WI 53051"),
      A("tr1", "Lot 5\nSunset Acres\nThree Rivers, MI 49093"), A("tr2", "Lot 6\nSunset Acres\nThree Rivers, MI 49093"),
      A("hw1", "Lot 5, Hwy #59\nLivingston, TX 77351"), A("hw2", "Lot 6, Hwy #59\nLivingston, TX 77351"),
      A("rv1", "Lot 5\nTwo Rivers MHP\nLivingston, TX 77351"), A("rv2", "Lot 6\nTwo Rivers MHP\nLivingston, TX 77351"),
      A("pi1", "Calle Luna\n#12, 2do Piso\nSan Juan, PR 00926"), A("pi2", "Calle Luna\n#14, 2do Piso\nSan Juan, PR 00926"),
      A("ia1", "Calle Luna\n#12, 1-A\nSan Juan, PR 00926"), A("ia2", "Calle Luna\n#14, 1-A\nSan Juan, PR 00926"),
      A("dc1", "2da Calle #12\nUrb Villa Sol\nSan Juan, PR 00926"), A("dc2", "2da Calle #14\nUrb Villa Sol\nSan Juan, PR 00926"),
      A("in1", "65 Infanteria Avenida #12\nSan Juan, PR 00926"), A("in2", "65 Infanteria Avenida #14\nSan Juan, PR 00926"),
      A("nc1", "513 N Calle A Fl 2\nUrb Las Gladiolas\nSan Juan, PR 00926"), A("nc2", "513 N Calle A\nUrb Las Gladiolas\nSan Juan, PR 00926"),
      A("cu1", "3 Rivers Credit Union\n456 Oak Ave\nFort Wayne, IN 46802"), A("cu2", "3 Rivers Credit Union\n789 Elm St\nFort Wayne, IN 46802"),
      A("sl1", "7 Seas Logistics\nOne Ocean Ter\nKansas City, MO 64105"), A("sl2", "7 Seas Logistics\nThree Mockingbird Cir\nKansas City, MO 64105"),
      A("el1", "45 Elm St 2nd Fl\nBoston, MA 02127"), A("el2", "45 Elm St 3rd Fl\nBoston, MA 02127"), A("el3", "45 Elm St\n2nd Fl\nBoston, MA 02127"),
      A("el4", "45 Elm St Apt 4 B\nBoston, MA 02127"), A("el5", "45 Elm St PH 2\nBoston, MA 02127"),
      A("bu1", "123 Main St Upper\nBuffalo, NY 14201"), A("bu2", "123 Main St Lower\nBuffalo, NY 14201"), A("bu3", "123 Main St\nBuffalo, NY 14201"),
      A("wa1", "1600 Pennsylvania Ave NW\nWashington 20500"),
      A("ak1", "1234 Oak Ridge Dr\nAustin, TX 78745"), A("ak2", "1234-A Oak Ridge Dr\nAustin, TX 78745"), A("ak3", "9 Ash Ct\nBoise, ID 83702"),
    ]);
    await page.click('[data-act="order-period"][data-id="all"]');
    await sortBy(page, "addr");
    const got = (await shown(page)).map((g) => [g.label, g.rows.slice().sort().join(" ")]);
    assert.deepEqual(got, [
      // A number before Calle that's the street's name (an ordinal, a name's) keeps the house's # after it.
      ["2da Calle #12, Urb Villa Sol, San Juan, PR 00926", "dc1"],
      ["2da Calle #14, Urb Villa Sol, San Juan, PR 00926", "dc2"],
      // Two Harbors is the town, never the street: each of its houses the key can't read stays as written.
      ["9 Ash Ct, Boise, ID 83702", "ak3"],
      ["Box 12, Two Harbors, MN 55616", "th1"],
      ["Box 340, Two Harbors, MN 55616", "th2"],
      // #N on a line of its own is the house's beside 1-A or 2do Piso (2do Fl), which don't start a street.
      ["Calle Luna, #12, 1-A, San Juan, PR 00926", "ia1"],
      ["Calle Luna, #12, 2do Fl, San Juan, PR 00926", "pi1"],
      ["Calle Luna, #14, 1-A, San Juan, PR 00926", "ia2"],
      ["Calle Luna, #14, 2do Fl, San Juan, PR 00926", "pi2"],
      // Units at the end of the street's line that the key doesn't read come off: one building.
      ["45 Elm St, Boston, MA 02127", "el1 el2 el3 el4 el5"],
      ["65 Infanteria Avenida #12, San Juan, PR 00926", "in1"],
      ["65 Infanteria Avenida #14, San Juan, PR 00926", "in2"],
      // A park's Lot line stays: a road's # (Hwy #59), a town's or a park's name (Three Rivers, Two Rivers MHP) isn't a house number.
      ["Lot 5, Hwy #59, Livingston, TX 77351", "hw1"],
      ["Lot 5, Sunset Acres, Three Rivers, MI 49093", "tr1"],
      ["Lot 5, Sunset Acres, Two Harbors, MN 55616", "th3"],
      ["Lot 5, Two Rivers MHP, Livingston, TX 77351", "rv1"],
      ["Lot 6, Hwy #59, Livingston, TX 77351", "hw2"],
      ["Lot 6, Sunset Acres, Three Rivers, MI 49093", "tr2"],
      ["Lot 6, Two Rivers MHP, Livingston, TX 77351", "rv2"],
      ["123 Main St, Buffalo, NY 14201", "bu1 bu2 bu3"],   // Upper and Lower: one two-family house
      ["Main St 123, Two Harbors, MN 55616", "th5"],
      ["513 N Calle A, Urb Las Gladiolas, San Juan, PR 00926", "nc1 nc2"],   // a direction before Calle: Fl 2 is a unit
      // 1234-A is under Oak, after 1234: the key doesn't read it, so it's its own.
      ["1234 Oak Ridge Dr, Austin, TX 78745", "ak1"],
      ["1234-A Oak Ridge Dr, Austin, TX 78745", "ak2"],
      // A city named like a state after the street, with no state, stays as written.
      ["1600 Pennsylvania Ave NW, Washington 20500", "wa1"],
      ["PO Box 12, Two Harbors, MN 55616", "th7"],   // the town stays in its header
      // Two lines that could each be the street (a company's 3 Rivers Credit Union, 7 Seas Logistics): as written, each house apart.
      ["3 Rivers Credit Union, 456 Oak Ave, Fort Wayne, IN 46802", "cu1"],
      ["3 Rivers Credit Union, 789 Elm St, Fort Wayne, IN 46802", "cu2"],
      ["7 Seas Logistics, One Ocean Ter, Kansas City, MO 64105", "sl1"],
      ["7 Seas Logistics, Three Mockingbird Cir, Kansas City, MO 64105", "sl2"],
      ["Spc 9, Pine Haven MHP, Two Harbors, MN 55616", "th4"],
      ["Spc 12, Desert Palms RV Park, Three Points, AZ 85736", "tp1"],
      ["Spc 30, Saguaro MHP, Three Points, AZ 85736", "tp2"],
      ["W1234 County Rd K, Two Harbors, MN 55616", "th6"],
      // One Way Courier is a company over a street with its own number: as written.
      ["One Way Courier, N85W16110 Appleton Ave, Menomonee Falls, WI 53051", "ow1"],
      ["One Way Courier, W156N8480 Pilgrim Rd, Menomonee Falls, WI 53051", "ow2"],
    ]);
    // An address made to be read slowly (an order email's, 158 characters, which took hours; 10,000 spaces; 20,000 characters)
    // is read at once.
    const ms = await page.evaluate(() => ["Sam Sample, Fl1" + "-Fl1".repeat(36) + "., TX 78745", "12" + " ".repeat(10000) + "Main St Apt 4\nAustin, TX 78745",
      "Apt 1" + "-".repeat(20000) + "\nAustin, TX 78745"].map((a) => { window.__t.ORDER_ADDR_MEMO.clear(); const t0 = performance.now(); window.__t.orderAddrOf(a); return performance.now() - t0; }));
    assert.ok(ms.every((t) => t < 200), ms.join(", "));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  // The fifth review (after 1.9.165 shipped): El Camino Real's apartments, a name or company line beside a street with no type, a
  // state written out after a town named One, Two or Three, Jig's dotted units and #fl, parks named with digits, a company's line over
  // any street the key can't tell from it, #N after a number that names the street, towns written with digits, and 2 Flr. From
  // 1.9.166 (orderStreetish): 1.9.165 is skipped.
  if (!/const orderStreetish = /.test(HTML)) console.log("  --  the fifth review's shapes: skipped, a page before 1.9.166");
  else await test("the fifth review's shapes: apartments one, every house apart, no town or park taken for the street", async () => {
    const { ctx, page } = await vault({ width: 1280, height: 900 });
    const A = (id, shipAddr) => ({ id, item: id, store: "target", at: "2026-12-05", stage: "placed", shipTo: "Pat Sample", shipAddr, total: "$5.00" });
    await seed(page, [
      A("ec1", "1234 El Camino Real Apt 5\nPalo Alto, CA 94306"), A("ec2", "1234 El Camino Real Apt 12\nPalo Alto, CA 94306"),
      A("ec3", "1234 El Camino Real\nApt 5\nPalo Alto, CA 94306"), A("ec4", "1234 El Camino Real Ste 200, Palo Alto, CA 94306"),
      A("ec5", "1234 El Camino Real #7\nPalo Alto, CA 94306"), A("cp1", "7408 SW Calle Primera Apt 2\nMiami, FL 33143"),
      A("cp2", "7408 SW Calle Primera #2\nMiami, FL 33143"), A("if1", "65 Infanteria Avenida #12 Apt 3\nSan Juan, PR 00926"),
      A("if2", "65 Infanteria Avenida #14 Apt 3\nSan Juan, PR 00926"), A("if3", "65 Infanteria Avenida\n#12\nLaredo, TX 78046"),
      A("if4", "65 Infanteria Avenida\n#14\nLaredo, TX 78046"), A("ac1", "2a Calle #12\nUrb Villa Sol\nSan Juan, PR 00926"),
      A("ac2", "2a Calle\n#14\nUrb Villa Sol\nSan Juan, PR 00926"), A("bw1", "Lakeview Medical Center\n100 Broadway\nNew York, NY 10006"),
      A("bw2", "100 Broadway\nApt 9\nNew York, NY 10006"), A("bw3", "Pat Park\n100 Broadway\nApt 5\nNew York, NY 10006"),
      A("bw4", "100 Broadway\n#4\nNew York, NY 10006"), A("sg1", "350 S 400 E\nLiberty Park Apartments\nSalt Lake City, UT 84111"),
      A("sg2", "350 S 400 E\nApt 4\nSalt Lake City, UT 84111"), A("st1", "45 Elm St\nTwo Harbors, Minnesota 55616"),
      A("st2", "45 Elm St\nTwo Harbors, MN 55616"), A("st3", "88 Lakeview Ave Austin, Texas 78745"),
      A("st4", "88 Lakeview Ave Austin, TX 78745"), A("up1", "123 Main St Upper\nBuffalo, NY 14201"),
      A("up2", "123 Main St Uppe.r\nBuffalo, NY 14201"), A("tp1", "Two Penn Plaza\nNew York, NY 10121"),
      A("tp2", "Two Penn Plaza\n#fl5\nNew York, NY 10121"), A("tp3", "Two Penn Plaza\nSpc 19\nNew York, NY 10121"),
      A("pk1", "Lot 12\n4 Seasons MHP\nLivingston, TX 77351"), A("pk2", "Lot 30\n4 Seasons MHP\nLivingston, TX 77351"),
      A("pk3", "Three Oaks RV Park Lot 5\nLivingston, TX 77351"), A("pk4", "Three Oaks RV Park Lot 6\nLivingston, TX 77351"),
      A("pk5", "Unit 5\nThree Oaks RV Park\nLivingston, TX 77351"), A("cu1", "3 Rivers Credit Union\n100 Broadway\nNew York, NY 10006"),
      A("cu2", "3 Rivers Credit Union\n200 Broadway\nNew York, NY 10006"), A("cu3", "3 Rivers Credit Union\nMain St 123\nFort Wayne, IN 46802"),
      A("cu4", "3 Rivers Credit Union\n456 Oak Ave Fort Wayne, IN 46802"), A("cu5", "3 Rivers Credit Union\n789 Elm St Fort Wayne, IN 46802"),
      A("gs1", "7 Seas Logistics\nN85W16110 Appleton Ave\nMenomonee Falls, WI 53051"), A("gs2", "7 Seas Logistics\nW156N8480 Pilgrim Rd\nMenomonee Falls, WI 53051"),
      A("cl1", "3 Rivers Credit Union\nCalle Luna\n#12\nSan Juan, PR 00926"), A("cl2", "3 Rivers Credit Union\nCalle Luna\n#14\nSan Juan, PR 00926"),
      A("dt1", "Box 12\n2 Harbors, MN 55616"), A("dt2", "Box 14\n2 Harbors, MN 55616"),
      A("dt3", "Lot 5\nSunset Acres\n2 Harbors, MN 55616"), A("dt4", "Lot 6\nSunset Acres\n2 Harbors, MN 55616"),
      A("dt5", "Spc 12\nDesert Palms RV Park\n29 Palms, California 92277"), A("dt6", "Spc 30\nDesert Palms RV Park\n29 Palms, CA 92277"),
      A("dt7", "123 Main St\n2 Harbors, MN 55616"), A("dt8", "123 Main Street\nApt 4\n2 Harbors, MN 55616"),
      A("fl1", "Main St 123\n2 Flr\nAustin, TX 78745"), A("fl2", "Main St 125\n2 Flr\nAustin, TX 78745"),
      A("nm1", "Drew Garcia\n5900 Fox Run Dr Tulsa, OK 74113"), A("nm2", "5900 Fox Run Dr Tulsa, OK 74113"),
      A("sr1", "100 Main St\nSunset Ridge Apt 12\nAustin, TX 78745"), A("sr2", "100 Main St\nAustin, TX 78745"),
    ]);
    await page.click('[data-act="order-period"][data-id="all"]');
    await sortBy(page, "addr");
    const got = (await shown(page)).map((g) => [g.label, g.rows.slice().sort().join(" ")]);
    assert.deepEqual(got, [
      // A town written with digits is never the street: each box, lot or space there stays as written, and a house's header names it.
      ["Box 12, 2 Harbors, MN 55616", "dt1"],
      ["Box 14, 2 Harbors, MN 55616", "dt2"],
      // A name, a company's or a complex's line with a street word beside a street with no type isn't a second street.
      ["100 Broadway, New York, NY 10006", "bw1 bw2 bw3 bw4"],
      // 2a is an ordinal (segunda): the # after Calle is the house's, on its line or its own.
      ["2a Calle #12, Urb Villa Sol, San Juan, PR 00926", "ac1"],
      ["2a Calle, #14, Urb Villa Sol, San Juan, PR 00926", "ac2"],
      // El Camino Real's apartments are one, also #7: the number before El Camino is the house's.
      ["1234 El Camino Real, Palo Alto, CA 94306", "ec1 ec2 ec3 ec4 ec5"],
      // A state written out is read when the ZIP is that state's.
      ["45 Elm St, Two Harbors, MN 55616", "st1 st2"],
      ["5900 Fox Run Dr Tulsa, OK 74113", "nm1 nm2"],
      // A number that names the street before Avenida (or Calle at the line's end): its # is the house's, its Apt a unit.
      ["65 Infanteria Avenida #12, San Juan, PR 00926", "if1"],
      ["65 Infanteria Avenida #14, San Juan, PR 00926", "if2"],
      ["65 Infanteria Avenida, #12, Laredo, TX 78046", "if3"],
      ["65 Infanteria Avenida, #14, Laredo, TX 78046", "if4"],
      ["88 Lakeview Ave Austin, TX 78745", "st3 st4"],
      ["Lot 5, Sunset Acres, 2 Harbors, MN 55616", "dt3"],
      ["Lot 6, Sunset Acres, 2 Harbors, MN 55616", "dt4"],
      // A park's name with digits isn't a house number: its lots stay apart.
      ["Lot 12, 4 Seasons MHP, Livingston, TX 77351", "pk1"],
      ["Lot 30, 4 Seasons MHP, Livingston, TX 77351", "pk2"],
      ["100 Main St, Austin, TX 78745", "sr1 sr2"],
      ["Main St 123, 2 Flr, Austin, TX 78745", "fl1"],
      ["123 Main St, 2 Harbors, MN 55616", "dt7 dt8"],
      // Jig's dotted Uppe.r is Upper.
      ["123 Main St, Buffalo, NY 14201", "up1 up2"],
      ["Main St 125, 2 Flr, Austin, TX 78745", "fl2"],
      ["Three Oaks RV Park Lot 5, Livingston, TX 77351", "pk3"],
      ["Three Oaks RV Park Lot 6, Livingston, TX 77351", "pk4"],
      // Jig for Pokémon Center's #fl5 is a unit; its Spc beside a street numbered in words could be a park's space, so it stays.
      ["Two Penn Plaza, New York, NY 10121", "tp1 tp2"],
      ["Two Penn Plaza, Spc 19, New York, NY 10121", "tp3"],
      // A company's line beside any street the key can't tell from it (no type, the city on its line, after the street, Calle Luna, #12):
      // as written, each house apart.
      ["3 Rivers Credit Union, 100 Broadway, New York, NY 10006", "cu1"],
      ["3 Rivers Credit Union, 200 Broadway, New York, NY 10006", "cu2"],
      ["3 Rivers Credit Union, 456 Oak Ave Fort Wayne, IN 46802", "cu4"],
      ["3 Rivers Credit Union, 789 Elm St Fort Wayne, IN 46802", "cu5"],
      ["3 Rivers Credit Union, Calle Luna, #12, San Juan, PR 00926", "cl1"],
      ["3 Rivers Credit Union, Calle Luna, #14, San Juan, PR 00926", "cl2"],
      ["3 Rivers Credit Union, Main St 123, Fort Wayne, IN 46802", "cu3"],
      ["350 S 400 E, Salt Lake City, UT 84111", "sg1 sg2"],
      // Wisconsin's grid streets beside a company: as written.
      ["7 Seas Logistics, N85W16110 Appleton Ave, Menomonee Falls, WI 53051", "gs1"],
      ["7 Seas Logistics, W156N8480 Pilgrim Rd, Menomonee Falls, WI 53051", "gs2"],
      ["Spc 12, Desert Palms RV Park, 29 Palms, CA 92277", "dt5"],
      ["Spc 30, Desert Palms RV Park, 29 Palms, CA 92277", "dt6"],
      ["7408 SW Calle Primera, Miami, FL 33143", "cp1 cp2"],
      ["Unit 5, Three Oaks RV Park, Livingston, TX 77351", "pk5"],
    ]);
    // Send to buyer's key is as it was.
    assert.deepEqual(await page.evaluate(() => ["1234 El Camino Real Apt 5\nPalo Alto, CA 94306", "3 Rivers Credit Union\n100 Broadway\nNew York, NY 10006",
      "45 Elm St\nTwo Harbors, Minnesota 55616", "Box 12\n2 Harbors, MN 55616"].map((a) => window.__t.shareAddrKey(a))),
      ["1234 EL CAMINO REAL APT 5 PALO ALTO|94306", "3 RIVERS CREDIT UN 100 BROADWAY NEW YORK|10006", "", ""]);   // 1.9.165's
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
