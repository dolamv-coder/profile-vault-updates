// Tests that the store's emails are forwarded only to the buyer an order is for, in the newest page (index-X.Y.Z.html), from
// 1.9.162 (the owner, 2026-12-05: "find a way to stop forwarding emails to other buyers"). Two things had sent one buyer's
// orders' emails to another: an address typed in Send to buyer before a buyer was picked was kept for whichever buyer was
// picked next, over that buyer's own, so one buyer's address became another's too and every order of the second, shipping to
// other people, was forwarded to the first; and an order sent to the wrong buyer had its confirmation forwarded within
// seconds, before it was moved. The real page runs in Chromium (Playwright) against a pretend license worker: as the web
// version (the window, Settings and the Dashboard's notes), then as the desktop app with window.pvDesktop stubbed (the 10
// minutes before an order's emails go, and an address two buyers have going to neither). Sample names, addresses and keys only.
//   node .github/scripts/fwd-buyer.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have it (fwdSharers); a page named on the command line that doesn't is skipped.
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
if (!HTML.includes("function fwdSharers(")) {
  if (!process.argv[2]) { console.error(`${file} has no one-address-one-buyer rule (fwdSharers): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no one-address-one-buyer rule, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, get DESK(){ return DESK; }, get FWD(){ return FWD; }, CAN_FORWARD, FWD_NEW_MS, keepTypedLic, persist, render, renderLock, lock, refreshPremium, isPremiumOwner, openSendToBuyer, sentBuyersSectionHTML, closeAllLayers, forwardSharedMail, fwdAfterRun};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };

// ---- The pretend license worker ----
const LIC = "PVLT-TEST-TEST-TEST-TEST";
const SAM = "a1b2c3d4e5f60718", PAT = "b2c3d4e5f6071829", LAP = "c3d4e5f607182930", GONE = "d4e5f60718293041";
const BUYERS = [
  { id: SAM, user: "sam.sample", name: "Sam Sample", last4: "7Q2X" },
  { id: PAT, user: "pat.example", name: "Pat Example", last4: "K8M4" },
  { id: LAP, user: "", name: "Laptop", last4: "BSP5" },
];
const W = { shares: [], claims: [], dones: [], buyersWait: 0, shareWait: 0 };
const CORS = { "access-control-allow-origin": "*" };
const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
async function worker(route, req, u) {
  const m = req.method(), p = u.pathname, auth = req.headers().authorization || "";
  if (m === "OPTIONS") return route.fulfill({ status: 204, headers: Object.assign({ "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "authorization, content-type" }, CORS) });
  if (p === "/discord/ready") return json(route, 200, { ready: true });
  if (auth !== "Bearer " + LIC) return json(route, 401, { error: "license not recognized" });
  if (p === "/premium") return json(route, 200, { premium: true, owner: true });
  if (p === "/alerts/buyers") { if (W.buyersWait) await new Promise((r) => setTimeout(r, W.buyersWait)); return json(route, 200, { buyers: BUYERS }); }
  if (p === "/alerts/share" && m === "POST") {
    const body = JSON.parse(req.postData());
    W.shares.push(body);
    if (W.shareWait) await new Promise((r) => setTimeout(r, W.shareWait));
    return json(route, 200, { ok: true, sent: body.events.length, already: 0, updated: 0, bad: 0, other: 0, res: body.events.map(() => "sent"), bill: body.events.map(() => null) });
  }
  if (p === "/alerts/forward/claim") { const b = JSON.parse(req.postData()); W.claims.push(b); return json(route, 200, { claim: "cl" + W.claims.length, claimed: b.ids, done: [], busy: [] }); }
  if (p === "/alerts/forward/done") { W.dones.push(JSON.parse(req.postData())); return json(route, 200, { ok: true }); }
  if (p === "/alerts") return json(route, 200, { alerts: [], now: Date.now() });
  if (p === "/billing") return json(route, 200, { on: false });
  if (p === "/interests") return json(route, 200, { rev: 1, owner: true, items: [] });
  if (p === "/slots/limit") return json(route, 200, { limit: 60, stores: { target: 20, pokemoncenter: 20, costco: 20 }, base: 20, request: null, canRequest: true });
  if (p === "/alerts/sender") return json(route, 200, { status: "allowed" });
  if (p === "/submissions/status") return json(route, 200, { batches: {} });
  return json(route, 404, {});
}

const browser = await chromium.launch();
const errors = [];
async function context(init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
    if (u.origin === "https://license.fafoaco.com" || u.origin === "https://orbit-license.orbit-app.workers.dev") return worker(route, req, u);
    return route.fulfill({ status: 404, body: "" });
  });
  // The setup guide (1.9.145) doesn't ask here: its own test is walkthrough.test.mjs. Every toast is recorded.
  await ctx.addInitScript(() => {
    try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {}
    window.__toasts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains("toast")) window.__toasts.push(n.textContent.replace(/\s+/g, " ").trim()); })
      .observe(document, { childList: true, subtree: true });
  });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  return page;
}
let page;
const ev = (fn, arg) => page.evaluate(fn, arg);
const P = "#layers .layer:not([inert]) .panel";   // the window open now, not one fading out
const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());
const until = async (cond, what, ms = 10000) => { for (const t0 = Date.now(); !(await cond());) { if (Date.now() - t0 > ms) throw new Error("waited too long for " + what); await new Promise((r) => setTimeout(r, 25)); } };
const toasts = () => ev(() => window.__toasts.slice());
const emails = () => ev(() => JSON.parse(JSON.stringify(window.__t.S.settings.buyerEmails || {})));
const open = async (ids) => { await ev((ids) => window.__t.openSendToBuyer(new Set(ids)), ids); await page.waitForSelector(`${P} #sb-list .sb-row`); };
const pickBuyer = (id) => page.click(`${P} #sb-list input[value="${id}"]`);
const field = () => page.$eval(`${P} #sb-fwd`, (e) => ({ value: e.value, disabled: e.disabled, placeholder: e.placeholder }));
const err = () => page.$eval(`${P} #sb-fwd-err`, (e) => e.textContent.replace(/\s+/g, " ").trim());
const now = () => page.$eval(`${P} #sb-fwd-now`, (e) => (e.hidden ? "" : e.innerText.replace(/\s+/g, " ").trim()));
const closeAll = async () => { await ev(() => window.__t.closeAllLayers()); await page.waitForTimeout(350); };
// Orders and the buyers' forward addresses, as in the owner's vault: Laptop was saved with Pat's address, after Pat.
const seed = (inbox) => ev(({ SAM, PAT, LAP, GONE, inbox }) => {
  const S = window.__t.S, t = Date.now(), d = new Date().toISOString().slice(0, 10);
  const mk = (id, no, shipTo, addr, to, name) => Object.assign({ id, orderNo: no, store: "target", storeName: "Target", item: "Ditto Premium Collection", qty: "1", total: "$64.18", priceEach: "$59.99",
    shipTo, shipAddr: addr, status: "placed", stage: "placed", at: d, createdAt: t, inbox, updatedAt: t },
    to ? { shareTo: { id: to, name, by: "hand", at: t - 3600000 }, shareTold: { id: to, steps: { placed: 1 }, det: "" } } : {});
  S.orders.push(mk("o1", "902000000000101", "Pat Example", "2 Example Ave, Austin, TX 78702", PAT, "@pat.example · Pat Example"));
  S.orders.push(mk("o2", "902000000000102", "Robin Sample", "5 Other Rd, Tampa, FL 33602", LAP, "Laptop · License …BSP5"));
  S.orders.push(mk("o3", "902000000000103", "Casey Sample", "9 Third Ln, Columbus, OH 43215", ""));
  S.orders.push(mk("o4", "902000000000104", "Lee Sample", "7 Fourth Ct, Dallas, TX 75201", GONE, "@gone · Gone Buyer"));
  S.orders.push(mk("o5", "902000000000105", "Sam Sample", "3 Sample St, Austin, TX 78701", SAM, "@sam.old"));
  S.settings.buyerEmails = {
    [PAT]: { email: "pat.example@example.com", name: "@pat.example · Pat Example", at: t - 5 * 3600000 },
    [LAP]: { email: "Pat.Example@example.com", name: "Laptop · License …BSP5", at: t - 3600000 },
    [SAM]: { email: "sam.sample@example.com", name: "@sam.old", at: t - 7200000 },
    [GONE]: { email: "gone.buyer@example.com", name: "@gone · Gone Buyer", at: t - 7200000 },
  };
  window.__t.persist(); window.__t.render();
}, { SAM, PAT, LAP, GONE, inbox });

try {
  // ======================== The web version ========================
  page = await context();
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  // Its first focus lands on Master password a moment later: typing before it can lose what was typed (CI once timed out here).
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", "sample-pass-162"); await page.fill("#pw2", "sample-pass-162"); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { timeout: 30000 });
  await ev((lic) => window.__t.keepTypedLic(lic), LIC);
  await ev(() => window.__t.refreshPremium(true));
  await page.waitForFunction(() => window.__t.isPremiumOwner());
  await seed("orders.sample@example.com");

  await test("nothing can be typed before a buyer is picked; picking one shows that buyer's own address, and what was typed for one buyer never goes to another", async () => {
    await open(["o3"]);
    assert.deepEqual(await field(), { value: "", disabled: true, placeholder: "Pick a buyer first" });
    await pickBuyer(SAM);
    assert.deepEqual(await field(), { value: "sam.sample@example.com", disabled: false, placeholder: "Their email address (optional)" });
    await page.fill(`${P} #sb-fwd`, "someone.new@example.com");
    await pickBuyer(PAT);
    assert.equal((await field()).value, "pat.example@example.com", "Pat's own, not what was typed for Sam");
    assert.equal(await err(), "", "Pat's own address: not refused");
    assert.equal(await now(), "Laptop · License …BSP5 has this address too, so FAFO forwards neither buyer's emails there. Take it off the one it isn't for in Settings → Orders sent to buyers, or type @pat.example · Pat Example's own address.");
    await pickBuyer(SAM);
    assert.equal((await field()).value, "sam.sample@example.com", "Sam's saved one: what was typed went with the switch");
    assert.equal(await err(), "");
    await closeAll();
  });

  await test("another buyer's address is refused, in any case, +tag or Gmail spelling of it; Send saves nothing and sends nothing", async () => {
    await open(["o3"]);
    await pickBuyer(SAM);
    for (const typed of ["pat.example@example.com", "PAT.EXAMPLE@example.com", "pat.example+orders@example.com"]) {
      await page.fill(`${P} #sb-fwd`, typed);
      assert.equal(await err(), "That address already gets @pat.example · Pat Example's emails. Each buyer needs an address of their own: type @sam.sample · Sam Sample's, or leave it empty.", typed);
      assert.equal(await now(), "", "no change line while it's refused");
    }
    const before = await emails(), shares = W.shares.length;
    await page.click(`${P} #sb-send`);
    await page.waitForTimeout(400);
    assert.ok(await page.$(`${P} #sb-send`), "the window stays");
    assert.deepEqual(await emails(), before);
    assert.equal(W.shares.length, shares, "the order isn't sent either");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), "sb-fwd");
    // An address of their own: the error goes as it's typed.
    await page.fill(`${P} #sb-fwd`, "sam.other@example.com");
    assert.equal(await err(), "");
    await closeAll();
  });

  await test("a buyer saved with an address another buyer has too hears that neither is forwarded there, and isn't stopped sending", async () => {
    await open(["o3"]);
    await pickBuyer(LAP);
    assert.equal((await field()).value, "Pat.Example@example.com");
    assert.equal(await err(), "");
    assert.equal(await now(), "@pat.example · Pat Example has this address too, so FAFO forwards neither buyer's emails there. Take it off the one it isn't for in Settings → Orders sent to buyers, or type Laptop · License …BSP5's own address.");
    assert.equal(await page.$eval(`${P} #sb-send`, (e) => e.disabled), false);
    await closeAll();
  });

  await test("orders picked for more than one person: the window says so before Send", async () => {
    await open(["o1", "o2", "o3"]);
    assert.equal(await text(`${P} #sb-note`), "These 3 orders ship to 3 people: Pat Example (1), Robin Sample (1) and Casey Sample (1). Send each buyer only the ones that are theirs.");
    await closeAll();
    await open(["o3"]);
    assert.equal(await page.$eval(`${P} #sb-note`, (e) => e.hidden), true, "one person: nothing");
    await closeAll();
  });

  await test("changing or emptying a buyer's address says it's for every order sent to them, and who those ship to", async () => {
    await open(["o3"]);
    await pickBuyer(LAP);
    await page.fill(`${P} #sb-fwd`, "robin.sample@example.com");
    assert.equal(await err(), "");
    const shared = "@pat.example · Pat Example has Pat.Example@example.com too. Sending takes it off them as well, so it gets no one's emails, unless it's theirs: It's @pat.example · Pat Example's: their orders' emails go there";
    assert.equal(await now(), "Laptop · License …BSP5's emails go to Pat.Example@example.com now. Sending changes that for all 2 orders sent to them, which ship to Robin Sample and Casey Sample, and the emails already forwarded go to the new address too. " + shared);
    await page.fill(`${P} #sb-fwd`, "");
    assert.equal(await now(), "Sending stops forwarding Laptop · License …BSP5's emails to Pat.Example@example.com, for all 2 orders sent to them. " + shared);
    await page.fill(`${P} #sb-fwd`, "pat.example@EXAMPLE.com");
    assert.match(await now(), /^@pat\.example · Pat Example has this address too, so FAFO forwards neither/, "the same mailbox, respelled: still shared");
    await closeAll();
    // A buyer with no address yet, whose earlier orders ship to someone else.
    await ev((SAM) => { const S = window.__t.S; S.settings.buyerEmails = Object.fromEntries(Object.entries(S.settings.buyerEmails).filter(([k]) => k !== SAM)); }, SAM);
    await open(["o3"]);
    await pickBuyer(SAM);
    await page.fill(`${P} #sb-fwd`, "sam.sample@example.com");
    assert.equal(await now(), "Every order sent to @sam.sample · Sam Sample is forwarded there, the one sent before too, which ship to Casey Sample and Sam Sample.");
    await closeAll();
    await ev((SAM) => { const S = window.__t.S; S.settings.buyerEmails[SAM] = { email: "sam.sample@example.com", name: "@sam.old", at: Date.now() - 7200000 }; }, SAM);
  });

  await test("the buyer list dropping the buyer the window picked: the field empties and waits for a pick", async () => {
    W.buyersWait = 600;
    await open(["o4"]);
    assert.equal((await field()).value, "gone.buyer@example.com", "the buyer the order was sent to, while the list loads");
    await until(async () => (await field()).disabled, "the field to wait for a pick");
    assert.deepEqual(await field(), { value: "", disabled: true, placeholder: "Pick a buyer first" });
    W.buyersWait = 0;
    await closeAll();
  });

  await test("Send keeps when an address was set when only the buyer's name changed, and a new address starts now", async () => {
    const t0 = (await emails())[SAM].at;
    await open(["o5"]);
    assert.equal((await field()).value, "sam.sample@example.com");
    await page.click(`${P} #sb-send`);
    await until(async () => (await toasts()).some((x) => /Sent 1 order to @sam\.sample/.test(x)), "the toast");
    let e = (await emails())[SAM];
    assert.deepEqual([e.email, e.name, e.at], ["sam.sample@example.com", "@sam.sample · Sam Sample", t0], "the new name, the old time");
    assert.ok(!(await toasts()).some((x) => /in 10 minutes/.test(x)), "the web version forwards nothing itself");
    await open(["o5"]);
    await page.fill(`${P} #sb-fwd`, "sam.new@example.com");
    const before = Date.now();
    await page.click(`${P} #sb-send`);
    await until(async () => (await emails())[SAM].email === "sam.new@example.com", "the new address");
    e = (await emails())[SAM];
    assert.ok(e.at >= before, "a new address starts now");
    await ev((SAM) => { window.__t.S.settings.buyerEmails[SAM].email = "sam.sample@example.com"; window.__t.persist(); }, SAM);
  });

  await test("giving a buyer saved with a shared address one of their own takes the shared one off the other buyer too, unless it's ticked as theirs", async () => {
    const keep = await emails();
    for (const tick of [false, true]) {
      await ev((m) => { window.__t.S.settings.buyerEmails = m; window.__t.persist(); }, keep);
      await open(["o3"]);
      await pickBuyer(LAP);
      await page.fill(`${P} #sb-fwd`, "robin.sample@example.com");
      if (tick) { await page.check(`${P} #sb-fwd-keep`); await page.fill(`${P} #sb-fwd`, "robin.sample2@example.com"); assert.equal(await page.$eval(`${P} #sb-fwd-keep`, (e) => e.checked), true, "kept while typing"); }
      const before = Date.now(), t0 = (await toasts()).length;
      await page.click(`${P} #sb-send`);
      await until(async () => (await emails())[LAP] && /robin/.test((await emails())[LAP].email), "Laptop's new address");
      const e = await emails();
      assert.equal(!!e[PAT], tick, tick ? "ticked: Pat keeps it" : "not ticked: it's taken off Pat too");
      assert.ok(e[LAP].at >= before, "a new address starts now (its orders wait 10 minutes)");
      if (tick) assert.ok(e[PAT].at >= before, "Pat has it from now: their orders wait 10 minutes too");
      await until(async () => (await toasts()).length > t0, "the toast");
      const said = (await toasts()).slice(t0).join(" | ");
      if (tick) assert.doesNotMatch(said, /taken off/);
      else assert.match(said, /@pat\.example · Pat Example had Pat\.Example@example\.com too: it was taken off them as well, so their orders' emails aren't forwarded until you give them an address in Send to buyer\./);
      await closeAll();
    }
    await ev((m) => { window.__t.S.settings.buyerEmails = m; const o = window.__t.S.orders.find((x) => x.id === "o3"); delete o.shareTo; delete o.shareTold; window.__t.persist(); }, keep);
  });

  await test("Settings says how many orders each address gets and for how many people, and marks one that's another buyer's", async () => {
    const sec = await ev(() => { const d = document.createElement("div"); d.innerHTML = window.__t.sentBuyersSectionHTML().replace(/<br>/g, " "); return [...d.querySelectorAll(".sb-addrs")].pop().textContent.replace(/\s+/g, " ").trim(); });
    assert.match(sec, /@pat\.example · Pat Example pat\.example@example\.com · 1 order Not forwarded: Laptop · License …BSP5 has this address too, and FAFO forwards no one's emails to an address two buyers have\. Press × on the buyer it isn't for: the other keeps it\./);
    assert.match(sec, /Laptop · License …BSP5 Pat\.Example@example\.com · 1 order Not forwarded: @pat\.example · Pat Example has this address too/);
    assert.doesNotMatch(sec, /sam\.sample@example\.com[^@]*Not forwarded/, "Sam's own is forwarded");
    assert.equal(await ev((LAP) => { const d = document.createElement("div"); d.innerHTML = window.__t.sentBuyersSectionHTML(); return d.querySelector(`[data-act="share-fwd-forget"][data-id="${LAP}"]`).getAttribute("aria-label"); }, LAP), "Take Pat.Example@example.com off Laptop · License …BSP5");
    const lead = await ev(() => { const d = document.createElement("div"); d.innerHTML = window.__t.sentBuyersSectionHTML(); return d.textContent.replace(/\s+/g, " "); });
    assert.match(lead, /Each buyer's address gets the emails of every order sent to that buyer, and an address is one buyer's only:/);
    // Several people: the number shows.
    await ev(({ LAP }) => { const S = window.__t.S; S.orders.find((o) => o.id === "o3").shareTo = { id: LAP, name: "Laptop · License …BSP5", by: "hand", at: Date.now() - 3600000 }; }, { LAP });
    const two = await ev(() => { const d = document.createElement("div"); d.innerHTML = window.__t.sentBuyersSectionHTML(); return d.textContent.replace(/\s+/g, " "); });
    assert.match(two, /Pat\.Example@example\.com · 2 orders, shipping to 2 people/);
  });

  await test("the Dashboard's note on an order of a buyer whose address is another buyer's says its emails aren't forwarded, and why", async () => {
    await ev(() => window.__t.render());
    const tip = await page.$eval('#main .order[data-oid="o2"] .pill-seller', (e) => e.title);
    assert.match(tip, /Its emails aren't forwarded: @pat\.example · Pat Example has Pat\.Example@example\.com too, and FAFO forwards no one's emails to an address two buyers have\. Take it off the buyer it isn't for in Settings → Orders sent to buyers\./);
    const pat = await page.$eval('#main .order[data-oid="o1"] .pill-seller', (e) => e.title);
    assert.match(pat, /Its emails aren't forwarded: Laptop · License …BSP5 has pat\.example@example\.com too/);
  });
  await page.context().close();

  // ======================== The desktop app ========================
  page = await context(() => {
    const none = async () => null, noop = () => {};
    window.__desk = { find: [], forward: [] };
    window.pvDesktop = { version: 15, onSyncProgress: noop, onUpdateStatus: noop, updateInfo: none, checkForUpdates: none,
      setUpdateSource: none, restartToUpdate: none, appReady: noop, focusApp: noop, attention: noop, scanPromos: none,
      trashPromos: none, rescueSpam: none, listSpam: none, spamToInbox: none, trashOrderMail: none, testInbox: none,
      syncInbox: async () => ({ ok: true, emails: [], scanned: 0 }),
      findOrderMail: async (cfg, list, others, opts) => { window.__desk.find.push({ list: list.map((x) => x.no), others }); return { ok: true, found: list.map((x, i) => ({ id: x.no.slice(-12).padStart(24, "0"), no: [x.no], folder: "INBOX", uid: i + 1, uidValidity: "7", date: "" })) }; },
      forwardMail: async (cfg, items, to) => { window.__desk.forward.push({ ids: items.map((x) => x.id), to }); return { ok: true, sent: items.map((x) => x.id), failed: [], gone: [] }; } };
  });
  await page.addInitScript((k) => { try { if (!sessionStorage.getItem("fb-seeded")) { localStorage.setItem("pv-license", JSON.stringify({ key: k, list: null, src: "gh", checkedAt: 0 })); sessionStorage.setItem("fb-seeded", "1"); } } catch (e) {} }, LIC);
  await page.goto("https://app.fafoaco.com/");
  await page.waitForFunction(() => window.__t && window.__t.DESK === true);
  await page.waitForSelector("#lic-retry, #lic-key");
  await ev(() => window.__t.renderLock());
  await page.waitForSelector("#pw2");
  // As the web half: the first focus lands on Master password a moment later, and typing before it can lose what was typed (CI
  // timed out here on a slow runner).
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", "sample-pass-162"); await page.fill("#pw2", "sample-pass-162"); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { timeout: 30000 });
  await ev(() => window.__t.refreshPremium(true));
  await page.waitForFunction(() => window.__t.isPremiumOwner());
  assert.equal(await ev(() => window.__t.CAN_FORWARD), true);
  await ev(() => { const S = window.__t.S; S.inboxes.push({ id: "ib1", email: "orders.sample@example.com", password: "sample-app-pw", host: "imap.example.com", port: 993, provider: "custom", auto: false }); window.__t.persist(); });
  await seed("orders.sample@example.com");
  const desk = () => ev(() => JSON.parse(JSON.stringify(window.__desk)));

  await test("desktop: Send's toast says when the emails won't go: an address another buyer has too, an order from no inbox FAFO reads", async () => {
    let t = (await toasts()).length;
    await open(["o3"]);
    await pickBuyer(LAP);
    await page.click(`${P} #sb-send`);
    await until(async () => (await toasts()).length > t, "the toast");
    let said = (await toasts()).slice(t).join(" | ");
    assert.match(said, /Its emails aren't forwarded: @pat\.example · Pat Example has Pat\.Example@example\.com too\. Take it off the buyer it isn't for in Settings → Orders sent to buyers\./);
    assert.doesNotMatch(said, /in 10 minutes/);
    assert.equal(await ev(() => window.__t.FWD.picked.has("o3")), false, "nothing waits to go");
    await ev(() => { const S = window.__t.S, t = Date.now(); S.orders.push({ id: "o7", orderNo: "902000000000107", store: "target", storeName: "Target", item: "Ditto Premium Collection", qty: "1", total: "$64.18",
      shipTo: "Sam Sample", shipAddr: "3 Sample St, Austin, TX 78701", status: "placed", stage: "placed", at: new Date().toISOString().slice(0, 10), createdAt: t, inbox: "", updatedAt: t }); window.__t.persist(); });
    t = (await toasts()).length;
    await open(["o7"]); await pickBuyer(SAM); await page.click(`${P} #sb-send`);
    await until(async () => (await toasts()).length > t, "the toast");
    said = (await toasts()).slice(t).join(" | ");
    assert.match(said, /It didn't come to an inbox FAFO reads with its password, so its emails aren't forwarded\./);
    assert.doesNotMatch(said, /in 10 minutes/);
    assert.equal(await ev(() => window.__t.FWD.picked.has("o7")), false);
    // Some from no inbox FAFO reads, one from its inbox: the toast counts each.
    await ev(() => { const S = window.__t.S, t = Date.now(), d = new Date().toISOString().slice(0, 10);
      for (const [id, inbox] of [["o8", ""], ["o9", ""], ["o10", "orders.sample@example.com"]]) S.orders.push({ id, orderNo: "9020000000001" + id.slice(1).padStart(2, "0"), store: "target", storeName: "Target", item: "Ditto Premium Collection", qty: "1", total: "$64.18",
        shipTo: "Sam Sample", shipAddr: "3 Sample St, Austin, TX 78701", status: "placed", stage: "placed", at: d, createdAt: t, inbox, updatedAt: t });
      window.__t.persist(); });
    t = (await toasts()).length;
    await open(["o8", "o9", "o10"]); await pickBuyer(SAM); await page.click(`${P} #sb-send`);
    await until(async () => (await toasts()).length > t, "the toast");
    said = (await toasts()).slice(t).join(" | ");
    assert.match(said, /The emails of 1 of them go to sam\.sample@example\.com in 10 minutes, so you can still change the buyer\. 2 of them didn't come to an inbox FAFO reads with its password, so their emails aren't forwarded\./);
    assert.deepEqual(await ev(() => ["o8", "o9", "o10"].filter((id) => window.__t.FWD.picked.has(id))), ["o10"]);
    await ev(() => { const F = window.__t.FWD; F.picked.clear(); clearTimeout(F.after); F.after = null; F.afterAt = 0; window.__desk.find.length = 0; window.__desk.forward.length = 0; });
  });

  await test("desktop: an address two buyers have is forwarded for neither; × on the one it isn't for, and the other's go there", async () => {
    await ev(() => window.__t.forwardSharedMail());
    const d = await desk();
    const searched = d.find.flatMap((x) => x.list);
    assert.ok(searched.includes("902000000000105"), "Sam's: " + searched);
    assert.ok(!searched.includes("902000000000101") && !searched.includes("902000000000102"), "neither Pat's nor Laptop's order is even searched for: " + searched);
    assert.ok(!d.forward.some((x) => /pat\.example@example\.com/i.test(x.to)));
    // × on Laptop's row in Settings: the toast says Pat keeps it, and Pat's orders' emails go there.
    await ev(() => { window.__desk.find.length = 0; window.__desk.forward.length = 0; });
    const t = (await toasts()).length;
    await page.click('[data-act="settings"]');
    await page.click(`#s-sentbuyers [data-act="share-fwd-forget"][data-id="${LAP}"]`);
    await until(async () => (await toasts()).length > t, "the toast");
    assert.match((await toasts()).slice(t)[0], /^Laptop · License …BSP5's emails aren't forwarded any more\. @pat\.example · Pat Example keeps Pat\.Example@example\.com: their orders' emails go there from \d{1,2}:\d\d\s?[AP]M\.$/);
    await ev(() => window.__t.forwardSharedMail());
    assert.ok(!(await desk()).forward.some((x) => /pat\.example/i.test(x.to)), "Pat has it from now: their orders wait 10 minutes");
    await ev((PAT) => { window.__t.S.settings.buyerEmails[PAT].at -= 11 * 60000; }, PAT);
    await ev(() => window.__t.forwardSharedMail());
    assert.deepEqual((await desk()).forward.filter((x) => /pat\.example/i.test(x.to)).map((x) => x.to), ["pat.example@example.com"]);
    await page.click('#side [data-id="orders"]');
  });

  await test("desktop: Send forwards nothing for 10 minutes and says so; then the order's emails go, and a toast says what went", async () => {
    await ev(() => { window.__desk.find.length = 0; window.__desk.forward.length = 0; });
    const t = (await toasts()).length;
    await open(["o3"]);
    await pickBuyer(SAM);
    assert.match(await text(`${P} #sb-fwd + .hint`), /starting 10 minutes after you send, so you can still change the buyer/);
    await page.click(`${P} #sb-send`);
    await until(async () => (await toasts()).length > t, "the toast");
    assert.match((await toasts()).slice(t).join(" | "), /Sent 1 order to @sam\.sample · Sam Sample\. Its updates go there too\. Its emails go to sam\.sample@example\.com in 10 minutes, so you can still change the buyer\./);
    await page.waitForTimeout(600);
    assert.deepEqual((await desk()).find, [], "nothing searched for yet");
    const f = await ev(() => { const F = window.__t.FWD; return { picked: [...F.picked.keys()], after: !!F.after, wait: F.afterAt - Date.now() }; });
    assert.deepEqual(f.picked, ["o3"]);
    assert.ok(f.after && f.wait > 9 * 60000 && f.wait <= 10 * 60000, JSON.stringify(f));
    // A normal run meanwhile leaves it too.
    await ev(() => window.__t.forwardSharedMail());
    assert.ok(!(await desk()).find.flatMap((x) => x.list).includes("902000000000103"));
    // The 10 minutes are up.
    const t2 = (await toasts()).length;
    await ev(() => { const S = window.__t.S, F = window.__t.FWD; S.orders.find((o) => o.id === "o3").shareTo.at -= 11 * 60000; for (const p of F.picked.values()) p.until = Date.now() - 1; clearTimeout(F.after); F.after = null; });
    await ev(() => window.__t.fwdAfterRun());
    await until(async () => (await desk()).forward.some((x) => x.to === "sam.sample@example.com"), "the forward");
    assert.ok((await desk()).find.some((x) => x.list.includes("902000000000103")));
    await until(async () => (await toasts()).slice(t2).some((x) => /Forwarded 1 email to sam\.sample@example\.com\./.test(x)), "the toast saying what went");
    assert.equal(await ev(() => window.__t.FWD.picked.size), 0);
  });

  await test("desktop: an order moved to another buyer within its 10 minutes sends the first buyer nothing", async () => {
    await ev(() => { window.__desk.find.length = 0; window.__desk.forward.length = 0; });
    await ev(() => { const S = window.__t.S, t = Date.now(); S.orders.push({ id: "o6", orderNo: "902000000000106", store: "target", storeName: "Target", item: "Ditto Premium Collection", qty: "1", total: "$64.18",
      shipTo: "Jo Sample", shipAddr: "8 Eighth St, Austin, TX 78704", status: "placed", stage: "placed", at: new Date().toISOString().slice(0, 10), createdAt: t, inbox: "orders.sample@example.com", updatedAt: t }); window.__t.persist(); });
    await open(["o6"]); await pickBuyer(SAM); await page.click(`${P} #sb-send`);
    await until(async () => (await ev(() => window.__t.FWD.picked.has("o6"))), "the pick");
    await page.waitForTimeout(300);
    await open(["o6"]); await pickBuyer(PAT); await page.click(`${P} #sb-send`);
    await until(async () => (await ev(() => { const o = window.__t.S.orders.find((x) => x.id === "o6"); return o.shareTold && o.shareTold.id; })) === PAT, "sent to Pat");
    // Both buyers' 10 minutes are up; the order is Pat's.
    await ev(() => { const S = window.__t.S, F = window.__t.FWD; S.orders.find((o) => o.id === "o6").shareTo.at -= 11 * 60000; for (const p of F.picked.values()) p.until = Date.now() - 1; clearTimeout(F.after); F.after = null; });
    await ev(() => window.__t.fwdAfterRun());
    await until(async () => (await desk()).forward.some((x) => x.ids.length && x.to === "pat.example@example.com"), "Pat's forward");
    await page.waitForTimeout(300);
    assert.ok(!(await desk()).forward.some((x) => x.to === "sam.sample@example.com"), "Sam got nothing");
  });

  await test("desktop: locking forgets the orders waiting for their 10 minutes, also while Send's orders are still going", async () => {
    await open(["o3"]); await pickBuyer(SAM); await page.click(`${P} #sb-send`);
    await until(async () => (await ev(() => window.__t.FWD.picked.size)) > 0, "a pick");
    // A second Send whose request is still out when the vault locks: no error, no toast, nothing more.
    W.shareWait = 1200;
    const t = (await toasts()).length, n = W.shares.length;
    await open(["o3", "o1"]); await pickBuyer(SAM); await page.click(`${P} #sb-send`);
    await until(async () => W.shares.length > n, "the request");
    await ev(() => window.__t.lock());
    await page.waitForTimeout(1600);
    W.shareWait = 0;
    assert.deepEqual(await ev(() => ({ n: window.__t.FWD.picked.size, after: window.__t.FWD.after })), { n: 0, after: null });
    assert.equal((await toasts()).length, t, "no toast over the lock screen");
  });

  assert.deepEqual(errors, []);
  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
