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
  + " masterBackfill, masterHash, sealSubmission, keyIdOf, SLOT_COLS, MASTER, MASTERB, queuePulls, flushPulls, storeGroups, masterDeviceVid, get UI(){ return UI; }};" + END);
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
const W = { pulls: [], owner: true, st: null, feed: null, posts: [], postAnswer: null, keyOffers: [], onPosts: [], statusGets: 0, bf: { on: false }, bfGets: 0, bfPosts: [] };
const statusOf = (o = {}) => Object.assign({ on: true, off: false, pub: null, keyId: null, since: Date.now() - 60 * MIN, now: Date.now(), changedAt: 0, postedUpTo: 0,
  postedAt: 0, postedSlots: 0, postedBuyers: 0, items: 0, buyers: 0, waiting: [] }, o);
async function worker(route, req, u) {
  const p = u.pathname, m = req.method(), auth = req.headers().authorization || "";
  if (auth !== "Bearer " + LIC) return json(route, 401, { error: "license not recognized" });
  if (p === "/premium") return json(route, 200, { premium: W.owner, owner: W.owner });
  if (p === "/billing") return json(route, 200, { on: false });
  if (p === "/slots/limit") return json(route, 200, { limit: 20, stores: { target: 20, pokemoncenter: 20, costco: 20 }, base: 20, request: null, canRequest: true, discord: "sam_sample" });
  if (p === "/master/status") { W.statusGets++; return W.owner ? json(route, 200, W.st) : json(route, 403, { error: "only your FAFO" }); }
  if (p === "/master/feed") return W.owner ? json(route, 200, W.feed) : json(route, 403, {});
  if (p === "/master/post" && m === "POST") {
    W.posts.push(JSON.parse(req.postData()));
    const a = W.postAnswer || [200, { ok: true, posted: true }]; W.postAnswer = null;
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
    assert.match(s, /● On · nothing posted yet/);
    assert.match(s, /From before the master list ?Waiting on 2 buyers who haven't opened FAFO since: @yuri and @ned\.sample_x\. Their approved Costco slots join the list the next time they open FAFO\./);
    assert.match(s, /Post now.*Turn off/);
    const now = Date.now();
    W.st = statusOf({ pub, now, changedAt: now - 2 * MIN, postedUpTo: now - 30 * MIN, postedAt: now - 29 * MIN, postedSlots: 12, postedBuyers: 3 });
    await refresh();
    assert.match(await sec(), /● On · last posted today at .* · 12 slots from 3 buyers.*Changes since: posts at .* if nothing else changes\./);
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
    assert.deepEqual(built.files.map((f) => f.name), ["master-costco-profile-stellar.json", "master-costco-profile-hayha.Hayha", "master-costco-logins.txt",
      "master-costco-accounts-stellar.csv", "master-costco-imap-stellar.csv"]);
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
    assert.deepEqual(JSON.parse(out.files[0].text).map((x) => x.profileName), ["Hand Typed - Alex A1", "Hand Typed - Sam C2"], "Target left out, one over the limit left out");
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
    assert.deepEqual(JSON.parse(out.files[0].text).map((x) => x.profileName), ["alex.sample - Alex A1", "sam_sample - Sam C3"]);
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
    assert.deepEqual(b.files.map((f) => f.name), built.files.map((f) => f.name));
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

  await test("Turn off and Turn on", async () => {
    W.st = statusOf({ pub });
    await refresh();
    await page.click('#s-master [data-act="master-off"]');
    await page.waitForFunction(() => /● Off/.test(document.getElementById("s-master").textContent));
    assert.deepEqual(W.onPosts, [{ on: false }]);
    assert.match(await lastToast(), /The master list is off\. The license server no longer keeps your buyers' Costco batches for it\./);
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
    const note = "Your seller keeps a master list of the Costco slots they've approved.";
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
