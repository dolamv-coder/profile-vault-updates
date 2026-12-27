// Tests Send to buyer in the newest page (index-X.Y.Z.html), from 1.9.138: the seller's own FAFO sends orders it picks to one of
// its buyers' FAFOs, with their ship-to and tracking, and each update; an address it was sent to sends that buyer future orders
// by itself; and the buyer's FAFO puts what the seller sent on the order (applySellerAlerts, sellerDetailsApply). The page's own
// code runs here: the SHARE-START block, reportSharedOrders against a pretend license worker, and the Jig code that writes the
// address variants the key must see through. Sample names and addresses only.
//   node .github/scripts/send-to-buyer.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have Send to buyer; a page named on the command line that doesn't is skipped.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const newest = readdirSync(root).map((f) => /^index-(\d+\.\d+\.\d+)\.html$/.exec(f)).filter(Boolean).map((m) => m[1]).sort(cmp).pop();
const file = process.argv[2] || join(root, `index-${newest}.html`);
const html = readFileSync(file, "utf8");
if (!html.includes("/* SHARE-START")) {
  if (!process.argv[2]) { console.error(`${file} has no Send to buyer (SHARE-START): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no Send to buyer, skipped`); process.exit(0);
}
const block = (a, b) => { const s = html.indexOf(a), e = html.indexOf(b, s); assert.ok(s >= 0 && e > s, `couldn't find ${a}`); return html.slice(s, e); };
const fn = (head) => { const s = html.indexOf(head); assert.ok(s >= 0, head); let i = html.indexOf("{", s), d = 0; do { d += html[i] === "{" ? 1 : html[i] === "}" ? -1 : 0; i++; } while (d); return html.slice(s, i); };
const line = (re) => { const m = html.match(re); assert.ok(m, String(re)); return m[0]; };

const code = [
  line(/^const norm = .*$/m), line(/^const STORES = .*$/m), line(/^const storeKeyOf = .*$/m), line(/^const orderStoreLabel = .*$/m), line(/^function orderKey\(o\)\{.*\}$/m),
  line(/^const STAGE_RANK = .*$/m), line(/^const ALERT_STEPS = .*$/m), line(/^const genRand = .*$/m), line(/^const genPick = .*$/m),
  block("const CARRIERS = {", "function detectCarrier"), fn("function mergeTracking(o, list){"),
  block("const JIG_DIRS = ", "function jigAssign(rows"),   // Jig's tables, jigOrdinal, JIG_UNIT_AT_END and jigChoices
  block("const pkcNum = ", "// One key per building"), fn("function pkcForms(b){"),   // Jig for Pokémon Center's ways of writing an address
  line(/^const plural = .*$/m), line(/^const orderNoPlain = .*$/m), line(/^const ORDER_NO_MAIL = .*$/m), fn("function mailboxKey(email){"), line(/^const cleanBoxKey = .*$/m), fn("function syncHash(str){"),
  ...(html.includes("function orderSubBeforeTax(o){") ? [line(/^const moneyCents = [^\n]*\n[^\n]*\n[^\n]*\n\};$/m), fn("function orderSubBeforeTax(o){")] : []),
  block("/* SHARE-START", "/* SHARE-END */"),
  block("const SHARE = {busy", "// Send to buyer, on the Orders selection bar"), fn("function dropBuyerAddrs(m, gone){"),
  line(/^const SELLER_DET_FROM = .*$/m), ...(/^const SELLER_TRK_FROM = /m.test(html) ? [line(/^const SELLER_TRK_FROM = .*$/m)] : []), fn("async function pollSellerAlerts(){"), fn("function applySellerAlerts(list, seenBefore){"),
].join("\n");
const prelude = `let S = null; const MODE = "vault"; let OWNER = true; const UI = {view:"orders"}; const calls = [];
  const raffleMarkOrders = () => 0;   // 1.9.168: marks a Target drawing win's purchase (o.raffle), on the raffle side of the page
  const raffleHeld = () => false, raffleOrderSent = (o) => !!(o.buyerTold && Object.keys(o.buyerTold).length) || !!(o.shareTold && o.shareTold.id);   // 1.9.168: a new Target order held for its mailbox's drawing check
  const isPremiumOwner = () => OWNER, sellerLic = () => "PVLT-TEST-TEST-TEST-TEST", persist = () => {}, renderMain = () => {}, refreshPremium = () => calls.push("premium");
  const orderById = (id) => (S.orders || []).find(o => o.id === id) || null;
  const OALERT = {busy:false}, SYNC = {busy:false, state:"", gotAt:0, oneStoreDue:false}, W = {on:false, blocked:false, caught:true, soon:[]};
  const syncOn = () => W.on, syncBlocked = () => W.blocked, sellerCaughtUp = () => W.caught, syncSoon = (ms) => W.soon.push(ms);
  // pollSellerAlerts' surroundings
  const DESK = true, document = {hidden:false}, sellerAlertsCan = () => true, sellerAlertsWait = () => 0, sellerAlertsSoon = () => {}, syncRender = () => {}, autoPicturesSoon = () => {};
  const ALERT_STEP_TEXT = {placed:"order placed", shipped:"shipped", arriving:"arriving", delivered:"delivered", canceled:"canceled"}, sendAlert = () => {}, toast = () => {};
  let sellerBusy = false, sellerAskedAt = 0;
  // Forwarding's surroundings (1.9.139): the desktop app's two calls, and what holds a run back.
  const PV = {calls:[], find:null, forward:null}, window = {pvDesktop:{findOrderMail:(...a) => { PV.calls.push(["find", ...a]); return PV.find(...a); }, forwardMail:(...a) => { PV.calls.push(["forward", ...a]); return PV.forward(...a); }}};
  // 1.9.178: fwdCfg/sync/clean carry OAuth creds via deskAuth (defined elsewhere in the page); mirror it here (app-password inboxes take the plain branch, as the pre-OAuth inline cfg did).
  const deskAuth = (i) => i && i.authMethod === "oauth"
    ? { email:i.email, host:i.host || "outlook.office365.com", port:i.port || "993", authMethod:"oauth", clientId:i.clientId || "", refreshToken:i.refreshToken || "", clientSecret:i.clientSecret || "", tenant:i.tenant || "consumers" }
    : { email:i.email, password:i.password, host:i.host, port:i.port };
  const imapReady = (i) => !!(i && i.email && (i.password || (i.authMethod === "oauth" && i.clientId && i.refreshToken)));   // 1.9.181: forwardPlan uses it (app-password inboxes behave as before)
  const SYNCING = new Set(), CLEAN = {busy:false}, ORDER_MAIL = {busy:0}; let autoCleanRunning = false;
  let SERVER = async () => ({ok:true, status:200, json:async () => ({ok:true})});
  const alertApi = (path, opts) => { calls.push([path, opts && opts.body ? JSON.parse(opts.body) : null]); if (opts && opts.signal) calls.push("signal"); return SERVER(path, opts && opts.body ? JSON.parse(opts.body) : null); };`;
const api = new Function(prelude + code + `
  return {shareKeepCancels:typeof shareKeepCancels === "function" ? shareKeepCancels : null, shareCxDue:typeof shareCxDue === "function" ? shareCxDue : null,
    setS:(s) => { S = s; }, getS:() => S, setOwner:(v) => { OWNER = v; }, setServer:(f) => { SERVER = f; }, calls, SHARE, W, OALERT, SELLER_DET_FROM,
    SELLER_TRK_FROM:typeof SELLER_TRK_FROM === "number" ? SELLER_TRK_FROM : 0,
    shareAddrKey, shareTargetOf, sharePlan, shareMark, sellerDetailsApply, sellerSentPass, dropBuyerAddrs,
    fwdSharers:typeof fwdSharers === "function" ? fwdSharers : null, fwdAlsoBy:typeof fwdAlsoBy === "function" ? fwdAlsoBy : null,
    fwdAfterRun:typeof fwdAfterRun === "function" ? fwdAfterRun : null, FWD_NEW_MS:typeof FWD_NEW_MS === "number" ? FWD_NEW_MS : 0,
    forwardPlan, forwardFresh, forwardMark, forwardScope, forwardHad, fwdDest, forwardSharedMail, forwardSynced, FWD, PV, SYNCING, ORDER_MAIL, CAN_FORWARD, FWD_NOTE_RE, reportSharedOrders, sharedOrdersSynced, applySellerAlerts, pollSellerAlerts, jigChoices, pkcForms, shareDetOf};`)();

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const DAY = 86400000, T0 = Date.UTC(2026, 10, 1, 12);
let seq = 0;
const order = (o) => ({ id: "o" + ++seq, createdAt: T0 + DAY, store: "target", storeName: "", item: "Ditto Premium Collection", orderNo: "102000000000001",
  qty: "2", total: "$119.98", at: "2026-11-02", shipTo: "Sam Buyer", shipAddr: "1 Main St, Apt 2, Austin, TX 78701", card: "Visa ••1234", stage: "placed", inbox: "seller@example.com", ...o });
const oneLine = (v, state = "TX") => `${v.line1}${v.line2 ? ", " + v.line2 : ""}, ${v.city}, ${state} ${v.zip}${v.zip4 ? "-" + v.zip4 : ""}`;

