// Tests that the newest page (index-X.Y.Z.html) sends each order's tracking numbers with its order alerts, from 1.9.164 (the
// owner, 2026-12-07: "Add feature to where all Buyer's can see tracking number if they got a checkout or if I send it to
// them"). Send to buyer sent them from 1.9.138; an order on an account the seller gave a buyer (order alerts, POST /alerts)
// brought its steps only. Now:
// - the seller's FAFO (reportOrderAlerts, the desktop app's: its own code runs here, outside the browser, as billing.test.mjs
//   runs it) sends the order's numbers (alertTracking: five at most) with a step when they're news for this copy (o.buyerTrk is
//   what was sent), and as trackOnly when only they changed after something was noted; numbers that went nowhere yet (an order
//   alerted before 1.9.164) only for an order with something in the last ALERT_TRK_DAYS (alertLastDay); only from a copy caught
//   up with the online one, as Send to buyer's (the review of 1.9.164: a seller's other computer, behind, undid a number taken
//   off), else the steps go without them, noting "[]", and a caught-up run sends them as trackOnly whatever the order's age; a
//   request that fails marks nothing;
// - the buyer's FAFO asks with trk=1 (the worker gives an alert's tracking only to pages that ask) and puts the numbers on the
//   order from rows with tracking only (applySellerAlerts, sellerDetailsApply: a missing ship-to leaves what the seller sent
//   before, or the buyer typed), and shows them on the Dashboard.
//   The real page runs in Chromium (Playwright), as the web version at app.fafoaco.com, on a vault made with Use this
//   browser only. Sample data only.
//   node .github/scripts/alert-tracking.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have ALERT_TRK_DAYS; a page named on the command line that doesn't is skipped.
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
if (!/^const ALERT_TRK_DAYS = /m.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} sends no tracking with order alerts (ALERT_TRK_DAYS): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no tracking on order alerts, skipped`); process.exit(0);
}
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const DAY = 86400000, day = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

// ---- The seller's side: reportOrderAlerts with what it reads around it ----
function sellerSide() {
  const fn = (head) => { const s = HTML.indexOf(head); assert.ok(s >= 0, head); let i = HTML.indexOf("{", s), d = 0; do { d += HTML[i] === "{" ? 1 : HTML[i] === "}" ? -1 : 0; i++; } while (d); return HTML.slice(s, i); };
  const line = (re) => { const m = HTML.match(re); assert.ok(m, String(re)); return m[0]; };
  const code = [line(/^const norm = .*$/m), line(/^const STORES = .*$/m), line(/^const storeKeyOf = .*$/m), line(/^const orderStoreLabel = .*$/m), line(/^const ALERT_STEPS = .*$/m),
    line(/^const ALERT_TRK_DAYS = .*$/m), line(/^const alertTracking = .*$/m), line(/^const alertLastDay = .*$/m),
    fn("const moneyCents = (v) => {"), fn("function orderSubBeforeTax(o){"), fn("async function reportOrderAlerts(){")].join("\n");
  const api = new Function(`let S = null; const DESK = true, posts = [], OALERT = {busy:false, accounts:null, accountsAt:0, trkWant:false}, W = {status:200, sync:false, caught:true, soon:0};
    const orderAlertsOn = () => true, licRead = () => ({key:"PVLT-TEST-TEST-TEST-TEST"}), persist = () => {}, refreshAlertSender = () => {};
    const raffleMarkOrders = () => 0;   // 1.9.168: marks a Target drawing win's purchase (raffle.test.mjs tests it)
    const raffleHeld = () => false, raffleOrderSent = (o) => !!(o.buyerTold && Object.keys(o.buyerTold).length) || !!(o.shareTold && o.shareTold.id);   // 1.9.168: a new Target order held for its mailbox's drawing check
    const SYNC = {busy:false, state:"ok"}, syncOn = () => W.sync, sellerCaughtUp = () => W.caught, syncSoon = () => { W.soon++; };
    const alertApi = async (path, opts) => { posts.push([path, opts && opts.body ? JSON.parse(opts.body) : null]); return {ok:W.status === 200, status:W.status, json:async () => ({ok:true})}; };
    ${code}
    return {setS:(x) => { S = x; }, posts, OALERT, W, reportOrderAlerts};`)();
  api.OALERT.accounts = new Map([["acct.one@example.com", new Set(["target"])]]); api.OALERT.accountsAt = Date.now();
  return api;
}
const order = (x) => Object.assign({ store: "target", storeName: "", item: "Sample Booster Bundle", qty: "1", total: "$32.47", priceEach: "$29.99", at: day(2), stage: "placed", sentTo: "acct.one@example.com" }, x);
const UPS = { number: "1Z999AA10123456784", carrier: "ups", manual: false }, USPS = { number: "9400111899223197428490", carrier: "usps" };
async function run(api, orders) {
  api.posts.length = 0;
  await api.reportOrderAlerts();
  return api.posts.filter((p) => p[0] === "/alerts").flatMap((p) => p[1].events);
}

console.log(`Tracking on order alerts in ${file.split(/[\\/]/).pop()}`);
await test("a step carries the order's tracking numbers when they're news (five at most, just number and carrier), and what was sent is noted", async () => {
  const api = sellerSide();
  const six = Array.from({ length: 6 }, (_, i) => ({ number: "1ZSAMPLE00000000" + i, carrier: "ups" }));
  const o1 = order({ orderNo: "5000000001", stage: "shipped", tracking: [UPS] }), o2 = order({ orderNo: "5000000002", tracking: six }), o3 = order({ orderNo: "5000000003" });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 30 * DAY } }, orders: [o1, o2, o3] });
  const ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.orderNo, e.stage, e.tracking && e.tracking.length, e.trackOnly]), [["5000000001", "placed", 1, undefined], ["5000000001", "shipped", 1, undefined],
    ["5000000002", "placed", 5, undefined], ["5000000003", "placed", undefined, undefined]], "an order with none sends none");
  assert.deepEqual(ev[1].tracking, [{ number: "1Z999AA10123456784", carrier: "ups" }], "no manual flag or anything else");
  assert.deepEqual([o1.buyerTold, o1.buyerTrk, o3.buyerTrk], [{ placed: 1, shipped: 1 }, JSON.stringify([["1Z999AA10123456784", "ups"]]), "[]"]);
  assert.deepEqual(await run(api), [], "nothing new: nothing sent");
  // The next step with the same numbers: they went already, so the step goes without them (the worker keeps the order's as they
  // are: another computer of the seller's may have changed them since; the second review of 1.9.164).
  o1.stage = "delivered";
  assert.deepEqual((await run(api)).map((e) => [e.stage, "tracking" in e, e.trackOnly]), [["delivered", false, undefined]]);
});
await test("only the tracking changed: its current step goes once as trackOnly; the same numbers send nothing; a number taken off goes too", async () => {
  const api = sellerSide();
  const o = order({ orderNo: "5000000011", stage: "shipped", tracking: [UPS], buyerTold: { placed: 1, shipped: 1 }, buyerTrk: JSON.stringify([[UPS.number, "ups"]]) });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 30 * DAY } }, orders: [o] });
  assert.deepEqual(await run(api), []);
  o.tracking = [UPS, USPS];
  let ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.stage, e.trackOnly, e.tracking.map((t) => t.number)]), [["shipped", true, [UPS.number, USPS.number]]]);
  assert.deepEqual(o.buyerTold, { placed: 1, shipped: 1 }, "no step marked");
  assert.deepEqual(await run(api), [], "sent once");
  o.tracking = [USPS];
  ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.stage, e.trackOnly, e.tracking.map((t) => t.number)]), [["shipped", true, [USPS.number]]]);
  // A new step with new numbers goes as that step, with them, not as trackOnly.
  o.stage = "delivered"; o.tracking = [USPS, UPS];
  ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.stage, e.trackOnly, e.tracking.length]), [["delivered", undefined, 2]]);
  assert.deepEqual(await run(api), []);
});
await test("a real change goes whatever the order's age (a preorder placed 78 days ago); numbers that went nowhere yet go for an order with something in the last 60 days", async () => {
  const api = sellerSide();
  const pre = order({ orderNo: "5000000041", stage: "shipped", at: day(78), tracking: [UPS, USPS], buyerTold: { placed: 1, shipped: 1 }, buyerTrk: JSON.stringify([[UPS.number, "ups"]]) });
  const late = order({ orderNo: "5000000042", stage: "shipped", at: day(78), statusAt: day(2), dates: { shipped: new Date(Date.now() - 2 * DAY).toISOString() }, tracking: [UPS], buyerTold: { placed: 1, shipped: 1 } });
  const idle = order({ orderNo: "5000000043", stage: "delivered", at: day(80), statusAt: day(70), dates: { delivered: day(70) }, tracking: [UPS], buyerTold: { placed: 1, delivered: 1 } });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 200 * DAY } }, orders: [pre, late, idle] });
  const ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.orderNo, e.trackOnly, e.tracking.length]), [["5000000041", true, 2], ["5000000042", true, 1]]);
  assert.equal(idle.buyerTrk, undefined);
});
await test("a copy behind the online one sends its steps without tracking and notes none; caught up, the numbers go as trackOnly", async () => {
  const api = sellerSide();
  const a = order({ orderNo: "5000000051", stage: "shipped", tracking: [UPS] });
  const b = order({ orderNo: "5000000052", stage: "shipped", tracking: [UPS, USPS], buyerTold: { placed: 1, shipped: 1 }, buyerTrk: JSON.stringify([[UPS.number, "ups"]]) });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 30 * DAY } }, orders: [a, b] });
  api.W.sync = true; api.W.caught = false;
  let ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.orderNo, e.stage, "tracking" in e, e.trackOnly]), [["5000000051", "placed", false, undefined], ["5000000051", "shipped", false, undefined]],
    "its steps, without tracking (the worker leaves the order's alone); no trackOnly");
  assert.deepEqual([a.buyerTold, a.buyerTrk, b.buyerTrk], [{ placed: 1, shipped: 1 }, "[]", JSON.stringify([[UPS.number, "ups"]])], "steps that went without numbers note none sent");
  assert.deepEqual([api.OALERT.trkWant, api.W.soon], [true, 1], "a sync round asked for, and the run wanted again once caught up");
  api.W.caught = true;
  ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.orderNo, e.stage, e.trackOnly, e.tracking.length]), [["5000000051", "shipped", true, 1], ["5000000052", "shipped", true, 2]]);
  assert.deepEqual(await run(api), []);
  assert.match(HTML, /sellerAlertsSynced\(\); sharedOrdersSynced\(\); forwardSynced\(\); alertTrkSynced\(\);/, "syncExclusive runs it again once a round has caught up");
  // A preorder placed 70 days ago, set to Shipped by hand with its number (no date of its own), whose step went from a copy behind:
  // caught up, its number still goes, as a change.
  const pre = order({ orderNo: "5000000053", stage: "shipped", at: day(70), tracking: [UPS], buyerTold: { placed: 1 } });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 200 * DAY } }, orders: [pre] });
  api.W.caught = false;
  assert.deepEqual((await run(api)).map((e) => [e.stage, "tracking" in e]), [["shipped", false]]);
  api.W.caught = true;
  assert.deepEqual((await run(api)).map((e) => [e.stage, e.trackOnly, e.tracking.length]), [["shipped", true, 1]]);
});
await test("orders alerted before 1.9.164 (no buyerTrk) get their numbers once, back 60 days; one with none, or older, sends nothing", async () => {
  const api = sellerSide();
  const told = { placed: 1, delivered: 1 };
  const recent = order({ orderNo: "5000000021", stage: "delivered", at: day(10), tracking: [UPS], buyerTold: told });
  const none = order({ orderNo: "5000000022", stage: "delivered", at: day(10), buyerTold: told });
  const old = order({ orderNo: "5000000023", stage: "delivered", at: day(70), tracking: [UPS], buyerTold: told });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 200 * DAY } }, orders: [recent, none, old] });
  const ev = await run(api);
  assert.deepEqual(ev.map((e) => [e.orderNo, e.stage, e.trackOnly]), [["5000000021", "delivered", true]]);
  assert.equal(none.buyerTrk, undefined, "nothing sent, nothing noted");
  assert.deepEqual(await run(api), []);
});
await test("a request that fails marks nothing, so the next run sends it again", async () => {
  const api = sellerSide();
  const o = order({ orderNo: "5000000031", stage: "shipped", tracking: [UPS], buyerTold: { placed: 1, shipped: 1 }, buyerTrk: "[]" });
  api.setS({ settings: { orderAlerts: { on: true, since: Date.now() - 30 * DAY } }, orders: [o] });
  api.W.status = 503;
  assert.equal((await run(api)).length, 1);
  assert.equal(o.buyerTrk, "[]");
  api.W.status = 200;
  assert.equal((await run(api)).length, 1);
  assert.equal(o.buyerTrk, JSON.stringify([[UPS.number, "ups"]]));
});

// ---- The buyer's side: the real page ----
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "the page ends as the tests expect");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, applySellerAlerts};" + END);
const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US", timezoneId: "America/New_York" });
  await ctx.route("**/*", (route) => { const u = new URL(route.request().url()); return u.origin === "https://app.fafoaco.com" && u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" }); });
  await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", "correct horse battery"); await page.fill("#pw2", "correct horse battery"); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  // Rows as GET /alerts?trk=1 gives them for an order on an account given to this buyer: its steps, then, once the seller's FAFO
  // sends its numbers, every row with them and nothing else of the order's details (POST /alerts keeps only the tracking).
  const t0 = Date.now() - 3 * 3600000;
  const row = (o) => Object.assign({ id: "r" + Math.random().toString(36).slice(2), oid: "0a1b2c3d4e5f60718293", store: "target", storeName: "Target", profile: "Sam T3",
    orderNo: "902000000004321", item: "Sample Elite Trainer Box", qty: "1", total: "$53.49", at: day(1) }, o);
  const apply = (rows) => page.evaluate((rows) => { const n = window.__t.applySellerAlerts(rows); window.__t.persist(); window.__t.render(); return n.length; }, rows);
  const theOrder = () => page.evaluate(() => { const o = window.__t.S.orders.find((x) => x.id === "sa-0a1b2c3d4e5f60718293"); return o && { stage: o.stage, shipTo: o.shipTo, shipAddr: o.shipAddr, tracking: o.tracking, fromSeller: o.fromSeller }; });
  const trkLines = () => page.$$eval('#main .orow[data-oid="sa-0a1b2c3d4e5f60718293"] .trk-line a', (l) => l.map((a) => a.textContent.trim()));
  const T1 = [{ number: "1Z999AA10123456784", carrier: "ups" }];
  await test("the buyer's FAFO puts an alert's tracking on the order and shows it on the Dashboard", async () => {
    assert.equal(await apply([row({ stage: "placed", createdAt: t0 })]), 1);
    await page.click('[data-act="order-period"][data-id="all"]');   // there are orders now
    assert.deepEqual(await theOrder(), { stage: "placed", shipTo: "", shipAddr: "", tracking: undefined, fromSeller: true });
    assert.deepEqual(await trkLines(), []);
    const det = { tracking: T1 };
    await apply([row({ stage: "placed", createdAt: t0, ...det }), row({ stage: "shipped", createdAt: t0 + 1000, ...det }), row({ stage: "update", createdAt: t0 + 2000, ...det })]);
    const o = await theOrder();
    assert.deepEqual([o.stage, o.tracking, o.shipTo, o.shipAddr], ["shipped", T1, "", ""]);
    await page.waitForFunction(() => document.querySelector('#main .orow[data-oid="sa-0a1b2c3d4e5f60718293"] .trk-line'));
    assert.deepEqual(await trkLines(), ["UPS 1Z999AA10123456784"]);
  });
  await test("the buyer's FAFO asks for an alert's tracking (trk=1)", async () => {
    assert.match(HTML, /alertApi\("\/alerts\?trk=1&since=" \+/);
  });
  await test("a second package comes with the update row; a ship-to the buyer typed stays; numbers the seller took off go", async () => {
    await page.evaluate(() => { const o = window.__t.S.orders.find((x) => x.id === "sa-0a1b2c3d4e5f60718293"); o.shipTo = "Sam Sample"; o.shipAddr = "1 Sample St, Austin, TX 78701"; });
    const T2 = [...T1, { number: "9400111899223197428490", carrier: "usps" }];
    await apply([row({ stage: "update", createdAt: t0 + 3000, tracking: T2 })]);
    let o = await theOrder();
    assert.deepEqual([o.tracking, o.shipTo, o.shipAddr], [T2, "Sam Sample", "1 Sample St, Austin, TX 78701"]);
    await page.waitForFunction(() => document.querySelectorAll('#main .orow[data-oid="sa-0a1b2c3d4e5f60718293"] .trk-line').length === 2);
    assert.deepEqual(await trkLines(), ["UPS 1Z999AA10123456784", "USPS 9400111899223197428490"]);
    await apply([row({ stage: "update", createdAt: t0 + 4000, tracking: [] })]);
    o = await theOrder();
    assert.deepEqual([o.tracking, o.shipTo], [[], "Sam Sample"]);
  });
  await test("what Send to buyer sent stays when an alert's tracking-only row comes after it (its row purged after 60 days)", async () => {
    const oid = "9a8b7c6d5e4f30211203", id = "sa-" + oid;
    const r = (o) => row(Object.assign({ oid, orderNo: "902000000008765" }, o));
    await apply([r({ stage: "shipped", createdAt: t0 + 6000, shipTo: "Pat Example", shipAddr: "2 Example Ave, Austin, TX 78702", tracking: T1, dates: { placed: day(1) } })]);
    await apply([r({ stage: "delivered", createdAt: t0 + 7000, tracking: [{ number: "1Z999AA10123456799", carrier: "ups" }] })]);
    const o = await page.evaluate((id) => { const x = window.__t.S.orders.find((y) => y.id === id); return { shipTo: x.shipTo, shipAddr: x.shipAddr, n: x.tracking.length, sent: x.sellerSent }; }, id);
    assert.deepEqual([o.shipTo, o.shipAddr, o.n, o.sent.shipTo, o.sent.shipAddr], ["Pat Example", "2 Example Ave, Austin, TX 78702", 1, "Pat Example", "2 Example Ave, Austin, TX 78702"]);
  });
  await test("rows from a worker before 1.9.164 (no tracking) change nothing", async () => {
    await apply([row({ stage: "delivered", createdAt: t0 + 5000 })]);
    const o = await theOrder();
    assert.deepEqual([o.stage, o.tracking, o.shipTo], ["delivered", [], "Sam Sample"]);
  });
  assert.deepEqual(errors, [], "no page errors");
} finally {
  await browser.close();
}
console.log(`\n${passed} passed`);
