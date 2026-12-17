// Tests the seller's master list in the newest page (index-X.Y.Z.html), from 1.9.171 (the owner's request, 2026-12-12: "every
// time a buyer pull a profile back or submits a new profile then a new master list is automatically created and be send to
// my discord"; built in the owner's own FAFO, posted once things go quiet, approved slots only, Costco first). The real page
// runs in Chromium (Playwright), as the web version at app.fafoaco.com, on a vault made with Use this browser only, against a
// pretend license worker. It checks the owner's Settings → Master list (a collecting key to send, on, off, waiting buyers, the
// time it posts at), the five files it builds from sealed batches (Stellar's profiles exactly as the worker's stellarFromCsv
// writes them, Hayha's as hayhaFromCsv, the logins, Stellar's account and IMAP lists), pulled slots left out, a slot sent
// twice kept once, the post once things are quiet and Post now, and a buyer's FAFO sending its approved Costco slots from
// before (only those, sealed for the owner's key, once until they change) with the note on its Submit page. Sample data only.
//   node .github/scripts/master-list.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have masterBuild; a page named on the command line that doesn't is skipped.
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
if (!/async function masterBuild\(/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no masterBuild (the master list): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no masterBuild, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, renderMain, keepTypedLic, refreshPremium, isPremiumOwner, masterRefresh, masterBuild, masterPostNow,"
  + " masterBackfill, masterHash, sealSubmission, keyIdOf, SLOT_COLS, MASTER, MASTERB, queuePulls, flushPulls, storeGroups, masterDeviceVid, get UI(){ return UI; },"
  + " openSubmissionAny, lock, LOCAL_SETTINGS, masterChanges: typeof masterChanges === 'function' ? masterChanges : null,"
  + " masterChangeFiles: typeof masterChangeFiles === 'function' ? masterChangeFiles : null,"
  + " masterChangesTextT: typeof masterChangesText === 'function' ? masterChangesText : null};" + END);
// The changes since the last list and the files by bot in Settings (the owner, 2026-12-13): in the page from masterChanges.
const CHANGES = /function masterChanges\(/.test(HTML);
// The changes-only Hayha and Stellar files (the owner, 2026-12-15: "create a new list so I can add those account individual").
const CHGFILES = /function masterChangeFiles\(/.test(HTML);
// A list per store (page 1.9.173, the owner's request, 2026-12-14: "Create a master list for Pokémon center and target"):
// Target's and Pokémon Center's as Stellar and Valor files, each posted on its own, with a switch in Settings.
const STORES = /const MASTER_LISTS = /.test(HTML);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

// The license worker's Costco files, read from license-worker/src/index.js (it imports cloudflare:sockets, so it doesn't load
// in node) and run as they are.
const WSRC = readFileSync(join(root, "license-worker", "src", "index.js"), "utf8");
const fnSrc = (name) => { const i = WSRC.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, "the worker's " + name); return WSRC.slice(i, WSRC.indexOf("\n}\n", i) + 3); };
const constSrc = (name) => { const i = WSRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, "the worker's " + name); return WSRC.slice(i, WSRC.indexOf(";\n", i) + 2); };
const workerHayha = new Function([fnSrc("parseCsv"), constSrc("COUNTRIES"), constSrc("US_STATES"), constSrc("CA_PROVINCES"), constSrc("placeName"),
  constSrc("aycdState"), constSrc("HAYHA_NORM"), fnSrc("hayhaStateCode"), fnSrc("hayhaPhone"), fnSrc("hayhaFromCsv"), "return hayhaFromCsv;"].join("\n"))();
const workerStellar = new Function([fnSrc("parseCsv"), constSrc("US_STATES"), constSrc("CA_PROVINCES"), constSrc("AYCD_CARD"), constSrc("HAYHA_NORM"),
  fnSrc("hayhaStateCode"), fnSrc("hayhaPhone"), constSrc("STELLAR_TYPES"), fnSrc("stellarFromCsv"), "return stellarFromCsv;"].join("\n"))();

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const LIC = "PVLT-TEST-TEST-TEST-TEST";
const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const MIN = 60000;

// ---- Sample slots (made-up people, test card numbers), as a Costco batch's slots CSV and the page's AYCD list carry them.
const COLS = ["profile_name", "first_name", "last_name", "email", "phone_num", "cc_number", "cc_exp_month", "cc_exp_year", "cc_cvv",
  "shipping_street", "shipping_street_2", "shipping_city", "shipping_state", "shipping_zip_code", "shipping_country",
  "billing_first_name", "billing_last_name", "billing_street", "billing_street_2", "billing_city", "billing_state", "billing_zip_code", "billing_country"];
const cell = (v) => /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
const csvOf = (rows) => [COLS.join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n");
const R = {
  c1: ["Sam C1", "Sam", "Sample", "sam.c1@example.com", "(512) 555-0101", "4111 1111 1111 1111", "07", "2031", "123", "1 Warehouse Way", "", "Austin", "TX", "78701", "US",
    "Sam", "Sample", "1 Warehouse Way", "", "Austin", "TX", "78701", "US"],
  c2: ["Sam C2", "Sam", "Sample", "sam.c2@example.com", "+1 416-555-0199", "378282246310005", "3", "31", "1234", "1 Maple Rd", "", "Toronto", "Ontario", "M5V 2T6", "CA",
    "Pat", "Payer", "9 Bill Rd", "Suite 5", "Dallas", "TX", "75201", "US"],
  c3: ["Sam C3", "Sam", "Sample", "sam.c3@example.com", "512-555-0103", "5555555555554444", "12", "2029", "321", "3 Bulk Blvd", "Apt 9", "Austin", "Texas", "78702", "US",
    "Sam", "Sample", "3 Bulk Blvd", "Apt 9", "Austin", "Texas", "78702", "US"],
  c1b: ["Sam C1", "Sam", "Sample", "sam.c1@example.com", "(512) 555-0101", "6011111111111117", "08", "2032", "456", "11 Warehouse Way", "", "Austin", "TX", "78701", "US",
    "Sam", "Sample", "11 Warehouse Way", "", "Austin", "TX", "78701", "US"],
  a1: ["Alex A1", "Alex", "Sample", "alex.a1@example.com", "2125550111", "4242424242424242", "1", "2030", "999", "5 Test Ave", "", "New York", "NY", "10001", "US",
    "Alex", "Sample", "5 Test Ave", "", "New York", "NY", "10001", "US"],
};
const place = (name, email, line1, line2, postCode, city, country, state) => ({ name, email, phone: "", line1, line2, line3: "", postCode, city, country, state });
const AY = {
  c1: { name: "Sam C1", notes: "", billingAddress: place("Sam Sample", "sam.c1@example.com", "1 Warehouse Way", "", "78701", "Austin", "United States", "Texas"),
    shippingAddress: place("Sam Sample", "sam.c1@example.com", "1 Warehouse Way", "", "78701", "Austin", "United States", "Texas"),
    paymentDetails: { nameOnCard: "Sam Q Sample", cardType: "Visa", cardNumber: "4111111111111111", cardExpMonth: "07", cardExpYear: "2031", cardCvv: "123" },
    sameBillingAndShippingAddress: true, onlyCheckoutOnce: true, matchNameOnCardAndAddress: false },
  c2: { name: "Sam C2", notes: "", billingAddress: place("Pat Payer", "sam.c2@example.com", "9 Bill Rd", "Suite 5", "75201", "Dallas", "United States", "Texas"),
    shippingAddress: place("Sam Sample", "sam.c2@example.com", "1 Maple Rd", "", "M5V 2T6", "Toronto", "Canada", "Ontario"),
    paymentDetails: { nameOnCard: "Pat Payer", cardType: "Amex", cardNumber: "378282246310005", cardExpMonth: "03", cardExpYear: "2031", cardCvv: "1234" },
    sameBillingAndShippingAddress: false, onlyCheckoutOnce: false, matchNameOnCardAndAddress: true },
  c3: { name: "Sam C3", notes: "", billingAddress: place("Sam Sample", "sam.c3@example.com", "3 Bulk Blvd", "Apt 9", "78702", "Austin", "United States", "Texas"),
    shippingAddress: place("Sam Sample", "sam.c3@example.com", "3 Bulk Blvd", "Apt 9", "78702", "Austin", "United States", "Texas"),
    paymentDetails: { nameOnCard: "S Sample", cardType: "MasterCard", cardNumber: "5555555555554444", cardExpMonth: "12", cardExpYear: "2029", cardCvv: "321" },
    sameBillingAndShippingAddress: true, onlyCheckoutOnce: false, matchNameOnCardAndAddress: false },
};
// Logins with their inbox access, as Costco's logins file has them: a Gmail inbox (its app password in fours in Stellar's
// IMAP list), a Yahoo inbox, an inbox on a server FAFO doesn't know (left out of Stellar's IMAP list), and none.
const L = {
  c1: "sam.c1@example.com:::Costco-Pw-1:::sam.inbox@gmail.com:::abcdefghijklmnop",
  c2: "sam.c2@example.com::: Costco;Pw 2:::sam.inbox@gmail.com:::abcdefghijklmnop",
  c3: "sam.c3@example.com:::Costco-Pw-3:::sam.c3@example.net:::Other-App-Pw",
  c1b: "sam.c1@example.com:::Costco-Pw-1b:::sam.y@yahoo.com:::yahooapppassword1",
  a1: "alex.a1@example.com:::Alex\"Pw::::::",
};
const BID_SAM = "aaaaaaaaaaaaaaaa", BID_ALEX = "bbbbbbbbbbbbbbbb";

// ---- The pretend license worker.
const W = { pulls: [], owner: true, st: null, feed: null, snap: null, feeds: 0, feedFail: 0, feedDelay: 0, postDelay: 0, posts: [], postAnswer: null, keyOffers: [], onPosts: [], statusGets: 0, bf: { on: false }, bfGets: 0, bfPosts: [] };
const SINCE = Date.now() - 60 * MIN;   // when the list began, as the worker keeps it (the same in every status)
const statusOf = (o = {}) => Object.assign({ on: true, off: false, pub: null, keyId: null, since: SINCE, now: Date.now(), changedAt: 0, postedUpTo: 0,
  postedAt: 0, postedSlots: 0, postedBuyers: 0, items: 0, buyers: 0, waiting: [] }, o);
async function worker(route, req, u) {
  const p = u.pathname, m = req.method(), auth = req.headers().authorization || "";
  if (auth !== "Bearer " + LIC) return json(route, 401, { error: "license not recognized" });
  if (p === "/premium") return json(route, 200, { premium: W.owner, owner: W.owner });
  if (p === "/billing") return json(route, 200, { on: false });
  if (p === "/slots/limit") return json(route, 200, { limit: 20, stores: { target: 20, pokemoncenter: 20, costco: 20 }, base: 20, request: null, canRequest: true, discord: "sam_sample" });
  if (p === "/master/status") { W.statusGets++; return W.owner ? json(route, 200, W.st) : json(route, 403, { error: "only your FAFO" }); }
  if (p === "/master/feed") { W.feeds++; if (W.feedDelay) await new Promise((r) => setTimeout(r, W.feedDelay)); if (W.feedFail > 0) { W.feedFail--; return json(route, 500, {}); } const fs = u.searchParams.get("store") || "costco", fd = (W.feedBy && W.feedBy[fs]) || W.feed;
    return W.owner ? json(route, 200, fd && Object.assign({ snap: fs === "costco" ? W.snap : (W.snapBy || {})[fs] || null }, fd)) : json(route, 403, {}); }
  if (p === "/master/post" && m === "POST") {
    const body = JSON.parse(req.postData());
    W.posts.push(body);
    if (W.postDelay) await new Promise((r) => setTimeout(r, W.postDelay));
    const a = W.postAnswer || [200, { ok: true, posted: true }]; W.postAnswer = null;
    // The last list's record goes only with a post that went, as the worker keeps it.
    if (a[1] && a[1].posted && body.snap) { if (body.store && body.store !== "costco") (W.snapBy = W.snapBy || {})[body.store] = body.snap; else W.snap = body.snap; }
    return json(route, a[0], a[1]);
  }
  if (p === "/master/on" && m === "POST") { const b = JSON.parse(req.postData()); W.onPosts.push(b); W.st.off = !b.on; W.st.on = b.on; return json(route, 200, { ok: true, on: b.on }); }
  if (p === "/submit/key" && m === "POST") { const b = JSON.parse(req.postData()); W.keyOffers.push(b); return json(route, 200, { status: "pending" }); }
  if (p === "/master/backfill" && m === "GET") { W.bfGets++; return json(route, 200, W.bf); }
  if (p === "/pull" && m === "POST") { W.pulls.push(JSON.parse(req.postData())); return json(route, 200, { ok: true, forwarded: true, id: W.pulls.at(-1).batch }); }
  if (p === "/master/backfill" && m === "POST") { W.bfPosts.push(JSON.parse(req.postData())); return json(route, 200, { ok: true }); }
  return json(route, 404, {});
}

// The buyer side's owner key: the test holds its private half, to open what a buyer's FAFO sends.
const ECDH = { name: "ECDH", namedCurve: "P-256" };
const ownerPair = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
const ownerPub = Buffer.from(await crypto.subtle.exportKey("raw", ownerPair.publicKey)).toString("base64url");
const openSealed = async (code) => {
  const [tag, e, i, c] = code.split(".");
  assert.equal(tag, "PVSUB1");
  const epk = Buffer.from(e, "base64url");
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", epk, ECDH, false, []) }, ownerPair.privateKey, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: epk, info: new TextEncoder().encode("profile-vault-submission-v1") }, hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(i, "base64url") }, key, Buffer.from(c, "base64url"))));
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route("**/*", async (route) => {
  const req = route.request(), u = new URL(req.url());
  if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
  if (u.origin === "https://license.fafoaco.com" || u.origin === "https://orbit-license.orbit-app.workers.dev") return worker(route, req, u);
  return route.fulfill({ status: 404, body: "" });
});
await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const ev = (fn, arg) => page.evaluate(fn, arg);
const sec = () => page.$eval("#s-master", (e) => e.textContent.replace(/\s+/g, " ").trim());
const lastToast = () => page.$$eval("#toasts .toast", (els) => els.map((e) => e.textContent).join(" | "));
const refresh = () => ev(() => window.__t.masterRefresh());
const seal = (payload, pub) => ev(([payload, pub]) => window.__t.sealSubmission(pub || window.__t.S.share.pub, payload), [payload, pub]);
const hashOf = (bid, name) => ev(([b, n]) => window.__t.masterHash(b, n), [bid, name]);

console.log(`The master list in ${file.split(/[\\/]/).pop()}`);
try {
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", "sample-pass-171"); await page.fill("#pw2", "sample-pass-171"); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  W.st = statusOf();
  await ev((lic) => { const T = window.__t; T.keepTypedLic(lic); T.persist(); }, LIC);
  await ev(() => window.__t.refreshPremium(true));
  await page.waitForFunction(() => window.__t.isPremiumOwner());

  await test("the owner's Settings: Master list asks for a collecting key, makes one and sends it to Discord to confirm", async () => {
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#s-master");
    assert.match(await sec(), /Master list .*Checking…/);
    assert.equal(await page.locator('[data-act="set-jump"][data-id="s-master"]').count(), 1, "in the Settings menu");
    await refresh();
    assert.match(await sec(), /It needs a collecting key, a lock only this FAFO can open\. Turn it on to make one and send it to your Discord channel, where you confirm it once\./);
    await page.click('#s-master [data-act="master-key"]');
    await page.waitForFunction(() => /confirm key ID/.test(document.getElementById("s-master").textContent));
    const [pub, id] = await ev(async () => [window.__t.S.share.pub, await window.__t.keyIdOf(window.__t.S.share.pub)]);
    assert.deepEqual(W.keyOffers.map((x) => x.pub), [pub], "this vault's new key");
    assert.match(await sec(), new RegExp(`Now open your Discord channel and confirm key ID ${id}\\. The master list starts once it's confirmed\\..*Send it again`));
    assert.match(await lastToast(), new RegExp(`Sent\\. Confirm key ID ${id} in your Discord channel\\.`));
    // Another key confirmed on the license server (another FAFO's).
    W.st = statusOf({ pub: "B" + (pub[1] === "C" ? "D" : "C") + pub.slice(2), keyId: "ABCD-1234" });
    await ev(() => { window.__t.MASTER.offered = ""; });
    await refresh();
    assert.match(await sec(), /The license server keeps batches for another collecting key \(ID ABCD-1234\)\. Send this FAFO's key to your Discord channel and confirm it there to use it here\..*Send my key to Discord/);
  });

  let pub;
  await test("on: the last post, when the next one goes, and buyers with slots from before who haven't opened FAFO", async () => {
    pub = await ev(() => window.__t.S.share.pub);
    W.st = statusOf({ pub, keyId: "X", waiting: ["@yuri", "@ned.sample_x"] });
    await refresh();
    const s = await sec();
    assert.match(s, STORES ? /● On.*Costco's list: nothing posted yet\./ : /● On · nothing posted yet/);
    assert.match(s, /From before the master list ?Waiting on 2 buyers who haven't opened FAFO since: @yuri and @ned\.sample_x\. Their approved Costco slots join the list the next time they open FAFO\./);
    assert.match(s, /Post now.*Turn off/);
    const now = Date.now();
    W.st = statusOf({ pub, now, changedAt: now - 2 * MIN, postedUpTo: now - 30 * MIN, postedAt: now - 29 * MIN, postedSlots: 12, postedBuyers: 3 });
    await refresh();
    assert.match(await sec(), STORES ? /● On.*Costco's list: 12 approved slots from 3 buyers, posted to your channel today at .*Changes since: posts at .* if nothing else changes\./
      : /● On · last posted today at .* · 12 slots from 3 buyers.*Changes since: posts at .* if nothing else changes\./);
    assert.equal(W.posts.length, 0, "not quiet for 5 minutes yet: nothing posted");
  });

  // The feed: Sam's batch (C1, C2 pulled after it, C3), Alex's slots from before (no AYCD list), Sam's later batch sending C1
  // again with another card (the newer one counts), a batch for another key (not opened), and a pull from before Alex's.
  let feed, built;
  await test("the five files: Stellar's and Hayha's profiles as the worker writes Costco's, named after the buyer, with pulled slots left out and a slot sent twice kept once", async () => {
    const other = await ev(async () => { const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
      const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)); return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); });
    const g = (rows, aycd, logins) => ({ store: "Costco", storeKey: "costco", csv: csvOf(rows.map((k) => R[k])), aycd: aycd ? rows.map((k) => AY[k]) : null, logins: rows.map((k) => L[k]).join("\r\n") });
    feed = { on: true, pub, changedAt: Date.now() - 6 * MIN, items: [
      { id: "b1", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 1000, sealed: await seal({ v: 1, kind: "batch", groups: [g(["c1", "c2", "c3"], true)] }) },
      { id: "bf:x", kind: "backfill", bid: BID_ALEX, label: "@alex.sample", at: 2000, max: 20, sealed: await seal({ v: 1, kind: "backfill", groups: [g(["a1"], false)] }) },
      { id: "b3", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 3000, sealed: await seal({ v: 1, kind: "batch", groups: [{ store: "Costco", storeKey: "costco", csv: csvOf([R.c1b]), aycd: null, logins: L.c1b }] }) },
      { id: "b4", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 3500, sealed: await seal({ v: 1, kind: "batch", groups: [g(["c3"], true)] }, other) },
    ], pulls: [{ bid: BID_SAM, h: await hashOf(BID_SAM, "  sam   C2 "), b: "b1", at: 2500 }, { bid: BID_ALEX, h: await hashOf(BID_ALEX, "Alex A1"), b: "", at: 1500 }] };
    built = await ev((f) => window.__t.masterBuild(f), feed);
    assert.deepEqual([built.slots, built.buyers, built.unread, built.noHost], [3, 2, 1, 1]);
    assert.deepEqual(built.files.map((f) => f.name), ["master-costco-profile-hayha.Hayha", "master-costco-logins.txt", "master-costco-profile-stellar.json",
      "master-costco-accounts-stellar.csv", "master-costco-imap-stellar.csv"], "Hayha first, then Stellar (2026-12-15)");
    const F = Object.fromEntries(built.files.map((f) => [f.name, f.text]));
    // In buyer order (alex.sample, then sam_sample), each buyer's slots in the order they came: Alex A1, Sam C3, then Sam C1
    // from the later batch. Sam C2 was pulled after its batch; Alex A1's pull was before his slots from before were sent.
    const one = (row, ay) => [csvOf([row]), ay ? [ay] : null];
    const want = [["alex.sample - Alex A1", ...one(R.a1, null)], ["sam_sample - Sam C3", ...one(R.c3, AY.c3)], ["sam_sample - Sam C1", ...one(R.c1b, null)]];
    const stellar = want.map(([name, csv, ay]) => Object.assign(JSON.parse(workerStellar(csv, ay))[0], { profileName: name }));
    assert.equal(F["master-costco-profile-stellar.json"], JSON.stringify(stellar, null, 2), "exactly as the worker's stellarFromCsv, the profile named after its buyer");
    const ids = (t) => JSON.parse(t).map((x) => Object.assign(x, { groupId: "G", id: "I" }));
    const hayha = want.map(([name, csv, ay]) => Object.assign(JSON.parse(workerHayha(csv, ay, () => "I"))[0], { name, groupId: "G" }));
    assert.deepEqual(ids(F["master-costco-profile-hayha.Hayha"]), hayha, "as the worker's hayhaFromCsv");
    const h = JSON.parse(F["master-costco-profile-hayha.Hayha"]);
    assert.equal(new Set(h.map((x) => x.groupId)).size, 1, "one Hayha group");
    assert.equal(new Set(h.map((x) => x.id)).size, 3);
    assert.ok(!F["master-costco-profile-stellar.json"].endsWith("\n") && !F["master-costco-profile-hayha.Hayha"].endsWith("\n"));
    assert.equal(F["master-costco-logins.txt"], [L.a1, L.c3, L.c1b].join("\r\n"), "Hayha's logins, in the same order");
    assert.equal(F["master-costco-accounts-stellar.csv"], "email;password\r\nalex.a1@example.com;\"Alex\"\"Pw\"\r\nsam.c3@example.com;Costco-Pw-3\r\nsam.c1@example.com;Costco-Pw-1b",
      "Stellar's account list: semicolons, a quote doubled in quotes, CRLF, nothing at the end");
    assert.equal(F["master-costco-imap-stellar.csv"], "host;email;password;name;status\r\nimap.mail.yahoo.com:993;sam.y@yahoo.com;yahooapppassword1;sam.y@yahoo.com;Ready",
      "Stellar's IMAP list: only inboxes on a known server (example.net's left out, counted)");
  });

  await test("Stellar's lists quote a cell with a semicolon, a quote or a space at either end, give each inbox once, and a Gmail app password in fours", async () => {
    const g = { store: "Costco", storeKey: "costco", csv: csvOf([R.c1, R.c2]), aycd: [AY.c1, AY.c2], logins: [L.c1, L.c2].join("\r\n") };
    const out = await ev((f) => window.__t.masterBuild(f), { on: true, pub, changedAt: 1, pulls: [],
      items: [{ id: "b9", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 1, sealed: await seal({ v: 1, kind: "batch", groups: [g] }) }] });
    const F = Object.fromEntries(out.files.map((f) => [f.name, f.text]));
    assert.equal(F["master-costco-accounts-stellar.csv"], "email;password\r\nsam.c1@example.com;Costco-Pw-1\r\nsam.c2@example.com;\" Costco;Pw 2\"");
    assert.equal(F["master-costco-imap-stellar.csv"], "host;email;password;name;status\r\nimap.gmail.com:993;sam.inbox@gmail.com;abcd efgh ijkl mnop;sam.inbox@gmail.com;Ready");
    assert.equal(JSON.parse(F["master-costco-profile-stellar.json"])[0].payment.cardName, "Sam Q Sample", "the page's own name on card");
    assert.equal(out.noHost, 0);
  });

  await test("a slot with no store login keeps its place in the logins and the account list (its email, the rest empty)", async () => {
    const g = { store: "Costco", storeKey: "costco", csv: csvOf([R.c3, R.c2]), aycd: null, logins: L.c3 };   // C2 waiting for its login
    const out = await ev((f) => window.__t.masterBuild(f), { on: true, pub, changedAt: 1, pulls: [], items: [
      { id: "b1", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 1, sealed: await seal({ v: 1, kind: "batch", groups: [g] }) },
      { id: "bf:y", kind: "backfill", bid: "cccccccccccccccc", label: "@zed", at: 2, max: 20, sealed: await seal({ v: 1, kind: "backfill", groups: [{ store: "Costco", storeKey: "costco", csv: csvOf([R.a1]), aycd: null, logins: L.a1 }] }) }] });
    const F = Object.fromEntries(out.files.map((f) => [f.name, f.text]));
    assert.deepEqual(JSON.parse(F["master-costco-profile-stellar.json"]).map((x) => x.profileName), ["sam_sample - Sam C3", "sam_sample - Sam C2", "zed - Alex A1"]);
    assert.equal(F["master-costco-logins.txt"], [L.c3, "sam.c2@example.com:::::::::", L.a1].join("\r\n"), "a line per profile, in order");
    assert.equal(F["master-costco-accounts-stellar.csv"], "email;password\r\nsam.c3@example.com;Costco-Pw-3\r\nsam.c2@example.com;\r\nalex.a1@example.com;\"Alex\"\"Pw\"");
  });

  await test("only Costco slots, only what the item says it is, at most a buyer's Costco slot limit from before, and each buyer under one name", async () => {
    const tg = { store: "Target", storeKey: "target", csv: csvOf([R.c1]), aycd: null, logins: L.c1 };
    const co = (rows) => ({ store: "Costco", storeKey: "costco", csv: csvOf(rows.map((k) => R[k])), aycd: null, logins: rows.map((k) => L[k]).join("\r\n") });
    const out = await ev((f) => window.__t.masterBuild(f), { on: true, pub, changedAt: 1, pulls: [], items: [
      // A key made by hand: its backfill was named by its license, its batch by the name it typed; one name for both.
      { id: "bf:h", kind: "backfill", bid: BID_ALEX, label: "license …ABCD", at: 1, max: 1, sealed: await seal({ v: 1, kind: "backfill", groups: [co(["a1", "c3"]), tg] }) },
      { id: "b2", kind: "batch", bid: BID_ALEX, label: "Hand Typed", at: 2, sealed: await seal({ v: 1, kind: "batch", groups: [co(["c2"])] }) },
      { id: "b3", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 3, sealed: await seal({ v: 1, kind: "backfill", groups: [co(["c1"])] }) },   // not what it says
    ] });
    assert.deepEqual(JSON.parse(out.files.find((f) => f.name === "master-costco-profile-stellar.json").text).map((x) => x.profileName), ["Hand Typed - Alex A1", "Hand Typed - Sam C2"], "Target left out, one over the limit left out");
    assert.deepEqual([out.over, out.unread], [1, 1]);
  });

  await test("a pull drops the copy it names (by the batch it went out in), whenever it arrives; one with no batch (an older FAFO) by time", async () => {
    const co = (rows, bats) => ({ store: "Costco", storeKey: "costco", csv: csvOf(rows.map((k) => R[k])), aycd: null, logins: rows.map((k) => L[k]).join("\r\n"), ...(bats ? { bats } : {}) });
    const out = await ev((f) => window.__t.masterBuild(f), { on: true, pub, changedAt: 1, items: [
      // A backfill whose C1 went out in bOld (pulled) and C3 in bNew (sent again after a pull of its bX copy).
      { id: "bf:z", kind: "backfill", bid: BID_SAM, label: "@sam_sample", at: 9000, max: 20, sealed: await seal({ v: 1, kind: "backfill", groups: [co(["c1", "c3"], ["bOld", "bNew"])] }) },
      // Alex's batch b9; a pull of his earlier copy (b8) that arrives later doesn't drop it.
      { id: "b9", kind: "batch", bid: BID_ALEX, label: "@alex.sample", at: 1000, sealed: await seal({ v: 1, kind: "batch", groups: [co(["a1"])] }) },
      // Another of Sam's, and a pull with no batch after it (an older FAFO): dropped by time.
      { id: "b7", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 1000, sealed: await seal({ v: 1, kind: "batch", groups: [co(["c2"])] }) },
    ], pulls: [{ bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C1"), b: "bOld", at: 5000 }, { bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C3"), b: "bX", at: 99999 },
      { bid: BID_ALEX, h: await hashOf(BID_ALEX, "Alex A1"), b: "b8", at: 99999 }, { bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C2"), b: "", at: 2000 }] });
    assert.deepEqual(JSON.parse(out.files.find((f) => f.name === "master-costco-profile-stellar.json").text).map((x) => x.profileName), ["alex.sample - Alex A1", "sam_sample - Sam C3"]);
  });

  await test("once nothing has changed for 5 minutes (by the worker's clock), FAFO posts the files by itself", async () => {
    const now = Date.now();
    W.feed = feed;
    W.st = statusOf({ pub, now: now + 60 * MIN, changedAt: now - 6 * MIN + 60 * MIN, postedUpTo: now - 60 * MIN });   // the worker's clock an hour ahead
    await refresh();
    await page.waitForFunction(() => !window.__t.MASTER.busy);
    assert.equal(W.posts.length, 1, "posted");
    const b = W.posts[0];
    assert.deepEqual([b.upTo, b.force, b.slots, b.buyers], [feed.changedAt, false, 3, 2]);
    assert.deepEqual(b.files.map((f) => f.name), built.files.map((f) => f.name).concat(
      CHGFILES ? ["master-costco-changes-profile-hayha.Hayha", "master-costco-changes-profile-stellar.json", "master-costco-changes.txt"]
      : CHANGES ? ["master-costco-changes.txt"] : []));
    assert.equal(b.files[2].text, built.files[2].text);
    await page.waitForFunction(() => /1 batch couldn't be opened with this FAFO's key/.test(document.getElementById("s-master").textContent));
    assert.match(await sec(), /1 inbox on a mail server FAFO doesn't know isn't in Stellar's IMAP list \(it's in Hayha's logins\)\./);
    // Nothing new: no post.
    W.st = statusOf({ pub, now, changedAt: now - 10 * MIN, postedUpTo: now - 10 * MIN });
    await refresh();
    assert.equal(W.posts.length, 1);
  });

  await test("Post now posts whatever changed, and says so; a refused post says it tries again", async () => {
    await page.click('#s-master [data-act="master-post"]');
    await page.waitForFunction(() => /Posted the master list/.test([...document.querySelectorAll("#toasts .toast")].map((e) => e.textContent).join(" ")));
    assert.equal(W.posts.length, 2); assert.equal(W.posts[1].force, true);
    assert.match(await lastToast(), /Posted the master list: 3 Costco slots from 2 buyers/);
    W.postAnswer = [200, { ok: true, already: true }];
    await page.click('#s-master [data-act="master-post"]');
    await page.waitForFunction(() => /Nothing new to post\./.test([...document.querySelectorAll("#toasts .toast")].map((e) => e.textContent).join(" ")));
    W.postAnswer = [502, { error: "couldn't post to the channel" }];
    await page.click('#s-master [data-act="master-post"]');
    await page.waitForFunction(() => /Couldn't post the master list\. FAFO tries again in a minute\./.test(document.getElementById("s-master").textContent));
    // A feed for another key: says what to do.
    W.feed = Object.assign({}, feed, { pub: "B" + (pub[1] === "C" ? "D" : "C") + pub.slice(2) });
    await page.click('#s-master [data-act="master-post"]');
    await page.waitForFunction(() => /keeps the batches for another collecting key/.test(document.getElementById("s-master").textContent));
    W.feed = feed;
  });

  if (CHANGES) {
    // As it reads on screen (innerText: a space or line break between the parts).
    const secT = () => page.$eval("#s-master", (e) => e.innerText.replace(/\s+/g, " ").trim());
    const chgOf = (b) => b.files.find((f) => f.name === "master-costco-changes.txt").text;
    const opened = (code) => ev((c) => window.__t.openSubmissionAny(c), code);
    await test("the changes file: the first list lists every profile as new; one with nothing changed says so; the list's record goes with a post that went", async () => {
      const first = W.posts[0];
      assert.deepEqual(first.chg, { out: 0, add: 3, left: 0, first: true, bad: false }); assert.equal(first.pub, pub);
      const t = chgOf(first);
      assert.match(t, /^Master list changes · [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s?[AP]M\r\nNo list before this one to compare with, so every profile in it is listed as new\.\r\n\r\n/);
      assert.ok(t.endsWith(["PULLED · take these out of your bots (0)", "None", "", "NEW · add these to your bots (3)",
        "@alex.sample · alex.sample - Alex A1 · alex.a1@example.com", "@sam_sample · sam_sample - Sam C1 · sam.c1@example.com",
        "@sam_sample · sam_sample - Sam C3 · sam.c3@example.com"].join("\r\n")), t);
      assert.ok(!/\r\n$/.test(t) && !/[^\r]\n/.test(t), "CRLF between lines, none at the end");
      const rec = await opened(first.snap);
      assert.equal(rec.kind, "master-snap"); assert.equal(rec.rows.length, 3); assert.equal(rec.first, true);
      assert.deepEqual(rec.rows.map((r) => r.n).sort(), ["alex.sample - Alex A1", "sam_sample - Sam C1", "sam_sample - Sam C3"]);
      assert.ok(!JSON.stringify(rec).includes("4111111111111111") && !JSON.stringify(rec).includes("Costco-Pw"), "only names, emails and hashes");
      // Post now with nothing changed: against the first list's record.
      const second = W.posts[1];
      assert.deepEqual(second.chg, { out: 0, add: 0, left: 0, first: false, bad: false });
      assert.match(chgOf(second), /^Master list changes · .+ \(since .+\)\r\n\r\nNothing to take out or add since the last list\.$/);
      assert.equal(W.posts[2].snap.length > 0, true, "an already-posted answer sends one too, but it isn't kept");
      assert.equal(W.snap, second.snap, "the record of the last post that went (not the refused one's)");
    });

    // The next list: Sam's C3 pulled, Alex's A1 sent again with another card, and Sam's new C4.
    let feed2;
    await test("the next list: a pulled slot under Pulled, one sent again with changes under both, a new one under New", async () => {
      const c4 = R.c3.slice(); c4[0] = "Sam C4"; c4[3] = "sam.c4@example.com"; c4[16] = "Sample";
      const a1b = R.a1.slice(); a1b[5] = "5105105105105100"; a1b[8] = "777";
      feed2 = Object.assign({}, feed, { changedAt: feed.changedAt + 10 * MIN, items: feed.items.concat(
        { id: "b5", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 4000, sealed: await seal({ v: 1, kind: "batch", groups: [{ store: "Costco", storeKey: "costco", csv: csvOf([c4]), aycd: null, logins: "sam.c4@example.com:::Costco-Pw-4::::::" }] }) },
        { id: "b6", kind: "batch", bid: BID_ALEX, label: "@alex.sample", at: 4100, sealed: await seal({ v: 1, kind: "batch", groups: [{ store: "Costco", storeKey: "costco", csv: csvOf([a1b]), aycd: null, logins: L.a1 }] }) }),
        pulls: feed.pulls.concat({ bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C3"), b: "b1", at: 4200 }) });
      W.feed = feed2;
      const n = W.posts.length;
      await page.click('#s-master [data-act="master-post"]');
      await page.waitForFunction((k) => !window.__t.MASTER.busy && document.querySelectorAll("#toasts .toast").length, n);
      const b = W.posts[n];
      assert.deepEqual(b.chg, { out: 2, add: 2, left: 0, first: false, bad: false });
      assert.ok(chgOf(b).endsWith(["PULLED · take these out of your bots (2)", "@alex.sample · alex.sample - Alex A1 · alex.a1@example.com",
        "@sam_sample · sam_sample - Sam C3 · sam.c3@example.com", "", "NEW · add these to your bots (2)",
        "@alex.sample · alex.sample - Alex A1 · alex.a1@example.com", "@sam_sample · sam_sample - Sam C4 · sam.c4@example.com"].join("\r\n")), chgOf(b));
      const rec = await opened(b.snap);
      assert.deepEqual([rec.out.length, rec.add.length, rec.first, rec.rows.length], [2, 2, false, 3]);
      assert.equal(W.snap, b.snap);
    });

    if (CHGFILES) await test("the changes-only Hayha and Stellar files (2026-12-15): just the new profiles, in list order, each the full file's (same account and ids); none when nothing is new", async () => {
      const build = (f) => ev((f) => window.__t.masterBuild(f), f);
      // The first post: every profile is new, so each changes-only file is its full file.
      const first = W.posts[0], fn = first.files.map((f) => f.name);
      assert.ok(fn.includes("master-costco-changes-profile-hayha.Hayha") && fn.includes("master-costco-changes-profile-stellar.json"), fn.join());
      const pick = (b, n) => b.files.find((f) => f.name === n).text;
      assert.equal(pick(first, "master-costco-changes-profile-stellar.json"), pick(first, "master-costco-profile-stellar.json"), "all new: the changes Stellar file is the full one");
      assert.equal(pick(first, "master-costco-changes-profile-hayha.Hayha"), pick(first, "master-costco-profile-hayha.Hayha"));
      // feed2: C3 pulled, A1 re-sent with a new card, C4 new → only A1 and C4 are new (C1 unchanged).
      const base = await build(feed), a2 = await build(feed2);
      const res = await ev(([out, prevRows, pulls]) => {
        const ch = window.__t.masterChanges(out.rows, { rows: prevRows }, pulls);
        const files = window.__t.masterChangeFiles(out, ch.addIdx.map((i) => out.rows[i].i), "costco");
        return { names: files.map((f) => f.name), stellar: files.find((f) => f.name === "master-costco-changes-profile-stellar.json").text,
          hayha: files.find((f) => f.name === "master-costco-changes-profile-hayha.Hayha").text };
      }, [a2, base.rows, feed2.pulls]);
      assert.deepEqual(res.names, ["master-costco-changes-profile-hayha.Hayha", "master-costco-changes-profile-stellar.json"], "Hayha first, then Stellar");
      const st = JSON.parse(res.stellar), hy = JSON.parse(res.hayha);
      assert.deepEqual(st.map((x) => x.profileName), ["alex.sample - Alex A1", "sam_sample - Sam C4"], "only the new ones, in list order");
      assert.deepEqual(hy.map((x) => x.name), ["alex.sample - Alex A1", "sam_sample - Sam C4"]);
      const fullS = JSON.parse(pick({ files: a2.files }, "master-costco-profile-stellar.json")), byName = new Map(fullS.map((x) => [x.profileName, x]));
      assert.deepEqual(st[0], byName.get("alex.sample - Alex A1"), "the same profile (and account) as the full file");
      const fullH = JSON.parse(pick({ files: a2.files }, "master-costco-profile-hayha.Hayha")), byH = new Map(fullH.map((x) => [x.name, x]));
      assert.equal(hy[1].id, byH.get("sam_sample - Sam C4").id, "same Hayha id as the full file");
      // Nothing new since the same list: no changes-only files.
      const none = await ev(([out, pulls]) => window.__t.masterChangeFiles(out, window.__t.masterChanges(out.rows, { rows: out.rows }, pulls).addIdx.map((i) => out.rows[i].i), "costco").length, [base, feed.pulls]);
      assert.equal(none, 0, "nothing new: no changes-only files");
    });

    await test("a slot that leaves the list without a pull (a backfill gone, a batch this key can't open) isn't Pulled: it's left in the bots, said once, and isn't new when it comes back", async () => {
      const build = (f) => ev((f) => window.__t.masterBuild(f), f);
      const chg = (rows, prev, pulls) => ev(([r, p, q]) => window.__t.masterChanges(r, p, q), [rows, prev, pulls]);
      const a = await build(feed2);
      // Alex's slots from before (their FAFO not opened for 14 days) and Sam's batch b5 (as if it couldn't be opened) go.
      const fB = Object.assign({}, feed2, { items: feed2.items.filter((i) => i.id !== "bf:x" && i.id !== "b5") });
      const b = await build(fB);
      const c1 = await chg(b.rows, { rows: a.rows }, fB.pulls);
      assert.deepEqual(c1.out, [], "nothing pulled");
      assert.deepEqual(c1.left.map((r) => r.n), ["sam_sample - Sam C4"], "Alex's A1 from b6 stays; Sam's C4 left (b5 gone) without a pull");
      assert.equal(c1.held.length, 1);
      // Back again: not new. Then left again: said again only once it's back in a list's rows.
      const c2 = await chg(a.rows, { rows: b.rows, held: c1.held }, feed2.pulls);
      assert.deepEqual([c2.out, c2.add, c2.left], [[], [], []]);
      const c3 = await chg(b.rows, { rows: b.rows, held: c1.held }, fB.pulls);
      assert.deepEqual([c3.out, c3.add, c3.left], [[], [], []], "still held, not said again");
      // Pulled while out of the list: then it's Pulled.
      const c4 = await chg(b.rows, { rows: b.rows, held: c1.held }, fB.pulls.concat({ bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C4"), b: "b5", at: 9e15 }));
      assert.deepEqual(c4.out.map((r) => r.n), ["sam_sample - Sam C4"]); assert.equal(c4.held.length, 0);
      // Held 400 days from its batch, at most: then it's forgotten, so the record can't grow for good.
      const old = Object.assign({}, c1.held[0], { at: Math.max(...b.rows.map((r) => r.at)) - 401 * 86400000 });
      assert.equal((await chg(b.rows, { rows: b.rows, held: [old] }, fB.pulls)).held.length, 0);
      // A buyer renamed (their newest batch under another name): their profiles are renamed in the bots, so under both.
      const fR = Object.assign({}, feed2, { items: feed2.items.map((i) => i.bid === BID_ALEX ? Object.assign({}, i, { label: "@alex.renamed" }) : i) });
      const c5 = await chg((await build(fR)).rows, { rows: a.rows }, feed2.pulls);
      assert.deepEqual([c5.out.map((r) => r.n), c5.add.map((r) => r.n)], [["alex.sample - Alex A1"], ["alex.renamed - Alex A1"]]);
      // The file says it.
      const t = await ev(([c]) => window.__t.masterChangesTextT(c, 0, 0, false), [c1]);
      assert.match(t, /\r\n\r\nNothing to take out or add since the last list\.\r\n\r\nNOT IN THIS LIST, NOT PULLED · leave these in your bots for now \(1\)\r\nNot pulled: their buyer's FAFO hasn't been opened for 14 days, a batch couldn't be opened with this FAFO's key, or they're over the buyer's Costco slot limit\.\r\n@sam_sample · sam_sample - Sam C4 · sam\.c4@example\.com$/);
    });

    await test("Hayha's ids come from each profile (one group for the owner's key): built again, the file is the same", async () => {
      const x = await ev((f) => window.__t.masterBuild(f), feed2), y = await ev((f) => window.__t.masterBuild(f), feed2);
      const hx = x.files.find((f) => f.name.endsWith(".Hayha")).text;
      assert.equal(hx, y.files.find((f) => f.name.endsWith(".Hayha")).text);
      const list = JSON.parse(hx), V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      assert.equal(new Set(list.map((p) => p.groupId)).size, 1); assert.ok(V4.test(list[0].groupId));
      assert.equal(new Set(list.map((p) => p.id)).size, list.length); assert.ok(list.every((p) => V4.test(p.id)));
    });

    await test("Settings: the last list's files under Stellar and Hayha, each minimized on its own or all at once, kept on this device; Copy and Download", async () => {
      W.st = statusOf({ pub, changedAt: feed2.changedAt, postedUpTo: feed2.changedAt, postedAt: Date.now(), postedSlots: 3, postedBuyers: 2 });
      const feeds = W.feeds;
      await refresh();
      await page.waitForFunction(() => /The last list's files/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      assert.equal(W.feeds, feeds, "the files it just posted, not built again");
      let s = await secT();
      assert.match(s, /The last list's files as posted today at .+ Minimize all Hayha 2 files · 3 profiles master-costco-profile-hayha\.Hayha Profiles · [\d.]+ KB Copy Download master-costco-logins\.txt Logins \(email:::password:::imap email:::app password\) · \d+ B Copy Download Stellar 3 files · 3 profiles master-costco-profile-stellar\.json Profiles · [\d.]+ KB Copy Download master-costco-accounts-stellar\.csv Accounts \(email;password\) · \d+ B Copy Download master-costco-imap-stellar\.csv IMAP \(host;email;password;name;status\) · \d+ B Copy Download/);
      // The new profiles on their own, Hayha then Stellar, then the Pulled/New lists.
      assert.match(s, /Changes since the last list with the list posted today at .+ · take these in and out of your bots by hand Copy Download master-costco-changes-profile-hayha\.Hayha New profiles · Hayha · [\d.]+ KB Copy Download master-costco-changes-profile-stellar\.json New profiles · Stellar · [\d.]+ KB Copy Download Pulled · take out of your bots \(2\) @alex\.sample alex\.sample - Alex A1 alex\.a1@example\.com @sam_sample sam_sample - Sam C3 sam\.c3@example\.com New · add to your bots \(2\) @alex\.sample alex\.sample - Alex A1 alex\.a1@example\.com @sam_sample sam_sample - Sam C4 sam\.c4@example\.com The same list goes to your Discord channel with each master list, as master-costco-changes.txt, and the new profiles come as their own Hayha and Stellar files too\./);
      // Stellar minimized: the keyboard's focus stays on its header.
      await page.focus('#s-master [data-act="master-fold"][data-id="stellar"]');
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => /Stellar 3 files · 3 profiles · minimized/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      assert.deepEqual(await ev(() => [document.activeElement.dataset.act, document.activeElement.dataset.id, document.activeElement.getAttribute("aria-expanded"), document.activeElement.getAttribute("aria-label")]),
        ["master-fold", "stellar", "false", "Maximize Stellar"]);
      assert.equal(await page.locator("#mst-stellar").count(), 0); assert.equal(await page.locator("#mst-hayha").count(), 1);
      assert.deepEqual(await ev(() => window.__t.S.settings.masterMin), { stellar: true });
      await page.click('#s-master [data-act="master-fold-all"]');
      s = await secT();
      assert.match(s, /Maximize all Hayha 2 files · 3 profiles · minimized Stellar 3 files · 3 profiles · minimized Changes since the last list/);
      // Kept across a minute's refresh, and only on this device (never in what syncs).
      await refresh();
      assert.match(await secT(), /Hayha 2 files · 3 profiles · minimized/);
      assert.equal(await ev(() => document.activeElement.dataset.act), "master-fold-all", "focus kept through the refresh");
      assert.equal(await ev(() => window.__t.LOCAL_SETTINGS.includes("masterMin")), true, "this device's own setting");
      await page.click('#s-master [data-act="master-fold-all"]');
      assert.match(await secT(), /Minimize all Hayha 2 files · 3 profiles master-costco-profile-hayha/);
      // Copy and Download give exactly what was posted.
      const posted = W.posts.at(-1).files;
      await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://app.fafoaco.com" });
      await page.click('#s-master [data-act="master-copy"][data-id="master-costco-logins.txt"]');
      await page.waitForFunction(() => /Copied master-costco-logins\.txt/.test([...document.querySelectorAll("#toasts .toast")].map((e) => e.textContent).join(" ")));
      assert.equal(await ev(() => navigator.clipboard.readText()), posted.find((f) => f.name === "master-costco-logins.txt").text);
      for (const name of ["master-costco-profile-hayha.Hayha", "master-costco-changes-profile-hayha.Hayha", "master-costco-changes-profile-stellar.json", "master-costco-changes.txt"]) {
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`#s-master [data-act="master-dl"][data-id="${name}"]`)]);
        assert.equal(dl.suggestedFilename(), name);
        assert.equal(readFileSync(await dl.path(), "utf8"), posted.find((f) => f.name === name).text);
      }
    });

    await test("built again from the feed (a reload, or another device posted): the list as posted with that post's changes; with changes since, the list now against it", async () => {
      await ev(() => { window.__t.MASTER.view = null; });
      await refresh();
      await page.waitForFunction(() => /The last list's files/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      assert.match(await secT(), /with the list posted .+ Pulled · take out of your bots \(2\) .+ New · add to your bots \(2\)/);
      // Sam's C4 pulled since: not posted yet.
      W.feed = Object.assign({}, feed2, { changedAt: feed2.changedAt + MIN, pulls: feed2.pulls.concat({ bid: BID_SAM, h: await hashOf(BID_SAM, "Sam C4"), b: "b5", at: 5000 }) });
      W.st = statusOf({ pub, now: Date.now(), changedAt: W.feed.changedAt, postedUpTo: feed2.changedAt, postedAt: Date.now() - 2 * MIN, postedSlots: 3, postedBuyers: 2 });
      await refresh();
      await page.waitForFunction(() => /as it is now, not posted yet/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      const s = await secT();
      assert.match(s, /The list's files as it is now, not posted yet .+ Stellar 3 files · 2 profiles/);
      assert.match(s, /Changes since the last list since the last list · these go with the next one Copy Download Pulled · take out of your bots \(1\) @sam_sample sam_sample - Sam C4 sam\.c4@example\.com New · add to your bots \(0\) None/);
      // A record for another key (or none): every profile listed as new, and why.
      W.snap = await seal({ kind: "master-snap", v: 1, at: 1, rows: [] }, ownerPub);
      W.st = Object.assign({}, W.st, { changedAt: W.st.changedAt + 1 });
      await refresh();
      await page.waitForFunction(() => /couldn't be opened with this FAFO's key/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      assert.match(await secT(), /The last list's record couldn't be opened with this FAFO's key, so every profile is listed as new\. Pulled · take out of your bots \(0\) None New · add to your bots \(2\)/);
      W.feed = feed2; W.snap = W.posts.at(-1).snap;
    });

    await test("opening Settings builds the files by itself; one that couldn't be built says so and is tried again a minute later", async () => {
      await page.click('#side [data-id="orders"]');
      await page.waitForFunction(() => !window.__t.MASTER.viewing);
      W.st = statusOf({ pub, changedAt: feed2.changedAt, postedUpTo: feed2.changedAt, postedAt: Date.now(), postedSlots: 3, postedBuyers: 2 });
      await refresh();
      await ev(() => { window.__t.MASTER.view = null; });
      W.feedFail = 1;
      await page.click('#side [data-id="settings-view"]');
      await page.waitForFunction(() => /Couldn't reach the license server to open the list\./.test(document.getElementById("s-master").innerText));
      // Not again within the minute (a refresh, Settings drawn again), then again.
      const n = W.feeds;
      await refresh(); await page.click('#side [data-id="orders"]'); await page.click('#side [data-id="settings-view"]');
      await page.waitForTimeout(300);
      assert.equal(W.feeds, n, "not again within the minute");
      await ev(() => { window.__t.MASTER.viewErrAt = 0; });
      await page.click('#side [data-id="orders"]'); await page.click('#side [data-id="settings-view"]');
      await page.waitForFunction(() => /The last list's files/.test(document.getElementById("s-master").innerText));
    });

    await test("posted with no record (another device's list too big for one, or a FAFO before this): says what changed isn't known", async () => {
      const keep = W.snap;
      W.snap = null;
      W.st = Object.assign({}, W.st, { postedUpTo: W.st.postedUpTo + 1, changedAt: W.st.postedUpTo + 1 });
      await refresh();
      await page.waitForFunction(() => /FAFO has no record of the list before this one/.test(document.getElementById("s-master").innerText));
      assert.match(await secT(), /The last list's files as posted today at .+ Changes since the last list with the list posted .+ FAFO has no record of the list before this one, so what changed with it isn't known\. The next list's changes are counted from this one\./);
      W.snap = keep;
    });

    await test("a list too big to keep its changes says so; after Turn off and on (or a new key) nothing is called posted until a list is", async () => {
      const keep = W.snap;
      const rows = (await ev((f) => window.__t.masterBuild(f), W.feed)).rows;
      W.snap = await seal({ kind: "master-snap", v: 1, at: Date.now(), rows, held: [], out: [], add: [], left: [], compact: true });
      W.st = Object.assign({}, W.st, { postedUpTo: W.st.postedUpTo + 1, changedAt: W.st.postedUpTo + 1 });
      await refresh();
      await page.waitForFunction(() => /too big to keep its changes/.test(document.getElementById("s-master").innerText));
      assert.match(await secT(), /The last list's files as posted .+ This list was too big to keep its changes with it: they're in the file posted to your Discord channel\./);
      // Started again after that post (off and on): no record, so the list now, every profile new.
      W.snap = null;
      W.st = Object.assign({}, W.st, { since: W.st.postedAt + 1, changedAt: W.st.changedAt + 1, postedUpTo: W.st.changedAt + 1 });
      await refresh();
      await page.waitForFunction(() => /as it is now, not posted yet/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      assert.match(await secT(), /No list before this one to compare with, so every profile is listed as new\./);
      W.snap = keep; W.st = Object.assign({}, W.st, { since: SINCE });
    });

    await test("a post that starts while the files are being built shows what it posted, not the build from before it", async () => {
      W.st = Object.assign({}, W.st, { changedAt: W.st.changedAt + 1 });   // a change since: not posted
      W.feedDelay = 1500;
      await refresh();
      await page.waitForFunction(() => !!window.__t.MASTER.viewing);
      W.feedDelay = 0;
      const n = W.posts.length;
      await page.click('#s-master [data-act="master-post"]');
      await page.waitForFunction((n) => !window.__t.MASTER.busy && !window.__t.MASTER.viewing, n);
      assert.equal(W.posts.length, n + 1);
      const v = await ev(() => { const v = window.__t.MASTER.view; return v && { posted: v.posted, logins: v.files.find((f) => f.name === "master-costco-logins.txt").text }; });
      assert.deepEqual(v, { posted: true, logins: W.posts[n].files.find((f) => f.name === "master-costco-logins.txt").text });
      assert.match(await secT(), /The last list's files as posted/);
    });

    await test("a phone: the files and changes fit, with nothing wider than the screen", async () => {
      await page.setViewportSize({ width: 375, height: 800 });
      W.st = Object.assign({}, W.st, { changedAt: feed2.changedAt, postedUpTo: feed2.changedAt });
      await refresh();
      await page.waitForFunction(() => /The last list's files/.test(document.getElementById("s-master").innerText.replace(/\s+/g, " ")));
      const wide = await ev(() => [...document.querySelectorAll("#s-master *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((e) => e.className || e.tagName).slice(0, 5));
      assert.deepEqual(wide, []);
      assert.equal(await ev(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    await test("locking forgets the files; locking while a post is out says nothing over the lock screen", async () => {
      assert.ok(await ev(() => !!window.__t.MASTER.view));
      await ev(() => document.querySelectorAll("#toasts .toast").forEach((e) => e.remove()));
      W.postDelay = 1200;
      const n = W.posts.length;
      await ev(() => { window.__t.masterPostNow(true); });
      await page.waitForFunction(() => true);
      for (let i = 0; i < 40 && W.posts.length === n; i++) await page.waitForTimeout(50);
      await ev(() => window.__t.lock());
      await page.waitForTimeout(1600);
      W.postDelay = 0;
      assert.equal(W.posts.length, n + 1);
      assert.doesNotMatch(await lastToast(), /Cannot read|Couldn't post/);
      assert.deepEqual(errors, []);
      assert.equal(await ev(() => window.__t.MASTER.view), null);
      await page.waitForSelector("#pw1");
      await page.fill("#pw1", "sample-pass-171"); await page.click("#lock-go");
      await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
      await page.click('#side [data-id="settings-view"]');
      await refresh();
    });
  }


  // ---- Target's and Pokémon Center's lists (page 1.9.173): Stellar and Valor files, each posted on its own.
  if (STORES) {
    // Target slots: T1 on its own store login (with its inbox access), T2 on Use Assigned Account (the seller's account it has
    // now: reassigned since), T3 on Use Assigned Account with none now (it keeps the one it went out with).
    const TR = {
      t1: ["Sam T1", "Sam", "Sample", "sam.t1@example.com", "512-555-0111", "4111111111111111", "07", "2031", "123", "1 Bullseye Ln", "", "Austin", "TX", "78701", "US",
        "Sam", "Sample", "1 Bullseye Ln", "", "Austin", "TX", "78701", "US"],
      t2: ["Sam T2", "Sam", "Sample", "given.old@example.com", "512-555-0112", "5555555555554444", "12", "2029", "321", "2 Bullseye Ln", "", "Austin", "TX", "78701", "US",
        "Sam", "Sample", "2 Bullseye Ln", "", "Austin", "TX", "78701", "US"],
      t3: ["Sam T3", "Sam", "Sample", "given.three@example.com", "512-555-0113", "4242424242424242", "1", "2030", "999", "3 Bullseye Ln", "", "Austin", "TX", "78701", "US",
        "Sam", "Sample", "3 Bullseye Ln", "", "Austin", "TX", "78701", "US"],
      p1: ["Sam P1", "Sam", "Sample", "sam.p1@example.com", "512-555-0121", "4111111111111111", "07", "2031", "123", "1 Poke Way", "", "Austin", "TX", "78701", "US",
        "Sam", "Sample", "1 Poke Way", "", "Austin", "TX", "78701", "US"],
    };
    const tgt = (rows, o = {}) => Object.assign({ store: "Target", storeKey: "target", csv: csvOf(rows.map((k) => TR[k])), aycd: null }, o);
    let tfeed;
    await test("Target's list: Stellar's profiles as the worker writes them, Valor's, the account list with each assigned slot's account now, and the IMAP list", async () => {
      tfeed = { on: true, pub, store: "target", changedAt: Date.now() - 6 * MIN, items: [
        { id: "tb1", kind: "batch", bid: BID_SAM, label: "@sam_sample", at: 1000, sealed: await seal({ v: 1, kind: "batch", groups: [
          tgt(["t1", "t2", "t3"], { logins: "sam.t1@example.com:Target-Pw-1\r\ngiven.old@example.com:Old-Pw\r\ngiven.three@example.com:Three-Pw", asg: [1, 2],
            imap: "sam.inbox@gmail.com:abcdefghijklmnop\r\nsam.inbox@gmail.com:abcdefghijklmnop\r\nsam.t@example.net:Other" }),
          // A Costco group in the same batch: Costco's list, not Target's.
          { store: "Costco", storeKey: "costco", csv: csvOf([R.c1]), aycd: null, logins: L.c1 }] }) },
      ], pulls: [], assigned: [{ bid: BID_SAM, p: "sam t2", e: "given.new@example.com", pw: "New-Pw" }] };
      const out = await ev((f) => window.__t.masterBuild(f, "target"), tfeed);
      assert.deepEqual([out.slots, out.buyers, out.unread, out.noHost, out.store], [3, 1, 0, 1, "target"]);
      assert.deepEqual(out.files.map((f) => f.name), ["master-target-profile-stellar.json", "master-target-profile-valor.json", "master-target-accounts-stellar.csv", "master-target-imap-stellar.csv"]);
      const F = Object.fromEntries(out.files.map((f) => [f.name, f.text]));
      const t2now = TR.t2.slice(); t2now[3] = "given.new@example.com";
      const want = [["sam_sample - Sam T1", TR.t1], ["sam_sample - Sam T2", t2now], ["sam_sample - Sam T3", TR.t3]];
      const stellar = want.map(([name, row]) => Object.assign(JSON.parse(workerStellar(csvOf([row]), null))[0], { profileName: name }));
      assert.equal(F["master-target-profile-stellar.json"], JSON.stringify(stellar, null, 2), "as the worker's stellarFromCsv, T2 with the account it has now");
      const valor = JSON.parse(F["master-target-profile-valor.json"]);
      assert.deepEqual(Object.values(valor).map((x) => [x.name, x.email]), [["sam_sample - Sam T1", "sam.t1@example.com"], ["sam_sample - Sam T2", "given.new@example.com"], ["sam_sample - Sam T3", "given.three@example.com"]]);
      assert.ok(Object.entries(valor).every(([k, x]) => k === x.id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(k)), "keyed by each profile's id");
      assert.equal(Object.values(valor)[1].card.number, "5555 5555 5555 4444", "Valor's own layout (its number in fours)");
      assert.equal(F["master-target-accounts-stellar.csv"], "email;password\r\nsam.t1@example.com;Target-Pw-1\r\ngiven.new@example.com;New-Pw\r\ngiven.three@example.com;Three-Pw",
        "a line per profile: its store login, or the seller's account it has now");
      assert.equal(F["master-target-imap-stellar.csv"], "host;email;password;name;status\r\nimap.gmail.com:993;sam.inbox@gmail.com;abcd efgh ijkl mnop;sam.inbox@gmail.com;Ready", "each inbox once");
      // An inbox at a slot's own address goes only while that slot is in the list.
      const own = { on: true, pub, store: "target", changedAt: 1, assigned: [], items: [
        { id: "tb2", kind: "batch", bid: BID_ALEX, label: "@alex.sample", at: 1, sealed: await seal({ v: 1, kind: "batch", groups: [
          tgt(["t1", "t3"], { logins: "alex.t1@gmail.com:Pw-1\r\nalex.t3@gmail.com:Pw-3", asg: [2, 0], imap: "alex.t1@gmail.com:aaaabbbbccccdddd\r\nalex.t3@gmail.com:eeeeffffgggghhhh" })] }) }] };
      const imapOf = (o) => o.files.find((f) => f.name === "master-target-imap-stellar.csv").text.split("\r\n").slice(1).map((l) => l.split(";")[1]);
      assert.deepEqual(imapOf(await ev((f) => window.__t.masterBuild(f, "target"), Object.assign({}, own, { pulls: [] }))), ["alex.t1@gmail.com", "alex.t3@gmail.com"]);
      const h1 = await ev(([b, n]) => window.__t.masterHash(b, n, "target"), [BID_ALEX, "Sam T1"]);
      assert.deepEqual(imapOf(await ev((f) => window.__t.masterBuild(f, "target"), Object.assign({}, own, { pulls: [{ bid: BID_ALEX, h: h1, b: "tb2", at: 2 }] }))), ["alex.t3@gmail.com"], "a pulled slot's inbox left out");
      // An inbox at another address (none of the group's slots' own) goes while one of the group's slots is in the list.
      const other = Object.assign({}, own, { items: [{ id: "tb3", kind: "batch", bid: BID_ALEX, label: "@alex.sample", at: 1, sealed: await seal({ v: 1, kind: "batch", groups: [
        tgt(["t1", "t3"], { logins: "alex.t1@example.com:Pw-1\r\nalex.t3@example.com:Pw-3", asg: [2, 0], imap: "alex.shared@yahoo.com:yahooapppassword1" })] }) }] });
      const ho = async (names) => Promise.all(names.map((n) => ev(([b, x]) => window.__t.masterHash(b, x, "target"), [BID_ALEX, n])));
      const [hA, hB] = await ho(["Sam T1", "Sam T3"]);
      assert.deepEqual(imapOf(await ev((f) => window.__t.masterBuild(f, "target"), Object.assign({}, other, { pulls: [{ bid: BID_ALEX, h: hA, b: "tb3", at: 2 }] }))), ["alex.shared@yahoo.com"], "one slot left");
      assert.deepEqual(imapOf(await ev((f) => window.__t.masterBuild(f, "target"), Object.assign({}, other, { pulls: [{ bid: BID_ALEX, h: hA, b: "tb3", at: 2 }, { bid: BID_ALEX, h: hB, b: "tb3", at: 2 }] }))), [], "every slot pulled: none");
      // A slot sent from before on Use Assigned Account, renamed since: its account by the name it went out under.
      const renamed = await ev((f) => window.__t.masterBuild(f, "target"), { on: true, pub, store: "target", changedAt: 1, pulls: [], items: [
        { id: "bf:r", kind: "backfill", bid: BID_ALEX, label: "@alex.sample", at: 1, maxs: { costco: 20, target: 20, pokemoncenter: 20 },
          sealed: await seal({ v: 1, kind: "backfill", groups: [tgt(["t2"], { logins: "", asg: [0, 1], imap: "", pns: ["Sam T2 old name"] })] }) }],
        assigned: [{ bid: BID_ALEX, p: "sam t2 old name", e: "given.alex@example.com", pw: "Alex-Given" }] });
      assert.equal(renamed.files.find((f) => f.name === "master-target-accounts-stellar.csv").text, "email;password\r\ngiven.alex@example.com;Alex-Given");
      // Built again: the same files (Valor's ids from each profile's record).
      const again = await ev((f) => window.__t.masterBuild(f, "target"), tfeed);
      assert.deepEqual(again.files, out.files);
      // A Target pull names its copy with the store in its hash, so a Costco pull of the same name drops nothing here.
      const ht = await ev(([b, n]) => window.__t.masterHash(b, n, "target"), [BID_SAM, "Sam T1"]);
      assert.notEqual(ht, await hashOf(BID_SAM, "Sam T1"));
      const pulled = await ev((f) => window.__t.masterBuild(f, "target"), Object.assign({}, tfeed, { pulls: [{ bid: BID_SAM, h: ht, b: "tb1", at: 2000 }, { bid: BID_SAM, h: await hashOf(BID_SAM, "Sam T2"), b: "tb1", at: 2000 }] }));
      assert.deepEqual(JSON.parse(pulled.files[0].text).map((x) => x.profileName), ["sam_sample - Sam T2", "sam_sample - Sam T3"]);
      // Costco's list from the same feed items doesn't take the Target group.
      const co = await ev((f) => window.__t.masterBuild(f, "costco"), Object.assign({}, tfeed, { store: "costco" }));
      assert.deepEqual(JSON.parse(co.files.find((f) => f.name === "master-costco-profile-stellar.json").text).map((x) => x.profileName), ["sam_sample - Sam C1"]);
    });

    await test("Pokémon Center's list: Stellar and Valor only; a buyer's slots from before up to their Pokémon Center limit", async () => {
      const pc = (rows, o = {}) => Object.assign({ store: "Pokémon Center", storeKey: "pokemoncenter", csv: csvOf(rows.map((k) => TR[k])), aycd: null, logins: "" }, o);
      const out = await ev((f) => window.__t.masterBuild(f, "pokemoncenter"), { on: true, pub, store: "pokemoncenter", changedAt: 1, pulls: [], assigned: [], items: [
        { id: "bf:p", kind: "backfill", bid: BID_ALEX, label: "@alex.sample", at: 5, max: 20, maxs: { costco: 20, target: 20, pokemoncenter: 1 },
          sealed: await seal({ v: 1, kind: "backfill", groups: [pc(["p1", "t1"]), tgt(["t2"])] }) }] });
      assert.deepEqual(out.files.map((f) => f.name), ["master-pokemoncenter-profile-stellar.json", "master-pokemoncenter-profile-valor.json"]);
      assert.deepEqual(JSON.parse(out.files[0].text).map((x) => [x.profileName, x.email]), [["alex.sample - Sam P1", "sam.p1@example.com"]]);
      assert.equal(out.over, 1, "one over the Pokémon Center limit");
    });

    await test("Settings: a switch per store, each with its own status, files and Post now; a store whose slots go quiet posts on its own", async () => {
      const now = Date.now();
      W.feedBy = { target: tfeed, pokemoncenter: { on: true, pub, store: "pokemoncenter", changedAt: 0, pulls: [], assigned: [], items: [] } };
      W.snapBy = {};
      W.st = statusOf({ pub, now, changedAt: now - 30 * MIN, postedUpTo: now - 30 * MIN, postedAt: now - 29 * MIN, postedSlots: 3, postedBuyers: 2,
        stores: { costco: { changedAt: now - 30 * MIN, postedUpTo: now - 30 * MIN, postedAt: now - 29 * MIN, postedSlots: 3, postedBuyers: 2 },
          target: { changedAt: now - 2 * MIN, postedUpTo: 0, postedAt: 0, postedSlots: 0, postedBuyers: 0 },
          pokemoncenter: { changedAt: 0, postedUpTo: 0, postedAt: 0, postedSlots: 0, postedBuyers: 0 } },
        waiting: ["@yuri"], waitingBy: { costco: ["@yuri"], target: ["@tina"], pokemoncenter: [] } });
      await ev(() => { window.__t.MASTER.store = "costco"; });
      await refresh();
      const seg = await page.$$eval('#s-master [data-act="master-store"]', (els) => els.map((e) => [e.textContent.trim(), e.getAttribute("aria-pressed")]));
      assert.deepEqual(seg.map((x) => x[1]), ["true", "false", "false"]);
      assert.match(seg.map((x) => x[0]).join(" | "), /^Costco · \d+ \| Target · \d+ \| Pokémon Center · \d+$/);
      await page.click('#s-master [data-act="master-store"][data-id="target"]');
      await page.waitForFunction(() => /Target's files/.test(document.getElementById("s-master").textContent));
      const s = await page.$eval("#s-master", (e) => e.innerText.replace(/\s+/g, " ").trim());
      assert.match(s, /Target's list: nothing posted yet\. Changes since: posts at .* if nothing else changes\. Post Target's list now/);
      assert.match(s, /Target's files as it is now, not posted yet .*Stellar 3 files · 3 profiles master-target-profile-stellar\.json Profiles .*master-target-accounts-stellar\.csv .*master-target-imap-stellar\.csv .*Valor 1 file · 3 profiles master-target-profile-valor\.json Profiles/);
      assert.match(s, /Changes since Target's last list since the last list · these go with the next one/);
      assert.match(s, /Waiting on 1 buyer who hasn't opened FAFO since: @tina\. Their approved Target slots join the list the next time they open FAFO\./, "Target's own waiting");
      assert.doesNotMatch(s, /@yuri/);
      // A status without who's waiting (asked without ?w=1) keeps each store's from the last one that had them.
      W.st = Object.assign({}, W.st); delete W.st.waiting; delete W.st.waitingBy;
      await ev(() => { window.__t.MASTER.wAt = Date.now(); window.__t.UI.view = "x"; });
      await refresh();
      await ev(() => { window.__t.UI.view = "settings-view"; window.__t.renderMain(); });
      await page.waitForSelector("#s-master");
      assert.match(await page.$eval("#s-master", (e) => e.innerText.replace(/\s+/g, " ")), /Waiting on 1 buyer who hasn't opened FAFO since: @tina\./);
      W.st.waiting = ["@yuri"]; W.st.waitingBy = { costco: ["@yuri"], target: ["@tina"], pokemoncenter: [] };
      assert.equal(await page.$eval('#s-master [data-act="master-store"][data-id="target"]', (e) => e.getAttribute("aria-pressed")), "true");
      // Minimized on its own: Costco's sections stay as they were.
      await page.click('#s-master [data-act="master-fold"][data-id="target:valor"]');
      await page.waitForFunction(() => /Valor 1 file · 3 profiles · minimized/.test(document.getElementById("s-master").textContent.replace(/\s+/g, " ")));
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.dataset.id), "target:valor", "the focus stays");
      assert.deepEqual(await ev(() => window.__t.S.settings.masterMin["target:valor"]), true);
      // Post Target's list now: Target's files, its changes, its record.
      const n = W.posts.length;
      await page.click('#s-master button.link[data-act="master-post"]');
      await page.waitForFunction(() => /Posted Target's master list: 3 Target slots from 1 buyer/.test([...document.querySelectorAll("#toasts .toast")].map((e) => e.textContent).join(" ")));
      const b = W.posts[n];
      assert.equal(b.store, "target");
      assert.deepEqual(b.files.map((f) => f.name), ["master-target-profile-stellar.json", "master-target-profile-valor.json", "master-target-accounts-stellar.csv", "master-target-imap-stellar.csv", "master-target-changes.txt"]);
      assert.match(b.files[4].text, /^Target master list changes · .*\r\nNo list before this one to compare with/);
      assert.equal(typeof W.snapBy.target, "string", "Target's record kept apart from Costco's");
      // Pokémon Center's switch: nothing yet.
      await page.click('#s-master [data-act="master-store"][data-id="pokemoncenter"]');
      await page.waitForFunction(() => /Pokémon Center's list: nothing posted yet/.test(document.getElementById("s-master").textContent));
      // Pokémon Center's slots go quiet: it posts by itself, with its store.
      const m = W.posts.length;
      W.feedBy.pokemoncenter = Object.assign({}, W.feedBy.pokemoncenter, { changedAt: now - 6 * MIN });
      W.st = Object.assign({}, W.st, { stores: Object.assign({}, W.st.stores, { target: { changedAt: now - 2 * MIN, postedUpTo: now - 2 * MIN, postedAt: now, postedSlots: 3, postedBuyers: 1 },
        pokemoncenter: { changedAt: now - 6 * MIN, postedUpTo: 0, postedAt: 0, postedSlots: 0, postedBuyers: 0 } }) });
      await refresh();
      await page.waitForFunction(() => !window.__t.MASTER.busy);
      assert.equal(W.posts.length, m + 1);
      assert.deepEqual([W.posts[m].store, W.posts[m].force, W.posts[m].slots], ["pokemoncenter", false, 0]);
      assert.deepEqual(W.posts[m].files.map((f) => f.name), ["master-pokemoncenter-profile-stellar.json", "master-pokemoncenter-profile-valor.json", "master-pokemoncenter-changes.txt"]);
      // A license server from before (Costco's only): no switch, Costco's list as before.
      W.st = statusOf({ pub });
      await refresh();
      assert.equal(await page.locator('#s-master [data-act="master-store"]').count(), 0);
      assert.match(await sec(), /Costco's list: nothing posted yet/);
      await ev(() => { window.__t.MASTER.store = "costco"; });
      W.feedBy = null;
    });
  }

  await test("Turn off and Turn on", async () => {
    W.st = statusOf({ pub });
    await refresh();
    await page.click('#s-master [data-act="master-off"]');
    await page.waitForFunction(() => /● Off/.test(document.getElementById("s-master").textContent));
    assert.deepEqual(W.onPosts, [{ on: false }]);
    assert.match(await lastToast(), (STORES ? /The master list is off\. The license server no longer keeps your buyers' batches for it\./ : /The master list is off\. The license server no longer keeps your buyers' Costco batches for it\./));
    await page.click('#s-master [data-act="master-on"]');
    await page.waitForFunction(() => /● On/.test(document.getElementById("s-master").textContent));
    assert.deepEqual(W.onPosts, [{ on: false }, { on: true }]);
  });

  // ---- A buyer's FAFO.
  await test("a buyer's FAFO has no Master list, and never asks for it", async () => {
    W.owner = false;
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => !window.__t.isPremiumOwner());
    await page.click('#side [data-id="orders"]'); await page.click('#side [data-id="settings-view"]');
    assert.equal(await page.locator("#s-master").count(), 0);
    const n = W.statusGets;
    await refresh();
    assert.equal(W.statusGets, n, "nothing asked");
  });

  await test("a buyer's FAFO sends its approved Costco slots that are still out and not in the list, sealed for the owner's key, once until they change", async () => {
    // Costco profiles on store logins: B1 (approved, its batch in the list), B2 (approved, from before), B3 (waiting for
    // approval), B4 (approved, then declined), and a Target one approved.
    await ev(() => {
      const { S, persist } = window.__t;
      S.addresses.push({ id: "ad1", nick: "", first: "Sam", last: "Sample", line1: "1 Warehouse Way", line2: "", city: "Austin", state: "TX", zip: "78701", country: "US" });
      S.cards.push({ id: "cd1", nick: "Visa", number: "4111111111111111", holder: "Sam Sample", expM: "07", expY: "2031", cvv: "123", createdAt: 1 });
      S.inboxes = S.inboxes || [];
      S.inboxes.push({ id: "ib1", email: "sam.inbox@gmail.com", password: "abcdefghijklmnop", provider: "gmail", host: "imap.gmail.com", port: 993 });
      const at = Date.now() - 86400000;
      ["B1", "B2", "B3", "B4", "T1"].forEach((n, i) => {
        const store = n[0] === "T" ? "target" : "costco", em = `sam.${n.toLowerCase()}@example.com`;
        S.logins.push({ id: "l" + n, store, email: em, password: "Pw-" + n, inboxId: "ib1", createdAt: 1 });
        S.profiles.push({ id: "p" + n, name: "Sam " + n, groupId: null, email: em, phone: "5125550100", size: "", oneCheckout: false, shipId: "ad1", billSame: true, cardId: "cd1",
          stores: [{ store, storeName: "", mode: "login", loginId: "l" + n, email: "", verified: false }], createdAt: 1, updatedAt: 1 });
        const key = "p" + n + "@" + store;
        S.slots = (S.slots || []).concat(key);
        S.subs = S.subs || {};
        S.subs[key] = n === "B3" ? { at, to: "CSV", batch: "batch3" } : n === "B4" ? { at, to: "CSV", batch: "batch4", declinedAt: at } : { at, to: "CSV", batch: n === "B1" ? "batch1" : "batch2", okAt: at };
      });
      persist();
    });
    W.bf = { on: true, pub: ownerPub, keyId: "ABCD-1234", have: ["batch1"], sig: "" };
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy);
    assert.equal(W.bfPosts.length, 1);
    const b = W.bfPosts[0];
    assert.equal(b.pub, ownerPub); assert.equal(b.slots, 1);
    const vid = await ev(() => JSON.parse(localStorage.getItem("orbit-master-vid")).v);
    assert.match(vid, /^[a-z0-9]{6,24}$/); assert.equal(b.v, vid, "this device's own id, kept in this browser only");
    assert.equal(await ev((v) => JSON.stringify(window.__t.S).includes(v), vid), false, "never in the vault (what syncs, a backup)");
    // The same while storage is blocked (memory), a new one for another license.
    assert.equal(await ev(() => { localStorage.removeItem("orbit-master-vid"); return window.__t.masterDeviceVid(); }), vid, "kept in memory when storage is gone");
    assert.notEqual(await ev(() => { const T = window.__t, was = T.S._local.lic; T.S._local.lic = "PVLT-OTHR-TEST-TEST-TEST"; const v = T.masterDeviceVid(); T.S._local.lic = was; T.masterDeviceVid(); return v; }), vid);
    assert.match(b.sig, /^[a-z0-9]{1,24}$/);
    const open = await openSealed(b.sealed);
    assert.equal(open.kind, "backfill");
    assert.equal(open.groups.length, 1);
    const g = open.groups[0];
    assert.deepEqual([g.store, g.storeKey], ["Costco", "costco"]);
    assert.deepEqual(g.csv.split("\r\n").slice(1).map((l) => l.split(",")[0]), ["Sam B2"], "only the approved slot from a batch the list doesn't have");
    assert.equal(g.aycd.length, 1); assert.equal(g.aycd[0].name, "Sam B2");
    assert.deepEqual(g.bats, ["batch2"], "the batch it went out in");
    assert.equal(g.logins, "sam.b2@example.com:::Pw-B2:::sam.inbox@gmail.com:::abcdefghijklmnop", "its logins line with the inbox access, as Costco's batches carry it");
    assert.ok(!b.sealed.includes("Pw-B2") && !JSON.stringify(b).includes("abcdefghijklmnop"), "sealed");
    // The same again: nothing sent.
    W.bf.sig = b.sig;
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy);
    assert.equal(W.bfPosts.length, 1, "unchanged");
    // B2 pulled (switched off): an empty list goes, so the owner's list stops counting it.
    await ev(() => { const { S, persist } = window.__t; S.slots = S.slots.filter((k) => k !== "pB2@costco"); delete S.subs["pB2@costco"]; persist(); });
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy);
    assert.equal(W.bfPosts.length, 2);
    assert.equal(W.bfPosts[1].slots, 0);
    assert.deepEqual((await openSealed(W.bfPosts[1].sealed)).groups, []);
  });

  if (STORES) await test("a license server that keeps Target's and Pokémon Center's lists gets those slots too, with the rows on Use Assigned Account and the inbox access, and each store's count", async () => {
    await ev(() => {
      const { S, persist } = window.__t;
      S.profiles.push({ id: "pT2", name: "Sam T2", groupId: null, email: "", phone: "5125550100", size: "", oneCheckout: false, shipId: "ad1", billSame: true, cardId: "cd1",
        stores: [{ store: "target", storeName: "", mode: "seller", loginId: null, email: "", verified: false }], createdAt: 1, updatedAt: 1 });
      S.slots = S.slots.concat("pT2@target");
      S.subs["pT2@target"] = { at: Date.now() - 86400000, to: "CSV", batch: "batch5", okAt: Date.now() - 86400000 };
      persist();
    });
    const n = W.bfPosts.length;
    // batch2 is in Costco's list (kept before Target's lists began, Costco's slots only), not Target's: Target's T1 goes.
    W.bf = { on: true, pub: ownerPub, keyId: "ABCD-1234", have: ["batch1", "batch2"], haveBy: { costco: ["batch1", "batch2"], target: ["batch1"], pokemoncenter: [] }, sig: "", stores: true };
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy);
    assert.equal(W.bfPosts.length, n + 1);
    const b = W.bfPosts[n];
    assert.deepEqual([b.slots, b.stores], [2, { costco: 0, target: 2, pokemoncenter: 0 }]);
    assert.deepEqual(Object.keys(b.sigs), ["costco", "target", "pokemoncenter"]);
    assert.ok(Object.values(b.sigs).every((x) => /^[a-z0-9]{1,24}$/.test(x)));
    const open = await openSealed(b.sealed);
    assert.equal(open.groups.length, 1);
    const g = open.groups[0];
    assert.deepEqual([g.store, g.storeKey], ["Target", "target"]);
    assert.deepEqual(g.csv.split("\r\n").slice(1).map((l) => l.split(",")[0]), ["Sam T1", "Sam T2"], "its own login first, then Use Assigned Account");
    assert.deepEqual(g.bats, ["batch2", "batch5"]);
    assert.deepEqual(g.asg, [1, 1], "the second row is on Use Assigned Account");
    assert.deepEqual(g.pns, ["Sam T1", "Sam T2"], "the names they went out under");
    assert.equal(g.logins, "sam.t1@example.com:Pw-T1");
    assert.equal(g.imap, "sam.inbox@gmail.com:abcdefghijklmnop");
    assert.ok(!JSON.stringify(b).includes("abcdefghijklmnop"), "sealed");
    // The same slots with an older FAFO's list (no stores) in the worker: the signature says each store's counts go now.
    // A Pokémon Center twin with the same name (Duplicate for another store) keeps its own batch.
    await ev(() => {
      const { S, persist } = window.__t;
      const t2 = S.profiles.find((p) => p.id === "pT2");
      S.profiles.push(Object.assign({}, t2, { id: "pT2.pc", stores: [{ store: "pokemoncenter", storeName: "", mode: "seller", loginId: null, email: "", verified: false }] }));
      S.slots = S.slots.concat("pT2.pc@pokemoncenter");
      S.subs["pT2.pc@pokemoncenter"] = { at: Date.now() - 86400000, to: "CSV", batch: "batch6", okAt: Date.now() - 86400000 };
      persist();
    });
    W.bf.sig = b.sig;
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy);
    assert.equal(W.bfPosts.length, n + 2);
    const b2 = W.bfPosts[n + 1];
    assert.deepEqual(b2.stores, { costco: 0, target: 2, pokemoncenter: 1 });
    assert.equal(b2.sigs.target, b.sigs.target, "Target's slots didn't change: its signature is the same");
    assert.notEqual(b2.sigs.pokemoncenter, b.sigs.pokemoncenter);
    const g2 = (await openSealed(b2.sealed)).groups;
    assert.deepEqual(Object.fromEntries(g2.map((x) => [x.storeKey, x.bats])), { target: ["batch2", "batch5"], pokemoncenter: ["batch6"] }, "each its own batch, though the names are the same");
    await ev(() => { const { S, persist } = window.__t; S.slots = S.slots.filter((k) => k !== "pT2@target" && k !== "pT2.pc@pokemoncenter"); delete S.subs["pT2@target"]; delete S.subs["pT2.pc@pokemoncenter"]; S.profiles = S.profiles.filter((p) => p.id !== "pT2" && p.id !== "pT2.pc"); persist(); });
    W.bf = { on: true, pub: ownerPub, keyId: "ABCD-1234", have: ["batch1"], sig: "" };
  });

  await test("a pull of a slot renamed since it was sent says the name it went out under", async () => {
    const p = await ev(() => {
      const { S, storeGroups, queuePulls } = window.__t;
      const key = "pB1@costco";
      S.subs[key].pn = "Sam B1"; S.subs[key].to = "CSV";
      S.profiles.find((x) => x.id === "pB1").name = "Sam B1 renamed";
      const g = storeGroups().find((x) => x.key === "costco");
      S.pulls = [];
      queuePulls(g, g.rows.filter((r) => r.p.id === "pB1"));
      return S.pulls[0] || null;
    });
    assert.ok(p, "queued");
    assert.deepEqual([p.profile, p.sent, p.sb], ["Sam B1 renamed", "Sam B1", "batch1"]);
  });

  await test("two pulls from one batch each go to the seller, each slot naming the batch it went out in; the request keeps its own id", async () => {
    W.pulls.length = 0;
    const sent = await ev(async () => {
      const { S, storeGroups, queuePulls, flushPulls } = window.__t;
      S.pulls = [];
      // B2 and B5 went out in one batch (batch2).
      S.subs["pB2@costco"] = { at: Date.now() - 1000, to: "CSV", batch: "batch2", okAt: Date.now() - 500 };
      S.subs["pB4@costco"] = { at: Date.now() - 1000, to: "CSV", batch: "batch2", okAt: Date.now() - 500 };
      const g = () => storeGroups().find((x) => x.key === "costco");
      queuePulls(g(), g().rows.filter((r) => r.p.id === "pB2")); await flushPulls(true);
      queuePulls(g(), g().rows.filter((r) => r.p.id === "pB4")); await flushPulls(true);
      return S.pulls.length;
    });
    assert.equal(sent, 0, "both told");
    assert.equal(W.pulls.length, 2, "two requests");
    assert.notEqual(W.pulls[0].batch, W.pulls[1].batch, "each with its own request id");
    assert.ok(W.pulls.every((b) => b.batch !== "batch2"), "never the slots' batch");
    assert.deepEqual(W.pulls.map((b) => b.slots.map((x) => x.batch)), [["batch2"], ["batch2"]]);
  });

  await test("a slot sent by an older FAFO (no name kept) gets its profile's name now, so a rename after it still matches", async () => {
    const pn = await ev(() => { const { S } = window.__t; S.subs["pB3@costco"] = { at: Date.now(), to: "CSV", batch: "batch3" }; return window.__t.masterBackfill().then(() => S.subs["pB3@costco"].pn); });
    assert.equal(pn, "Sam B3");
  });

  await test("the buyer's Submit page says their seller keeps a master list while it's on", async () => {
    await page.click('#side [data-id="submit"]');
    await page.waitForSelector("#main .sub-act");
    const note = STORES ? "Your seller keeps a master list of the slots they've approved." : "Your seller keeps a master list of the Costco slots they've approved.";
    assert.ok((await page.$eval("#main", (e) => e.textContent)).includes(note));
    W.bf = { on: false };
    await ev(() => window.__t.masterBackfill());
    await page.waitForFunction(() => !window.__t.MASTERB.busy && !window.__t.MASTERB.on);
    await page.waitForFunction((n) => !document.getElementById("main").textContent.includes(n), note);
  });

  assert.deepEqual(errors, [], "no page errors");
  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