console.log("The address key");
await test("every way Jig for Target writes an address has its key, and another street, number or ZIP doesn't", () => {
  for (const a of [{ line1: "1801 N Orchard Dr", line2: "Apt 4", city: "Saint Paul", zip: "55101" }, { line1: "200 18th Ave NW", line2: "", city: "Austin", zip: "78701" },
    { line1: "500 W 21st St", line2: "Unit 12", city: "Fort Worth", zip: "76102" }, { line1: "77 Meadow Ln", line2: "", city: "Mount Vernon", zip: "10550" },
    { line1: "120 Oak Falls", line2: "Apt 3", city: "Austin", zip: "78701" }, { line1: "100 State St", line2: "", city: "Austin", zip: "78701" }, { line1: "100 County Road 12", line2: "", city: "Austin", zip: "78701" },
    { line1: "5000 Nolensville Pike", line2: "Ste 4", city: "Nashville", zip: "37211" }, { line1: "100 Business Loop 70", line2: "", city: "Columbia", zip: "65203" },
    { line1: "100 N St NW", line2: "", city: "Washington", zip: "20001" }, { line1: "77 Saint Marks Pl", line2: "Apt 4", city: "New York", zip: "10003" },
    { line1: "1200 N Hwy 75", line2: "Apt 3", city: "Sherman", zip: "75090" }, { line1: "3041 W Avenue K", line2: "", city: "Lancaster", zip: "93536" },
    { line1: "10 Main St", line2: "", city: "Sainte Genevieve", zip: "63670" }, { line1: "350 S 400 E", line2: "Apt 2", city: "Salt Lake City", zip: "84111" }]) {
    const vs = api.jigChoices(a, ["line1", "line2", "city", "zip"]).order;
    assert.ok(vs.length > 5, `Jig writes ${oneLine(a)} many ways: ${vs.length}`);
    const keys = new Set(vs.map((v) => api.shareAddrKey(oneLine(v)))), want = api.shareAddrKey(oneLine(a));
    assert.ok(want, oneLine(a));
    assert.deepEqual([...keys], [want], `${oneLine(a)}: ${[...keys].join(" / ")}`);
  }
  const k = api.shareAddrKey("1 Main St, Apt 2, Austin, TX 78701");
  for (const same of ["1 Main Street, Austin, TX 78701-1234", "1 MAIN ST #2, AUSTIN, TX 78701", "1 Main St., Ste 450, Austin, TX 78701", "1 Main St Apt 2, Austin TX 78701",
    "1 Main St 45, Austin, TX 78701", "1 Main St, Bldg 3, Austin, TX 78701", "1 Main St, #fl5, Austin, TX 78701", "1 Ma.in St, Austin, TX 78701", "1 Main Str, Spc 12, Austin, TX 78701",
    "1 Main St Apt B, Austin, TX 78701", "Apt 2, 1 Main St, Austin, TX 78701", "1 Main St # 2, Austin, TX 78701"])
    assert.equal(api.shareAddrKey(same), k, same);
  for (const other of ["2 Main St, Austin, TX 78701", "1 Main St, Austin, TX 78702", "1 Oak St, Austin, TX 78701", "1 Main Ave, Austin, TX 78701", "1 S Main St, Austin, TX 78701"])
    assert.notEqual(api.shareAddrKey(other), k, other);
  assert.equal(api.shareAddrKey("200 18th Ave N, Austin, TX 78701"), api.shareAddrKey("200 Eighteenth Avenue North, Austin, TX 78701"));
  assert.equal(api.shareAddrKey("21 Twenty-First St, Austin, TX 78701"), api.shareAddrKey("21 21st Street, Austin, TX 78701"));
  assert.equal(api.shareAddrKey("P.O. Box 12, Austin, TX 78701"), api.shareAddrKey("PO Box 12, Austin, TX 78701"));
  assert.notEqual(api.shareAddrKey("PO Box 12, Austin, TX 78701"), api.shareAddrKey("PO Box 13, Austin, TX 78701"));
  for (const none of ["", "Austin, TX", "1 Main St", "somewhere 78701", "One Main St, 2nd Floor, Austin, TX 78701", "4B, Austin, TX 78701", "RR 2, Ozark, AR 72949",
    "2 Floor, 100 Broadway, New York, NY 10006"]) assert.equal(api.shareAddrKey(none), "", none);
  // A company, unit or c/o line before the street isn't taken for it.
  assert.equal(api.shareAddrKey("7 Seas Logistics, 1 Reship Way, Wilmington, DE 19720"), api.shareAddrKey("1 Reship Way, Wilmington, DE 19720"));
  assert.notEqual(api.shareAddrKey("7 Seas Logistics, 1 Reship Way, Wilmington, DE 19720"), api.shareAddrKey("7 Seas Logistics, 700 Commerce Dr, Wilmington, DE 19720"));
  assert.equal(api.shareAddrKey("2 Floor, 100 Main St, Austin, TX 78701"), k.replace("1 MAIN", "100 MAIN"));
  assert.equal(api.shareAddrKey("100 Broadway, Apt 4, New York, NY 10006"), api.shareAddrKey("100 Broadway, New York, NY 10006"), "a street with no type, when it's the only line with a number");
  // A rural route's box on a line of its own is the address.
  assert.notEqual(api.shareAddrKey("RR 2, Box 15, Ozark, AR 72949"), api.shareAddrKey("RR 2, Box 99, Ozark, AR 72949"));
  assert.equal(api.shareAddrKey("RR 2, Box 15, Ozark, AR 72949"), api.shareAddrKey("RR 2 Box 15, Ozark, AR 72949"));
});
await test("a numbered road's own number is never taken for a unit, nor a word for one", () => {
  const key = (x) => api.shareAddrKey(x + ", Austin, TX 78701");
  for (const [a, b] of [["100 Route 66", "100 Route 9"], ["100 County Road 12", "100 County Road 13"], ["100 County Rd 12", "100 County Road 13"], ["100 State Road 84", "100 State Road 85"],
    ["100 N Loop 12", "100 N Loop 13"], ["100 State Route 9", "100 State Route 10"], ["100 Private Road 5", "100 Private Road 6"], ["100 Township Road 5", "100 Township Road 6"],
    ["100 Highway 50", "100 Highway 51"], ["100 Forest Service Road 5", "100 Forest Service Road 6"], ["100 Farm to Market Road 1960", "100 Farm to Market Road 1961"],
    ["100 Old Lot Rd", "100 Old Office Park"], ["100 Broadway 473", "100 Broadway"], ["100 Park Road 4", "100 Park Road 5"],
    ["100 Cty Rd 12", "100 Cty Rd 13"], ["100 Cnty Road 12", "100 Cnty Road 13"], ["100 Prvt Rd 5", "100 Prvt Rd 6"], ["100 Recreation Rd 12", "100 Recreation Rd 13"],
    ["100 National Forest Rd 12", "100 National Forest Rd 13"], ["100 N Ranch Rd 620", "100 N Ranch Rd 2222"], ["100 N Forest Rd 12", "100 N Forest Rd 13"],
    ["100 Ranch-to-Market Road 12", "100 Ranch-to-Market Road 13"], ["100 Farm-to-Market Road 12", "100 Farm-to-Market Road 13"], ["100 FS Rd 42", "100 FS Rd 11"],
    ["21000 Pacific Coast Hwy 1", "21000 Pacific Coast Hwy 2"], ["100 Business Loop 70", "100 Business Loop 44"], ["100 Historic Route 66", "100 Historic Route 9"],
    ["120 Oak Fls", "120 Oak Fld"], ["120 Oak Fls", "120 Oak Flt"], ["120 Oak Fls", "120 Oak"], ["1234 Lee Road 379", "1234 Lee Road 430"], ["1234 Lee Rd 379 Apt 2", "1234 Lee Road 298"],
    ["100 Lake Rd 54-56", "100 Lake Rd 54-80"], ["12000 N RM 620", "12000 N RM 2222"], ["100 Old RM 12", "100 Old RM 13"], ["12000 N RM 620", "12000 N Lot 5"]])
    assert.ok(!key(a) || key(a) !== key(b), `${a} / ${b}: ${key(a)}`);   // "" never matches: those wait
  assert.equal(key("120 Oak Fls"), key("120 Oak Falls"), "Fls is a street type, not a floor");
  assert.equal(key("100 Route 66 707"), key("100 Route 66"));
  assert.equal(key("1 Main St B"), key("1 Main St Apt B"), "a letter unit written bare");
  assert.equal(key("100 Main St Bl.dg 3"), key("100 Main St"), "Jig for Target's dot inside a unit's word");
  assert.equal(key("100 Main St Lot 5"), key("100 Main St"));
  assert.notEqual(key("100 Broadway Apt 4"), key("100 Broadway 5"), "a street with no type keeps a unit on line 1: those wait");
  // Puerto Rico: the urbanization is part of the address.
  const pr = (x) => api.shareAddrKey(x);
  assert.notEqual(pr("Urb Las Gladiolas, 150 Calle A, San Juan, PR 00926"), pr("Urb Sevilla, 150 Calle A, San Juan, PR 00926"));
  assert.equal(pr("Urb Las Gladiolas, 150 Calle A, San Juan, PR 00926"), pr("150 Calle A, Urb. Las Gladiolas, San Juan, PR 00926-3232"));
  assert.equal(pr("150 Calle A, San Juan, PR 00926"), "", "no urbanization: it waits");
  assert.ok(pr("PO Box 1234, San Juan, PR 00936") && pr("HC 01 Box 1234, Utuado, PR 00641"), "a box needs none");
  assert.notEqual(pr("HC 01 Box 1234, Utuado, PR 00641"), pr("HC 01 Box 1235, Utuado, PR 00641"));
  // Two towns in one ZIP with the same street names; the city as Jig writes it is the same city.
  assert.notEqual(api.shareAddrKey("100 Maple Ave, Riverhead, NY 11901"), api.shareAddrKey("100 Maple Ave, Flanders, NY 11901"));
  assert.equal(api.shareAddrKey("100 Maple Ave, Saint Paul, MN 55101"), api.shareAddrKey("100 Maple Avenue, St. Paul, MN 55101"));
  // Numbered lanes and drives, and a direction that is a street's whole name.
  for (const [a, b] of [["150 Fire Lane 12", "150 Fire Lane 13"], ["19 Private Drive 155", "19 Private Drive 263"], ["154 Pvt Dr 64", "154 Pvt Dr 65"], ["150 Fire Lane 12a", "150 Fire Ln 15"],
    ["100 N St NW", "100 North St NW"], ["100 E St", "100 East St"], ["3041 W Avenue K", "3041 W Avenue J"], ["131 S Avenue 57", "131 S Avenue 56"],
    ["100 E Avenue C", "100 E Avenue D"], ["500 N Street 5", "500 N Street 6"]]) assert.notEqual(key(a), key(b), `${a} / ${b}`);
  for (const x of ["350 S 400 E", "1234 FM 529", "1234 CR 456"]) assert.ok(key(x), x + " keeps a key");
  assert.equal(key("100 N Main St"), key("100 North Main Street"), "a direction before a name is folded");
  // A unit line isn't the street when the house number is written out.
  assert.equal(api.shareAddrKey("One Lincoln St, 12 B, Boston, MA 02111"), "");
  assert.equal(api.shareAddrKey("One Main St, 2 Fl, Boston, MA 02110"), "");
  assert.equal(key("100 Main St Lot 5 219"), key("100 Main St Lot 5"), "Jig for Pokémon Center's number after a unit on line 1");
  assert.equal(key("100 County Road 12 595"), key("100 County Road 12"), "Jig for Pokémon Center's bare number after a road's own");
  assert.equal(key("100 County Rd 12"), key("100 County Road 12"));
  assert.equal(key("200 18th Ave NW 45"), key("200 18th Ave NW"));
  assert.equal(key("100 Court St"), key("100 Court Street"), "a type that's the street's name");
  assert.notEqual(key("100 Court St"), key("100 St"));
});
await test("every way Jig for Pokémon Center writes a building on a street has its key; on a road, its bare number keeps one of its own", () => {
  const forms = (b) => { const f = api.pkcForms(b); return f.map((x) => x()).concat(f.more ? Array.from({ length: 10 }, () => f.more()()) : []); };
  const keyOf = (v) => api.shareAddrKey(oneLine({ ...v, city: "Austin", zip: "78701" }));
  for (const b of [{ line1: "1801 N Orchard Dr", line2: "" }, { line1: "1801 N Orchard Dr", line2: "Apt 4" }, { line1: "500 W 21st St Apt 12", line2: "" }, { line1: "77 Meadow Ln", line2: "# 3" },
    { line1: "200 18th Ave NW", line2: "" }, { line1: "100 State St", line2: "" }, { line1: "100 Park Ave", line2: "" }, { line1: "100 N Park Ave", line2: "" },
    { line1: "100 Market St", line2: "Apt 4" }, { line1: "100 Forest Dr", line2: "" }, { line1: "1 Main St", line2: "Apt B" }, { line1: "120 Oak Fls", line2: "" }, { line1: "100 Main St Lot 5", line2: "" }]) {
    const want = keyOf(b);
    assert.ok(want, b.line1);
    for (let round = 0; round < 20; round++) for (const v of forms(b)) assert.equal(keyOf(v), want, `${b.line1} ${b.line2} → ${v.line1} | ${v.line2}`);
  }
  for (const b of [{ line1: "100 County Road 12", line2: "" }, { line1: "100 Maple Loop", line2: "" }, { line1: "5000 Nolensville Pike", line2: "" }, { line1: "100 Route 66", line2: "" },
    { line1: "100 Old Mill Rd", line2: "Apt 4" }]) {
    const want = keyOf(b), street = want.split("|")[0];
    for (let round = 0; round < 20; round++) for (const v of forms(b)) {
      const k = keyOf(v);
      assert.ok(k === want || (k.startsWith(street + " ") && /^\d+$/.test(k.split("|")[0].slice(street.length + 1))), `${b.line1} → ${v.line1} | ${v.line2}: ${k}`);
    }
  }
});

console.log("\nWho an order goes to, and what");
const MAIN = api.shareAddrKey("1 Main St, Austin, TX 78701");
const addrs = (o) => ({ [MAIN + "|b1"]: { key: MAIN, id: "b1", name: "@sam", addr: "1 Main St, Austin, TX 78701", at: T0, ...o } });
await test("an order sent by hand goes to that buyer; one stopped, from the seller, or with no number goes nowhere", () => {
  assert.deepEqual(api.shareTargetOf(order({ shareTo: { id: "b2", name: "@kim", by: "hand" } }), addrs()), { id: "b2", name: "@kim", by: "hand" }, "by hand wins over a remembered address");
  assert.equal(api.shareTargetOf(order({ shareTo: { off: true } }), addrs()), null);
  assert.equal(api.shareTargetOf(order({ fromSeller: true }), addrs()), null);
  assert.equal(api.shareTargetOf(order({ orderNo: "" }), addrs()), null);
});
await test("a remembered address sends orders FAFO adds from that day on, any unit there, unless it's remembered for two buyers", () => {
  assert.deepEqual(api.shareTargetOf(order({ shipAddr: "1 Main Street, Unit 9, Austin, TX 78701" }), addrs()), { id: "b1", name: "@sam", by: "addr" });
  assert.equal(api.shareTargetOf(order({ createdAt: T0 - DAY, at: "2026-10-30" }), addrs()), null, "added and placed before");
  assert.ok(api.shareTargetOf(order({ createdAt: T0 - DAY, at: "2026-11-01" }), addrs()), "placed that day");
  assert.ok(api.shareTargetOf(order({ createdAt: T0 + 1, at: "2026-10-01" }), addrs()), "an older order FAFO only found now");
  assert.equal(api.shareTargetOf(order({ shipAddr: "2 Main St, Austin, TX 78701" }), addrs()), null);
  assert.equal(api.shareTargetOf(order({ shipAddr: "" }), addrs()), null);
  const two = Object.assign(addrs(), { [MAIN + "|b9"]: { key: MAIN, id: "b9", name: "@lee", at: T0 } });
  assert.equal(api.shareTargetOf(order(), two), null, "two buyers: it waits to be picked");
});
await test("it sends the order and where it is now, once each, with when each happened and its account; the ship-to or tracking changed sends its step again; a new buyer starts over", () => {
  const o = order({ shareTo: { id: "b1", name: "@sam", by: "hand" }, stage: "shipped", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }], sentTo: "Acct.One@Example.com",
    dates: { shipped: "2026-11-03T10:00:00.000Z", junk: "x" }, statusAt: "2026-11-03" });
  let p = api.sharePlan([o], {});
  const it = p.get("b1")[0];
  assert.deepEqual(it.steps, ["placed", "shipped"]);
  assert.deepEqual(it.events[1], { stage: "shipped", store: "target", storeName: "Target", orderNo: "102000000000001", item: "Ditto Premium Collection", qty: "2", total: "$119.98",
    at: "2026-11-02", account: "acct.one@example.com", auto: false, shipTo: "Sam Buyer", shipAddr: "1 Main St, Apt 2, Austin, TX 78701", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }],
    dates: { placed: "2026-11-02", shipped: "2026-11-03T10:00:00.000Z" } });
  assert.ok(!JSON.stringify(it.events).includes("Visa"), "never the card");
  assert.equal(api.sharePlan([order()], addrs()).get("b1")[0].events[0].auto, true, "a remembered address's is sent as one");
  assert.equal(api.sharePlan([order({ sentTo: "" })], addrs()).get("b1")[0].events[0].account, "seller@example.com", "else its inbox");
  api.shareMark(o, it, T0, ["sent", "sent"]);
  assert.equal(api.sharePlan([o], {}).size, 0, "nothing new");
  o.stage = "delivered";
  assert.deepEqual(api.sharePlan([o], {}).get("b1")[0].steps, ["delivered"]);
  api.shareMark(o, api.sharePlan([o], {}).get("b1")[0], T0, ["sent"]);
  o.tracking = o.tracking.concat([{ number: "9400100000000000000002", carrier: "usps" }]);
  p = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(p.steps, ["delivered"], "its step again, with the new tracking");
  assert.equal(p.events[0].tracking.length, 2);
  api.shareMark(o, p, T0, ["already"]);
  assert.equal(api.sharePlan([o], {}).size, 0);
  o.shipTo = "Sam B Buyer";
  assert.deepEqual(api.sharePlan([o], {}).get("b1")[0].steps, ["delivered"], "the ship-to name changed");
  api.shareMark(o, api.sharePlan([o], {}).get("b1")[0], T0, ["updated"]);
  o.shipAddr = "1 Main Street, Apt 2, Austin, TX 78701";
  assert.deepEqual(api.sharePlan([o], {}).get("b1")[0].steps, ["delivered"], "the address changed");
  o.shareTo = { id: "b2", name: "@kim", by: "hand" };
  assert.deepEqual(api.sharePlan([o], {}).get("b2")[0].steps, ["placed", "delivered"]);
  assert.equal(api.sharePlan([o, order({ id: "zz", orderNo: "9", shareTo: { id: "b1", by: "hand" } })], {}, new Set(["zz"])).size, 1, "only the orders asked for");
});
await test("an order a remembered address sends gets that buyer once it's sent, and keeps them; one on another buyer's account stops; a bad one isn't marked", () => {
  const o = order();
  const it = api.sharePlan([o], addrs()).get("b1")[0];
  api.shareMark(o, it, T0 + 5, ["sent"]);
  assert.deepEqual(o.shareTo, Object.assign({ id: "b1", name: "@sam", by: "addr", at: T0 + 5 }, html.includes("needBill") ? { bill: false } : {}));
  assert.equal(api.sharePlan([o], {}).size, 0, "forgetting the address doesn't take back what went, nor send it again");
  const q = order({ orderNo: "77" });
  api.shareMark(q, api.sharePlan([q], addrs()).get("b1")[0], T0, ["other"]);
  assert.deepEqual([q.shareTo.off, q.shareTold], [true, undefined], "on an account given to another buyer: never by itself");
  assert.equal(api.sharePlan([q], addrs()).size, 0);
  const h = order({ orderNo: "79" }), hit = api.sharePlan([h], addrs()).get("b1")[0];
  h.shareTo = { id: "b2", name: "@kim", by: "hand" };   // picked by hand while that send was out
  api.shareMark(h, hit, T0, ["other"]);
  assert.deepEqual(h.shareTo, { id: "b2", name: "@kim", by: "hand" }, "a buyer picked by hand stays");
  const r = order({ orderNo: "78" });
  api.shareMark(r, api.sharePlan([r], addrs()).get("b1")[0], T0, ["bad"]);
  assert.deepEqual([r.shareTo, r.shareTold], [undefined, undefined]);
});

// Add to their invoice (1.9.161): the page that has it sends `bill` with an order's step as it is now, until the worker answered.
const BILL = html.includes("needBill");
// 1.9.168 (the owner: "For raffles, don't send invoice or wins to any buyers. That will be a separate process."): a Target drawing
// win's purchase (o.raffle, the win's key, which the raffle side writes) goes to no buyer. One that went to a buyer before it was
// marked (a device before 1.9.168 sent it) goes on as any order, so the buyer's copy and invoice line aren't frozen (the review).
// Guarded by the page having the raffle side (raffleOrderMarks), never by the line it tests (the review of 1.9.168: deleting that
// line skipped the test).
if (html.includes("function raffleOrderMarks(")) await test("a Target drawing win's purchase goes to no buyer, by hand, by its address or billed; one that went before goes on as any order, its cancel and emails too", async () => {
  const hand = { id: "b1", name: "@sam", by: "hand" };
  assert.equal(api.sharePlan([order({ raffle: "w1", shareTo: hand })], {}).size, 0, "by hand");
  assert.equal(api.sharePlan([order({ raffle: "w1" })], addrs()).size, 0, "by its address");
  assert.equal(api.sharePlan([order({ raffle: "w1", shareTo: Object.assign({ bill: true }, hand) })], {}).size, 0, "billed");
  assert.equal(api.sharePlan([order({ raffle: "w1", shareTo: Object.assign({ bill: true }, hand), stage: "canceled" })], {}).size, 0, "nor its cancel: it never went");
  assert.equal(api.sharePlan([order({ raffle: "w1" }), order({ orderNo: "102000000000002" })], addrs()).get("b1").length, 1, "the other order still goes");
  // Sent before it was marked: its next step goes, with its tracking, as for any order.
  const went = order({ raffle: "w1", shareTo: hand, shareTold: { id: "b1", steps: { placed: 1 }, det: "" }, stage: "shipped", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }] });
  const wit = api.sharePlan([went], {}).get("b1")[0];
  assert.deepEqual(wit.steps, ["shipped"], "not frozen");
  // On an invoice Send to buyer put it on: its cancel goes, once, with bill.
  const o = order({ raffle: "w1", shareTo: Object.assign({ bill: true }, hand), shareTold: { id: "b1", steps: { placed: 1 }, det: "" }, shareBill: { id: "b1", billed: 1, onInv: 1 }, stage: "canceled" });
  const it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]]);
  api.shareMark(o, it, T0, ["sent"], ["canceled"]);
  assert.equal(api.sharePlan([o], {}).size, 0, "once");
  // Its emails: only once it went (as any order), so one that went before is forwarded and one never sent isn't.
  const IB = [{ id: "i1", email: "seller.box@gmail.com", password: "app-pw", host: "imap.gmail.com", port: 993 }], EM = { b1: { email: "sam.friend@example.com", name: "@sam", at: T0 } };
  const f = (x) => order(Object.assign({ shareTo: hand, shareTold: { id: "b1", steps: { placed: 1 }, det: "" }, inbox: "sellerbox@gmail.com", at: "2026-11-05", orderNo: "902003840648514" }, x));
  const now = Date.UTC(2026, 10, 7, 12);
  assert.equal(api.forwardPlan([f({})], EM, IB, now).groups.length, 1, "its twin is");
  assert.equal(api.forwardPlan([f({ raffle: "w1" })], EM, IB, now).groups.length, 1, "one that went before is too");
  assert.equal(api.forwardPlan([f({ raffle: "w1", shareTold: undefined })], EM, IB, now).groups.length, 0, "one never sent isn't");
  // Sent by hand, it isn't counted as on the buyer's Dashboard: Send's toast says it wasn't sent (the review of 1.9.168).
  const mk = (x) => order(Object.assign({ shareTo: { id: "b1", name: "@sam", by: "hand", at: T0 } }, x));
  const a = mk({ raffle: "w1" }), b = mk({ orderNo: "102000000000009", shareTold: { id: "b1", steps: { placed: 1 }, det: api.shareDetOf(mk({})), acct: "seller@example.com" } });
  api.setS({ orders: [a, b], settings: { buyerAddrs: {} } });
  api.setServer(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, res: [] }) }));
  const r = await api.reportSharedOrders(new Set([a.id, b.id]));
  assert.equal(r.byBuyer.b1.raffled, 1, "the drawing purchase: not sent");
  assert.ok(!(r.byBuyer.b1.done > 1), "never counted as there");
});
const sb = (o) => o.shareBill || {};
if (BILL) await test("Add to their invoice: the order's step as it is now asks for the bill, with its amount before tax, until the worker answered", () => {
  const to = { id: "b1", name: "@sam", by: "hand", bill: true };
  const o = order({ shareTo: to, stage: "shipped", priceEach: "$59.99", qty: "2", total: "$129.38" });
  let it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.steps, ["placed", "shipped"]);
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill, e.sub]), [["placed", undefined, undefined], ["shipped", true, "119.98"]], "only the step as it is now asks for it");
  api.shareMark(o, it, T0, ["sent", "sent"], [null, null]);
  assert.equal(sb(o).billed, undefined, "the worker couldn't: not marked");
  it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.steps, ["shipped"], "its step goes again, for the bill alone");
  assert.equal(it.events[0].bill, true);
  api.shareMark(o, it, T0, ["already"], ["added"]);
  assert.deepEqual(o.shareBill, { id: "b1", billed: 1, onInv: 1 });
  assert.ok(!("billed" in o.shareTold) && !("onInv" in o.shareTold), "the marks aren't in shareTold, which older pages rewrite");
  assert.equal(api.sharePlan([o], {}).size, 0, "billed: nothing to send");
  o.stage = "delivered";
  it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["delivered", undefined]], "a new step after it's billed doesn't ask again");
  api.shareMark(o, it, T0, ["sent"], undefined);
  assert.deepEqual(o.shareBill, { id: "b1", billed: 1, onInv: 1 }, "kept");
  // A page before 1.9.161 rewrites shareTold whole: the marks stay.
  o.shareTold = { id: "b1", steps: { placed: 1, shipped: 1, delivered: 1 }, det: o.shareTold.det, acct: o.shareTold.acct };
  assert.equal(api.sharePlan([o], {}).size, 0);
  o.stage = "canceled"; o.shareTo = { id: "b1", name: "@sam", by: "hand" };   // sent again later with the box unticked
  it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]], "on an invoice: its cancel takes it off");
  // Unticked: no bill, as before 1.9.161, and no mark; a worker before 1.9.161 (no list) can't bill, so it isn't asked again.
  const u = order({ orderNo: "U1", shareTo: { id: "b1", name: "@sam", by: "hand" } });
  const uit = api.sharePlan([u], {}).get("b1")[0];
  assert.ok(uit.events.every((e) => !("bill" in e) && !("sub" in e)));
  api.shareMark(u, uit, T0, ["sent"], undefined);
  assert.equal(u.shareBill, undefined);
  const v = order({ orderNo: "V1", shareTo: to });
  api.shareMark(v, api.sharePlan([v], {}).get("b1")[0], T0, ["sent"]);
  assert.deepEqual(v.shareBill, { id: "b1", billed: 1 });
  // An order the total doesn't explain (several items) sends no amount: the worker goes by its total.
  const w = order({ orderNo: "W1", shareTo: to, priceEach: "$10.00", qty: "1", total: "$80.00" });
  assert.equal(api.sharePlan([w], {}).get("b1")[0].events[0].sub, "");
});
if (BILL) await test("Add to their invoice: an order canceled before it was billed is never added, and its cancel asks nothing (a line the owner charged again stays)", () => {
  const to = { id: "b1", name: "@sam", by: "hand", bill: true };
  const c = order({ orderNo: "C1", stage: "canceled", shareTo: to });
  let it = api.sharePlan([c], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["placed", undefined], ["canceled", undefined]]);
  api.shareMark(c, it, T0, ["sent", "sent"], undefined);
  assert.deepEqual(c.shareBill, { id: "b1", billed: 1 }, "nothing to add from now on");
  assert.equal(api.sharePlan([c], {}).size, 0);
  // Already sent to its buyer, then canceled, with the box ticked on a later send: the same.
  const d = order({ orderNo: "C2", shareTo: { id: "b1", name: "@sam", by: "hand" } });
  api.shareMark(d, api.sharePlan([d], {}).get("b1")[0], T0, ["sent"], undefined);
  d.stage = "canceled"; d.shareTo = to;
  it = api.sharePlan([d], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", undefined]]);
  api.shareMark(d, it, T0, ["sent"], [null]);
  assert.deepEqual(d.shareBill, { id: "b1", billed: 1 });
  assert.equal(api.sharePlan([d], {}).size, 0);
});
if (BILL) await test("Add to their invoice: a cancel goes with bill until the worker answered it, once for the order, also after it moved to another buyer", () => {
  const o = order({ orderNo: "X1", shareTo: { id: "b1", name: "@sam", by: "hand", bill: true } });
  api.shareMark(o, api.sharePlan([o], {}).get("b1")[0], T0, ["sent"], ["added"]);
  o.stage = "canceled";
  let it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]]);
  api.shareMark(o, it, T0, ["sent"], [null]);
  assert.equal(sb(o).cx, undefined, "the worker couldn't: it goes again");
  it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]], "its cancel again, for the bill alone");
  api.shareMark(o, it, T0, ["already"], ["canceled"]);
  assert.deepEqual(o.shareBill, { id: "b1", billed: 1, cx: 1 });
  assert.equal(api.sharePlan([o], {}).size, 0);
  o.shipTo = "Sam B Buyer";
  it = api.sharePlan([o], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", undefined]], "sent again for its ship-to: never cancels a line the owner charged again");
  // Then sent to another buyer with the box ticked (the second review's repro): the cancel was answered for the order, so
  // nothing goes with bill, and the new buyer is never billed for it.
  o.shareTo = { id: "b2", name: "@kim", by: "hand", bill: true };
  it = api.sharePlan([o], {}).get("b2")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["placed", undefined], ["canceled", undefined]]);
  api.shareMark(o, it, T0, ["sent", "sent"], undefined);
  assert.deepEqual(o.shareBill, { id: "b2", billed: 1, cx: 1 });
  // On an invoice, then moved to another buyer with the box unticked: its cancel still goes with bill (the worker takes it off
  // the first buyer's invoice), also after a page before 1.9.161 rewrote shareTold.
  const m = order({ orderNo: "X2", shareTo: { id: "b1", name: "@sam", by: "hand", bill: true } });
  api.shareMark(m, api.sharePlan([m], {}).get("b1")[0], T0, ["sent"], ["added"]);
  m.shareTo = { id: "b2", name: "@kim", by: "hand" };
  api.shareMark(m, api.sharePlan([m], {}).get("b2")[0], T0, ["sent"], undefined);
  assert.deepEqual(m.shareBill, { id: "b2", onInv: 1 }, "on an invoice, kept across the move; billed is the first buyer's");
  m.stage = "canceled";
  m.shareTold = { id: "b2", steps: { placed: 1, canceled: 1 }, det: "x" };   // a 1.9.160 device sent Kim the cancel first
  it = api.sharePlan([m], {}).get("b2")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]]);
  // Never on an invoice and not to be billed: its cancel goes without bill, as before 1.9.161.
  const n = order({ orderNo: "X3", stage: "canceled", shareTo: { id: "b1", name: "@sam", by: "hand" } });
  assert.ok(api.sharePlan([n], {}).get("b1")[0].events.every((e) => !e.bill));
  // A bill sent with no answer back (asked): its cancel goes with bill, as the worker may have added it.
  const q = order({ orderNo: "X4", stage: "canceled", shareTo: { id: "b1", name: "@sam", by: "hand", bill: true }, shareBill: { asked: ["b1"] },
    shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  it = api.sharePlan([q], {}).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.bill]), [["canceled", true]]);
  api.shareMark(q, it, T0, ["sent"], ["canceled"]);
  assert.deepEqual(q.shareBill, { id: "b1", billed: 1, cx: 1 });
  // The third review: asked is the order's, kept across a move (ticked or not) and an unticked send, until that buyer's bill
  // is answered or a cancel is.
  for (const next of [{ id: "b2", name: "@kim", by: "hand" }, { id: "b2", name: "@kim", by: "hand", bill: true }, { id: "b1", name: "@sam", by: "hand" }]) {
    const a = order({ orderNo: "X5" + seq, shareTo: next, shareBill: { asked: ["b1"] }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
    const plan = api.sharePlan([a], {}).get(next.id)[0];
    api.shareMark(a, plan, T0, plan.events.map(() => "sent"), plan.events.map((e) => (e.bill ? "not" : null)));
    assert.deepEqual(a.shareBill.asked, ["b1"], JSON.stringify(next) + ": another buyer's answer, or none, doesn't settle b1's");
    a.stage = "canceled";
    assert.deepEqual(api.sharePlan([a], {}).get(next.id)[0].events.filter((e) => e.stage === "canceled").map((e) => e.bill), [true], JSON.stringify(next));
  }
  const b = order({ orderNo: "X6", shareTo: { id: "b1", name: "@sam", by: "hand", bill: true }, shareBill: { asked: ["b1"] }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  api.shareMark(b, api.sharePlan([b], {}).get("b1")[0], T0, ["already"], [null]);
  assert.deepEqual(b.shareBill.asked, ["b1"], "a null answer to a request that didn't ask it settles nothing (an earlier one may have written it)");
  api.shareMark(b, api.sharePlan([b], {}).get("b1")[0], T0, ["already"], ["had"]);
  assert.equal(b.shareBill.asked, undefined, "that buyer's answer read settles it");
  assert.equal(b.shareBill.onInv, 1);
  const c2 = order({ orderNo: "X7", shareTo: { id: "b1", name: "@sam", by: "hand", bill: true }, shareBill: { asked: ["b1"] }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  api.shareMark(c2, api.sharePlan([c2], {}).get("b1")[0], T0, ["already"], ["?"]);
  assert.deepEqual(c2.shareBill.asked, ["b1"], "an answer that couldn't be read settles nothing");
});
if (BILL) await test("Add to their invoice on a remembered address: its orders not given yet are billed, the same day's too; one given before stays as it was", () => {
  assert.deepEqual(api.shareTargetOf(order(), addrs({ bill: true })), { id: "b1", name: "@sam", by: "addr", bill: true });
  assert.deepEqual(api.shareTargetOf(order(), addrs()), { id: "b1", name: "@sam", by: "addr" }, "one remembered without it: not billed");
  // The second review's repro: remembered with it at 11:00, orders FAFO added at 10:00 the same day are given to the buyer
  // by the same-day rule, and billed.
  assert.equal(api.shareTargetOf(order({ createdAt: T0 - 3600000, at: "2026-11-01" }), addrs({ bill: true, billFrom: T0 })).bill, true);
  const o = order({ orderNo: "R1" }), it = api.sharePlan([o], addrs({ bill: true })).get("b1")[0];
  assert.deepEqual(it.events.map((e) => [e.stage, e.auto, e.bill]), [["placed", true, true]]);
  api.shareMark(o, it, T0 + 5, ["sent"], ["added"]);
  assert.deepEqual(o.shareTo, { id: "b1", name: "@sam", by: "addr", at: T0 + 5, bill: true });
  assert.deepEqual(o.shareBill, { id: "b1", billed: 1, onInv: 1 });
  const g = order({ orderNo: "R3" });
  api.shareMark(g, api.sharePlan([g], addrs()).get("b1")[0], T0, ["sent"]);
  assert.deepEqual([g.shareTo.bill, api.shareTargetOf(g, addrs({ bill: true, billFrom: T0 + 100 })).bill], [false, false], "given before it was billed: never after the fact");
  const q = order({ orderNo: "R2" });
  api.shareMark(q, api.sharePlan([q], addrs({ bill: true })).get("b1")[0], T0, ["other"], [null]);
  assert.deepEqual([q.shareTo.off, q.shareTold, q.shareBill], [true, undefined, undefined], "on another buyer's account: neither sent nor billed");
});
if (BILL) await test("Add to their invoice: a remembered address's order a FAFO before 1.9.161 gave the buyer is billed if it was given after the address was billed", () => {
  const ent = addrs({ bill: true, billFrom: T0 + 100 });
  const mk = (to) => order({ orderNo: "Y" + ++seq, shareTo: Object.assign({ id: "b1", name: "@sam", by: "addr" }, to) });
  assert.equal(api.shareTargetOf(mk({ at: T0 + 200 }), ent).bill, true, "given after: billed");
  assert.equal(api.shareTargetOf(mk({ at: T0 + 50 }), ent).bill, undefined, "given before it was billed: not after the fact");
  assert.equal(api.shareTargetOf(mk({ at: T0 + 200, bill: false }), ent).bill, false, "one 1.9.161 marked keeps what it said");
  assert.equal(api.shareTargetOf(mk({ at: T0 + 200 }), addrs()).bill, undefined, "an address remembered without it");
  assert.equal(api.shareTargetOf(mk({ at: T0 + 200, id: "b9" }), ent).bill, undefined, "another buyer's entry");
});

console.log("\nSending them (a pretend license worker)");
const ok = (body) => ({ ok: true, status: 200, json: async () => body || { ok: true } });
const no = (status, error) => ({ ok: false, status, json: async () => ({ error }) });
const reset = (orders, w = {}) => { api.setS({ orders, settings: {} }); api.calls.length = 0; Object.keys(api.SHARE.err).forEach((k) => delete api.SHARE.err[k]); Object.assign(api.W, { on: false, blocked: false, caught: true, soon: [] }, w); api.SHARE.want = false; api.OALERT.busy = false; };
const posts = () => api.calls.filter((c) => Array.isArray(c) && c[0] === "/alerts/share");
await test("each buyer's orders go in requests of up to 100 events, an order's events never split, and are marked once the worker took them", async () => {
  const orders = Array.from({ length: 70 }, (_, i) => order({ id: "x" + i, orderNo: "N" + i, stage: i % 2 ? "shipped" : "placed", shareTo: { id: i < 60 ? "b1" : "b2", name: "x", by: "hand" } }));
  reset(orders); api.setServer(async () => ok());
  let r = await api.reportSharedOrders();
  assert.equal(r.sent, 70); assert.deepEqual(r.failed, []);
  assert.deepEqual(posts().map((c) => [c[1].to, c[1].events.length]), [["b1", 90], ["b2", 15]], "b1: 30 placed + 30 × 2; b2: 10 orders");
  assert.ok(orders.every((o) => o.shareTold && o.shareTold.steps.placed));
  api.calls.length = 0;
  assert.equal((await api.reportSharedOrders()).sent, 0);
  assert.equal(api.calls.length, 0, "nothing to send: no request");
  const many = Array.from({ length: 120 }, (_, i) => order({ id: "m" + i, orderNo: "M" + i, stage: "shipped", shareTo: { id: "b1", name: "x", by: "hand" } }));
  reset(many);
  api.setServer(async (path, body) => ok({ ok: true, res: body.events.map((e, i) => e.orderNo === "M3" ? "other" : "sent") }));
  r = await api.reportSharedOrders();
  assert.deepEqual(posts().map((c) => c[1].events.length), [100, 100, 40]);
  assert.equal(r.sent, 119, "the one the worker didn't take isn't counted");
  assert.equal(many[3].shareTold, undefined, "nor marked (sent by hand: no stop)");
  assert.ok(many.filter((o) => o.id !== "m3").every((o) => o.shareTold.steps.shipped));
});
if (BILL) await test("Add to their invoice: the worker's answer per event marks each order, and the run counts those put on the invoice", async () => {
  const to = { id: "b1", name: "@sam", by: "hand", bill: true };
  const orders = [order({ id: "p1", orderNo: "P1", shareTo: to }), order({ id: "p2", orderNo: "P2", stage: "shipped", shareTo: to }), order({ id: "p3", orderNo: "P3", shareTo: to }),
    order({ id: "p4", orderNo: "P4", shareTo: { id: "b1", name: "@sam", by: "hand" } })];
  reset(orders);
  api.setServer(async (path, body) => ok({ ok: true, res: body.events.map(() => "sent"),
    bill: body.events.map((e) => !e.bill ? null : e.orderNo === "P3" ? null : e.orderNo === "P2" ? "had" : "added") }));
  const r = await api.reportSharedOrders();
  assert.deepEqual(posts()[0][1].events.map((e) => [e.orderNo, e.stage, !!e.bill]), [["P1", "placed", true], ["P2", "placed", false], ["P2", "shipped", true], ["P3", "placed", true], ["P4", "placed", false]]);
  assert.equal(r.sent, 4); assert.equal(r.byBuyer.b1.billed, 1, "only the one added");
  assert.deepEqual(orders.map((o) => sb(o).billed), [1, 1, undefined, undefined]);
  assert.equal(sb(orders[2]).asked, undefined, "an answer that came back null: not asked (nothing was written)");
  api.calls.length = 0;
  api.setServer(async (path, body) => ok({ ok: true, res: body.events.map(() => "already"), bill: body.events.map((e) => e.bill ? "added" : null) }));
  const again = await api.reportSharedOrders();
  assert.deepEqual(posts()[0][1].events.map((e) => [e.orderNo, e.stage, !!e.bill]), [["P3", "placed", true]], "the one the worker couldn't bill goes again");
  assert.equal(again.byBuyer.b1.billed, 1);
  assert.equal(sb(orders[2]).billed, 1);
  // No answer back (no connection, a 5xx, a body cut off): asked, so a cancel later goes with bill.
  for (const fail of [async () => { throw new Error("offline"); }, async () => no(502, "bad gateway"), async () => ({ ok: true, status: 200, json: async () => { throw new Error("cut"); } })]) {
    const x = order({ id: "px" + ++seq, orderNo: "PX" + seq, shareTo: to });
    reset([x]); api.setServer(fail);
    await api.reportSharedOrders();
    assert.deepEqual(x.shareBill.asked, ["b1"], String(fail));
    assert.equal(x.shareBill.billed, undefined);
    x.stage = "canceled"; x.shareTold = x.shareTold || { id: "b1", steps: { placed: 1 }, det: "" };
    assert.deepEqual(api.sharePlan([x], {}).get("b1")[0].events.filter((e) => e.stage === "canceled").map((e) => e.bill), [true]);
  }
});
if (BILL) await test("Add to their invoice: asked is noted before the request goes, so a lock mid-request keeps it; a billed order deleted while canceled still sends its cancel", async () => {
  const to = { id: "b1", name: "@sam", by: "hand", bill: true };
  const o = order({ id: "lk1", orderNo: "LK1", shareTo: to });
  reset([o]);
  let seen = null;
  api.setServer(async () => { seen = JSON.parse(JSON.stringify(api.getS().orders[0].shareBill || null)); api.setS({ orders: [], settings: {} }); return ok({ ok: true, res: ["sent"], bill: ["added"] }); });
  await api.reportSharedOrders();
  assert.deepEqual(seen, { asked: ["b1"] }, "noted before it went");
  assert.deepEqual(o.shareBill, { asked: ["b1"] }, "the vault locked meanwhile: the answer isn't applied, asked stays");
  // Deleted while canceled, before its cancel went: it waits on this device and goes with bill.
  const d = order({ id: "dl1", orderNo: "DL1", stage: "canceled", shareTo: to, shareBill: { id: "b1", billed: 1, onInv: 1 }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  reset([]);
  api.getS().shareCancels = undefined;
  api.shareKeepCancels([d, order({ id: "dl2", orderNo: "DL2", stage: "canceled", shareTo: to, shareBill: { id: "b1", billed: 1, cx: 1 } }), order({ id: "dl3", orderNo: "DL3", shareTo: to, shareBill: { id: "b1", onInv: 1 } })]);
  assert.deepEqual(api.getS().shareCancels.map((c) => [c.oid, c.to, c.ev.stage, c.ev.bill, c.ev.orderNo, c.ev.shipTo]), [["dl1", "b1", "canceled", true, "DL1", "Sam Buyer"]], "only a canceled one on an invoice whose cancel wasn't answered");
  api.setServer(async (path, body) => ok({ ok: true, res: body.events.map(() => "already"), bill: body.events.map(() => null) }));
  await api.reportSharedOrders();
  assert.deepEqual(posts().pop()[1].events.map((e) => [e.orderNo, e.stage, e.bill]), [["DL1", "canceled", true]]);
  assert.equal(api.getS().shareCancels.length, 1, "the worker couldn't: it waits");
  api.setServer(async (path, body) => ok({ ok: true, res: body.events.map(() => "already"), bill: body.events.map(() => "canceled") }));
  await api.reportSharedOrders();
  assert.equal(api.getS().shareCancels.length, 0, "answered: done");
  api.calls.length = 0;
  await api.reportSharedOrders(new Set(["x"]));
  assert.equal(posts().length, 0);
});
if (BILL) await test("Add to their invoice: a deleted order's cancel goes to the buyer it goes to now (none after Stop sending), and a refusal or other answer settles asked", async () => {
  const to = { id: "b1", name: "@sam", by: "hand", bill: true };
  reset([]);
  api.getS().settings.buyerAddrs = addrs({ bill: true });
  // Its first bill's answer never came: no shareTold, no id on shareBill (the fourth review).
  const a = order({ id: "k1", orderNo: "K1", stage: "canceled", shareTo: to, shareBill: { asked: ["b1"] } });
  const b = order({ id: "k2", orderNo: "K2", stage: "canceled", shareBill: { asked: ["b1"] } });   // a remembered address's
  const c = order({ id: "k3", orderNo: "K3", stage: "canceled", shareTo: { off: true, at: T0 }, shareBill: { id: "b1", billed: 1, onInv: 1 }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  const m = order({ id: "k4", orderNo: "K4", stage: "canceled", shareTo: { id: "b2", name: "@kim", by: "hand" }, shareBill: { id: "b1", billed: 1, onInv: 1 }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" } });
  api.shareKeepCancels([a, b, c, m]);
  assert.deepEqual(api.getS().shareCancels.map((x) => [x.oid, x.to]), [["k1", "b1"], ["k2", "b1"], ["k4", "b2"]], "after Stop sending its line stays, as the toast said; moved: the buyer it goes to now");
  // A 4xx the worker sends before writing anything, and an "other" answer, take that buyer off asked; a 5xx doesn't.
  for (const [srv, want] of [[async () => no(410, "turned off"), undefined], [async () => no(400, "bad"), undefined], [async () => no(503, "later"), ["b1"]],
    [async (path, body) => ok({ ok: true, res: body.events.map(() => "other"), bill: body.events.map(() => null) }), undefined]]) {
    const x = order({ id: "r" + ++seq, orderNo: "R" + seq, shareTo: to });
    reset([x]); api.setServer(srv);
    await api.reportSharedOrders(new Set([x.id]));
    assert.deepEqual((x.shareBill || {}).asked, want, String(srv));
    // An earlier request's asked, whose answer was never read, may have written it: a refusal now leaves it (the fifth review).
    const y = order({ id: "r" + ++seq, orderNo: "R" + seq, shareTo: to, shareBill: { asked: ["b1"] } });
    reset([y]);
    await api.reportSharedOrders(new Set([y.id]));
    assert.deepEqual(y.shareBill.asked, ["b1"], "earlier asked kept: " + String(srv));
  }
  const z = order({ id: "r" + ++seq, orderNo: "R" + seq, shareTo: to, shareBill: { asked: ["b1"] } });
  reset([z]); api.setServer(async (path, body) => ok({ ok: true, res: body.events.map(() => "sent"), bill: body.events.map(() => null) }));
  await api.reportSharedOrders(new Set([z.id]));
  assert.deepEqual(z.shareBill.asked, ["b1"], "a null answer now settles only what this request asked");
});
await test("a buyer the worker refuses is noted, left an hour, and the others still go; a busy or unreachable worker stops them all until the next run", async () => {
  const orders = [order({ id: "a", orderNo: "A1", shareTo: { id: "b1", name: "@sam", by: "hand" } }), order({ id: "b", orderNo: "B1", shareTo: { id: "b2", name: "@kim", by: "hand" } })];
  reset(orders);
  api.setServer(async (path, body) => body.to === "b1" ? no(410, "This buyer's license is turned off.") : ok());
  let r = await api.reportSharedOrders();
  assert.equal(r.sent, 1); assert.deepEqual(r.failed, [["@sam", "This buyer's license is turned off."]]);
  assert.equal(api.SHARE.err.b1.why, "This buyer's license is turned off.");
  assert.ok(!orders[0].shareTold && orders[1].shareTold);
  api.calls.length = 0; api.setServer(async () => ok());
  r = await api.reportSharedOrders();
  assert.equal(posts().length, 0, "not asked again right away");
  r = await api.reportSharedOrders(new Set(["a"]));
  assert.equal(r.sent, 1, "sent by hand: asked at once"); assert.equal(api.SHARE.err.b1, undefined);
  orders.forEach((o) => { o.stage = "shipped"; });
  api.calls.length = 0;
  api.setServer(async () => no(503, "later"));
  r = await api.reportSharedOrders();
  assert.equal(r.sent, 0); assert.equal(posts().length, 1, "a 5xx stops the run: the next buyer waits");
  assert.equal(orders[0].shareTold.steps.shipped, undefined, "not marked: it goes again");
  api.setServer(async () => { throw new Error("offline"); });
  api.calls.length = 0;
  r = await api.reportSharedOrders();
  assert.equal(r.failed[0][1], "Couldn't reach the license server.");
  assert.equal(posts().length, 1, "no connection: the next buyer isn't tried");
  api.setServer(async () => ok());
  r = await api.reportSharedOrders();
  assert.equal(r.sent, 2);
});
await test("only the seller's own FAFO sends; one that stopped being it (403) stops and checks again", async () => {
  reset([order({ shareTo: { id: "b1", name: "@sam", by: "hand" } })]);
  api.setOwner(false);
  assert.equal((await api.reportSharedOrders()).sent, 0);
  assert.equal(api.calls.length, 0);
  api.setOwner(true);
  api.setServer(async () => no(403, "not the alert sender"));
  const r = await api.reportSharedOrders();
  assert.match(r.failed[0][1], /Only your own FAFO/);
  assert.ok(api.calls.includes("premium"));
});
await test("it waits for a copy that has caught up with the online one, for a window, and for the order alerts; by hand it goes at once", async () => {
  const o = order({ shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([o], { on: true, caught: false }); api.setServer(async () => ok());
  await api.reportSharedOrders();
  assert.equal(posts().length, 0); assert.deepEqual(api.W.soon, [0], "a sync round first"); assert.equal(api.SHARE.want, true);
  api.W.caught = true; api.sharedOrdersSynced();
  await new Promise((r) => setTimeout(r, 0)); await api.reportSharedOrders();
  assert.ok(o.shareTold, "sent once the round caught up");
  for (const [why, w, alerting] of [["a window open or email syncing", { blocked: true }, false], ["the order alerts going", {}, true]]) {
    const q = order({ orderNo: "W" + why.length, shareTo: { id: "b1", name: "@sam", by: "hand" } });
    reset([q], w); api.OALERT.busy = alerting;
    await api.reportSharedOrders();
    assert.equal(posts().length, 0, why);
    await api.reportSharedOrders(new Set([q.id]));
    assert.equal(posts().length, 1, "by hand");
  }
});
await test("with nothing to send no sync round is started, and the wait's timer goes once the round caught up", async () => {
  reset([order({ shareTo: { off: true } })], { on: true, caught: false });
  await api.reportSharedOrders();
  assert.deepEqual([api.W.soon, api.SHARE.want], [[], false], "nothing to send: no round");
  const o = order({ shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([o], { on: true, caught: false }); api.setServer(async () => ok());
  await api.reportSharedOrders();
  assert.ok(api.SHARE.soon, "waiting a minute at most");
  api.W.caught = true; api.sharedOrdersSynced();
  assert.equal(api.SHARE.soon, null, "not another round a minute on");
  await api.reportSharedOrders();
  assert.ok(o.shareTold);
});
await test("taking one of two buyers off an address keeps the orders waiting there waiting; a request gives up after a while", async () => {
  const two = Object.assign(addrs(), { [MAIN + "|b9"]: { key: MAIN, id: "b9", name: "@lee", addr: "1 Main St, Apt 30, Austin, TX 78701", at: T0 + DAY } });
  const y = order({ id: "y", orderNo: "Y1", shipTo: "Lee Neighbor", shipAddr: "1 Main St, Apt 30, Austin, TX 78701", createdAt: T0 + 2 * DAY, at: "2026-11-03" });
  assert.equal(api.shareTargetOf(y, two), null, "waiting between two buyers");
  const left = api.dropBuyerAddrs(two, [MAIN + "|b9"]);
  assert.deepEqual(left, { [MAIN]: "@sam" });
  assert.equal(api.shareTargetOf(y, two), null, "still waiting: the one left starts from now");
  assert.ok(two[MAIN + "|b1"].set && two[MAIN + "|b1"].strict && two[MAIN + "|b1"].at > T0 + 2 * DAY);
  const today = order({ id: "y2", orderNo: "Y2", shipAddr: "1 Main St, Apt 30, Austin, TX 78701", createdAt: two[MAIN + "|b1"].at - 1000, at: new Date(two[MAIN + "|b1"].at).toISOString().slice(0, 10) });
  assert.equal(api.shareTargetOf(today, two), null, "one placed earlier that same day was waiting too");
  assert.ok(api.shareTargetOf(order({ shipAddr: "1 Main St, Austin, TX 78701", createdAt: two[MAIN + "|b1"].at + 1 }), two), "one added from then on goes");
  assert.match(html, /others\.length \|\| \(had && had\.strict\) \? \{strict:true\} : \{\}/, "sending that buyer another order there keeps it strict");
  assert.match(html, /\? `\$\{off === 1 \? "Its address is" : "Their addresses are"\} still kept for /, "Stop sending says who still gets the address");
  reset([order({ shareTo: { id: "b1", name: "@sam", by: "hand" } })]); api.setServer(async () => ok());
  await api.reportSharedOrders();
  assert.ok(api.calls.includes("signal"), "the share request has a time limit");
  assert.match(html, /<input type="checkbox" id="sb-keep"\$\{otherAcct \? "" : " checked"\}>/, "an order on another buyer's account starts with the address unticked");
});
await test("sent by hand: orders already on that buyer's page with nothing new count as done", async () => {
  const a = order({ id: "d1", orderNo: "D1", shareTo: { id: "b1", name: "@sam", by: "hand" } }), b = order({ id: "d2", orderNo: "D2", shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([a, b]); api.setServer(async () => ok());
  await api.reportSharedOrders(new Set(["d1"]));
  api.calls.length = 0;
  const r = await api.reportSharedOrders(new Set(["d1", "d2"]));
  assert.deepEqual([posts().length, r.byBuyer.b1.sent, r.byBuyer.b1.done], [1, 1, 1]);
  assert.match(html, /const there = mine\.sent \+ mine\.done;/, "Send's toast counts them as there");
  assert.match(html, /at:had && \+had\.at && !others\.length \? Math\.min\(\+had\.at, now\) : now/, "remembering again keeps its start only when no other buyer had the address");
});
await test("an order locked away meanwhile isn't marked; two runs at once go one after the other", async () => {
  const o = order({ shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([o]);
  api.setServer(async () => { api.setS(null); return ok(); });
  await api.reportSharedOrders();
  assert.equal(o.shareTold, undefined);
  const q = order({ shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([q]);
  api.setServer(async () => ({ ok: true, status: 200, json: async () => { api.setS(null); return { ok: true }; } }));   // locked while the answer was read
  await api.reportSharedOrders();
  assert.equal(q.shareTold, undefined);
  api.setS({ orders: [], settings: {} }); api.setServer(async () => { throw new Error("boom"); });
  const p = order({ shareTo: { id: "b1", name: "@sam", by: "hand" } });
  reset([p]);
  let open = 0, most = 0;
  api.setServer(async () => { open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 5)); open--; return ok(); });
  await Promise.all([api.reportSharedOrders(), api.reportSharedOrders(), api.reportSharedOrders(new Set([p.id]))]);
  assert.equal(most, 1); assert.equal(posts().length, 1, "the later runs found it sent");
});

console.log("\nOn the buyer's FAFO");
const alert = (o) => ({ id: "a" + Math.random(), oid: "oid0000000000000001", store: "target", storeName: "Target", profile: "", orderNo: "102000000000001", item: "Ditto Premium Collection",
  qty: "2", total: "$119.98", stage: "placed", at: "2026-11-02", createdAt: T0, shipTo: "Sam Buyer", shipAddr: "1 Main St, Apt 2, Austin, TX 78701",
  tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }], ...o });
const buyer = () => ({ orders: [], settings: {}, deletedOrders: {} });
await test("an order the seller sent comes with its ship-to, tracking and when each step happened, the same on every device", () => {
  const a = buyer(), b = buyer(), d = { placed: "2026-11-02", shipped: "2026-11-03T10:00:00.000Z" };
  const list = [alert({ dates: d }), alert({ stage: "shipped", createdAt: T0 + 60000, id: "x2", dates: d })];
  api.setS(a); const news = api.applySellerAlerts(list);
  api.setS(b); api.applySellerAlerts(list.slice().reverse());
  assert.equal(news.length, 2);
  const o = a.orders[0];
  assert.deepEqual([o.id, o.fromSeller, o.stage, o.shipTo, o.shipAddr, o.tracking, o.dates.shipped, o.statusAt],
    ["sa-oid0000000000000001", true, "shipped", "Sam Buyer", "1 Main St, Apt 2, Austin, TX 78701", [{ number: "1ZWY0000000000001", carrier: "ups" }], "2026-11-03T10:00:00.000Z", "2026-11-03"]);
  assert.equal(JSON.stringify(a.orders), JSON.stringify(b.orders));
});
await test("an update brings what the seller changed, never over what the buyer changed", () => {
  const s = buyer(); api.setS(s);
  api.applySellerAlerts([alert()]);
  const o = s.orders[0], at = o.updatedAt;
  let news = api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 1000, shipAddr: "1 Main Street, Apt 2, Austin, TX 78701", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }, { number: "TBA123456789012", carrier: "amazon" }] })]);
  assert.equal(news.length, 0, "no notification for it"); assert.equal(news.changed, true);
  assert.equal(o.shipAddr, "1 Main Street, Apt 2, Austin, TX 78701"); assert.equal(o.tracking.length, 2); assert.equal(o.updatedAt, at, "details don't move the order");
  o.shipTo = "Sam B. (typed)";
  o.tracking.push({ number: "MANUAL1234", carrier: "other" });
  o.tracking = o.tracking.filter((t) => t.number !== "1ZWY0000000000001"); o.trkOff = ["1ZWY0000000000001"];   // the buyer took one off in the order editor
  news = api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 2000, shipTo: "Somebody Else", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }, { number: "TBA123456789012", carrier: "amazon" }, { number: "9400100000000000000009", carrier: "usps" }] })]);
  assert.equal(o.shipTo, "Sam B. (typed)", "the buyer's own name");
  assert.deepEqual(o.tracking.map((t) => t.number), ["TBA123456789012", "9400100000000000000009", "MANUAL1234"], "a new one added, the one the buyer took off stays off, the buyer's own last");
  news = api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 3000, shipTo: "Somebody Else", tracking: [{ number: "9400100000000000000009", carrier: "usps" }] })]);
  assert.deepEqual(o.tracking.map((t) => t.number), ["9400100000000000000009", "MANUAL1234"], "one the seller took off goes");
  assert.equal(api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 4000, shipTo: "Somebody Else", tracking: [{ number: "9400100000000000000009", carrier: "usps" }] })]).changed, undefined, "the same again: nothing");
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 5000, shipTo: "Somebody Else", tracking: [{ number: "9400100000000000000009", carrier: "fedex" }] })]);
  assert.equal(o.tracking[0].carrier, "fedex", "a carrier the seller corrected");
  o.tracking[0] = { number: "9400100000000000000009", carrier: "usps" };   // the buyer put it back
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 6000, shipTo: "Somebody Else", tracking: [{ number: "9400100000000000000009", carrier: "fedex" }, { number: "MANUAL1234", carrier: "other" }] })]);
  assert.equal(o.tracking[0].carrier, "usps", "not over the buyer's");
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 7000, shipTo: "Somebody Else", tracking: [{ number: "9400100000000000000009", carrier: "fedex" }] })]);
  assert.ok(o.tracking.some((t) => t.number === "MANUAL1234"), "the buyer had it first: the seller taking it off leaves it");
  const t = buyer(); api.setS(t);
  api.applySellerAlerts([alert()]);
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 1000, shipTo: "", shipAddr: "" })]);
  assert.deepEqual([t.orders[0].shipTo, t.orders[0].shipAddr], ["", ""], "cleared by the seller while it was still theirs");
});
await test("a number or ship-to a sync merge dropped comes back right after the merge; one the buyer took off stays off until the seller sends it again", () => {
  const s = buyer(); api.setS(s);
  const two = [{ number: "1ZWY0000000000001", carrier: "ups" }, { number: "TBA123456789012", carrier: "amazon" }];
  api.applySellerAlerts([alert({ tracking: two })]);
  const o = s.orders[0];
  o.tracking = [];   // a merge with an edit saved on another device before the numbers came
  assert.equal(api.sellerSentPass(), 1);
  assert.deepEqual(o.tracking.map((t) => t.number), ["1ZWY0000000000001", "TBA123456789012"], "back after the merge, with no row needed");
  assert.equal(api.sellerSentPass(), 0, "and once only");
  const { sellerSent, ...copy } = o; s.orders[0] = Object.assign(copy, { shipTo: "", tracking: [] });   // a whole-unit merge took a page before 1.9.138's copy
  api.applySellerAlerts([alert({ stage: "shipped", createdAt: T0 + 1000, tracking: two })]);
  assert.deepEqual([s.orders[0].tracking.length, s.orders[0].shipTo], [2, "Sam Buyer"], "the next row fills it in");
  const p = s.orders[0];
  p.shipTo = "";   // the buyer cleared it
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 1500, tracking: two })]); api.sellerSentPass();
  assert.equal(p.shipTo, "", "one the buyer cleared stays clear");
  p.tracking = [two[1]]; p.trkOff = ["1ZWY0000000000001"];
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 2000, tracking: two })]);
  assert.deepEqual(p.tracking.map((t) => t.number), ["TBA123456789012"], "taken off by the buyer: stays off");
  p.tracking = two.slice();   // a merge took the other device's tracking, with it still on
  api.sellerSentPass();
  assert.deepEqual(p.tracking.map((t) => t.number), ["TBA123456789012"], "taken off again: the buyer's choice wins over a merge");
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 3000, tracking: [two[1]] })]);
  assert.deepEqual(p.trkOff, ["1ZWY0000000000001"], "the seller dropped it: still kept off");
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 4000, tracking: two })]);
  assert.deepEqual([p.tracking.map((t) => t.number), p.trkOff], [["1ZWY0000000000001", "TBA123456789012"], undefined], "sent again later: it goes on");
  assert.match(html, /if \(!untouched && existing && \(existing\.fromSeller \|\| existing\.sellerSent\)\)\{\s*const kept = new Set\(d\.tracking\.map\(x => x\.number\)\)/, "the order editor notes the numbers taken off");
  assert.match(html, /if \(!untouched\) d\.tracking = /, "and leaves tracking it didn't change alone");
  assert.match(fn("function oneStoreRun(why){"), /sellerSentPass\(\)/, "the pass runs after every merge and at unlock");
});
await test("rows read before (asked again from sellerDetSince) bring details and dates only: nothing is added, moved or notified again", () => {
  const s = buyer(); api.setS(s);
  api.applySellerAlerts([alert()]);
  const o = s.orders[0];
  o.stage = "placed";   // the store reinstated it after a cancel, and the buyer set it back
  const old = [alert({ stage: "canceled", createdAt: T0 + 500, shipTo: "Sam B Buyer" }), alert({ oid: "oid0000000000000009", orderNo: "999", createdAt: T0 + 600 })];
  const news = api.applySellerAlerts(old, T0 + 1000);
  assert.deepEqual([news.length, o.stage, s.orders.length, o.shipTo], [0, "placed", 1, "Sam B Buyer"]);
  const d = buyer(); api.setS(d);
  api.applySellerAlerts([alert(), alert({ stage: "delivered", createdAt: T0 + 9 * DAY })]);   // a page before 1.9.138 dated it when the alert came
  assert.equal(d.orders[0].statusAt, new Date(T0 + 9 * DAY).toISOString().slice(0, 10));
  const fix = api.applySellerAlerts([alert({ stage: "delivered", createdAt: T0 + 9 * DAY, dates: { delivered: "2026-11-02" } })], T0 + 10 * DAY);
  assert.deepEqual([d.orders[0].dates.delivered, d.orders[0].statusAt, fix.length, fix.changed], ["2026-11-02", "2026-11-02", 0, true], "the worker's date, kept as first sent");
});
await test("a later alert with the slot's profile fills it in; an update for an order this FAFO doesn't have, or deleted, adds nothing; an alert without details is as before", () => {
  const p = buyer(); api.setS(p);
  api.applySellerAlerts([alert()]);
  const ch = api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 9, profile: "Target #4" })]);
  assert.deepEqual([p.orders[0].profile, ch.changed], ["Target #4", true]);
  api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 10, profile: "Other" })]);
  assert.equal(p.orders[0].profile, "Target #4", "never over one it has");
  const s = buyer(); api.setS(s);
  assert.equal(api.applySellerAlerts([alert({ stage: "update" })]).length, 0); assert.equal(s.orders.length, 0);
  s.deletedOrders["target|#102000000000001"] = 1;
  api.applySellerAlerts([alert()]); assert.equal(s.orders.length, 0);
  const t = buyer(); api.setS(t);
  const { shipTo, shipAddr, tracking, ...plain } = alert();
  api.applySellerAlerts([plain]);
  assert.deepEqual([t.orders[0].shipTo, t.orders[0].shipAddr, t.orders[0].tracking, t.orders[0].sellerSent], ["", "", undefined, undefined]);
  assert.equal(api.applySellerAlerts([alert({ stage: "lost" })]).length, 0, "not a step");
  for (const bad of [[{ number: "<b>", carrier: "ups" }], [{ number: "1Z1234", carrier: "rocket" }]]) {
    const u = buyer(); api.setS(u); api.applySellerAlerts([alert({ tracking: bad })]);
    assert.deepEqual(u.orders[0].tracking || [], bad[0].carrier === "rocket" ? [{ number: "1Z1234", carrier: "other" }] : []);
  }
});
await test("it reads the seller's updates from where it last read them, which a page before 1.9.138 moves sellerSince past", async () => {
  const Q = /alertApi\("\/alerts\?trk=1&since=" \+/.test(html) ? "/alerts?trk=1&since=" : "/alerts?since=";   // trk=1: 1.9.164's alert tracking
  const B = api.SELLER_DET_FROM, s = buyer(); s.settings.sellerSince = B + 5 * DAY; api.setS(s); api.calls.length = 0;
  api.applySellerAlerts([alert({ createdAt: B + DAY })]);   // what a page before 1.9.138 added (and synced) from these rows
  const upd = alert({ stage: "update", createdAt: B + 2 * DAY, shipTo: "New Name" });
  api.setServer(async (path) => ok({ alerts: path === Q + (B - 120000) ? [alert({ createdAt: B + DAY }), upd] : [] }));
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (B - 120000), "from the day it began, the first time");
  assert.equal(s.orders[0].shipTo, "New Name");
  assert.deepEqual([s.settings.sellerSince, s.settings.sellerDetSince], [B + 5 * DAY, B + 2 * DAY]);
  api.calls.length = 0; api.setServer(async () => ok({ alerts: [] }));
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (B + 2 * DAY - 120000), "then from there");
  s.settings.sellerDetSince = B + 9 * DAY; api.calls.length = 0;
  if (api.SELLER_TRK_FROM) s.settings.sellerTrkSince = B + 9 * DAY;   // 1.9.164's own (the next test)
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (B + 5 * DAY - 120000), "and from sellerSince when that's older");
  const n = buyer(); n.settings.sellerSince = B - 3 * DAY; api.setS(n); api.calls.length = 0;
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (B - 3 * DAY - 120000), "a buyer whose newest is older than that day: from it");
  assert.equal(n.settings.sellerDetSince, B - 3 * DAY);
});
if (api.SELLER_TRK_FROM) await test("from 1.9.164 also from where a page asking for alerts' tracking last read (sellerTrkSince): a page before it moved both cursors past rows it got without it", async () => {
  const T = api.SELLER_TRK_FROM, s = buyer(), trk = [{ number: "1Z999AA10123456784", carrier: "ups" }];
  const own = (o) => alert(Object.assign({ oid: "oidtrk0000000000001", orderNo: "902000000004321", shipTo: undefined, shipAddr: undefined, tracking: undefined }, o));
  // A page before 1.9.164 read the order's steps without their tracking, and a later row of another order: both cursors are past them.
  api.setS(s);
  const other = alert({ oid: "oidtrk0000000000002", orderNo: "902000000004322", createdAt: T + 3 * DAY });
  api.applySellerAlerts([own({ createdAt: T + DAY }), own({ stage: "shipped", createdAt: T + 2 * DAY }), other]);
  s.settings.sellerSince = T + 3 * DAY; s.settings.sellerDetSince = T + 3 * DAY;
  const o = s.orders[0];
  assert.deepEqual([o.stage, o.tracking], ["shipped", undefined]);
  const Q = "/alerts?trk=1&since=";
  api.calls.length = 0;
  api.setServer(async (path) => ok({ alerts: path === Q + (T - 120000) ? [own({ createdAt: T + DAY, tracking: trk }), own({ stage: "shipped", createdAt: T + 2 * DAY, tracking: trk }), other] : [] }));
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (T - 120000), "from the day the worker began keeping it, the first time");
  assert.deepEqual([o.tracking, o.shipTo, o.stage, s.orders.length], [trk, "", "shipped", 2], "its tracking now, and nothing added or moved again");
  assert.deepEqual([s.settings.sellerSince, s.settings.sellerDetSince, s.settings.sellerTrkSince], [T + 3 * DAY, T + 3 * DAY, T + 3 * DAY]);
  api.calls.length = 0; api.setServer(async () => ok({ alerts: [] }));
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (T + 3 * DAY - 120000), "then from where it read");
  // A buyer whose newest is older than that day: from it, as before.
  const n = buyer(); n.settings.sellerSince = T - 3 * DAY; n.settings.sellerDetSince = T - 3 * DAY; api.setS(n); api.calls.length = 0;
  await api.pollSellerAlerts();
  assert.equal(api.calls[0][0], Q + (T - 3 * DAY - 120000));
});

if (html.includes("function forwardPlan(")) {
  console.log("\nThe store's emails forwarded to a buyer (1.9.139)");
  const IB = [{ id: "i1", email: "Seller.Box@gmail.com", password: "app-pw", host: "imap.gmail.com", port: 993 }, { id: "i2", email: "other@example.com", password: "pw", host: "imap.example.com" }];
  const NOW = Date.UTC(2026, 10, 7, 12);
  const sent = (o) => order({ shareTo: { id: "b1", name: "@sam", by: "hand" }, shareTold: { id: "b1", steps: { placed: 1 }, det: "" }, inbox: "sellerbox@gmail.com", at: "2026-11-05", ...o });
  const EMAILS = { b1: { email: "sam.friend@example.com", name: "@sam", at: T0 } };
  await test("it plans the orders sent to a buyer with an email, by the mailbox each came to, while they're current", () => {
    const orders = [sent({ id: "f1", orderNo: "902003840648514" }), sent({ id: "f2", orderNo: "902003840648515", inbox: "other@example.com" }),
      sent({ id: "f3", orderNo: "902003840648516", shareTold: undefined }),   // not sent yet
      sent({ id: "f4", orderNo: "12" }),   // no number to search for
      sent({ id: "f5", orderNo: "902003840648517", inbox: "" }),   // added by hand: no mailbox
      sent({ id: "f6", orderNo: "902003840648518", stage: "delivered", dates: { delivered: "2026-10-20T10:00:00Z" } }),   // over a week ago
      sent({ id: "f7", orderNo: "902003840648519", at: "2026-06-01" }),   // placed long ago
      sent({ id: "f8", orderNo: "902003840648520", shareTo: { id: "b2", name: "@kim", by: "hand" }, shareTold: { id: "b2", steps: {} } })];   // no email for b2
    const p = api.forwardPlan(orders, EMAILS, IB, NOW);
    assert.deepStrictEqual(p.groups.map((g) => [g.to, g.email, g.ib.id, g.orders.map((o) => o.id)]), [["b1", "sam.friend@example.com", "i1", ["f1"]], ["b1", "sam.friend@example.com", "i2", ["f2"]]]);
    assert.strictEqual(p.groups[0].dest, api.fwdDest(" Sam.Friend@example.com"), "the address as a hash, whatever its case");
    assert.notStrictEqual(api.fwdDest("sam.friend@example.com"), api.fwdDest("sam.freind@example.com"));
    assert.strictEqual(p.noInbox, 1);
    assert.deepStrictEqual(api.forwardPlan(orders, EMAILS, IB, NOW, new Set(["f6", "f7"])).groups[0].orders.map((o) => o.id), ["f6", "f7"], "picked in Send to buyer: whenever (newest first)");
    const many = [sent({ id: "n1", orderNo: "902003840640001", at: "2026-11-01" }), sent({ id: "n2", orderNo: "902003840640002", at: "2026-11-06" }), sent({ id: "n3", orderNo: "902003840640003", at: "2026-11-03" })];
    assert.deepStrictEqual(api.forwardPlan(many, EMAILS, IB, NOW).groups[0].orders.map((o) => o.id), ["n2", "n3", "n1"], "newest first: the desktop app reads 500 a search");
    assert.strictEqual(api.forwardPlan(orders, { b1: { email: "not an email" } }, IB, NOW).groups.length, 0);
  });
  await test("an email this buyer had (o.fwd) isn't forwarded again; a new buyer, or an address corrected after a typo, starts over", () => {
    const D = api.fwdDest("sam.friend@example.com"), D2 = api.fwdDest("sam.friend2@example.com");
    const o = sent({ id: "g1", orderNo: "902003840648514", fwd: { to: "b1", dest: D, ids: ["a".repeat(24)] } });
    const g = { to: "b1", dest: D, orders: [o] }, found = [{ id: "a".repeat(24), no: ["902003840648514"] }, { id: "b".repeat(24), no: ["902003840648514"] }];
    assert.deepStrictEqual(api.forwardFresh(g, found).map((x) => x.id), ["b".repeat(24)]);
    assert.deepStrictEqual(api.forwardHad(g), ["a".repeat(24)]);
    api.forwardMark([o], "b1", D, "b".repeat(24));
    assert.deepStrictEqual(o.fwd.ids, ["a".repeat(24), "b".repeat(24)]);
    assert.strictEqual(api.forwardFresh({ to: "b1", dest: D2, orders: [o] }, found).length, 2, "the corrected address gets them all");
    assert.deepStrictEqual(api.forwardHad({ to: "b1", dest: D2, orders: [o] }), []);
    assert.strictEqual(api.forwardFresh({ to: "b2", dest: D, orders: [o] }, found).length, 2, "another buyer gets them all");
    api.forwardMark([o], "b2", D, "c".repeat(24));
    assert.deepStrictEqual(o.fwd, { to: "b2", dest: D, ids: ["c".repeat(24)] });
  });
  await test("an email naming another order isn't forwarded, a deleted one's too; a number two orders share waits", () => {
    const x = sent({ id: "s1", orderNo: "104523", store: "target" }), y = sent({ id: "s2", orderNo: "902003840648514" });
    const own = order({ id: "s3", orderNo: "104523", store: "bestbuy" }), other = sent({ id: "s4", orderNo: "902003840600009", shareTo: { id: "b2", name: "@kim" } });
    const g = { to: "b1", orders: [x, y] };
    const r = api.forwardScope(g, [x, y, own, other], ["target|#902003840611111", "bestbuy|#902003840648514", "target||ditto|2026-11-01"]);
    assert.deepStrictEqual(r.orders.map((o) => o.id), ["s2"], "104523 is the seller's own at another store too: it waits");
    assert.deepStrictEqual(r.others.sort(), ["104523", "902003840600009", "902003840611111"], "a deleted order's number, but not a number an order here still has");
  });
  const claims = (w) => async (path, body) => {
    if (path === "/alerts/forward/claim") { w.claims.push(body); const out = { claim: "cl" + w.claims.length, claimed: [], done: [], busy: [] }; body.ids.forEach((id) => (w.done.has(id) ? out.done : w.busy.has(id) ? out.busy : out.claimed).push(id)); return ok(out); }
    if (path === "/alerts/forward/done") { w.dones.push(body); body.sent.forEach((id) => w.done.add(id)); return ok(); }
    return ok();
  };
  const fw = (o) => ({ id: o.id, no: o.no || ["902003840648514"], folder: "[Gmail]/All Mail", uid: o.uid || 1, uidValidity: "7", date: "", ...o });
  await test("it finds, claims, forwards and notes each email once; one another computer sent is noted, one it holds waits", async () => {
    const o = sent({ id: "h1", orderNo: "902003840648514" }), mine = sent({ id: "h2", orderNo: "902003840600001", shareTo: undefined, shareTold: undefined });
    reset([o, mine]); api.S = null;
    api.getS().settings = { buyerEmails: EMAILS }; api.getS().inboxes = IB;
    const w = { claims: [], dones: [], done: new Set(["d".repeat(24)]), busy: new Set(["e".repeat(24)]) };
    api.setServer(claims(w)); api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: true, found: [fw({ id: "a".repeat(24), uid: 1 }), fw({ id: "b".repeat(24), uid: 2 }), fw({ id: "d".repeat(24), uid: 3 }), fw({ id: "e".repeat(24), uid: 4 })] });
    api.PV.forward = async (cfg, items, to) => ({ ok: true, sent: items.map((x) => x.id).filter((id) => id !== "b".repeat(24)), failed: [{ id: "b".repeat(24), error: "too big" }], gone: [] });
    const r = await api.forwardSharedMail();
    const find = api.PV.calls.find((c) => c[0] === "find"), fwd = api.PV.calls.find((c) => c[0] === "forward");
    assert.deepStrictEqual([find[1].email, find[1].password, find[2]], ["Seller.Box@gmail.com", "app-pw", [{ no: "902003840648514", since: "2026-11-05" }]]);
    assert.deepStrictEqual(find[3], ["902003840600001"], "an email naming the seller's own order too isn't forwarded");
    assert.deepStrictEqual(find[4], { skipFrom: ["sam.friend@example.com"], skip: [] }, "never a buyer's own email; the ones it has are skipped there");
    assert.deepStrictEqual([fwd[2].map((x) => x.id), fwd[3]], [["a".repeat(24), "b".repeat(24)], "sam.friend@example.com"]);
    const D = api.fwdDest("sam.friend@example.com");
    assert.deepStrictEqual(w.claims[0], { to: "b1", dest: D, ids: ["a".repeat(24), "b".repeat(24), "d".repeat(24), "e".repeat(24)] });
    assert.deepStrictEqual(w.dones[0], { to: "b1", dest: D, claim: "cl1", sent: ["a".repeat(24)], released: ["b".repeat(24)] });
    assert.deepStrictEqual(o.fwd, { to: "b1", dest: D, ids: ["d".repeat(24), "a".repeat(24)] }, "sent here, or by the other computer");
    assert.deepStrictEqual([r.sent, r.byBuyer.b1.sent], [1, 1]);
    assert.match(api.FWD.err.b1.why, /too big/);
    api.PV.calls.length = 0; w.claims.length = 0;
    api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
    await api.forwardSharedMail();
    assert.deepStrictEqual(w.claims[0].ids, ["b".repeat(24), "e".repeat(24)], "only the ones it doesn't have");
    assert.deepStrictEqual(api.PV.calls.find((c) => c[0] === "find")[4].skip, ["d".repeat(24), "a".repeat(24)]);
    // One a search read and left (a longer number, a bounce) isn't downloaded again until FAFO restarts or locks.
    api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: true, found: [], checked: ["0".repeat(24)] });
    await api.forwardSharedMail(); await api.forwardSharedMail();
    assert.deepStrictEqual(api.PV.calls.filter((c) => c[0] === "find").map((c) => c[4].skip.includes("0".repeat(24))), [false, true]);
    assert.strictEqual(api.FWD.err.b1, undefined, "a run that went clears the note");
    assert.strictEqual(api.ORDER_MAIL.busy, 0, "update restarts held only while it runs");
  });
  await test("it waits for email sync and Clean emails (not after Send), and stops on a lock, a mailbox it can't read or a server that can't send", async () => {
    const o = sent({ id: "k1", orderNo: "902003840648514" });
    reset([o]); api.getS().settings = { buyerEmails: EMAILS }; api.getS().inboxes = IB;
    const w = { claims: [], dones: [], done: new Set(), busy: new Set() };
    api.setServer(claims(w)); api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: true, found: [fw({ id: "a".repeat(24) })] });
    api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
    api.SYNCING.add("i1");
    await api.forwardSharedMail();
    assert.strictEqual(api.PV.calls.length, 0, "email syncing: later");
    assert.ok(api.FWD.soon, "it asks again in a minute"); clearTimeout(api.FWD.soon); api.FWD.soon = null;
    await api.forwardSharedMail(new Set(["k1"]));
    assert.strictEqual(api.PV.calls.length, 2, "Send's run goes now");
    api.SYNCING.clear();
    const p = sent({ id: "k2", orderNo: "902003840648515" });
    reset([p]); api.getS().settings = { buyerEmails: EMAILS }; api.getS().inboxes = IB; api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: false, error: "Sign-in failed." });
    await api.forwardSharedMail();
    assert.match(api.FWD.err.b1.why, /Seller\.Box@gmail\.com: Sign-in failed/);
    api.PV.find = async () => ({ ok: true, found: [fw({ id: "f".repeat(24) })] });
    api.PV.forward = async () => ({ ok: false, error: "This mail provider doesn't let apps send email", sent: [], smtp: true });
    w.dones.length = 0;
    await api.forwardSharedMail();
    assert.deepStrictEqual(w.dones[0].released, ["f".repeat(24)], "the claim goes back, for the next run");
    assert.match(api.FWD.err.b1.why, /doesn't let apps send/);
    assert.strictEqual(p.fwd, undefined);
    const q = sent({ id: "k3", orderNo: "902003840648516" });
    reset([q]); api.getS().settings = { buyerEmails: EMAILS }; api.getS().inboxes = IB;
    api.PV.find = async () => { api.setS(null); return { ok: true, found: [fw({ id: "a".repeat(24) })] }; };
    await api.forwardSharedMail();
    assert.strictEqual(q.fwd, undefined, "locked meanwhile: nothing more");
    api.setS({ orders: [], settings: {} });
  });
  await test("a copy behind the online one waits for sync to catch up (not after Send); a Stop sending or the address taken off mid-run stops it", async () => {
    const o = sent({ id: "m1", orderNo: "902003840648514" });
    reset([o], { on: true, caught: false }); api.getS().settings = { buyerEmails: { ...EMAILS } }; api.getS().inboxes = IB;
    const w = { claims: [], dones: [], done: new Set(), busy: new Set() };
    api.setServer(claims(w)); api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: true, found: [fw({ id: "a".repeat(24) })] });
    api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
    await api.forwardSharedMail();
    assert.deepStrictEqual([api.PV.calls.length, api.FWD.want, api.W.soon], [0, true, [0]], "behind: a sync round first");
    clearTimeout(api.FWD.soon); api.FWD.soon = null;
    api.W.caught = true; api.forwardSynced(); await api.FWD.running;
    assert.strictEqual(api.PV.calls.filter((c) => c[0] === "forward").length, 1, "caught up: it goes");
    // Stopped while the mailbox was being read: nothing is claimed or sent.
    const p = sent({ id: "m2", orderNo: "902003840648515" });
    reset([p]); api.getS().settings = { buyerEmails: { ...EMAILS } }; api.getS().inboxes = IB; api.PV.calls.length = 0; w.claims.length = 0;
    api.PV.find = async () => { p.shareTo = { off: true, at: 1 }; return { ok: true, found: [fw({ id: "b".repeat(24), no: ["902003840648515"] })] }; };
    await api.forwardSharedMail();
    assert.deepStrictEqual([w.claims.length, api.PV.calls.filter((c) => c[0] === "forward").length], [0, 0], "Stop sending meanwhile");
    const q = sent({ id: "m3", orderNo: "902003840648516" });
    reset([q]); api.getS().settings = { buyerEmails: { ...EMAILS } }; api.getS().inboxes = IB; api.PV.calls.length = 0; w.dones.length = 0;
    api.setServer(async (path, body) => { const r = await claims(w)(path, body); if (path === "/alerts/forward/claim") api.getS().settings.buyerEmails = {}; return r; });
    api.PV.find = async () => ({ ok: true, found: [fw({ id: "c".repeat(24), no: ["902003840648516"] })] });
    await api.forwardSharedMail();
    assert.deepStrictEqual([api.PV.calls.filter((c) => c[0] === "forward").length, w.dones[0].released], [0, ["c".repeat(24)]], "the address taken off while claiming: released, not sent");
  });
  await test("a mail server limiting the mailbox holds it an hour; more found than one search returns asks again soon", async () => {
    const o = sent({ id: "l1", orderNo: "902003840648514" });
    reset([o]); api.getS().settings = { buyerEmails: EMAILS }; api.getS().inboxes = IB;
    const w = { claims: [], dones: [], done: new Set(), busy: new Set() };
    api.setServer(claims(w)); api.PV.calls.length = 0;
    api.PV.find = async () => ({ ok: true, found: Array.from({ length: 12 }, (_, i) => fw({ id: String(i).padStart(24, "a"), uid: i + 1 })) });
    api.PV.forward = async () => ({ ok: false, error: "The mail server is limiting how much this inbox sends", limited: true, sent: [] });
    await api.forwardSharedMail();
    assert.deepStrictEqual(w.claims.map((c) => c.ids.length), [10], "ten at a time, and it stops there");
    assert.ok(api.FWD.hold[api.FWD.hold && Object.keys(api.FWD.hold)[0]].until > Date.now() + 50 * 60000);
    api.PV.calls.length = 0;
    await api.forwardSharedMail();
    assert.strictEqual(api.PV.calls.length, 0, "held: not even read");
    assert.match(api.FWD.err.b1.why, /limiting/);
    Object.keys(api.FWD.hold).forEach((k) => delete api.FWD.hold[k]);
    api.PV.find = async () => ({ ok: true, partial: true, found: [fw({ id: "9".repeat(24) })] });
    api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
    await api.forwardSharedMail();
    assert.ok(api.FWD.soon, "more to find: again in a minute"); clearTimeout(api.FWD.soon); api.FWD.soon = null;
  });
  await test("the buyer's FAFO leaves a forward to the seller's alerts, and an order it had takes the seller's alert as the seller's", () => {
    assert.ok(api.FWD_NOTE_RE.test("Forwarded by FAFO from your seller's inbox.\n\n---------- Forwarded message ---------\nFrom: Target"));
    assert.ok(!api.FWD_NOTE_RE.test("---------- Forwarded message ---------\nForwarded by FAFO from your seller's inbox."));
    assert.match(fn("function emailsToRows(emails, inbox){"), /if \(FWD_NOTE_RE\.test\(e\.text \|\| ""\)\) return;/);
    const s = buyer(); api.setS(s);
    s.orders.push({ id: "own1", store: "target", storeName: "", orderNo: "102000000000001", item: "Ditto", stage: "placed", at: "2026-11-02", inbox: "me@example.com" });
    api.applySellerAlerts([alert({ account: "acct.one@example.com" })]);
    assert.deepStrictEqual([s.orders.length, s.orders[0].fromSeller, s.orders[0].placedWith], [1, true, "acct.one@example.com"]);
    const t = buyer(); api.setS(t);
    t.orders.push({ id: "own2", store: "target", storeName: "", orderNo: "102000000000001", item: "Ditto", stage: "placed", at: "2026-11-02", inbox: "me@example.com" });
    api.applySellerAlerts([alert({})]);
    assert.strictEqual(t.orders[0].fromSeller, undefined, "an alert for an account (the seller's own FAFO's own slots): its order stays its own");
    const u = buyer(); api.setS(u);
    u.orders.push({ id: "own3", store: "target", storeName: "", orderNo: "102000000000001", item: "Ditto", stage: "placed", at: "2026-11-02", inbox: "me@example.com", sentTo: "Me@example.com" });
    api.applySellerAlerts([alert({ account: "me@example.com" })]);
    assert.strictEqual(u.orders[0].fromSeller, undefined, "on their own account: it stays theirs (and billed as theirs)");
  });
  await test("the buyer's FAFO shows the account an order was placed with, as the seller sent it", () => {
    const s = buyer(); api.setS(s);
    api.applySellerAlerts([alert({ account: "acct.one@example.com" })]);
    assert.strictEqual(s.orders[0].placedWith, "acct.one@example.com");
    const ch = api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 5, account: "acct.two@example.com" })]);
    assert.deepStrictEqual([s.orders[0].placedWith, ch.changed], ["acct.two@example.com", true]);
    assert.strictEqual(api.applySellerAlerts([alert({ stage: "update", createdAt: T0 + 6, account: "acct.two@example.com" })]).changed, undefined);
    assert.match(html, /placed with <span class="o-acct">\$\{esc\(o\.placedWith\)\}<\/span>/);
  });
  if (api.fwdSharers) {
    console.log("\nOne address, one buyer, and 10 minutes before an order's emails go (1.9.162)");
    const NOW2 = Date.now(), DAYSTR = new Date(NOW2).toISOString().slice(0, 10);
    const toB = (id, extra) => ({ shareTo: { id, name: "@" + id, by: "hand", ...extra }, shareTold: { id, steps: { placed: 1 }, det: "" } });
    let n2 = 0;
    const sent2 = (id, b, o) => order({ id, orderNo: "90200384070" + String(++n2).padStart(4, "0"), inbox: "sellerbox@gmail.com", at: DAYSTR, ...toB(b), ...o });
    await test("an address saved for more than one buyer is everyone's there: its case, a +tag and Gmail's dots are one mailbox", () => {
      const em = { b1: { email: "Pat.Friend@gmail.com", at: 100 }, b2: { email: "patfriend+x@gmail.com", at: 200 }, b3: { email: "sam@example.com", at: 50 }, b4: { email: "pat.friend@googlemail.com", at: 300 } };
      const sh = api.fwdSharers(em);
      assert.deepStrictEqual(["b1", "b2", "b3", "b4", "b9"].map((id) => api.fwdAlsoBy(em, id, sh)), [["b2", "b4"], ["b1", "b4"], [], ["b1", "b2"], []]);
      assert.deepStrictEqual(api.fwdAlsoBy({ b1: { email: "x@example.com", at: 1 }, b2: { email: "not an email", at: 0 } }, "b1"), []);
    });
    await test("forwardPlan forwards no one's orders to an address two buyers have, whoever saved it first; taken off one, the other's go", () => {
      const em = { b1: { email: "pat@example.com", at: 100 }, b2: { email: "PAT@example.com ", at: 200 } };
      const orders = [sent2("t1", "b1"), sent2("t2", "b2"), sent2("t3", "b2")];
      const p = api.forwardPlan(orders, em, IB, NOW2);
      assert.deepStrictEqual([p.groups.length, p.taken], [0, 3], "neither: an entry's time can't say whose it is");
      assert.strictEqual(api.forwardPlan(orders, em, IB, NOW2, new Set(["t2"])).groups.length, 0, "Send's run neither");
      assert.deepStrictEqual(api.forwardPlan(orders, { b2: em.b2 }, IB, NOW2).groups.map((g) => [g.to, g.orders.map((o) => o.id).sort()]), [["b2", ["t2", "t3"]]]);
    });
    await test("an order's emails wait 10 minutes after it was sent to its buyer, and after the buyer's address was set; a clock far ahead holds nothing", () => {
      const em = { b1: { email: "pat@example.com", at: 100 } };
      const a = sent2("w1", "b1", toB("b1", { at: NOW2 - 4 * 60000 })), b = sent2("w2", "b1", toB("b1", { at: NOW2 - 11 * 60000 }));
      const c = sent2("w3", "b1", toB("b1", { at: NOW2 + 60 * 60000 })), d = sent2("w4", "b1");
      assert.strictEqual(api.FWD_NEW_MS, 10 * 60000);
      const p = api.forwardPlan([a, b, c, d], em, IB, NOW2);
      assert.deepStrictEqual(p.groups[0].orders.map((o) => o.id).sort(), ["w2", "w3", "w4"]);
      assert.deepStrictEqual([p.held, p.heldUntil], [1, NOW2 - 4 * 60000 + api.FWD_NEW_MS]);
      assert.strictEqual(api.forwardPlan([a], em, IB, NOW2, new Set(["w1"])).groups.length, 0, "Send's own run waits too");
      assert.strictEqual(api.forwardPlan([a], em, IB, NOW2 + 6 * 60000 + 1).groups.length, 1, "its 10 minutes are up");
      // A buyer whose address was just set (a wrong buyer picked with an address typed): their earlier orders wait too.
      const p2 = api.forwardPlan([b, d], { b1: { email: "pat@example.com", at: NOW2 - 3 * 60000 } }, IB, NOW2);
      assert.deepStrictEqual([p2.groups.length, p2.held, p2.heldUntil], [0, 2, NOW2 - 3 * 60000 + api.FWD_NEW_MS]);
    });
    await test("an order sent by hand in the last week is forwarded whatever its age; one an address gave keeps the age limits", () => {
      const em = { b1: { email: "pat@example.com", at: 100 } };
      const old = { stage: "delivered", dates: { delivered: new Date(NOW2 - 30 * 86400000).toISOString() }, at: new Date(NOW2 - 200 * 86400000).toISOString().slice(0, 10) };
      const hand = sent2("h1", "b1", { ...old, ...toB("b1", { at: NOW2 - 86400000 }) });
      const addr = sent2("h2", "b1", { ...old, ...toB("b1", { by: "addr", at: NOW2 - 86400000 }) });
      const stale = sent2("h3", "b1", { ...old, ...toB("b1", { at: NOW2 - 8 * 86400000 }) });
      assert.deepStrictEqual(api.forwardPlan([hand, addr, stale], em, IB, NOW2).groups.map((g) => g.orders.map((o) => o.id)), [["h1"]]);
    });
    await test("the run after the 10 minutes is a plain run: it waits for a copy that has caught up, keeping Send's picks, then goes and says what went", async () => {
      clearTimeout(api.FWD.after); api.FWD.after = null; api.FWD.afterAt = 0; api.FWD.picked.clear();
      const o = sent2("x1", "b1", { ...toB("b1", { at: Date.now() - 2 * 60000 }), orderNo: "902003840648514", stage: "delivered", dates: { delivered: new Date(Date.now() - 20 * 86400000).toISOString() } });
      const m = sent2("x2", "b1", { ...toB("b1", { at: Date.now() - 2 * 60000 }), orderNo: "902003840648515" });
      reset([o, m], { on: true, caught: false }); api.getS().settings = { buyerEmails: { b1: { email: "pat@example.com", at: 1 } } }; api.getS().inboxes = IB;
      const w = { claims: [], dones: [], done: new Set(), busy: new Set() };
      api.setServer(claims(w)); api.PV.calls.length = 0;
      api.PV.find = async (cfg, list) => ({ ok: true, found: list.map((x, i) => fw({ id: String(i).repeat(24), no: [x.no], uid: i + 1 })) });
      api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
      await api.forwardSharedMail();
      assert.strictEqual(api.PV.calls.length, 0, "held: nothing yet");
      assert.ok(api.FWD.after && api.FWD.afterAt === o.shareTo.at + api.FWD_NEW_MS, "a run when the first may go");
      clearTimeout(api.FWD.after); api.FWD.after = null;
      api.FWD.picked.set("x1", { until: Date.now() - 1, to: "b1", email: "pat@example.com" }); api.FWD.picked.set("x2", { until: Date.now() - 1, to: "b1", email: "pat@example.com" });
      // The time is up; the second was moved to another buyer on another device, which this copy hasn't merged yet.
      o.shareTo.at = m.shareTo.at = Date.now() - 11 * 60000;
      await api.fwdAfterRun(); await api.FWD.running;
      assert.strictEqual(api.PV.calls.length, 0, "behind the online copy: it waits");
      assert.strictEqual(api.FWD.picked.size, 2, "the picks are kept");
      assert.ok(api.FWD.after, "and asked again"); clearTimeout(api.FWD.after); api.FWD.after = null; api.FWD.afterAt = 0; clearTimeout(api.FWD.soon); api.FWD.soon = null;
      m.shareTo = { id: "b2", name: "@b2", by: "hand", at: Date.now() - 11 * 60000 };   // the merge brings the move
      api.W.caught = true;
      await api.fwdAfterRun(); await api.FWD.running;
      const finds = api.PV.calls.filter((c) => c[0] === "find");
      assert.deepStrictEqual(finds[0][2].map((x) => x.no), ["902003840648514"], "Send's pick, delivered weeks ago, goes; the moved one doesn't");
      assert.deepStrictEqual(api.PV.calls.filter((c) => c[0] === "forward").map((c) => c[3]), ["pat@example.com"]);
      assert.strictEqual(api.FWD.picked.size, 0);
      clearTimeout(api.FWD.after); api.FWD.after = null; api.FWD.afterAt = 0; clearTimeout(api.FWD.soon); api.FWD.soon = null; api.FWD.want = false;
    });
    await test("another buyer saved with the address, or the address set again, while a run reads the mailbox: nothing claimed or sent", async () => {
      for (const change of [(em) => ({ ...em, b1: { email: "Pat@example.com", at: 100 } }), (em) => ({ b2: { ...em.b2, at: Date.now() } })]) {
        const o = sent2("y" + n2, "b2", { orderNo: "902003840648516" });
        reset([o]); api.getS().settings = { buyerEmails: { b2: { email: "pat@example.com", at: 200 } } }; api.getS().inboxes = IB;
        const w = { claims: [], dones: [], done: new Set(), busy: new Set() };
        api.setServer(claims(w)); api.PV.calls.length = 0;
        api.PV.find = async () => { api.getS().settings.buyerEmails = change(api.getS().settings.buyerEmails); return { ok: true, found: [fw({ id: "c".repeat(24), no: ["902003840648516"] })] }; };
        api.PV.forward = async (cfg, items) => ({ ok: true, sent: items.map((x) => x.id), failed: [], gone: [] });
        await api.forwardSharedMail();
        assert.deepStrictEqual([w.claims.length, api.PV.calls.filter((c) => c[0] === "forward").length], [0, 0]);
      }
    });
  }
  await test("the page wires forwarding in: the window's field, Settings, the timers, lock and the merge of buyers' emails", () => {
    assert.match(html, /<input id="sb-fwd" type="email"/);
    // 1.9.162 keeps the address's time when only the buyer's name changes (the buyer who had an address first keeps it).
    assert.match(html, /if \(to && \(hadTo !== to \|\| em\[b\.id\]\.name !== name\)\) em\[b\.id\] = \{email:to, name, at:(?:now|sameTo \? \+em\[b\.id\]\.at : now)\};/);
    assert.match(html, /if \(DESK && CAN_FORWARD\)\{ fwdSoon\(60000\); FWD\.timer = setInterval\(\(\) => \{ if \(S && Date\.now\(\) - FWD\.lastAt > 12 \* 60000\) forwardSharedMail\(\); \}, 15 \* 60000\); \}/);
    assert.match(html, /if \(CAN_FORWARD\) fwdSoon\(30000\);/);
    assert.match(fn("async function syncExclusive(fn){"), /forwardSynced\(\)/);
    assert.match(html, /FWD\.err = \{\}; FWD\.hold = \{\}; FWD\.want = false;/);
    assert.match(html, /clearInterval\(FWD\.timer\); clearTimeout\(FWD\.soon\); FWD\.err = \{\};/);
    assert.match(html, /k === SYNC_CODE\.settings \+ ":buyerEmails"\)\) bv = \{\};/);
    assert.match(html, /\$\{fwdSectionHTML\(\)\}/);
    assert.match(html, /case "share-fwd-forget": forgetBuyerEmail\(id\); break;/);
    assert.strictEqual(api.CAN_FORWARD, true);
  });
}

// The page wires it in: the bar's button, the timer, the email sync, the sync round, lock, Settings, and the sync merge of remembered addresses.
await test("the page runs it, shows it to the seller's own FAFO only, and merges remembered addresses per entry", () => {
  assert.match(html, /canShare\(\) \? `<button class="btn btn-sm" data-act="orders-send">/);
  assert.match(html, /case "orders-send": openSendToBuyer\(new Set\(UI\.orderSel\)\)/);
  assert.match(fn("function startApp(){"), /scheduleSharedOrders\(\)/);
  assert.match(html, /reportOrderAlerts\(\)\.finally\(\(\) => shareSoon\(3000\)\);/);
  assert.match(fn("async function syncExclusive(fn){"), /sharedOrdersSynced\(\)/);
  assert.match(html, /SHARE\.buyers = null; SHARE\.buyersAt = 0; SHARE\.err = \{\};/);
  assert.match(html, /k === SYNC_CODE\.settings \+ ":buyerAddrs"(?: \|\| k === SYNC_CODE\.settings \+ ":buyerEmails")?\)\) bv = \{\};/);
  assert.match(html, /<section id="s-sentbuyers" class="set-sec">\$\{sentBuyersSectionHTML\(\)\}<\/section>/);
});

console.log(`${passed} passed`);
