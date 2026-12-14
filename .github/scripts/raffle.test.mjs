// Tests Target Raffle in the newest page (index-X.Y.Z.html), from 1.9.167 (the owner, 2026-12-07: "make a new tab before
// 'settings' labeled Target Raffle… check what emails in each inbox won the raffle from Target", with their answers: a new
// download is OK, the website shows what desktops found, inboxes are checked on every sync and with a button, never an
// "Ordered" status on a win, wins only; then "Can you add a webhook function in Target Raffle that also send winnings to a
// discord server using API link?", "Everyone sets their own", "Product, deadline, email", and "Can you move that 'post in
// discord' into setting"), and 1.9.168 (2026-12-08: "Keep Target Raffle separate from buyer's link accounts", with the wins
// already passed on taken back, "minimize/maximize one section at a time and then an option to minimize/maximize ALL", and
// "enable a way to filter date+product").
// 1. In node, the page's plain functions (RAFFLE-START…RAFFLE-END, cut out with norm and mailboxKey), on synthesized win
//    emails as desktop 16 returns them (sample addresses, a made-up Message-ID; only product names come from research): what a
//    win is, the product, the deadline (its zone, summer time, its year), when it was won, the account; storage that never
//    rewrites what a later page wrote; the rows; the text helpers the license worker shares (compared with its own when it has
//    them); the seller's wins a buyer's FAFO had (to delete); the rows and the Date and Product pickers; the sync merge of the
//    new settings (the page's SYNC-CORE); and Clean emails never offering a win.
// 2. In Chromium (Playwright), as the web version at app.fafoaco.com against a pretend license worker (and its pretend copy of
//    a synced vault): the tab, its states, rows and counts, its sections minimized and maximized, the Date and Product pickers,
//    the seller's wins a buyer's FAFO had (deleted from a copy that has caught up; GET /raffles never asked), Settings → Target
//    Raffle and the posts to Discord (POST /raffles/mine), contrast in all five themes and phones at 375 and 320 px.
// 3. In Chromium as the desktop app, window.pvDesktop stubbed as version 16 with findRaffleWins scripted: the check after each
//    email sync and with Check inboxes, what it sends and keeps, a copy behind the online one at unlock, a parser change, Spam
//    then Inbox, the 600-win cap, the owner's FAFO keeping its wins (no POST /raffles), and a desktop before 16.
// Sample data only.
//   node .github/scripts/raffle.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have the RAFFLE block and renderRaffle; a page named on the command line that doesn't is skipped.
process.env.TZ = "America/Chicago";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const newest = readdirSync(root).map((f) => /^index-(\d+\.\d+\.\d+)\.html$/.exec(f)).filter(Boolean).map((m) => m[1]).sort(cmp).pop();
const file = process.argv[2] || join(root, `index-${newest}.html`);
const HTML = readFileSync(file, "utf8");
if (!HTML.includes("/* RAFFLE-START") || !HTML.includes("/* RAFFLE-END */") || !HTML.includes("function renderRaffle(")) {
  if (!process.argv[2]) { console.error(`${file} has no Target Raffle (RAFFLE-START…RAFFLE-END, renderRaffle): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no Target Raffle, skipped`); process.exit(0);
}

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const cp = (...c) => String.fromCodePoint(...c);
const DAY = 86400000, HOUR = 3600000, MIN = 60000;
// Cuts a function (or arrow function with a body) out of a source by its first line.
const cutFn = (src, head) => { const s = src.indexOf(head); assert.ok(s >= 0, head); let i = src.indexOf("{", s), d = 0; do { d += src[i] === "{" ? 1 : src[i] === "}" ? -1 : 0; i++; } while (d); return src.slice(s, i); };
const cutLine = (src, re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };

// ======================== 1. Node: the plain functions ========================
const BLOCK = HTML.slice(HTML.indexOf("/* RAFFLE-START"), HTML.indexOf("/* RAFFLE-END */"));
const HELPERS = cutLine(HTML, /^const norm = .*$/m) + "\n" + cutFn(HTML, "function mailboxKey(email){");
const NAMES = ["DAY_MS", "RAFFLE_KEEP_DAYS", "RAFFLE_MAX", "RAFFLE_RULES", "RAFFLE_PV", "RAFFLE_FROM_RE", "RAFFLE_SUBJ_RE", "RAFFLE_NOT", "RAFFLE_REPLY",
  "raffleClass", "RAFFLE_INVIS", "RAFFLE_SPACE", "raffleText", "raffleCut", "raffleDecode", "raffleClean", "raffleFromTarget", "raffleProduct",
  "raffleOffset", "raffleZoneMs", "raffleDueFrom", "raffleWonAt", "raffleAccount", "raffleWinFrom", "raffleV1", "raffleTidy", "raffleTidyTold", "raffleTidyChecked",
  "raffleWhere", "raffleMerge", "raffleSellerKeys", "raffleToldPassed", "raffleOpen", "raffleLeft", "raffleDueText", "raffleShowName", "raffleTitle", "raffleFold", "raffleProductKey",
  "raffleSame", "raffleDayKey", "raffleDayLabel", "raffleRows", "mailboxKey", "norm"]
  // 1.9.168: SKUs, and a win's purchase.
  .concat(HTML.includes("function raffleSkuFor(") ? ["raffleNameKey", "RAFFLE_SKU_RE", "raffleSkuRead", "raffleSkuFor", "raffleOrderIndex", "raffleOrderFits", "raffleOrderMarks", "raffleOrderSent", "RAFFLE_MAIL_SLACK"] : []);
const make = (IntlImpl) => new Function("Intl", HELPERS + "\n" + BLOCK + "\nreturn {" + NAMES.join(", ") + "};")(IntlImpl);
const R = make(Intl);
const boxOf = (e) => R.mailboxKey(e).replace(/@(?:me|mac)\.com$/, "@icloud.com");
const iso = (t) => t ? new Date(t).toISOString() : "none";

// A win email as desktop 16 returns it (§3.2): its parts already plain text but for what the page decodes again.
const NOW = Date.UTC(2026, 11, 7, 11, 0);                 // Mon, Dec 7, 2026, 5:00 AM CT
const WON = Date.UTC(2026, 11, 6, 16, 2, 11);             // Sun, Dec 6, 10:02 AM CT
const PAD = cp(0x34f, 0x200c, 0xa0, 0x200b, 0x2007).repeat(30);   // a preheader's invisible padding
const ID = "a1b2c3d4e5f60718293a4b5c";
const winMail = (o = {}) => Object.assign({
  id: ID, folder: "[Gmail]/All Mail", kind: "main", uid: 41, uidValidity: "7",
  date: new Date(WON).toISOString(), at: WON + 4000, from: "orders@oe1.target.com", fromName: "Target",
  to: ["s.a.m.sample@gmail.com"], deliveredTo: ["samsample@gmail.com"], originalTo: [],
  subject: "You were selected in the drawing!", verified: "target.com",
  preheader: "You have until Dec 7 at 10am CT to complete your purchase for Pok&amp;#233;mon Trading Card Game: Mega Evolution Elite Trainer Box" + PAD,
  heading: "You were selected in the drawing", text: "You were selected in the drawing!\nComplete your purchase\nPok" + cp(0xe9) + "mon TCG: Mega Evolution Elite Trai...\nShop now",
  plain: "You have until Dec 7 at 10am CT to complete your purchase.", images: [],
}, o);
const INBOX = "samsample@gmail.com";

console.log(`Target Raffle in ${file.split(/[\\/]/).pop()}`);

await test("a synthesized win: its codes read twice, the padding off, the product, 10 AM CT, the To's dot version from To, and the Date", () => {
  const r = R.raffleWinFrom(winMail(), INBOX, NOW);
  assert.ok(r);
  assert.equal(r.key, ID);
  assert.deepEqual(r.w, { v: 1, src: "own", p: "Pok" + cp(0xe9) + "mon Trading Card Game: Mega Evolution Elite Trainer Box", due: Date.UTC(2026, 11, 7, 16, 0), tz: "CT",
    won: WON, acct: "s.a.m.sample@gmail.com", af: "to", ibx: "samsample@gmail.com", pv: R.RAFFLE_PV });
  assert.equal(R.raffleTitle(r.w), "Mega Evolution Elite Trainer Box");
  assert.equal(R.raffleDueText(r.w, NOW, "en-US"), "Buy by Mon, Dec 7, 10 AM CT");
  assert.equal(R.raffleDueText(r.w, Date.UTC(2026, 11, 8), "en-US"), "Was due Mon, Dec 7, 10 AM CT");
  assert.equal(R.raffleClean("Pok&amp;#233;mon" + PAD + " ETB"), "Pok" + cp(0xe9) + "mon ETB");
  assert.equal(R.raffleDecode("&amp;lt;b&amp;gt;"), "<b>");
  assert.equal(R.raffleDecode("AT&T & R&D &foo; &#0; &#xD800; &#x1F389;"), "AT&T & R&D &foo;   " + cp(0x1f389));
});

await test("the product: the desktop's decoded preheader, the text part when the preheader has none, other wordings, a cut name, none", () => {
  const p = (o) => { const r = R.raffleProduct(winMail(o)); return [r.p, r.cut]; };
  assert.deepEqual(p({ preheader: "You have until Dec 7 at 10am CT to complete your purchase for Pok" + cp(0xe9) + "mon TCG: Delta Reign Booster Bundle." }), ["Pok" + cp(0xe9) + "mon TCG: Delta Reign Booster Bundle", false]);
  assert.deepEqual(p({ preheader: "", text: "Hello", plain: "Hi Sam,\nYou have until Dec 7 at 10am CT to complete your purchase for Sample Booster Bundle!\nThanks" }), ["Sample Booster Bundle", false]);
  assert.deepEqual(p({ preheader: "Complete your purchase of Sample Night Collection" }), ["Sample Night Collection", false]);
  assert.deepEqual(p({ preheader: "", plain: "" }), ["Pok" + cp(0xe9) + "mon TCG: Mega Evolution Elite Trai", true], "the name the email shows, cut short");
  assert.equal(R.raffleTitle(R.raffleWinFrom(winMail({ preheader: "", plain: "" }), INBOX, NOW).w), "Mega Evolution Elite Trai" + cp(0x2026));
  assert.deepEqual(p({ preheader: "", plain: "", text: "You were selected!\nComplete your purchase\nhttps://www.target.com/p/a...\nsam@example.com..." }), ["", false], "no link or address taken for a name");
  assert.deepEqual(p({ preheader: "Complete your purchase for !!!", text: "", plain: "" }), ["", false], "no letter: no name");
  const w = R.raffleWinFrom(winMail({ preheader: "", text: "", plain: "" }), INBOX, NOW).w;
  assert.deepEqual([w.p, w.cut, R.raffleTitle(w)], ["", undefined, "A Target drawing"]);
});

await test("the deadline's words: until … to complete, a line about buying, and not a line that isn't", () => {
  const due = (o, won = WON) => { const d = R.raffleDueFrom(winMail(o), won); return [iso(d.due), d.tz]; };
  assert.deepEqual(due({ preheader: "", plain: "Buy by Dec 7 at 10am CT." }), ["2026-12-07T16:00:00.000Z", "CT"]);
  assert.deepEqual(due({ preheader: "", plain: "You have until Mon, Dec 7 at 10:00 AM CT. Complete your purchase soon." }), ["2026-12-07T16:00:00.000Z", "CT"]);
  assert.deepEqual(due({ preheader: "", plain: "We'll write to you by Dec 9.\nThanks!", text: "" }), ["none", ""], "a line not about buying");
  assert.deepEqual(due({ preheader: "", plain: "", text: "" }), ["none", ""]);
});

await test("the deadline's time and zone: noon, 10:30 a.m., 12pm, 12am, midnight, none, ET, PT, Central Time, CST, 13pm", () => {
  const at = (w) => { const d = R.raffleDueFrom({ preheader: `You have until ${w} to complete your purchase for Sample Tin` }, WON); return d.due ? [iso(d.due), d.tz] : ["none", d.tz]; };
  assert.deepEqual(at("Dec 7 at noon"), ["2026-12-07T18:00:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at 10:30 a.m. CT"), ["2026-12-07T16:30:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at 12pm CT"), ["2026-12-07T18:00:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at 12am CT"), ["2026-12-07T06:00:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at midnight"), ["2026-12-08T05:59:00.000Z", "CT"], "midnight is 23:59 of that date");
  assert.deepEqual(at("Dec 7"), ["2026-12-08T05:59:00.000Z", "CT"], "no time: 23:59");
  assert.deepEqual(at("Dec 7 at 10am ET"), ["2026-12-07T15:00:00.000Z", "ET"]);
  assert.deepEqual(at("Dec 7 at 10am PT"), ["2026-12-07T18:00:00.000Z", "PT"]);
  assert.deepEqual(at("Dec 7 at 10am Central Time"), ["2026-12-07T16:00:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at 10am CST"), ["2026-12-07T16:00:00.000Z", "CT"]);
  assert.deepEqual(at("Dec 7 at 10am MT"), ["2026-12-07T17:00:00.000Z", "MT"]);
  assert.deepEqual(at("Dec 7 at 13pm CT"), ["none", ""]);
  assert.equal(R.raffleDueText({ due: Date.UTC(2026, 11, 7, 16, 30), tz: "CT" }, NOW, "en-US"), "Buy by Mon, Dec 7, 10:30 AM CT");
  assert.equal(R.raffleDueText({ due: Date.UTC(2026, 11, 7, 15, 0), tz: "ET" }, NOW, "en-US"), "Buy by Mon, Dec 7, 10 AM ET");
  assert.equal(R.raffleDueText({ due: Date.UTC(2027, 0, 2, 16, 0), tz: "CT" }, NOW, "en-US"), "Buy by Sat, Jan 2, 2027, 10 AM CT", "the year when it isn't this one");
  assert.equal(R.raffleDueText({ due: 0, tz: "" }, NOW, "en-US"), "");
});

await test("summer time: July, the March change (a skipped time moves on), the November change (a repeated hour is the first)", () => {
  const at = (w, won) => iso(R.raffleDueFrom({ preheader: `You have until ${w} to complete your purchase for Sample Tin` }, won).due);
  assert.equal(at("Jul 11 at 10am CT", Date.UTC(2026, 6, 10, 15)), "2026-07-11T15:00:00.000Z");
  assert.equal(at("Mar 8 at 2:30am CT", Date.UTC(2026, 2, 6, 15)), "2026-03-08T08:30:00.000Z", "2:30 doesn't exist that night: 3:30 CDT");
  assert.equal(at("Mar 8 at 1:30am CT", Date.UTC(2026, 2, 6, 15)), "2026-03-08T07:30:00.000Z");
  assert.equal(at("Nov 1 at 1:30am CT", Date.UTC(2026, 9, 30, 15)), "2026-11-01T06:30:00.000Z", "the first 1:30");
  assert.equal(at("Nov 1 at 3am CT", Date.UTC(2026, 9, 30, 15)), "2026-11-01T09:00:00.000Z");
  assert.equal(at("Mar 8 at 10am PT", Date.UTC(2026, 2, 6, 15)), "2026-03-08T17:00:00.000Z");
});

await test("the deadline's year: a December win due Jan 2, a January copy due Dec 31, a written year, Feb 29, and the 30 days around the win", () => {
  const at = (w, won) => iso(R.raffleDueFrom({ preheader: `You have until ${w} at 10am CT to complete your purchase for Sample Tin` }, won).due);
  assert.equal(at("Jan 2", Date.parse("2026-12-30T18:00:00Z")), "2027-01-02T16:00:00.000Z");
  assert.equal(at("Dec 31", Date.parse("2027-01-02T18:00:00Z")), "2026-12-31T16:00:00.000Z", "a late copy keeps last year's deadline");
  assert.equal(at("Dec 9, 2026", WON), "2026-12-09T16:00:00.000Z");
  assert.equal(at("Dec 9, 2027", WON), "none", "a written year far off");
  assert.equal(at("Feb 29", Date.UTC(2026, 1, 20)), "none", "2026 has no Feb 29");
  assert.equal(at("Feb 29", Date.UTC(2028, 1, 20)), "2028-02-29T16:00:00.000Z");
  assert.equal(at("Feb 20", WON), "none", "over 30 days from the win");
  assert.equal(at("Jan 5", WON), "2027-01-05T16:00:00.000Z", "within 30 days");
  assert.equal(at("Nov 20", WON), "2026-11-20T16:00:00.000Z", "a deadline before the win, within 30 days, is still read");
});

await test("without zone data the offsets are the US rule's, equal to Intl's", () => {
  const Bad = { DateTimeFormat: function () { throw new RangeError("no zone data"); } };
  const F = make(Bad);
  let n = 0;
  for (let t = Date.UTC(2020, 0, 1); t < Date.UTC(2031, 0, 1); t += 7 * HOUR + 13 * MIN) for (const z of ["C", "E", "M", "P"]) { assert.equal(F.raffleOffset(t, z), R.raffleOffset(t, z), `${z} ${iso(t)}`); n++; }
  // Around each change, to the minute.
  for (const y of [2026, 2027]) for (const base of [Date.UTC(y, 2, 8, 6), Date.UTC(y, 2, 14, 6), Date.UTC(y, 10, 1, 5), Date.UTC(y, 10, 7, 5)])
    for (let t = base; t < base + 7 * DAY; t += 15 * MIN) for (const z of ["C", "E", "M", "P"]) { assert.equal(F.raffleOffset(t, z), R.raffleOffset(t, z), `${z} ${iso(t)}`); n++; }
  assert.ok(n > 50000);
  assert.equal(iso(F.raffleDueFrom(winMail(), WON).due), "2026-12-07T16:00:00.000Z");
});

await test("when it was won: the server's clock (INTERNALDATE) decides; the Date header when they agree within a day", () => {
  const d = Date.UTC(2026, 11, 6, 16, 2), a = d + 3 * 3600e3;
  assert.equal(R.raffleWonAt({ date: new Date(d).toISOString(), at: a }, NOW), d, "within a day: the Date header");
  assert.equal(R.raffleWonAt({ date: new Date(d - 3 * DAY).toISOString(), at: a }, NOW), a, "3 days off: INTERNALDATE");
  assert.equal(R.raffleWonAt({ date: new Date(d).toISOString(), at: 0 }, NOW), d, "no INTERNALDATE: the Date header");
  assert.equal(R.raffleWonAt({ date: new Date(NOW + 3 * DAY).toISOString(), at: 0 }, NOW), NOW, "a Date in the future, and no INTERNALDATE: now");
  assert.equal(R.raffleWonAt({ date: "", at: 0 }, NOW), NOW, "neither");
  for (const off of [-90 * DAY, 90 * DAY]) assert.equal(R.raffleWonAt({ date: new Date(d).toISOString(), at: a }, NOW + off), d, "this device's clock doesn't matter");
  for (const off of [-90 * DAY, 90 * DAY]) assert.equal(R.raffleWonAt({ date: "", at: a }, NOW + off), a);
});

await test("senders and subjects: Target and its relays only; never a reply, a forward, an entry email or a wording that says it wasn't won", () => {
  const ok = (o) => !!R.raffleWinFrom(winMail(o), INBOX, NOW);
  for (const from of ["orders@oe1.target.com", "Orders@OE1.Target.com", "drawings@target.com", "orders_at_oe1_target_com_abcdefghijkl_abcdef@icloud.com"]) assert.ok(ok({ from }), from);
  for (const from of ["orders@target.com.evil.example", "orders@oe1-target.com", "orders@nottarget.com", "orders_at_oe1_bestbuy_com_abcdefghijkl_abcdef@icloud.com", "sam.sample@example.com", ""]) assert.ok(!ok({ from }), from);
  for (const subject of ["You were selected in the drawing!", "You were selected in the drawing! Not much time left", "Congrats! You've been selected in today" + cp(0x2019) + "s drawing", "You were selected in todays drawing", "You were selected in the drawing" + cp(0x200b) + "!"]) assert.ok(ok({ subject }), subject);
  for (const subject of ["Re: You were selected in the drawing!", "Fwd: You were selected in the drawing!", "FW: You were selected in the drawing!", "AW: You were selected in the drawing!",
    "You" + cp(0x2019) + "re in the drawing", "You're in the drawing", "You haven't been selected in the drawing", "You aren" + cp(0x2019) + "t selected in the drawing", "You didn't get selected in the drawing",
    "You weren't selected in the drawing", "You were not selected in the drawing", "You have not been selected in today's drawing", "You werent selected in the drawing",
    "Sorry, you're no longer selected in the drawing", "You won't be selected in the drawing", "Your order has shipped"]) assert.ok(!ok({ subject }), subject);
  assert.ok(!R.RAFFLE_NOT.test("Parent selected in the drawing") && !R.RAFFLE_NOT.test("Recent selected in the drawing"));
  assert.ok(!ok({ id: "not-an-id" }) && !ok({ id: "A1B2C3D4E5F60718293A4B5C" }));
  assert.ok(!ok({ at: NOW - 61 * DAY, date: "" }), "over 60 days old");
  assert.equal(new RegExp(R.RAFFLE_RULES.from, "i").test("orders@oe.target.com"), true, "the rules the desktop gets take any target.com sender");
  assert.deepEqual([R.RAFFLE_RULES.gmail, R.RAFFLE_RULES.words], ["subject:(selected drawing)", ["selected"]], "searches for wins only");
});

await test("the account: the To's own mailbox (a dot or +tag version), an alias or catch-all's address from To; else a guess: X-Original-To, the last other Delivered-To, the inbox", () => {
  const a = (o, ib = INBOX) => { const r = R.raffleAccount(winMail(o), ib); return [r.acct, r.af]; };
  assert.deepEqual(a({}), ["s.a.m.sample@gmail.com", "to"]);
  assert.deepEqual(a({ to: ["Pat.Example@Example.com", "sam+t3@example.com"] }, "sam@example.com"), ["sam+t3@example.com", "to"], "the inbox's own mailbox first");
  assert.deepEqual(a({ to: ["t3@samsample.example"] }, "inbox@example.com"), ["t3@samsample.example", "to"], "a catch-all's address");
  assert.deepEqual(a({ to: [], originalTo: ["t4@samsample.example"], deliveredTo: ["inbox@example.com"] }, "inbox@example.com"), ["t4@samsample.example", "guess"], "undisclosed-recipients: X-Original-To");
  assert.deepEqual(a({ to: [], deliveredTo: ["t5@samsample.example", "t6@samsample.example", "inbox@example.com"] }, "inbox@example.com"), ["t6@samsample.example", "guess"], "the last Delivered-To that isn't the inbox");
  assert.deepEqual(a({ to: ["undisclosed-recipients:;"], deliveredTo: ["inbox@example.com"] }, "inbox@example.com"), ["inbox@example.com", "guess"]);
});

await test("Spam and Trash: unv only for a Spam win the mail provider didn't confirm", () => {
  const w = (kind, verified) => { const x = R.raffleWinFrom(winMail({ kind, verified }), INBOX, NOW).w; return [x.fold, x.unv]; };
  assert.deepEqual(w("spam", ""), ["spam", 1]);
  assert.deepEqual(w("spam", "target.com"), ["spam", undefined]);
  assert.deepEqual(w("trash", ""), ["trash", undefined]);
  assert.deepEqual(w("main", ""), [undefined, undefined]);
});

await test("time left, every boundary; the shown name; the product key; one win whichever of its emails", () => {
  const L = (left) => { const x = R.raffleLeft(NOW + left, NOW); return [x.pill, x.k, x.open]; };
  assert.deepEqual(L(30 * 1000), ["Open · 1 min left", "soon", true]);
  assert.deepEqual(L(59 * MIN), ["Open · 59 min left", "soon", true]);
  assert.deepEqual(L(HOUR), ["Open · 1 h left", "soon", true]);
  assert.deepEqual(L(HOUR + 30 * MIN), ["Open · 1 h 30 min left", "soon", true]);
  assert.deepEqual(L(3 * HOUR - MIN), ["Open · 2 h 59 min left", "soon", true]);
  assert.deepEqual(L(3 * HOUR), ["Open · 3 h left", "soon", true]);
  assert.deepEqual(L(DAY - MIN), ["Open · 23 h left", "soon", true]);
  assert.deepEqual(L(DAY), ["Open · 24 h left", "open", true]);
  assert.deepEqual(L(48 * HOUR - MIN), ["Open · 47 h left", "open", true]);
  assert.deepEqual(L(48 * HOUR), ["Open · 2 days left", "open", true]);
  assert.deepEqual(L(0), ["Deadline passed", "passed", false]);
  assert.deepEqual([R.raffleLeft(0, NOW).pill, R.raffleLeft(0, NOW).k], ["Deadline not found", "none"]);
  assert.equal(R.raffleOpen({ due: 0, won: NOW - 47 * HOUR }, NOW), true, "no deadline: open for two days");
  assert.equal(R.raffleOpen({ due: 0, won: NOW - 49 * HOUR }, NOW), false);
  assert.equal(R.raffleShowName("Pok" + cp(0xe9) + "mon Trading Card Game: 30th Celebration Ultra-Premium Collection- Night"), "30th Celebration Ultra-Premium Collection: Night");
  assert.equal(R.raffleShowName("Pokemon TCG - Delta Reign Booster Bundle"), "Delta Reign Booster Bundle");
  assert.equal(R.raffleShowName("Sample 10-in-1 Set " + cp(0x2013) + " Blue"), "Sample 10-in-1 Set: Blue");
  assert.equal(R.raffleProductKey({ p: "Pok" + cp(0xe9) + "mon TCG: Sample Bundle!" }), "sample bundle");
  assert.equal(R.raffleProductKey({ p: "Sample Bundle", cut: 1 }), "cut|sample bundle");
  const own = (o) => Object.assign({ v: 1, src: "own", p: "Sample Bundle", due: NOW + HOUR, tz: "CT", won: NOW - HOUR, acct: "a@example.com", af: "to", ibx: "a@example.com", pv: 1 }, o);
  assert.equal(R.raffleSame("k1", own()), R.raffleSame("k2", own({ p: "Pok" + cp(0xe9) + "mon TCG: Sample Bundle" })), "two emails about one win");
  assert.notEqual(R.raffleSame("k1", own()), R.raffleSame("k2", own({ acct: "b@example.com" })));
  assert.notEqual(R.raffleSame("k1", own()), R.raffleSame("k2", own({ due: NOW + 2 * HOUR })));
  assert.notEqual(R.raffleSame("k1", own({ due: 0, won: Date.UTC(2026, 11, 1) })), R.raffleSame("k2", own({ due: 0, won: Date.UTC(2026, 11, 3) })), "no deadline: two days apart are two");
  assert.notEqual(R.raffleSame("s1", { src: "seller" }), R.raffleSame("s2", { src: "seller" }));
});

// Entries of every shape this page writes, and some a later page might.
const KEY2 = "b2c3d4e5f60718293a4b5c6d", KEY3 = "c3d4e5f60718293a4b5c6d7e";
const ownE = (o) => Object.assign({ v: 1, src: "own", p: "Sample Bundle", due: NOW + 5 * HOUR, tz: "CT", won: NOW - 2 * HOUR, acct: "sam.t1@example.com", af: "to", ibx: "inbox@example.com", pv: 1, at: NOW - HOUR }, o);
const LATER = {
  [KEY2]: { v: 2, src: "own", p: "Later Format", won: NOW - 3 * HOUR, extra: { deep: [1, 2] } },
  [KEY3]: { v: 1, src: "auction", p: "Unknown kind", won: NOW - 4 * HOUR },
  "d4e5f60718293a4b5c6d7e8f": ownE({ tz: "HT" }),
  "e5f60718293a4b5c6d7e8f90": ownE({ p: "x".repeat(300) }),
  "some-other-shape": { v: 1, src: "own", p: "Odd key", won: NOW - 5 * HOUR },
  "s00112233445566778899": { v: 2, src: "seller", p: "Later seller", won: NOW - 6 * HOUR, flag: true },
};
const clone = (x) => JSON.parse(JSON.stringify(x));

await test("storage: what a later page writes comes out of tidy and every update as it went in", () => {
  const map = Object.assign(clone(LATER), { [ID]: ownE() });
  for (const k of Object.keys(LATER)) assert.equal(R.raffleV1(k, map[k]), false, k + " isn't v1 for this page");
  const kept = R.raffleTidy(map, NOW, []);
  for (const k of Object.keys(LATER)) assert.equal(kept[k], map[k], k + ": the same object");
  assert.deepEqual(clone(kept), clone(map));
  // The desktop answers emails with those keys again (a later page's entry, a key of another kind): nothing changes.
  const wins = clone(map), before = clone(wins);
  const ans = [KEY2, KEY3, "d4e5f60718293a4b5c6d7e8f", "e5f60718293a4b5c6d7e8f90"].map((id) => winMail({ id, kind: "main" }));
  const r = R.raffleMerge(wins, ans, "inbox@example.com", [KEY2, KEY3].map((id) => ({ id, kind: "main", verified: "target.com" })), NOW, boxOf);
  assert.deepEqual([r.added, r.changed], [[], []]);
  assert.deepEqual(wins, before);
  // Deleting the seller's wins (1.9.168) never takes a later page's entry, a seller's one included.
  assert.deepEqual(R.raffleSellerKeys(map), []);
});

await test("storage: tidy deletes only non-objects, a won that isn't a finite number, wins past the cutoff (bounded by the newest win) and the oldest past 600", () => {
  const map = { a: null, b: "text", c: [1], d: { won: "123" }, e: { won: Infinity }, f: ownE({ won: NOW - 61 * DAY }), g: ownE({ won: NOW - 59 * DAY }), h: { won: NOW - DAY } };
  const cut = [];
  assert.deepEqual(Object.keys(R.raffleTidy(map, NOW, cut)).sort(), ["g", "h"]);
  assert.deepEqual(cut.sort(), ["a", "b", "c", "d", "e", "f"]);
  // A device whose clock runs 90 days ahead removes nothing more (the cutoff is the newest win's, a day after it, less 60 days).
  const fresh = { g: ownE({ won: NOW - 59 * DAY }), h: ownE({ won: NOW - DAY }) };
  assert.deepEqual(Object.keys(R.raffleTidy(fresh, NOW + 90 * DAY, [])).sort(), ["g", "h"]);
  // 650: the newest 600 stay; on a tie the larger key goes first.
  const many = {};
  for (let i = 0; i < 650; i++) many["a" + i.toString(16).padStart(23, "0")] = ownE({ won: NOW - i * MIN });
  many["fffffffffffffffffffffff0"] = ownE({ won: NOW - 599 * MIN });
  many["0000000000000000000000f0"] = ownE({ won: NOW - 599 * MIN });
  const c2 = [], kept = R.raffleTidy(many, NOW, c2);
  assert.equal(Object.keys(kept).length, 600);
  assert.equal(c2.length, 52);
  assert.ok(Math.min(...Object.values(kept).map((w) => w.won)) === NOW - 599 * MIN);
  assert.ok(kept["0000000000000000000000f0"] && !kept["fffffffffffffffffffffff0"], "the smaller key stays on a tie");
  // The seller's results go only with their win; a mailbox's stamp only when it's a number over 60 days old.
  assert.deepEqual(R.raffleTidyTold({ a: { r: "sent" }, b: "odd", c: 3 }, { a: {}, c: {} }), { a: { r: "sent" }, c: 3 });
  assert.deepEqual(R.raffleTidyChecked({ bx: NOW - 61 * DAY, by: NOW - 59 * DAY, old: NOW - 61 * DAY, odd: "later", bz: { at: 1 } }, NOW), { by: NOW - 59 * DAY, odd: "later", bz: { at: 1 } });
});

await test("updates: a new email is added with when it was had; a newer parse merges into the entry; where it is only improves", () => {
  const wins = {};
  let r = R.raffleMerge(wins, [winMail({ kind: "spam", verified: "" })], INBOX, [], NOW, boxOf);
  assert.deepEqual(r.added, [ID]);
  assert.deepEqual([wins[ID].fold, wins[ID].unv, wins[ID].at], ["spam", 1, NOW]);
  // A field this page doesn't know stays through every update.
  wins[ID] = Object.assign({}, wins[ID], { later: "kept" });
  // Found again in Trash, then known (skipped) in the main folder, unconfirmed: up to the main folder, and the warning goes.
  r = R.raffleMerge(wins, [], INBOX, [{ id: ID, kind: "trash", verified: "" }], NOW, boxOf);
  assert.deepEqual([r.changed, wins[ID].fold, wins[ID].unv], [[ID], "trash", undefined]);
  r = R.raffleMerge(wins, [], INBOX, [{ id: ID, kind: "spam", verified: "" }], NOW, boxOf);
  assert.deepEqual([r.changed, wins[ID].fold], [[], "trash"], "never back down to Spam");
  r = R.raffleMerge(wins, [], INBOX, [{ id: ID, kind: "main", verified: "" }], NOW, boxOf);
  assert.deepEqual([r.changed, "fold" in wins[ID], wins[ID].later], [[ID], false, "kept"]);
  // Another mailbox's skipped never touches it.
  const w2 = { [ID]: ownE({ fold: "spam", unv: 1, ibx: "other@example.com" }) };
  assert.deepEqual(R.raffleMerge(w2, [], INBOX, [{ id: ID, kind: "main", verified: "target.com" }], NOW, boxOf).changed, []);
  // A newer parse (pv) rewrites what was read, keeping at, ibx, the folder and fields it doesn't know.
  const old = { [ID]: ownE({ pv: 1, p: "Old parse", cut: 1, at: NOW - DAY, ibx: INBOX, fold: "trash", later: 7 }) };
  const F = make(Intl), m2 = new Function("Intl", HELPERS + "\n" + BLOCK.replace(/const RAFFLE_PV = 1;/, "const RAFFLE_PV = 2;") + "\nreturn {raffleMerge};")(Intl);
  r = m2.raffleMerge(old, [winMail({ kind: "main" })], INBOX, [], NOW, boxOf);
  assert.deepEqual(r.changed, [ID]);
  assert.deepEqual([old[ID].p, old[ID].pv, old[ID].cut, old[ID].at, old[ID].ibx, old[ID].fold, old[ID].later], ["Pok" + cp(0xe9) + "mon Trading Card Game: Mega Evolution Elite Trainer Box", 2, undefined, NOW - DAY, INBOX, undefined, 7]);
  assert.ok(F.raffleV1(ID, ownE()));
  // Not wins: their ids, so the next check needn't read them again.
  r = R.raffleMerge({}, [winMail({ id: KEY2, subject: "Re: You were selected in the drawing!" }), { id: "bad" }], INBOX, [], NOW, boxOf);
  assert.deepEqual([r.added, r.refused], [[], [KEY2]]);
});

await test("the seller's wins a buyer's FAFO had until 1.9.168: raffleSellerKeys lists the v1 ones only, never an own win or a later page's", () => {
  const sw = (o) => Object.assign({ v: 1, src: "seller", p: "Sample Collection: Night", due: NOW + 5 * HOUR, tz: "CT", won: NOW - HOUR, pf: "Sam T3", at: NOW - 10 * MIN }, o);
  const map = Object.assign(clone(LATER), { [ID]: ownE(), s0123456789abcdef0123: sw(), s0123456789abcdef0124: sw({ p: "Old Tin", due: 0, tz: "", won: NOW - 30 * DAY }),
    s0123456789abcdef0125: sw({ p: 5 }), "s-not-a-key": sw(), s0123456789abcdef0126: sw({ v: 3 }) });
  assert.deepEqual(R.raffleSellerKeys(map).sort(), ["s0123456789abcdef0123", "s0123456789abcdef0124"]);
  for (const x of [null, undefined, [], "x", 5]) assert.deepEqual(R.raffleSellerKeys(x), [], String(x));
});

await test("rows: one per own win still open (never the seller's, never one past its deadline), both groupings, the counts, search with accents and SKUs, and the Date and Product pickers", () => {
  const t = (h) => NOW - h * HOUR, E5 = "e5f60718293a4b5c6d7e8f90", D4 = "d4e5f60718293a4b5c6d7e8f", F6 = "f60718293a4b5c6d7e8f9a0b", G7 = "a7b8c9d0e1f2a3b4c5d6e7f8", H8 = "b8c9d0e1f2a3b4c5d6e7f8a9";
  const map = {
    [ID]: ownE({ p: "Pok" + cp(0xe9) + "mon TCG: Zeta Box", acct: "sam.t1@example.com", ibx: "inbox@example.com", won: t(30), due: t(-5), at: t(29) }),
    [KEY2]: ownE({ p: "Pokemon TCG: Zeta Box", acct: "sam.t1@example.com", won: t(30), due: t(-5), at: t(28) }),        // another email about the same win
    [KEY3]: ownE({ p: "Alpha Bundle", acct: "pat.t2@example.com", won: t(2), due: t(-3), at: t(1) }),
    [D4]: ownE({ p: "Alpha Bundle", acct: "alex.t3@example.com", won: t(2.5), due: t(-3), at: t(1) }),
    [E5]: ownE({ p: "Zeta Box", acct: "casey.t4@example.com", won: t(3), due: t(-2), at: t(2) }),
    // Past their deadline (1.9.168: "Delete Raffles when it expires"): one with a deadline an hour ago, and one with none won over
    // two days ago, are on no list, count or picker; one with none won a day ago still is, for now (H8 is checked apart below).
    [F6]: ownE({ p: "Gamma Tin", acct: "kim.t5@example.com", won: t(26), due: t(1), at: t(25) }),
    [G7]: ownE({ p: "Alpha Bundle", acct: "lee.t6@example.com", won: t(50), due: 0, tz: "", at: t(49) }),
    "s0123456789abcdef0123": { v: 1, src: "seller", p: "Alpha Bundle", due: t(-3), tz: "CT", won: t(4), at: t(3), pf: "Sam T3" },
    "s0123456789abcdef0124": { v: 1, src: "seller", p: "Old Tin", due: t(40), tz: "CT", won: t(80), at: t(79) },
    [KEY2.replace("b", "0")]: { v: 2, src: "own", p: "Later", won: t(1) },
  };
  const ks = (R1) => R1.groups.map((g) => [g.g, g.rows.map((r) => r.k)]);
  let R1 = R.raffleRows(map, { now: NOW, by: "date", locale: "en-US" });
  assert.deepEqual(R1.counts, { wins: 4, products: 2, open: 4 });
  assert.ok(!R1.groups.some((g) => g.rows.some((r) => r.k === F6 || r.k === G7)), "past their deadline: not listed");
  { const R2 = R.raffleRows(Object.assign({}, map, { [H8]: ownE({ p: "Gamma Tin", acct: "kim.t5@example.com", won: t(24), due: 0, tz: "", at: t(23) }) }), { now: NOW, by: "date", locale: "en-US" });
    assert.deepEqual([R2.counts, R2.groups.flatMap((g) => g.rows.map((r) => r.k)).includes(H8)], [{ wins: 5, products: 3, open: 5 }, true], "no deadline: listed for two days");
    assert.deepEqual(R.raffleRows(map, { now: t(-2.5), by: "date" }).counts, { wins: 3, products: 2, open: 3 }, "one more past its deadline 2.5 hours later");
    assert.deepEqual(R.raffleRows(map, { now: t(-3.5), by: "date" }).counts, { wins: 1, products: 1, open: 1 }, "and two more an hour after that"); }
  assert.deepEqual(ks(R1), [["2026-12-07", [D4, KEY3, E5]], ["2026-12-05", [ID]]], "a day's rows by name, then account; the seller's never");
  assert.deepEqual([R1.shown, R1.dayAll, R1.prodAll], [4, 4, 4]);
  assert.deepEqual(R1.days, [{ key: "2026-12-07", n: 3 }, { key: "2026-12-05", n: 1 }]);
  assert.deepEqual(R1.products, [{ key: "alpha bundle", name: "Alpha Bundle", n: 2 }, { key: "zeta box", name: "Zeta Box", n: 2 }]);
  R1 = R.raffleRows(map, { now: NOW, by: "product", locale: "en-US" });
  assert.deepEqual(ks(R1), [["alpha bundle", [KEY3, D4]], ["zeta box", [E5, ID]]]);
  // The pickers: a day, a product, both. Each picker's choices and its "All" follow the other picker; the counts never do.
  const pick = (day, pk, by = "date", q = "") => R.raffleRows(map, { now: NOW, by, day, pk, q, locale: "en-US" });
  R1 = pick("2026-12-07", "");
  assert.deepEqual([ks(R1), R1.shown, R1.counts.wins], [[["2026-12-07", [D4, KEY3, E5]]], 3, 4]);
  assert.deepEqual([R1.days, R1.dayAll], [[{ key: "2026-12-07", n: 3 }, { key: "2026-12-05", n: 1 }], 4], "the days don't follow their own pick");
  assert.deepEqual([R1.products, R1.prodAll], [[{ key: "alpha bundle", name: "Alpha Bundle", n: 2 }, { key: "zeta box", name: "Zeta Box", n: 1 }], 3], "the products on that day");
  R1 = pick("", "zeta box");
  assert.deepEqual([ks(R1), R1.shown], [[["2026-12-07", [E5]], ["2026-12-05", [ID]]], 2]);
  assert.deepEqual([R1.days, R1.dayAll], [[{ key: "2026-12-07", n: 1 }, { key: "2026-12-05", n: 1 }], 2], "the days that product was won");
  assert.deepEqual([R1.products.map((x) => x.n), R1.prodAll], [[2, 2], 4]);
  R1 = pick("2026-12-07", "zeta box");
  assert.deepEqual([ks(R1), R1.shown, R1.dayAll, R1.prodAll, R1.counts], [[["2026-12-07", [E5]]], 1, 2, 3, { wins: 4, products: 2, open: 4 }]);
  assert.deepEqual(ks(pick("2026-12-05", "", "product")), [["zeta box", [ID]]]);
  assert.deepEqual(ks(pick("2026-12-05", "alpha bundle")), [], "nothing for both");
  assert.equal(pick("2026-12-05", "alpha bundle").shown, 0);
  assert.deepEqual(ks(pick("2026-11-01", "")), [], "a day with none");
  assert.deepEqual(ks(pick(7, { x: 1 })), ks(R.raffleRows(map, { now: NOW, by: "date" })), "picks that aren't strings are none");
  // The search, then the pickers.
  const q = (s, day = "", pk = "") => pick(day, pk, "date", s).groups.flatMap((g) => g.rows.map((r) => r.k));
  assert.deepEqual(q("pokemon zeta"), [ID]);
  assert.deepEqual(q("POK" + cp(0xc9) + "MON"), [ID]);
  assert.deepEqual(q("pat.t2"), [KEY3]);
  assert.deepEqual(q("inbox@example"), [D4, KEY3, E5, ID]);
  assert.deepEqual(q("sam t3"), [], "never a seller's win's profile");
  assert.deepEqual(q("mon dec 7 alpha"), [D4, KEY3], "the day");
  assert.deepEqual(q("alex", "", "alpha bundle"), [D4]);
  R1 = pick("", "", "date", "alex");
  assert.deepEqual([R1.days, R1.products, R1.dayAll, R1.prodAll, R1.counts.wins], [[{ key: "2026-12-07", n: 1 }], [{ key: "alpha bundle", name: "Alpha Bundle", n: 1 }], 1, 1, 1], "the pickers follow the search");
  assert.deepEqual(R.raffleRows(map, { now: NOW, q: "nothing here" }).counts, { wins: 0, products: 0, open: 0 });
  assert.deepEqual(R.raffleRows(null, { now: NOW }).counts, { wins: 0, products: 0, open: 0 });
  // A product's SKU is searched too (skuOf: a product key to its SKU).
  const skuOf = (pk) => pk === "zeta box" ? "1010892074" : "";
  assert.deepEqual(R.raffleRows(map, { now: NOW, q: "1010892074", skuOf }).groups.flatMap((g) => g.rows.map((r) => r.k)), [E5, ID]);
  assert.deepEqual(R.raffleRows(map, { now: NOW, q: "1010892074" }).counts.wins, 0, "without skuOf, no SKU");
  assert.deepEqual(R.raffleRows(map, { now: NOW, q: "1010892074", skuOf: "x" }).counts.wins, 0, "skuOf that isn't a function: none");
});
await test("SKUs (1.9.168): one typed for a product, else the Interests list's Target product of the same name; a Target link's; never for a name cut short or none", () => {
  assert.equal(R.raffleNameKey("Pok" + cp(0xe9) + "mon Trading Card Game: 30th Celebration Figure Collection- Mew"), "30th celebration figure collection mew");
  assert.equal(R.raffleNameKey("30th Celebration Figure Collection: Mew"), "30th celebration figure collection mew", "the list's way of writing it");
  assert.equal(R.raffleProductKey({ p: "Pokemon TCG: 30th Celebration Figure Collection: Mew" }), "30th celebration figure collection mew", "a product's key is its name's");
  assert.equal(R.raffleSkuRead(" 1010892074 "), "1010892074");
  assert.equal(R.raffleSkuRead("https://www.target.com/p/pokemon-trading-card-game-30th-celebration-binder-collection/-/A-1010892074#lnk=sametab"), "1010892074");
  assert.equal(R.raffleSkuRead("www.target.com/p/x/-/A-94300069?preselect=1"), "94300069");
  assert.equal(R.raffleSkuRead("https://www.target.com/p/x/-/A-94300069?preselect=88888888#lnk=sametab"), "88888888", "a variation's link: the item picked");
  assert.equal(R.raffleSkuRead("A-94300069"), "94300069", "a link's end alone");
  assert.equal(R.raffleSkuRead(""), "", "nothing: take it off");
  for (const bad of ["12", "not a sku!", "https://www.example.com/p/x/-/A-1010892074", "https://www.target.com/p/x/-/A-12345", "a".repeat(25)]) assert.equal(R.raffleSkuRead(bad), null, bad);
  const items = [{ store: "pokemoncenter", sku: "10-10315-108", name: "30th Celebration Binder Collection" }, { store: "target", sku: "1010892074", name: "30th Celebration Binder Collection" },
    { store: "target", sku: "9999999", name: "30th Celebration Binder Collection" }, { store: "target", sku: "bad sku", name: "Sample Tin" }];
  const pk = R.raffleProductKey({ p: "Pok" + cp(0xe9) + "mon Trading Card Game: 30th Celebration Binder Collection" });
  assert.deepEqual(R.raffleSkuFor(pk, {}, items), { sku: "1010892074", typed: false }, "the list's first Target one");
  assert.deepEqual(R.raffleSkuFor(pk, { [pk]: { sku: "88897899", at: 1 } }, items), { sku: "88897899", typed: true }, "one typed wins");
  assert.deepEqual(R.raffleSkuFor(pk, { [pk]: { sku: "", at: 2 } }, items), { sku: "1010892074", typed: false }, "taken off: the list's again");
  assert.equal(R.raffleSkuFor("sample tin", {}, items), null, "a SKU that isn't one");
  assert.equal(R.raffleSkuFor("cut|30th celebration binder collection", {}, items), null, "a name the email cut short: never the list's");
  assert.deepEqual(R.raffleSkuFor("cut|30th celebra", { "cut|30th celebra": { sku: "1234567" } }, []), { sku: "1234567", typed: true });
  assert.equal(R.raffleSkuFor("|", { "|": { sku: "1234567" } }, items), null, "no product: none");
  for (const bad of [null, undefined, 5, ""]) assert.equal(R.raffleSkuFor(bad, {}, items), null, String(bad));
  assert.equal(R.raffleSkuFor(pk, { [pk]: { sku: "bad sku" } }, null), null);
  assert.equal(R.raffleSkuFor(pk, { [pk]: "1010892074" }, null), null, "an entry that isn't one");
  assert.equal(R.raffleSkuFor(pk, Object.create({ [pk]: { sku: "1234567" } }), []), null, "its own keys only");
});

await test("a win's purchase (1.9.168): the first Target order of its product on the account that won, between the win and its deadline, one per win; never one already sent or one the owner unmarked", async () => {
  const W1 = "c1d2e3f4a5b6c7d8e9f0a1b2", W1B = "c1d2e3f4a5b6c7d8e9f0a1b3", W3 = "e3f4a5b6c7d8e9f0a1b2c3d4", W4 = "f4a5b6c7d8e9f0a1b2c3d4e5", W5 = "a5b6c7d8e9f0a1b2c3d4e5f6";
  const won = Date.UTC(2026, 11, 6, 16), due = Date.UTC(2026, 11, 8, 16);   // Sun, Dec 6, 10 AM CT; Tue, Dec 8, 10 AM CT
  const MEW = "Pok" + cp(0xe9) + "mon Trading Card Game: 30th Celebration Figure Collection- Mew";
  const map = {
    [W1]: ownE({ p: MEW, acct: "Sam.T1@example.com", won, due, at: won + MIN }),
    [W1B]: ownE({ p: "Pokemon TCG: 30th Celebration Figure Collection: Mew", acct: "sam.t1@example.com", won: won + 5 * MIN, due, at: won + 6 * MIN }),   // another email about the same win
    [W3]: ownE({ p: "Sample Tin", acct: "kim.t3@example.com", won, due: 0, tz: "", at: won + MIN }),
    [W4]: ownE({ p: "Pok" + cp(0xe9) + "mon TCG: Delta Reign Booster Bun", cut: true, acct: "pat.t2@example.com", won, due, at: won + MIN }),   // a name the email cut short
    [W5]: ownE({ p: "", acct: "lee.t4@example.com", won, due, at: won + MIN }),   // no product named
    d0123456789abcdef0123456: ownE({ p: "Pok" + cp(0xe9) + "mon TCG: Mega Ev", cut: true, acct: "max.t5@example.com", won, due, at: won + MIN }),   // cut under 12 letters
    s0123456789abcdef0123: { v: 1, src: "seller", p: "Sample Box", due, tz: "CT", won, at: won, acct: "seller.acct@example.com" },
    [KEY2.replace("b", "0")]: { v: 2, src: "own", p: "Later", won, acct: "later.t9@example.com" },
  };
  const idx = R.raffleOrderIndex(map);
  assert.deepEqual([...idx.keys()].sort(), ["kim.t3@example.com", "pat.t2@example.com", "sam.t1@example.com"], "own v1 wins with a product named (cut to 12 letters or more); one win per two emails");
  assert.deepEqual(idx.get("sam.t1@example.com").map((e) => [e.k, e.keys, e.from, e.to, e.end === due]), [[W1, [W1, W1B], "2026-12-06", "2026-12-08", true]]);
  let seq = 0;
  const o = (x) => Object.assign({ id: "o" + ++seq, store: "target", orderNo: "91200000000000" + seq, item: MEW, sentTo: "sam.t1@example.com", inbox: "inbox@example.com", at: "2026-12-07", createdAt: won + 2 * DAY + seq }, x);
  const marks = (orders, m) => Object.fromEntries(R.raffleOrderMarks(orders, m || map));
  const e1 = idx.get("sam.t1@example.com")[0];
  // What fits: the product (written another way too), the account; by the time its email was sent where FAFO kept it, else by its day.
  assert.equal(R.raffleOrderFits(o({}), e1), true);
  assert.equal(R.raffleOrderFits(o({ item: "30th Celebration Figure Collection: Mew" }), e1), true, "written another way");
  assert.deepEqual(["2026-12-05", "2026-12-06", "2026-12-08", "2026-12-09"].map((at) => R.raffleOrderFits(o({ at }), e1)), [false, true, true, false], "no email time: from the win's day to its deadline's");
  assert.equal(R.raffleOrderFits(o({ at: "2026-12-06", mailAt: won - HOUR }), e1), false, "its email sent before the win came: a checkout from before");
  assert.equal(R.raffleOrderFits(o({ at: "2026-12-06", mailAt: won - 5 * MIN }), e1), true, "a few minutes' clock difference");
  // The review of 1.9.168: a checkout after the deadline is never the drawing's purchase (it went to no buyer and wasn't billed).
  assert.deepEqual([due + 5 * MIN, due + 11 * MIN, due + 5 * HOUR, due + 38 * HOUR].map((t) => R.raffleOrderFits(o({ at: "2026-12-08", mailAt: t }), e1)), [true, false, false, false], "after its deadline: not its purchase");
  assert.equal(R.raffleOrderFits(o({ at: "2026-12-20", mailAt: won + HOUR }), e1), true, "with its email's time the day isn't read (a device in another time zone marks the same)");
  assert.equal(R.raffleOrderFits(o({ at: "2026-12-06", createdAt: won - HOUR }), e1), false, "no email time, added to FAFO before the win came: from before it");
  assert.equal(R.raffleOrderFits(o({ at: "2026-12-06", createdAt: won + HOUR }), e1), true);
  for (const [x, why] of [[{ item: MEW.replace("Mew", "Mewtwo") }, "another product"], [{ store: "pokemoncenter" }, "Target only"], [{ orderNo: "" }, "no order number"], [{ at: "" }, "no day"], [{ at: "Dec 7" }, "not a day"], [{ item: "" }, "no item"]])
    assert.equal(R.raffleOrderFits(o(x), e1), false, why);
  assert.equal(R.raffleOrderFits(o({ store: "other", storeName: " TARGET " }), e1), true, "a store typed as Target");
  const LONG = "Pok" + cp(0xe9) + "mon Trading Card Game: Scarlet & Violet Destined Rivals Elite Trainer Box with 9 Booster Packs, 65 Card Sleeves and a Collector's Box";
  const eL = R.raffleOrderIndex({ [W3]: ownE({ p: LONG, acct: "kim.t3@example.com", won, due, at: won + MIN }) }).get("kim.t3@example.com")[0];
  assert.equal(R.raffleOrderFits(o({ item: LONG.slice(0, 120) }), eL), true, "an order's item keeps 120 characters: a long title cut there still fits");
  // One order per win: the first that fits, by when its email was sent (or when FAFO added it); never a second, nor one sent before the win.
  const before = o({ at: "2026-12-06", mailAt: won - 2 * HOUR }), buy = o({ mailAt: won + 3 * HOUR }), again = o({ mailAt: won + 9 * HOUR });
  assert.deepEqual(marks([again, buy, before]), { [buy.id]: W1 }, "the purchase, not a checkout from before it or one after it");
  assert.deepEqual(marks([o({ sentTo: "", inbox: "SAM.T1@example.com" })]), { ["o" + seq]: W1 }, "no address kept: its inbox");
  assert.deepEqual(marks([buy, o({ sentTo: "sam.t1+x@example.com" })]), { [buy.id]: W1 }, "a +tag is another account");
  // Already marked (with either email's key): nothing changes.
  assert.deepEqual(marks([Object.assign({}, buy, { raffle: W1B }), again]), {});
  // The mark moves to an earlier order that came in late (its email arrived after a later one's): the later one is let go.
  assert.deepEqual(marks([Object.assign({}, again, { raffle: W1 }), buy]), { [buy.id]: W1, [again.id]: "" });
  // One already sent to a buyer takes up its win and isn't marked (it goes on as before); the next isn't taken either, and one
  // marked before it came in is let go.
  assert.deepEqual(marks([Object.assign({}, buy, { buyerTold: { placed: 1 } }), again]), {});
  assert.deepEqual(marks([Object.assign({}, buy, { shareTold: { id: "b1", steps: {} } }), again]), {});
  assert.deepEqual(marks([Object.assign({}, buy, { billTold: { placed: 1 } }), again]), {});
  assert.deepEqual(marks([Object.assign({}, buy, { buyerTold: { placed: 1 } }), Object.assign({}, again, { raffle: W1 })]), { [again.id]: "" });
  assert.deepEqual(marks([Object.assign({}, again, { raffle: W1, buyerTold: { placed: 1 } }), buy]), { [buy.id]: W1 }, "one sent keeps whatever mark it has");
  // One the owner said isn't a drawing purchase is never marked, and loses a mark a merge gave it; the next that fits is marked.
  assert.deepEqual(marks([Object.assign({}, buy, { raffleNot: 1 }), again]), { [again.id]: W1 });
  assert.deepEqual(marks([Object.assign({}, buy, { raffleNot: 1, raffle: W1 }), again]), { [buy.id]: "", [again.id]: W1 });
  // A mark for a win no longer here (tidied away) stays, and that order isn't another win's; a mark that isn't a key goes.
  assert.deepEqual(marks([Object.assign({}, buy, { raffle: "f".repeat(24) }), again]), { [again.id]: W1 });
  assert.deepEqual(marks([buy, Object.assign({}, again, { raffle: 5 })]), { [buy.id]: W1, [again.id]: "" });
  assert.deepEqual(marks([Object.assign({}, buy, { raffle: 5 })]), { [buy.id]: W1 });
  // The same orders and wins in any order, from any marks: the same result (every device marks the same).
  const os = [before, buy, again, o({ mailAt: won + 4 * HOUR, item: "Sample Other" })], sig = (m) => JSON.stringify(Object.entries(m).sort());
  const want = sig(marks(os));
  for (let i = 0; i < 8; i++) { const sh = i % 2 ? os.slice().reverse() : os.slice(); for (let r = 0; r < (i >> 1); r++) sh.push(sh.shift()); assert.equal(sig(marks(sh)), want, "order " + i); }
  // Marks applied, nothing more changes; started from the wrong marks, it ends the same.
  const apply = (list, m) => list.map((x) => { if (!(x.id in m)) return x; const y = Object.assign({}, x); if (m[x.id]) y.raffle = m[x.id]; else delete y.raffle; return y; });
  assert.deepEqual(marks(apply(os, marks(os))), {});
  const wrong = os.map((x) => x === again ? Object.assign({}, x, { raffle: W1B }) : x), fixed = apply(wrong, marks(wrong));
  assert.deepEqual(fixed.map((x) => x.raffle || ""), apply(os, marks(os)).map((x) => x.raffle || ""));
  // No deadline: the two days it's open. Two wins, two orders.
  const tin = (at, extra) => o(Object.assign({ sentTo: "kim.t3@example.com", item: "Sample Tin", at }, extra || {}));
  assert.deepEqual(["2026-12-06", "2026-12-08", "2026-12-09", "2026-12-10"].map((at) => Object.keys(marks([tin(at)])).length), [1, 1, 0, 0]);
  assert.deepEqual([2 * DAY + 5 * MIN, 2 * DAY + 11 * MIN].map((d) => Object.keys(marks([tin("2026-12-08", { mailAt: won + d })])).length), [1, 0]);
  const two = Object.assign({}, map, { [W5]: ownE({ p: "Sample Tin", acct: "kim.t3@example.com", won: won + 3 * DAY, due: 0, tz: "", at: won + 3 * DAY + MIN }) });
  const t1 = tin("2026-12-06", { mailAt: won + HOUR }), t2 = tin("2026-12-09", { mailAt: won + 3 * DAY + HOUR });
  assert.deepEqual(marks([t2, t1], two), { [t1.id]: W3, [t2.id]: W5 });
  // One win's emails are one, whatever they read: a reminder with no deadline joins it (its end stays the deadline), and two emails
  // with none minutes apart across the two-day bucket's edge are one; another drawing of it (a deadline that differs) is another win.
  const RE = "b".repeat(24), DR = "9".repeat(24), EDGE = Math.ceil(won / (2 * DAY)) * 2 * DAY;
  const withRem = Object.assign({}, map, { [RE]: ownE({ p: MEW, acct: "sam.t1@example.com", won: won + 3 * HOUR, due: 0, tz: "", at: won + 3 * HOUR }) });
  assert.deepEqual(R.raffleOrderIndex(withRem).get("sam.t1@example.com").map((e) => [e.keys.length, e.end === due]), [[3, true]]);
  assert.deepEqual(marks([buy, again], withRem), { [buy.id]: W1 }, "a reminder isn't a second win: one order");
  const edge = { [W3]: ownE({ p: "Sample Tin", acct: "kim.t3@example.com", won: EDGE - 10 * MIN, due: 0, tz: "" }), [W5]: ownE({ p: "Sample Tin", acct: "kim.t3@example.com", won: EDGE + 10 * MIN, due: 0, tz: "" }) };
  assert.equal(R.raffleOrderIndex(edge).get("kim.t3@example.com").length, 1, "two emails of one win across the bucket's edge");
  const second = Object.assign({}, map, { [DR]: ownE({ p: MEW, acct: "sam.t1@example.com", won: won + DAY, due: due + 2 * DAY, at: won + DAY }) });
  assert.equal(R.raffleOrderIndex(second).get("sam.t1@example.com").length, 2, "another drawing of it: its own win");
  const late = o({ mailAt: won + DAY + HOUR });
  assert.deepEqual(marks([late, again, buy], second), { [buy.id]: W1, [late.id]: DR }, "the second drawing's purchase is the first order after it");
  // A name the email cut short marks an order whose name starts with it (12 letters or more), and once another email of that win has
  // the whole name the win goes by it. No product, the seller's wins and later pages' entries mark nothing.
  assert.deepEqual(marks([o({ sentTo: "pat.t2@example.com", item: "Pok" + cp(0xe9) + "mon Trading Card Game: Delta Reign Booster Bundle" })]), { ["o" + seq]: W4 });
  const full = Object.assign({}, map, { ["a".repeat(24)]: ownE({ p: "Pokemon TCG: Delta Reign Booster Bundle", acct: "pat.t2@example.com", won: won + MIN, due, at: won + 2 * MIN }) });
  assert.deepEqual(R.raffleOrderIndex(full).get("pat.t2@example.com").map((e) => [e.keys.length, e.cut, e.n]), [[2, false, "delta reign booster bundle"]]);
  assert.deepEqual(marks([o({ sentTo: "pat.t2@example.com", item: "Delta Reign Booster Bundle Display" })], full), {}, "the whole name is known: another product");
  assert.deepEqual(marks([o({ sentTo: "max.t5@example.com", item: "Mega Evolution Elite Trainer Box" }), o({ sentTo: "lee.t4@example.com" }),
    o({ sentTo: "seller.acct@example.com", item: "Sample Box" }), o({ sentTo: "later.t9@example.com", item: "Later" })]), {});
  // A cut name that starts two products bought in its window marks neither (a set's name: "Scarlet & Violet—Prismatic…" starts
  // every product of the set; the third review), and with one product it marks the first order of it.
  const PRIS = { ["a".repeat(24)]: ownE({ p: "Pok" + cp(0xe9) + "mon TCG: Scarlet & Violet" + cp(0x2014) + "Prismatic", cut: true, acct: "pat.t2@example.com", won, due, at: won + MIN }) };
  const etb = o({ sentTo: "pat.t2@example.com", item: "Pok" + cp(0xe9) + "mon TCG: Scarlet & Violet" + cp(0x2014) + "Prismatic Evolutions Elite Trainer Box", mailAt: won + 20 * MIN });
  const bun = o({ sentTo: "pat.t2@example.com", item: "Pok" + cp(0xe9) + "mon TCG: Scarlet & Violet" + cp(0x2014) + "Prismatic Evolutions Booster Bundle", mailAt: won + 40 * MIN });
  const bun2 = o({ sentTo: "pat.t2@example.com", item: bun.item, mailAt: won + 50 * MIN });
  assert.deepEqual(marks([etb, bun], PRIS), {}, "two products: no guess");
  assert.deepEqual(marks([bun2, bun], PRIS), { [bun.id]: "a".repeat(24) }, "one product: its first order");
  // Marked as the only product then, it stays when another product of the set comes in later (the fourth review: its mark went
  // and its alert with it).
  const etbLate = o({ sentTo: "pat.t2@example.com", item: etb.item, mailAt: won + 90 * MIN });
  assert.deepEqual(marks([Object.assign({}, bun, { raffle: "a".repeat(24) }), etbLate], PRIS), {}, "the purchase keeps its mark; the later order isn't taken");
  // Two wins on one account, the one won first cut short: the one named in full picks its product first, whatever came in first (the
  // fifth review: the cut win saw the other win's purchase as a second product and marked nothing, so its own purchase went).
  const TWO = Object.assign({}, PRIS, { ["b".repeat(24)]: ownE({ p: "Pok" + cp(0xe9) + "mon TCG: Scarlet & Violet" + cp(0x2014) + "Prismatic Evolutions Elite Trainer Box", acct: "pat.t2@example.com", won: won + 5 * MIN, due: due + DAY, at: won + 6 * MIN }) });
  assert.equal(R.raffleOrderIndex(TWO).get("pat.t2@example.com").length, 2, "two drawings: their deadlines differ");
  assert.deepEqual(marks([bun, etb], TWO), { [bun.id]: "a".repeat(24), [etb.id]: "b".repeat(24) }, "both purchases in one sync");
  assert.deepEqual(marks([etb], TWO), { [etb.id]: "b".repeat(24) }, "the ETB first: the full-name win's");
  assert.deepEqual(marks([Object.assign({}, etb, { raffle: "b".repeat(24) }), bun], TWO), { [bun.id]: "a".repeat(24) }, "then the Booster Bundle: the cut win's");
  assert.deepEqual(marks([bun], TWO), { [bun.id]: "a".repeat(24) }, "the Booster Bundle first: the cut win's");
  // The window's days are Central time's, the same on a device in Los Angeles (the third review: each device's own days moved a
  // mark back and forth between two devices).
  const mid = { ["c".repeat(24)]: ownE({ p: "Sample Midnight Box", acct: "max.t5@example.com", won: Date.UTC(2026, 11, 6, 6, 30), due: Date.UTC(2026, 11, 8, 16), at: Date.UTC(2026, 11, 6, 6, 31) }) };
  const midOrders = [o({ sentTo: "max.t5@example.com", item: "Sample Midnight Box", at: "2026-12-05", createdAt: Date.UTC(2026, 11, 6, 7) }), o({ sentTo: "max.t5@example.com", item: "Sample Midnight Box", mailAt: Date.UTC(2026, 11, 6, 14) })];
  const here = JSON.stringify([R.raffleOrderIndex(mid).get("max.t5@example.com").map((e) => [e.from, e.to]), marks(midOrders, mid)]);
  const { execFileSync } = await import("node:child_process");
  const there = execFileSync(process.execPath, ["--input-type=module", "-"], { env: Object.assign({}, process.env, { TZ: "America/Los_Angeles" }), encoding: "utf8",
    input: `const R = new Function("Intl", ${JSON.stringify(HELPERS + "\n" + BLOCK + "\nreturn {raffleOrderIndex, raffleOrderMarks};")})(Intl);
      const mid = ${JSON.stringify(mid)}, os = ${JSON.stringify(midOrders)};
      process.stdout.write(JSON.stringify([R.raffleOrderIndex(mid).get("max.t5@example.com").map((e) => [e.from, e.to]), Object.fromEntries(R.raffleOrderMarks(os, mid))]));` });
  assert.equal(there, here, "Los Angeles marks what Chicago marks");
  assert.equal(JSON.parse(here)[0][0][0], "2026-12-06");
  for (const x of [null, undefined, [], "x"]) { assert.equal(R.raffleOrderIndex(x).size, 0, String(x)); assert.equal(R.raffleOrderMarks([buy], x).size, 0, String(x)); }
  assert.equal(R.raffleOrderMarks(null, map).size, 0);
  assert.deepEqual([R.raffleOrderSent({}), R.raffleOrderSent({ buyerTold: {} }), R.raffleOrderSent({ buyerTold: { placed: 1 } }), R.raffleOrderSent({ shareTold: { id: "b" } }), R.raffleOrderSent({ billTold: { placed: 1 } }),
    R.raffleOrderSent({ shareBill: { id: "b", asked: ["b"] } }), R.raffleOrderSent({ shareBill: { id: "b", asked: [] } })], [false, false, true, true, true, true, false]);
  assert.deepEqual(marks([Object.assign({}, buy, { shareBill: { id: "b1", asked: ["b1"] } }), again]), {}, "a bill Send to buyer asked for, its answer lost: sent");
});
// The text helpers the license worker has too: its own, read from license-worker/src/index.js, against the page's.
const WORKER = join(root, "license-worker", "src", "index.js");
const W_SRC = existsSync(WORKER) ? readFileSync(WORKER, "utf8") : "";
const W_HAS = /\/raffles\b/.test(W_SRC);
await test("raffleToldPassed: the results 1.9.167 kept for wins it passed on (sent, updated, already), nothing else", () => {
  assert.deepEqual(R.raffleToldPassed({ a: { r: "sent" }, b: { r: "updated" }, c: { r: "already" }, d: { r: "kept" }, e: { r: "own" }, f: { r: "unknown" }, g: "sent", h: null, i: { r: "Sent" } }), ["a", "b", "c"]);
  assert.deepEqual([R.raffleToldPassed(null), R.raffleToldPassed([]), R.raffleToldPassed("x")], [[], [], []]);
});

await test("rows: a win whose email named no product (\"A Target drawing\") has a key of its own, so the Product picker can pick it; \"\" stays All products", () => {
  const map = {
    [ID]: ownE({ p: "", acct: "sam.t1@example.com", won: NOW - 2 * HOUR }),
    [KEY2]: ownE({ p: "Alpha Bundle", acct: "pat.t2@example.com", won: NOW - 3 * HOUR }),
  };
  assert.equal(R.raffleProductKey(map[ID]), "|");
  assert.equal(R.raffleProductKey(ownE({ p: "", cut: true })), "cut||");
  assert.equal(R.raffleProductKey(map[KEY2]), "alpha bundle");
  const all = R.raffleRows(map, { now: NOW, by: "product" });
  assert.deepEqual(all.products.map((x) => [x.key, x.name, x.n]), [["|", "A Target drawing", 1], ["alpha bundle", "Alpha Bundle", 1]]);
  assert.deepEqual([all.shown, all.prodAll], [2, 2]);
  const one = R.raffleRows(map, { now: NOW, by: "product", pk: "|" });
  assert.deepEqual([one.shown, one.groups.map((g) => g.g), one.groups[0].rows.map((r) => r.k)], [1, ["|"], [ID]]);
  assert.equal(R.raffleRows(map, { now: NOW, by: "product", pk: "" }).shown, 2, "\"\" is every product");
  assert.equal(R.raffleRows(map, { now: NOW, by: "date", pk: "|" }).shown, 1, "in the date view too");
});

await test("raffleText is the license worker's, on 20,000 fuzzed strings; no invisible character sits raw in the page or the worker's raffle code", () => {
  const raffleClass = (list) => new RegExp("[" + list.map((x) => Array.isArray(x) ? "\\u{" + x[0].toString(16) + "}-\\u{" + x[1].toString(16) + "}" : "\\u{" + x.toString(16) + "}").join("") + "]", "gu");
  const INVIS = raffleClass([0xad, 0x34f, 0x61c, [0x115f, 0x1160], [0x17b4, 0x17b5], 0x180e, [0x200b, 0x200c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2060, 0x206f], 0x3164, 0xfeff, 0xffa0]);
  const SPACE = raffleClass([[0x0, 0x9], [0xb, 0xc], [0xe, 0x1f], [0x7f, 0x9f], 0xa0, 0x1680, [0x2000, 0x200a], [0x2028, 0x2029], 0x202f, 0x205f, 0x3000]);
  const raw = (src) => { const hits = []; for (const re of [INVIS, SPACE]) for (const m of src.matchAll(re)) hits.push(m[0].codePointAt(0).toString(16)); return hits; };
  assert.deepEqual(raw(HTML), [], "the page");
  // The page's own, by its words: the same classes as these.
  assert.equal(R.RAFFLE_INVIS.source, INVIS.source); assert.equal(R.RAFFLE_SPACE.source, SPACE.source);
  // Every value the classes name, idempotence, emoji kept whole.
  assert.equal(R.raffleText("Pok" + cp(0xe9) + "mon" + cp(0x200d) + cp(0x2028) + " X" + cp(0xa0) + " Y" + cp(0x34f) + cp(0x200c), 200), "Pok" + cp(0xe9) + "mon" + cp(0x200d) + " X Y");
  const emoji = cp(0x1f469, 0x200d, 0x1f4bb);
  assert.equal(R.raffleText(emoji, 200), emoji);
  assert.equal(R.raffleText("a".repeat(199) + cp(0x1f600) + "b".repeat(50), 200), "a".repeat(199) + cp(0x1f600));
  const pool = [0x20, 0x41, 0x61, 0x2e, 0x40, 0x25, 0x34, 0x30, 0xa0, 0x200b, 0x200d, 0x2028, 0x1f600, 0xe9, 0x0, 0x9, 0xa, 0xd, 0x85, 0x2066, 0xfeff, 0x3000, 0xad, 0x34f, 0x115f, 0x17b4, 0x180e, 0x3164, 0xffa0, 0x202f];
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const fuzz = [];
  for (let i = 0; i < 20000; i++) { let s = ""; const n = rnd(40); for (let j = 0; j < n; j++) s += cp(pool[rnd(pool.length)]); fuzz.push(s); }
  for (const s of fuzz) { const a = R.raffleText(s, 30); assert.equal(R.raffleText(a, 30), a, JSON.stringify(s)); }
  if (!W_HAS) { console.log("    (the license worker has no Target drawing wins yet: compared with nothing)"); return; }
  assert.deepEqual(raw(W_SRC.slice(Math.max(0, W_SRC.indexOf("Target drawing wins")))), [], "the worker's raffle code");
  const W = new Function([cutLine(W_SRC, /^const raffleClass = .*$/m), cutLine(W_SRC, /^const RAFFLE_INVIS = .*$/m), cutLine(W_SRC, /^const RAFFLE_SPACE = .*$/m),
    cutLine(W_SRC, /^const raffleText = .*$/m)].join("\n") + "\nreturn {raffleText, RAFFLE_INVIS, RAFFLE_SPACE};")();
  assert.equal(W.RAFFLE_INVIS.source, INVIS.source); assert.equal(W.RAFFLE_SPACE.source, SPACE.source);
  for (const s of fuzz) {
    assert.equal(W.raffleText(s, 200), R.raffleText(s, 200));
    assert.equal(W.raffleText(s, 7), R.raffleText(s, 7));
  }
  assert.ok(!/raffleLeaks/.test(HTML) && !/raffleLeaks/.test(W_SRC), "nothing reads a product for an account any more (it never leaves its FAFO)");
});

// The sync merge of the new settings: the page's own SYNC-CORE, as sync-merge.test.mjs runs it.
const CORE = HTML.slice(HTML.indexOf("/* SYNC-CORE-START"), HTML.indexOf("/* SYNC-CORE-END */"));
const SC = new Function(CORE + "\n" + cutLine(HTML, /^const norm = .*$/m) + "\n" + cutLine(HTML, /^function orderKey\(o\)\{.*\}$/m) + "\nreturn {syncUnits, syncHashes, syncMerge, orderKey, LOCAL_SETTINGS, SYNC_DEVICE_FIELDS};")();
const blank = () => ({ v: 1, settings: { autoLockMin: 15 }, groups: [], cardGroups: [], addresses: [], cards: [], profiles: [], logins: [], inboxes: [], checkouts: [], orders: [],
  shareOld: [], deletedOrders: {}, caps: {}, slots: [], subs: {}, lastBatch: [], pulls: [], submitTo: null, submitName: "" });
const merge = (local, remote, base, lmt, rmt, orig) => SC.syncMerge(SC.syncUnits(local), SC.syncUnits(remote), base ? SC.syncHashes(SC.syncUnits(base)) : {}, lmt, rmt, SC.orderKey, orig);
const origOf = (base, keys) => { const u = SC.syncUnits(base).map, o = {}; for (const k of keys) if (u.has(k)) o[k] = u.get(k).c; return o; };
await test("sync: two devices' new wins both stay; one tidied stays gone; a result and a new parse both survive; a later page's entries survive; stamps merge per mailbox", () => {
  assert.ok(SC.LOCAL_SETTINGS.includes("raffleView") && SC.LOCAL_SETTINGS.includes("raffleMin") && SC.SYNC_DEVICE_FIELDS.inboxes.includes("raffleOk"));
  const s = blank(); s.settings.raffleView = "product"; s.settings.raffleMin = { date: ["2026-12-07"], product: ["zeta box"] };
  s.inboxes.push({ id: "i1", email: "a@example.com", raffleOk: { at: 1, k: "x", b: "a@example.com" } });
  const keys = [...SC.syncUnits(s).map.keys()];
  assert.ok(!keys.includes("s:raffleView") && !keys.includes("s:raffleMin"), "raffleView and raffleMin stay on the device");
  assert.equal(SC.syncUnits(s).map.get("i:i1").v.raffleOk, undefined, "raffleOk stays on the device");
  // Both add a win since they agreed: both kept.
  const base = blank(); base.settings.raffleWins = { [ID]: ownE() };
  const L = clone(base), Rm = clone(base);
  L.settings.raffleWins[KEY2] = ownE({ acct: "l@example.com" });
  Rm.settings.raffleWins[KEY3] = ownE({ acct: "r@example.com" });
  let m = merge(L, Rm, base, { "s:raffleWins": 2 }, { "s:raffleWins": 1 });
  assert.deepEqual(Object.keys(m.state.settings.raffleWins).sort(), [ID, KEY2, KEY3].sort());
  // Even with no version to go by (never synced): both.
  m = merge(L, Rm, null, { "s:raffleWins": 2 }, { "s:raffleWins": 1 });
  assert.deepEqual(Object.keys(m.state.settings.raffleWins).sort(), [ID, KEY2, KEY3].sort());
  // One side tidied the first (with the version both started from) while the other added: it stays gone.
  const L2 = clone(base); delete L2.settings.raffleWins[ID]; L2.settings.raffleWins[KEY2] = ownE();
  m = merge(L2, Rm, base, { "s:raffleWins": 2 }, { "s:raffleWins": 1 }, origOf(base, ["s:raffleWins"]));
  assert.deepEqual(Object.keys(m.state.settings.raffleWins).sort(), [KEY2, KEY3].sort());
  // The seller's result on one side and a new parse on the other: different keys, both survive.
  const b3 = blank(); b3.settings.raffleWins = { [ID]: ownE() };
  const L3 = clone(b3), R3 = clone(b3);
  L3.settings.raffleTold = { [ID]: { at: NOW, r: "sent", s: "abc", pf: "Sam T3" } };
  R3.settings.raffleWins[ID] = ownE({ pv: 2, p: "Better parse" });
  m = merge(L3, R3, b3, { "s:raffleTold": 2 }, { "s:raffleWins": 3 });
  assert.deepEqual([m.state.settings.raffleTold[ID].r, m.state.settings.raffleWins[ID].p], ["sent", "Better parse"]);
  // A later page's entries come through this page's write (tidy) and the merge.
  const b4 = blank(); b4.settings.raffleWins = clone(LATER);
  const L4 = clone(b4); L4.settings.raffleWins = R.raffleTidy(L4.settings.raffleWins, NOW, []); L4.settings.raffleWins[ID] = ownE();
  const R4 = clone(b4); R4.settings.raffleWins[KEY2].extra = { deep: [3] };
  m = merge(L4, R4, b4, { "s:raffleWins": 2 }, { "s:raffleWins": 1 }, origOf(b4, ["s:raffleWins"]));
  for (const k of Object.keys(LATER)) assert.ok(m.state.settings.raffleWins[k], k);
  assert.deepEqual(m.state.settings.raffleWins[KEY2].extra, { deep: [3] });
  assert.deepEqual(m.state.settings.raffleWins[KEY3], LATER[KEY3]);
  // Stamps: two mailboxes both stay; one mailbox, the later change.
  const b5 = blank(); b5.settings.raffleChecked = { ba: 1 };
  const L5 = clone(b5), R5 = clone(b5);
  L5.settings.raffleChecked.bb = 5; R5.settings.raffleChecked.bc = 6;
  m = merge(L5, R5, b5, { "s:raffleChecked": 2 }, { "s:raffleChecked": 1 });
  assert.deepEqual(m.state.settings.raffleChecked, { ba: 1, bb: 5, bc: 6 });
  const L6 = clone(b5), R6 = clone(b5);
  L6.settings.raffleChecked.ba = 50; R6.settings.raffleChecked.ba = 60;
  assert.equal(merge(L6, R6, b5, { "s:raffleChecked": 9 }, { "s:raffleChecked": 3 }).state.settings.raffleChecked.ba, 50);
  assert.equal(merge(L6, R6, b5, { "s:raffleChecked": 3 }, { "s:raffleChecked": 9 }).state.settings.raffleChecked.ba, 60);
  if (HTML.includes("function raffleSkuFor(")) {
    // The SKUs typed (raffleSkus, 1.9.168): two devices' SKUs for two products both stay, with or without a version to go by; one
    // product's, the later change; one taken off ("") stays off against the other's older one.
    const b7 = blank(); b7.settings.raffleSkus = { "zeta box": { sku: "1010892074", at: 1 } };
    const L7 = clone(b7), R7 = clone(b7);
    L7.settings.raffleSkus["alpha bundle"] = { sku: "88897899", at: 5 }; R7.settings.raffleSkus["gamma tin"] = { sku: "94300069", at: 6 };
    assert.deepEqual(Object.keys(merge(L7, R7, b7, { "s:raffleSkus": 2 }, { "s:raffleSkus": 1 }, origOf(b7, ["s:raffleSkus"])).state.settings.raffleSkus).sort(), ["alpha bundle", "gamma tin", "zeta box"], "with the version both started from");
    assert.deepEqual(Object.keys(merge(L7, R7, null, { "s:raffleSkus": 2 }, { "s:raffleSkus": 1 }).state.settings.raffleSkus).sort(), ["alpha bundle", "gamma tin", "zeta box"], "with none to go by");
    const L8 = clone(b7), R8 = clone(b7);
    L8.settings.raffleSkus["zeta box"] = { sku: "", at: 9 }; R8.settings.raffleSkus["zeta box"] = { sku: "1010892075", at: 4 };
    assert.deepEqual(merge(L8, R8, b7, { "s:raffleSkus": 9 }, { "s:raffleSkus": 4 }).state.settings.raffleSkus["zeta box"], { sku: "", at: 9 });
    assert.ok(!SC.LOCAL_SETTINGS.includes("raffleSkus"), "synced");
  }
});

await test("Clean emails never offers a win: kept by its subject in the Inbox and in Spam (Clear all of Spam)", () => {
  const C = new Function([cutLine(HTML, /^const CLEAN_PROTECT = .*$/m), cutLine(HTML, /^const SPAM_KEEP = .*$/m), cutLine(HTML, /^const CLEAN_SALE = .*$/m), cutLine(HTML, /^const CLEAN_WEAK = .*$/m),
    cutLine(HTML, /^const CLEAN_ORDERISH = .*$/m), cutLine(HTML, /^const cleanGuarded = .*$/m)].join("\n") + "\nreturn {CLEAN_PROTECT, SPAM_KEEP, cleanGuarded};")();
  for (const s of ["You were selected in the drawing!", "Congrats! You've been selected in today" + cp(0x2019) + "s drawing", "You were selected in todays drawing"]) {
    assert.ok(C.cleanGuarded(s, C.CLEAN_PROTECT), s);
    assert.ok(C.cleanGuarded(s, C.SPAM_KEEP), s);
  }
  assert.ok(!C.CLEAN_PROTECT.test("You're in the drawing") && !C.SPAM_KEEP.test("Shop the drawing sale"), "entries and sales aren't kept by it");
});

// ======================== 2. Chromium, the web version ========================
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "the page ends as the tests expect");
const EXPOSE = "\nwindow.__t = {get S(){ return S; }, get UI(){ return UI; }, get RAFFLE(){ return RAFFLE; }, get RAFFLE_HOOK(){ return RAFFLE_HOOK; }, get RAFFLE_AT(){ return RAFFLE_AT; }, get SYNC(){ return SYNC; }, get DESK(){ return DESK; }, get RAFFLE_CHECKING(){ return RAFFLE_CHECKING; },"
  + " get OALERT(){ return OALERT; }, get KEY(){ return KEY; }, get VAULT(){ return VAULT; }, get MODE(){ return MODE; }, set MODE(v){ MODE = v; }, RAFFLE_RULES, RAFFLE_PV, RAFFLE_RULES_KEY, CAN_RAFFLE,"
  + " persist, render, renderMain, renderLock, lock, keepTypedLic, refreshPremium, isPremiumOwner, syncUnits, syncPayloadState, syncSeal, syncRun, raffleTick, raffleDropSeller,"
  + " raffleHookReport, loadRaffleHook, raffleCheckAll, raffleRows, syncOneInbox, stamp: (e) => \"b\" + syncHash(cleanBoxKey(e)),"
  + " get INTEREST(){ return INTEREST; }, planOrderImport, raffleCaughtUp, interestItems, refreshInterests, raffleMarkOrders, reportOrderAlerts, openSendToBuyer, syncMerge, raffleHeld, reportSharedOrders, renderSide, parseOrderEmail, shareAddrKey, cleanBoxKey,"
  + " quiet(){ clearInterval(RAFFLE.tick); for (const k of Object.keys(RAFFLE.timers)) clearTimeout(RAFFLE.timers[k].id); RAFFLE.timers = {}; }};";
const pageOf = (html) => html.replace(END, EXPOSE + END);
const PAGE = pageOf(HTML);

// ---- The pretend license worker, and its copy of a synced vault ----
const LIC = "PVLT-TEST-TEST-TEST-TEST";
const W = { premium: { premium: false, owner: false }, raffles: [], rafflesStatus: 200, rafflesWait: 0, gets: [], hook: { set: false }, hookWait: 0, hookGets: 0, puts: [], putAnswer: null, actHold: null,
  tests: [], testAnswer: null, mine: [], mineAnswer: null, posts: [], postAnswer: null, postStatus: 200, accounts: [], accountsGets: 0, senderGets: 0,
  alertPosts: [], alertHold: null, shares: [], interests: [], interestGets: 0, vault: { rev: 1, created: 777, record: null, wait: 0, gets: [], puts: 0 } };
// The buyers Send to buyer offers (1.9.168's tests send drawing purchases' neighbours to one).
const BUYER = { id: "b1c2d3e4f5a60718", user: "sam.buyer", name: "Sam Buyer", last4: "7Q2X" };
const CORS = { "access-control-allow-origin": "*" };
const json = async (route, status, body) => { try { await route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) }); } catch (e) {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mask = (u) => u.replace(/[^/]+$/, (t) => cp(0x2022).repeat(8) + t.slice(-4));
async function worker(route, req, u) {
  const m = req.method(), p = u.pathname, auth = req.headers().authorization || "";
  if (m === "OPTIONS") return route.fulfill({ status: 204, headers: Object.assign({ "access-control-allow-methods": "GET, POST, PUT, OPTIONS", "access-control-allow-headers": "authorization, content-type, x-vault-auth, x-vault-salt, x-vault-iter, x-vault-new-auth" }, CORS) });
  if (p === "/discord/ready") return json(route, 200, { ready: true });
  if (auth !== "Bearer " + LIC) return json(route, 401, { error: "license not recognized" });
  const body = () => { try { return JSON.parse(req.postData() || "null"); } catch (e) { return null; } };
  if (p === "/premium") return json(route, 200, W.premium);
  if (p === "/raffles" && m === "GET") {
    const since = u.searchParams.get("since"); W.gets.push(since);
    if (W.rafflesWait) await sleep(W.rafflesWait);
    if (W.rafflesStatus !== 200) return json(route, W.rafflesStatus, { error: W.rafflesStatus === 500 ? "server error" : "no" });
    return json(route, 200, { wins: W.raffles.filter((r) => r.createdAt > +since).slice(0, 200), now: Date.now() });
  }
  if (p === "/raffles" && m === "POST") { const b = body(); W.posts.push(b); if (W.postStatus !== 200) return json(route, W.postStatus, { error: W.postStatus === 500 ? "server error" : "not allowed" }); return json(route, 200, W.postAnswer ? W.postAnswer(b) : { ok: true, res: b.wins.map(() => "sent"), to: b.wins.map(() => ({ id: "b1c2d3e4f5a60718", profile: "Sam T3" })) }); }
  if (p === "/raffles/webhook" && m === "GET") { W.hookGets++; if (W.hookWait) await sleep(W.hookWait); return json(route, 200, W.hook); }
  if (p === "/raffles/webhook" && m === "PUT") {
    const b = body(); W.puts.push(b);
    if (W.actHold) await W.actHold;   // held until the test opens it, to see the page while it waits
    if (W.putAnswer) { const [s, d] = W.putAnswer(b); if (s === 200) W.hook = Object.assign({ posted: 0, lastError: null }, d); return json(route, s, d); }
    if (!b.url) { W.hook = { set: false }; return json(route, 200, { set: false }); }
    W.hook = { set: true, setAt: Date.now(), lastOk: Date.now(), lastError: null, posted: 0, masked: mask(b.url) };
    return json(route, 200, { set: true, masked: mask(b.url) });
  }
  if (p === "/raffles/webhook/test") { const b = body(); W.tests.push(b); if (W.actHold) await W.actHold; const [s, d] = W.testAnswer ? W.testAnswer(b) : [200, { ok: true }]; return json(route, s, d); }
  if (p === "/raffles/mine") {
    const b = body(); W.mine.push(b);
    const ws = Array.isArray(b.wins) ? b.wins : [], ps = Array.isArray(b.passed) ? b.passed : [];
    if (W.mineAnswer) return json(route, 200, W.mineAnswer(b));
    if (!W.hook.set) return json(route, 200, { ok: true, off: true, res: ws.map(() => "off"), passedRes: ps.map(() => "off") });
    return json(route, 200, { ok: true, posted: ws.length + ps.length, already: 0, closed: 0, failed: 0, res: ws.map(() => "posted"), passedRes: ps.map(() => "posted") });
  }
  if (p === "/alerts/accounts") { W.accountsGets++; return json(route, 200, { accounts: W.accounts }); }
  if (p === "/alerts/sender") { W.senderGets++; return json(route, 200, { status: "allowed" }); }
  if (p === "/alerts" && m === "POST") { const b = body(); W.alertPosts.push(b); if (W.alertHold) await W.alertHold; return json(route, 200, { ok: true }); }
  if (p === "/alerts") return json(route, 200, { alerts: [], now: Date.now() });
  if (p === "/alerts/buyers") return json(route, 200, { buyers: [BUYER] });
  if (p === "/alerts/share" && m === "POST") { const b = body(); W.shares.push(b); return json(route, 200, { ok: true, sent: b.events.length, res: b.events.map(() => "sent"), bill: b.events.map((e) => (e.bill === true ? "added" : null)) }); }
  if (p === "/alerts/forward/claim") return json(route, 200, { claim: "", claimed: [], done: [], busy: [] });
  if (p === "/interests" && m === "GET") { W.interestGets++; return json(route, 200, { rev: 1, owner: false, items: W.interests, sent: null }); }
  if (p === "/billing") return json(route, 200, { on: false });
  if (p === "/vault" && m === "GET") {
    const have = +u.searchParams.get("have"), V = W.vault; V.gets.push({ have, at: Date.now() });
    if (V.wait) await Promise.race([new Promise((r) => setTimeout(r, V.wait).unref()), new Promise((r) => { (V.waiters = V.waiters || []).push(r); V.release = () => { const l = V.waiters; V.waiters = []; l.forEach((f) => f()); }; })]);
    V.gets[V.gets.length - 1].done = Date.now();
    return json(route, 200, V.record && V.rev > have ? { rev: V.rev, created: V.created, same: false, record: V.record, device: "Laptop", updatedAt: Date.now() } : { rev: V.rev, created: V.created, same: true });
  }
  if (p === "/vault" && m === "PUT") { const V = W.vault; V.record = body(); V.rev++; V.puts++; return json(route, 200, { rev: V.rev, created: V.created }); }
  return json(route, 404, {});
}

const browser = await chromium.launch();
const errors = [], SERVE = { page: null };
async function context(o = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "America/Chicago" }, o.ctx || {}));
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://app.fafoaco.com" });
  await ctx.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: SERVE.page || o.page || PAGE }) : route.fulfill({ status: 404, body: "" });
    if (u.origin === "https://license.fafoaco.com" || u.origin === "https://orbit-license.orbit-app.workers.dev") return worker(route, req, u);
    return route.fulfill({ status: 404, body: "" });
  });
  // The setup guide doesn't ask here (walkthrough.test.mjs tests it). Every toast and notification is recorded.
  await ctx.addInitScript(() => {
    try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {}
    window.__toasts = []; window.__errToasts = []; window.__notes = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains("toast")) { const t = n.textContent.replace(/\s+/g, " ").trim(); window.__toasts.push(t); if (n.classList.contains("err")) window.__errToasts.push(t); } })
      .observe(document, { childList: true, subtree: true });
    class N { constructor(title, o) { this.title = title; window.__notes.push({ title, body: o && o.body, tag: o && o.tag }); window.__lastNote = this; } close() {} static requestPermission() { return Promise.resolve("granted"); } }
    N.permission = "granted";
    window.Notification = N;
  });
  if (o.init) await ctx.addInitScript(o.init, o.arg);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  return { ctx, page };
}
let page;
const ev = (fn, arg) => page.evaluate(fn, arg);
const until = async (cond, what, ms = 10000) => { for (const t0 = Date.now(); !(await cond());) { if (Date.now() - t0 > ms) throw new Error("waited too long for " + what); await sleep(25); } };
const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());
const texts = (sel) => page.$$eval(sel, (l) => l.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
const toasts = () => ev(() => window.__toasts.slice());
const notes = () => ev(() => window.__notes.slice());
const wins = () => ev(() => JSON.parse(JSON.stringify(window.__t.S.settings.raffleWins || {})));
const view = async () => { await ev(() => { const T = window.__t; T.UI.view = "raffle"; T.UI.q = ""; document.querySelector("#q").value = ""; T.render(); }); await page.waitForSelector("#main .view-title"); };
const settingsOf = (k) => ev((k) => { const v = window.__t.S.settings[k]; return v === undefined ? null : JSON.parse(JSON.stringify(v)); }, k);
const kpis = () => page.$$eval("#main .rf-kpis .p-kpi", (l) => l.map((e) => [e.firstChild.textContent.trim(), e.querySelector("strong").textContent, e.classList.contains("rf-kpi-open")]));
// A row's or header's title without the SKU beside it (1.9.168; skus() reads those).
const rows = () => page.$$eval("#main .rf-list > *", (els) => { const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(""); return els.map((e) => e.classList.contains("rf-head")
  ? { head: own(e.querySelector(".rf-head-t")), sub: e.querySelector(".rf-head-s").textContent, h2: e.querySelector(".rf-head-t").tagName }
  : { k: e.dataset.rf, title: own(e.querySelector(".rf-title")), sub: e.querySelector(".rf-sub").textContent.replace(/\s+/g, " ").trim(), told: (e.querySelector(".rf-told") || {}).textContent || "",
      pill: e.querySelector("[data-rf-due]").textContent, cls: e.querySelector("[data-rf-due]").className, due: e.querySelector(".rf-due").textContent,
      copy: (e.querySelector('[data-act="raffle-copy"]') || { getAttribute: () => null }).getAttribute("aria-label"), tip: e.querySelector(".rf-sub").getAttribute("title") || "" }); });
// Each SKU shown (1.9.168): [the row's win or the header's product, its SKU or "Add SKU", and Change for one typed by hand].
const skus = () => page.$$eval("#main .rf-list > *", (els) => els.filter((e) => e.querySelector(".rf-sku, .rf-addsku")).map((e) => { const c = e.querySelector(".rf-sku"), ch = e.querySelector(".rf-sku-edit");
  return [e.classList.contains("rf-head") ? e.dataset.id : e.dataset.rf, c ? c.textContent.trim() : "Add SKU", ch ? ch.getAttribute("aria-label") : ""]; }));
// Where the keyboard's focus is: a control's data-act and data-id, else "#" and the element's id; null on the page itself.
const focused = () => ev(() => { const a = document.activeElement; return !a || a === document.body ? null : a.dataset && a.dataset.act ? [a.dataset.act, a.dataset.id || ""] : ["#" + (a.id || a.tagName.toLowerCase()), ""]; });
const NOWW = Date.UTC(2026, 11, 7, 11, 0);   // Mon, Dec 7, 2026, 5 AM CT, the clock of the Chromium parts
const PW = "sample-pass-167";
const unlockNew = async () => {
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  // Its first focus lands on Master password a moment later: typing before it can lose what was typed.
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"], #mnav [data-id="orders"]', { state: "attached", timeout: 30000 });
  await ev(() => { window.__t.quiet(); window.__t.S.settings.autoLockMin = 0; window.__t.persist(); });
};
const relock = async () => {
  await ev(() => window.__t.lock());
  await page.waitForSelector("#pw1");
  await page.fill("#pw1", PW);
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  await ev(() => window.__t.quiet());
};
// Seeded wins, as desktops write them, and the seller's as a buyer's FAFO kept them until 1.9.168 (K.B, K.D: sample accounts; product
// names as Target's emails have them).
const T0 = (d, h, mi = 0) => Date.UTC(2026, 11, d, h + 6, mi);   // a December day's hour in Chicago (CST), as ms
const TN = (d, h, mi = 0) => Date.UTC(2026, 10, d, h + 6, mi);   // the same in November
const K = { A: "aaaa0000000000000000000a", F: "aaaa0000000000000000000f", C: "aaaa0000000000000000000c", E: "aaaa0000000000000000000e", A2: "aaaa00000000000000000a02", B: "s5b5b5b5b5b5b5b5b5b5b", D: "s5d5d5d5d5d5d5d5d5d5d",
  X: "aaaa00000000000000000ee1" };
// A win past its deadline (1.9.168 deletes it from the list: "Delete Raffles when it expires").
const XWIN = () => ({ [K.X]: { v: 1, src: "own", p: "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Old Collection", due: TN(22, 10), tz: "CT", won: TN(21, 10), acct: "kim.sample.x@example.com", af: "to", ibx: "kim.inbox@example.com", pv: 1, at: TN(21, 10, 1) } });
const SEED = () => ({
  [K.A]: { v: 1, src: "own", p: "Pok" + cp(0xe9) + "mon Trading Card Game: Mega Evolution Elite Trainer Box", due: T0(7, 10), tz: "CT", won: T0(6, 10, 2), acct: "sam.sample.t1@example.com", af: "to", ibx: "sample.inbox@example.com", pv: 1, at: T0(6, 10, 3) },
  [K.A2]: { v: 1, src: "own", p: "Pokemon TCG: Mega Evolution Elite Trainer Box", due: T0(7, 10), tz: "CT", won: T0(6, 10, 4), acct: "sam.sample.t1@example.com", af: "to", ibx: "sample.inbox@example.com", pv: 1, at: T0(6, 11) },
  [K.B]: { v: 1, src: "seller", p: "Pok" + cp(0xe9) + "mon TCG: Mega Evolution Elite Trainer Box", due: T0(7, 10), tz: "CT", won: T0(6, 9), at: T0(6, 9, 5), pf: "Sam T3", acct: "hidden.acct@example.com" },
  [K.F]: { v: 1, src: "own", p: "Sample Tin", due: 0, tz: "", won: T0(6, 8), acct: "pat.sample@example.com", af: "guess", ibx: "pat.sample@example.com", fold: "trash", pv: 1, at: T0(6, 8, 1) },
  [K.C]: { v: 1, src: "own", p: "Pok" + cp(0xe9) + "mon Trading Card Game: 30th Celebration Ultra-Premium Collection- Night", due: T0(8, 10), tz: "CT", won: T0(5, 10), acct: "alex.example.a@example.com", af: "to", ibx: "alex.inbox@example.com", pv: 1, at: T0(5, 10, 1) },
  [K.D]: { v: 1, src: "seller", p: "30th Celebration Ultra-Premium Collection: Night", due: T0(8, 10), tz: "CT", won: T0(5, 9), at: T0(5, 9, 1) },
  [K.E]: { v: 1, src: "own", p: "Delta Reign Booster Bundle", due: T0(8, 10), tz: "CT", won: T0(5, 11), acct: "casey.sample.d@example.com", af: "to", ibx: "alex.inbox@example.com", fold: "spam", unv: 1, pv: 1, at: T0(5, 11, 1) },
  "aaaa0000000000000000000b": { v: 2, src: "own", p: "A later page's", won: T0(6, 7), extra: 1 },
});
const seed = (map, told) => ev(({ map, told }) => { const S = window.__t.S; S.settings.raffleWins = map; if (told) S.settings.raffleTold = told; else delete S.settings.raffleTold; window.__t.persist(); window.__t.render(); }, { map, told });

try {
  ({ page } = await context());
  await page.clock.setFixedTime(NOWW);   // before it loads: a clock that jumps later trips its idle lock
  await unlockNew();

  await test("web: the tab is right before Settings (Raffle on a phone), not while filling in a code", async () => {
    const side = await page.$$eval("#side [data-act=view]", (l) => l.map((b) => b.dataset.id));
    assert.equal(side[side.indexOf("settings-view") - 1], "raffle", side.join(","));
    assert.equal(await text('#side [data-id="raffle"] span'), "Target Raffle");
    await page.setViewportSize({ width: 375, height: 740 });
    const tabs = await page.$$eval("#mnav [data-act=view]", (l) => l.map((b) => b.dataset.id));
    assert.equal(tabs[tabs.indexOf("settings-view") - 1], "raffle", tabs.join(","));
    assert.equal(await text('#mnav [data-id="raffle"]'), "Raffle");
    await page.setViewportSize({ width: 1280, height: 900 });
    await ev(() => { const T = window.__t; T.UI.view = "raffle"; T.MODE = "submit"; T.render(); });
    assert.equal(await page.$('#side [data-id="raffle"]'), null);
    assert.equal(await page.$('#mnav [data-id="raffle"]'), null);
    assert.equal(await ev(() => window.__t.UI.view), "orders", "a view on it goes to the Dashboard");
    await ev(() => { window.__t.MODE = "vault"; window.__t.render(); });
    assert.ok(await page.$('#side [data-id="raffle"]'));
  });

  await test("web: no wins yet, and the sub line's three forms (a desktop's stamp, only a desktop before 16, none)", async () => {
    await page.click('#side [data-id="raffle"]');
    await page.waitForSelector("#main .empty");
    assert.equal(await text("#main .view-title"), "Target Raffle");
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won · your desktop app checks them");
    assert.equal(await page.$('#main [data-act="raffle-check"]'), null, "no Check inboxes on the web");
    assert.equal(await text("#main .empty h2"), "No drawing wins yet");
    assert.equal(await text("#main .empty p"), "Your desktop app checks your inboxes when it syncs your email; the wins it finds show here once this browser syncs.");
    assert.equal(await text("#main .rf-note"), "Turn on sync (Settings, then Web version & sync) to see your desktop app's wins here.");
    assert.equal(await page.$eval("#q", (e) => e.placeholder), "Search wins");
    await ev((t) => { window.__t.S.settings.raffleChecked = { old: t - 3600e3 }; window.__t.render(); }, NOWW);
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won · your desktop app needs the newest FAFO download");
    await ev((t) => { const T = window.__t; T.S.settings.raffleChecked = { old: t - 3600e3, [T.stamp("sam@example.com")]: t - 4 * 60000 }; T.render(); }, NOWW);
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won · your desktop app checked them 4 min ago");
    assert.ok(await page.$("#main .view-sub [data-rf-ago]"));
    await ev(() => { delete window.__t.S.settings.raffleChecked; window.__t.persist(); });
  });

  await test("web: seeded wins: the counts, by date, each row's words and pill, one row per win; the seller's wins a buyer's FAFO had never show", async () => {
    await seed(SEED());
    await view();
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won · your desktop app checks them");
    assert.equal(await page.$('#main [data-act="raffle-check"]'), null);
    assert.equal(await text("#main .rf-note"), "FAFO's desktop app looks in each inbox you've set up for Target's " + cp(0x201c) + "You were selected in the drawing!" + cp(0x201d)
      + " email every time it syncs your email, and the wins it finds show here once this browser syncs. Turn on sync (Settings, then Web version & sync) to see your desktop app's wins here. A win leaves this list once its deadline passes.");
    assert.deepEqual(await kpis(), [["Wins", "4", false], ["Products", "4", false]], "no Open now: every win listed is open (1.9.168)");
    assert.deepEqual(await page.$$eval('#main [data-act="raffle-view"]', (l) => l.map((b) => [b.dataset.id, b.textContent, b.getAttribute("aria-pressed")])), [["date", "By date", "true"], ["product", "By product", "false"]]);
    assert.equal(await page.$eval("#main .rf-bar .seg", (e) => e.getAttribute("aria-label")), "Show");
    assert.deepEqual(await rows(), [
      { head: "Sun, Dec 6", sub: "2 wins · 2 products", h2: "H2" },
      { k: K.A, title: "Mega Evolution Elite Trainer Box", sub: "Won by sam.sample.t1@example.com · in sample.inbox@example.com", told: "", pill: "Open · 5 h left", cls: "ppill ppill-warn", due: "Buy by Mon, Dec 7, 10 AM CT", copy: "Copy sam.sample.t1@example.com", tip: "" },
      { k: K.F, title: "Sample Tin", sub: "Won by pat.sample@example.com · found in Trash", told: "", pill: "Deadline not found", cls: "ppill", due: "No deadline found in the email · listed until Tue, Dec 8, 8 AM", copy: "Copy pat.sample@example.com", tip: "" },
      { head: "Sat, Dec 5", sub: "2 wins · 2 products", h2: "H2" },
      { k: K.C, title: "30th Celebration Ultra-Premium Collection: Night", sub: "Won by alex.example.a@example.com · in alex.inbox@example.com", told: "", pill: "Open · 29 h left", cls: "ppill ppill-ok", due: "Buy by Tue, Dec 8, 10 AM CT", copy: "Copy alex.example.a@example.com", tip: "" },
      { k: K.E, title: "Delta Reign Booster Bundle", sub: "Won by casey.sample.d@example.com · in alex.inbox@example.com · found in Spam (your mail provider didn't confirm it's from Target)", told: "", pill: "Open · 29 h left", cls: "ppill ppill-ok", due: "Buy by Tue, Dec 8, 10 AM CT", copy: "Copy casey.sample.d@example.com", tip: "" },
    ]);
    // The seller's (K.B, K.D): nowhere on the page or in the sidebar's count, though still in the vault (nothing has run to delete them).
    assert.doesNotMatch(await page.$eval("#main", (e) => e.innerHTML), /hidden\.acct|Sam T3|seller gave you|s5b5b|s5d5d/);
    const w = await wins();
    assert.ok(w[K.B] && w[K.D]);
    assert.equal(await page.$eval('#side [data-id="raffle"] .n', (e) => e.textContent), "4 open wins: 4");
    assert.equal(await page.$eval('#side [data-id="raffle"] .nav-light', (e) => e.getAttribute("title")), "4 open wins");
    assert.ok(await page.$('#side [data-id="raffle"] .lt.lt-warn'));
  });

  await test("web: by product, the search (an account finds a win, never the seller's), and Copy email", async () => {
    await page.click('#main [data-act="raffle-view"][data-id="product"]');
    await page.waitForFunction(() => document.querySelector('#main [data-act="raffle-view"][data-id="product"]').getAttribute("aria-pressed") === "true");
    assert.deepEqual((await rows()).map((r) => r.head ? `# ${r.head} (${r.sub})` : `${r.k} ${r.title}`), [
      "# Mega Evolution Elite Trainer Box (1 win)", `${K.A} Sun, Dec 6`,
      "# Sample Tin (1 win)", `${K.F} Sun, Dec 6`,
      "# Delta Reign Booster Bundle (1 win)", `${K.E} Sat, Dec 5`,
      "# 30th Celebration Ultra-Premium Collection: Night (1 win)", `${K.C} Sat, Dec 5`]);
    const q = async (s) => { await page.fill("#q", s); await page.waitForFunction((s) => window.__t.UI.q === s, s); return (await rows()).filter((r) => r.k).map((r) => r.k); };
    assert.deepEqual(await q("alex.example"), [K.C]);
    assert.deepEqual(await q("ALEX.INBOX"), [K.E, K.C]);
    assert.deepEqual(await q("hidden.acct"), []);
    assert.deepEqual(await q("sam t3"), [], "a seller's win's profile finds nothing");
    assert.deepEqual(await q("pokemon night"), [K.C]);
    assert.deepEqual(await kpis(), [["Wins", "1", false], ["Products", "1", false]]);
    await q("nothing like this");
    assert.equal(await text("#main .item-sub"), 'No wins match "nothing like this". Clear');
    await page.click('#main [data-act="clear-q"]');
    await page.waitForFunction(() => window.__t.UI.q === "");
    const t0 = (await toasts()).length;
    await page.click(`#main [data-rf="${K.A}"] [data-act="raffle-copy"]`);
    await until(async () => (await toasts()).length > t0, "the toast");
    assert.equal((await toasts()).slice(t0)[0], "Copied sam.sample.t1@example.com");
    assert.equal(await ev(() => navigator.clipboard.readText()), "sam.sample.t1@example.com");
  });

  await test("web: the seller's wins a buyer's FAFO had (1.9.167) are deleted, with their results, and nothing else: a later page's entry stays", async () => {
    await seed(SEED(), { [K.B]: { at: NOWW, r: "x" }, [K.A]: { at: NOWW, r: "sent", s: "abc", pf: "Sam T3" } });
    const before = await wins(), n0 = (await notes()).length, t0 = (await toasts()).length;
    assert.ok(before[K.B] && before[K.D]);
    await ev(() => window.__t.raffleDropSeller());   // sync off: nothing to wait for
    await until(async () => !(await wins())[K.B], "deleted");
    const after = await wins(), expect = Object.assign({}, before);
    delete expect[K.B]; delete expect[K.D];
    assert.deepEqual(after, expect, "the own wins and a later page's entry as they were");
    // A result goes with its win; an own win's that said it was passed on is kept as "kept" (its time and sig, not the profile).
    assert.deepEqual(await settingsOf("raffleTold"), { [K.A]: { at: NOWW, r: "kept", s: "abc" } }, "a result goes with its win");
    assert.ok(await page.$(`#main [data-rf="${K.A}"]`), "the view drawn again");
    await sleep(200);
    assert.deepEqual([(await notes()).length, (await toasts()).length], [n0, t0], "no notice");
    // Nothing left to delete: no write.
    const was = await ev(() => window.__t.S.settings.raffleWins);
    await ev(() => window.__t.raffleDropSeller());
    assert.ok(await ev((was) => JSON.stringify(window.__t.S.settings.raffleWins) === JSON.stringify(was), was));
  });

  await test("web: the owner's results from 1.9.167 for the wins it passed on become kept (time and sig kept, the buyer's profile gone), once; the others stay", async () => {
    const told = { [K.A]: { at: NOWW - DAY, r: "sent", s: "sig-a", pf: "Sam T3" }, [K.A2]: { at: NOWW - DAY, r: "already", s: "sig-a2", pf: "Sam T3" },
      [K.F]: { at: NOWW - DAY, r: "own", s: "sig-f" }, [K.C]: { at: NOWW - DAY, r: "updated", pf: "Pat T1" }, [K.E]: { at: NOWW - DAY, r: "unknown", s: "sig-e" } };
    await seed(SEED(), told);
    await ev(() => window.__t.raffleDropSeller());
    await until(async () => (await settingsOf("raffleTold"))[K.A].r === "kept", "rewritten");
    assert.deepEqual(await settingsOf("raffleTold"), { [K.A]: { at: NOWW - DAY, r: "kept", s: "sig-a" }, [K.A2]: { at: NOWW - DAY, r: "kept", s: "sig-a2" },
      [K.F]: told[K.F], [K.C]: { at: NOWW - DAY, r: "kept" }, [K.E]: told[K.E] });
    assert.equal(await ev(() => { const T = window.__t, before = T.S.settings.raffleTold; T.raffleDropSeller(); T.raffleTick(); return T.S.settings.raffleTold === before; }), true, "nothing more to do");
    await seed(SEED());
  });

  await test("web: Show is this device's own (kept across a lock, never in what sync sends)", async () => {
    assert.equal(await ev(() => window.__t.S.settings.raffleView), "product");
    assert.equal(await ev(() => [...window.__t.syncUnits(window.__t.S).map.keys()].includes("s:raffleView")), false);
    assert.equal(await ev(() => "raffleView" in window.__t.syncPayloadState(window.__t.S).settings), false);
    await relock();
    await view();
    assert.equal(await page.$eval('#main [data-act="raffle-view"][data-id="product"]', (b) => b.getAttribute("aria-pressed")), "true");
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
  });

  await test("web: as the clock passes a deadline: the pill in place, then the win leaves the list, the counts, the pickers and the sidebar (1.9.168)", async () => {
    // The tick alone: not the webhook's 10-minute refresh it starts once the clock has moved on that far, whose answer draws the
    // tab again too.
    const tickOnly = () => ev(() => { window.__t.RAFFLE.tenAt = Date.now(); window.__t.raffleTick(); });
    // Not the timers unlocking set (the webhook's state 20 and 30 seconds on, which draws the tab again), the seller's win the seed
    // has deleted first (the tick would, drawing the tab again), and once the view holds still.
    await ev(() => { window.__t.quiet(); window.__t.raffleDropSeller(); });
    for (let i = 0; ; i++) {
      await ev(() => { document.querySelector("#main .rf-list").dataset.mark = "1"; });
      await sleep(400);
      if (await ev(() => { const l = document.querySelector("#main .rf-list"); return !!l && l.dataset.mark === "1"; })) break;
      if (i > 20) throw new Error("the view never held still");
    }
    await page.clock.setFixedTime(NOWW + 60 * MIN);
    await tickOnly();
    assert.equal(await page.$eval(`#main [data-rf="${K.A}"] [data-rf-due]`, (e) => e.textContent), "Open · 4 h left");
    assert.equal(await ev(() => document.querySelector("#main .rf-list").dataset.mark), "1", "in place: nothing drawn again");
    await page.clock.setFixedTime(NOWW + 6 * HOUR);
    await tickOnly();
    assert.deepEqual((await rows()).map((r) => r.k || r.head), ["Sun, Dec 6", K.F, "Sat, Dec 5", K.C, K.E], "its deadline passed: gone from the list");
    assert.deepEqual(await kpis(), [["Wins", "3", false], ["Products", "3", false]]);
    assert.deepEqual(await page.$$eval("#rf-day option, #rf-prod option", (l) => l.map((o) => o.textContent)), ["All dates (3)", "Sun, Dec 6 (1)", "Sat, Dec 5 (2)",
      "All products (3)", "30th Celebration Ultra-Premium Collection: Night (1)", "Delta Reign Booster Bundle (1)", "Sample Tin (1)"]);
    assert.equal(await page.$eval('#side [data-id="raffle"] .n', (e) => e.textContent), "3 open wins: 3");
    assert.ok((await wins())[K.A], "still kept, unseen, so a check doesn't add it again");
    await page.clock.setFixedTime(NOWW + 30 * HOUR);
    await tickOnly();
    assert.equal(await text("#main .empty h2"), "No wins to buy right now");
    assert.equal(await text("#main .empty p"), "A win leaves this list once its deadline passes. Your desktop app checks your inboxes when it syncs your email.");
    assert.equal(await page.$("#main .rf-kpis"), null);
    assert.equal(await page.$('#side [data-id="raffle"] .nav-light'), null);
    assert.equal(await page.$eval('#side [data-id="raffle"]', (e) => (e.querySelector(".n") || { textContent: "" }).textContent.trim()), "");
    await page.clock.setFixedTime(NOWW);
    await tickOnly();
    assert.ok(await page.$(`#main [data-rf="${K.A}"]`), "back with the clock");
  });

  await test("web: a win past its deadline is on no list, count, picker, search or Product section, in either view (1.9.168)", async () => {
    await seed(Object.assign(SEED(), XWIN()));
    await view();
    for (const by of ["date", "product"]) {
      await page.click(`#main [data-act="raffle-view"][data-id="${by}"]`);
      await page.waitForFunction((by) => window.__t.S.settings.raffleView === by, by);
      assert.ok(!(await rows()).some((r) => r.k === K.X || r.head === "Sample Old Collection" || r.head === "Sat, Nov 21"), by);
      assert.deepEqual(await kpis(), [["Wins", "4", false], ["Products", "4", false]], by);
      assert.doesNotMatch((await page.$$eval("#rf-day option, #rf-prod option", (l) => l.map((o) => o.textContent))).join("|"), /Nov 21|Old Collection/, by);
    }
    await page.fill("#q", "kim.sample");
    await page.waitForFunction(() => window.__t.UI.q === "kim.sample");
    assert.equal(await text("#main .item-sub"), 'No wins match "kim.sample". Clear');
    await page.click('#main [data-act="clear-q"]');
    await page.waitForFunction(() => window.__t.UI.q === "");
    assert.equal(await page.$eval('#side [data-id="raffle"] .n', (e) => e.textContent), "4 open wins: 4");
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    // Only past ones: the empty state says why.
    await seed(XWIN());
    assert.equal(await text("#main .empty h2"), "No wins to buy right now");
    await seed(SEED());
  });

  await test("web: the keyboard's focus stays put: Show pressed with Enter and Space, a row's Copy email when a deadline passing draws the view again; never taken from elsewhere", async () => {
    await view();
    await page.focus('#main [data-act="raffle-view"][data-id="product"]');
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "product");
    assert.deepEqual(await focused(), ["raffle-view", "product"]);
    assert.equal(await page.$eval('#main [data-act="raffle-view"][data-id="product"]', (b) => b.getAttribute("aria-pressed")), "true");
    await page.focus('#main [data-act="raffle-view"][data-id="date"]');
    await page.keyboard.press(" ");
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    assert.deepEqual(await focused(), ["raffle-view", "date"]);
    assert.equal(await page.$eval('#main [data-act="raffle-view"][data-id="date"]', (b) => b.getAttribute("aria-pressed")), "true");
    // Another win's deadline passing changes the counts, so the tick draws the whole view again: Copy email keeps the focus.
    await page.focus(`#main [data-rf="${K.F}"] [data-act="raffle-copy"]`);
    const drawn = async (fn) => { await ev(() => { document.querySelector("#main .rf-list").dataset.mark = "1"; }); await fn(); return (await ev(() => document.querySelector("#main .rf-list").dataset.mark)) === undefined; };
    assert.ok(await drawn(async () => { await page.clock.setFixedTime(NOWW + 6 * HOUR); await ev(() => window.__t.raffleTick()); }), "drawn again");
    assert.deepEqual(await focused(), ["raffle-copy", K.F]);
    assert.ok(await drawn(async () => { await page.clock.setFixedTime(NOWW); await ev(() => window.__t.raffleTick()); }));
    assert.deepEqual(await focused(), ["raffle-copy", K.F]);
    // The search box keeps it: a redraw never takes it from outside the view.
    await page.focus("#q");
    assert.ok(await drawn(async () => { await page.clock.setFixedTime(NOWW + 6 * HOUR); await ev(() => window.__t.raffleTick()); }));
    assert.deepEqual(await focused(), ["#q", ""]);
    await page.clock.setFixedTime(NOWW);
    await ev(() => window.__t.raffleTick());
    await ev(() => document.activeElement.blur());
  });

  await test("web: each section minimizes and maximizes (its arrow, or anywhere on its header), and all of them at once; this device's own, per view, kept across a lock", async () => {
    await view();
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    const heads = () => page.$$eval("#main .rf-head", (l) => l.map((h) => { const b = h.querySelector(".rf-fold"); return [h.querySelector(".rf-head-t").textContent, h.querySelector(".rf-head-s").textContent, b.getAttribute("aria-expanded"), b.getAttribute("aria-label"), b.title, h.dataset.id, b.dataset.id]; }));
    const under = () => page.$$eval("#main .rf-list > *", (l) => { const out = {}; let cur = null; for (const e of l) { if (e.classList.contains("rf-head")) { cur = e.dataset.id; out[cur] = 0; } else out[cur]++; } return out; });
    const nRows = (n) => page.waitForFunction((n) => document.querySelectorAll("#main .rf-row").length === n, n);
    const tools = () => page.$$eval('#main [data-act="raffle-fold-all"]', (l) => l.map((b) => [b.textContent.trim(), b.getAttribute("aria-disabled"), b.disabled]));
    assert.deepEqual(await heads(), [["Sun, Dec 6", "2 wins · 2 products", "true", "Minimize Sun, Dec 6", "Minimize", "2026-12-06", "2026-12-06"],
      ["Sat, Dec 5", "2 wins · 2 products", "true", "Minimize Sat, Dec 5", "Minimize", "2026-12-05", "2026-12-05"]]);
    assert.deepEqual(await tools(), [["Minimize all", null, false], ["Maximize all", "true", false]]);
    // Its arrow.
    await page.click('#main .rf-head[data-id="2026-12-06"] .rf-fold');
    await nRows(2);
    assert.deepEqual(await under(), { "2026-12-06": 0, "2026-12-05": 2 });
    assert.deepEqual((await heads())[0], ["Sun, Dec 6", "2 wins · 2 products · minimized", "false", "Maximize Sun, Dec 6", "Maximize", "2026-12-06", "2026-12-06"]);
    assert.deepEqual(await settingsOf("raffleMin"), { date: ["2026-12-06"] });
    assert.deepEqual(await tools(), [["Minimize all", null, false], ["Maximize all", null, false]]);
    // Anywhere on its header: its title.
    await page.click('#main .rf-head[data-id="2026-12-06"] .rf-head-t');
    await nRows(4);
    assert.deepEqual(await under(), { "2026-12-06": 2, "2026-12-05": 2 });
    assert.deepEqual(await settingsOf("raffleMin"), { date: [] });
    // Minimize all, then pressed again while it's off: nothing more.
    await page.click('#main [data-act="raffle-fold-all"][data-id="min"]');
    await nRows(0);
    assert.deepEqual(await tools(), [["Minimize all", "true", false], ["Maximize all", null, false]]);
    assert.deepEqual((await settingsOf("raffleMin")).date.slice().sort(), ["2026-12-05", "2026-12-06"]);
    // Playwright won't press one that's aria-disabled. A press that ran would store a new raffleMin object (raffleMinSet always does),
    // even with nothing to change, so the same object shows the press did nothing.
    assert.equal(await ev(() => { const T = window.__t, before = T.S.settings.raffleMin; document.querySelector('#main [data-act="raffle-fold-all"][data-id="min"]').click(); return T.S.settings.raffleMin === before; }), true);
    assert.deepEqual((await settingsOf("raffleMin")).date.slice().sort(), ["2026-12-05", "2026-12-06"]);
    // By product: its own sections, none minimized; one is.
    await page.click('#main [data-act="raffle-view"][data-id="product"]');
    await nRows(4);
    // A product's name dragged over to copy it: selected, not minimized. A double click minimizes it once, not twice.
    // (its name's own text: from 1.9.168 Add SKU is beside it)
    const tb = await page.$eval('#main .rf-head[data-id="sample tin"] .rf-head-t', (h) => { const r = document.createRange(); r.selectNodeContents(h.firstChild); const b = r.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; });
    await page.mouse.move(tb.x + 1, tb.y + tb.height / 2); await page.mouse.down();
    await page.mouse.move(tb.x + tb.width - 1, tb.y + tb.height / 2, { steps: 6 }); await page.mouse.up();
    assert.deepEqual([await ev(() => String(getSelection()).trim()), (await settingsOf("raffleMin")).product || []], ["Sample Tin", []]);
    await ev(() => getSelection().removeAllRanges());
    await page.dblclick('#main .rf-head[data-id="sample tin"] .rf-head-s');
    await nRows(3);
    assert.deepEqual((await settingsOf("raffleMin")).product, ["sample tin"]);
    await page.click('#main .rf-head[data-id="sample tin"] .rf-fold');
    await nRows(4);
    await page.click('#main .rf-head[data-id="sample tin"] .rf-fold');
    await nRows(3);
    assert.deepEqual((await settingsOf("raffleMin")).product, ["sample tin"]);
    // Never in what sync sends; kept across a lock, each view's own.
    assert.equal(await ev(() => [...window.__t.syncUnits(window.__t.S).map.keys()].includes("s:raffleMin")), false);
    assert.equal(await ev(() => "raffleMin" in window.__t.syncPayloadState(window.__t.S).settings), false);
    await relock();
    await view();
    await nRows(3);
    assert.equal(await page.$eval('#main .rf-head[data-id="sample tin"] .rf-fold', (b) => b.getAttribute("aria-expanded")), "false");
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await nRows(0);
    await page.click('#main [data-act="raffle-fold-all"][data-id="max"]');
    await nRows(4);
    assert.deepEqual(await settingsOf("raffleMin"), { date: [], product: ["sample tin"] });
    // The keyboard: an arrow pressed with Enter, then Space, and Minimize all once it's off, keep the focus.
    await page.focus('#main .rf-head[data-id="2026-12-05"] .rf-fold');
    await page.keyboard.press("Enter");
    await nRows(2);
    assert.deepEqual(await focused(), ["raffle-fold", "2026-12-05"]);
    await page.keyboard.press(" ");
    await nRows(4);
    assert.deepEqual(await focused(), ["raffle-fold", "2026-12-05"]);
    await page.focus('#main [data-act="raffle-fold-all"][data-id="min"]');
    await page.keyboard.press("Enter");
    await nRows(0);
    assert.deepEqual(await focused(), ["raffle-fold-all", "min"]);
    await page.click('#main [data-act="raffle-fold-all"][data-id="max"]');
    await nRows(4);
    await ev(() => document.activeElement.blur());
    // A section minimized, then a win added to it (a desktop's check, synced in): it stays minimized, and its count moves.
    await page.click('#main .rf-head[data-id="2026-12-06"] .rf-fold');
    await nRows(2);
    await ev((w) => { const S = window.__t.S; S.settings.raffleWins = Object.assign({}, S.settings.raffleWins, { aaaa000000000000000000d1: w }); window.__t.persist(); window.__t.render(); },
      { v: 1, src: "own", p: "Sample Extra Tin", due: T0(7, 10), tz: "CT", won: T0(6, 12), acct: "kim.sample@example.com", af: "to", ibx: "kim.sample@example.com", pv: 1, at: T0(6, 12, 1) });
    assert.deepEqual((await heads())[0].slice(0, 3), ["Sun, Dec 6", "3 wins · 3 products · minimized", "false"]);
    await seed(SEED());
    await page.click('#main [data-act="raffle-fold-all"][data-id="max"]');
    await nRows(4);
  });

  await test("web: the Date and Product pickers narrow the list together; each one's counts follow the other and the search; Show all wins; a pick gone; reset at a lock", async () => {
    await ev(() => { delete window.__t.S.settings.raffleMin; window.__t.persist(); });   // nothing minimized (the test before left Sample Tin so)
    await view();
    const opts = (id) => page.$$eval(`#${id} option`, (l) => l.map((o) => [o.value, o.textContent, o.selected]));
    const nRows = (n) => page.waitForFunction((n) => document.querySelectorAll("#main .rf-row").length === n, n);
    const showing = () => page.$eval("#main .rf-filtered", (e) => [e.querySelector("span").textContent.replace(/\s+/g, " "), e.querySelector('[data-act="raffle-unfilter"]').textContent]);
    const picks = () => ev(() => [window.__t.RAFFLE.day, window.__t.RAFFLE.pk]);
    assert.deepEqual(await opts("rf-day"), [["", "All dates (4)", true], ["2026-12-06", "Sun, Dec 6 (2)", false], ["2026-12-05", "Sat, Dec 5 (2)", false]]);
    assert.deepEqual(await opts("rf-prod"), [["", "All products (4)", true], ["30th celebration ultra premium collection night", "30th Celebration Ultra-Premium Collection: Night (1)", false],
      ["delta reign booster bundle", "Delta Reign Booster Bundle (1)", false], ["mega evolution elite trainer box", "Mega Evolution Elite Trainer Box (1)", false], ["sample tin", "Sample Tin (1)", false]]);
    assert.deepEqual(await page.$$eval("#main .rf-pick select", (l) => l.map((x) => [x.getAttribute("aria-label"), x.id])), [["Date", "rf-day"], ["Product", "rf-prod"]]);
    assert.equal(await page.$("#main .rf-filtered"), null);
    // A day: its wins; the products follow it; the counts never follow the pickers.
    await page.selectOption("#rf-day", "2026-12-06");
    await nRows(2);
    assert.deepEqual((await rows()).map((r) => r.head || r.k), ["Sun, Dec 6", K.A, K.F]);
    assert.deepEqual(await opts("rf-prod"), [["", "All products (2)", true], ["mega evolution elite trainer box", "Mega Evolution Elite Trainer Box (1)", false], ["sample tin", "Sample Tin (1)", false]]);
    assert.deepEqual(await opts("rf-day"), [["", "All dates (4)", false], ["2026-12-06", "Sun, Dec 6 (2)", true], ["2026-12-05", "Sat, Dec 5 (2)", false]]);
    assert.deepEqual(await showing(), ["Showing 2 of 4 wins: Sun, Dec 6", "Show all wins"]);
    assert.deepEqual(await kpis(), [["Wins", "4", false], ["Products", "4", false]]);
    // And a product: one win; the days follow it.
    await page.selectOption("#rf-prod", "sample tin");
    await nRows(1);
    assert.deepEqual((await rows()).map((r) => r.head ? `${r.head} (${r.sub})` : r.k), ["Sun, Dec 6 (1 win · 1 product)", K.F]);
    assert.deepEqual(await opts("rf-day"), [["", "All dates (1)", false], ["2026-12-06", "Sun, Dec 6 (1)", true]]);
    assert.deepEqual(await showing(), ["Showing 1 of 4 wins: Sun, Dec 6 · Sample Tin", "Show all wins"]);
    // By product: the same picks.
    await page.click('#main [data-act="raffle-view"][data-id="product"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "product");
    assert.deepEqual((await rows()).map((r) => r.head || r.k), ["Sample Tin", K.F]);
    // A search that hides it: the pick stays, at 0, and the list offers both ways back.
    await page.fill("#q", "alex");
    await page.waitForFunction(() => window.__t.UI.q === "alex");
    assert.deepEqual((await opts("rf-prod")).find((o) => o[2]), ["sample tin", "Sample Tin (0)", true]);
    assert.deepEqual(await opts("rf-day"), [["", "All dates (0)", false], ["2026-12-06", "Sun, Dec 6 (0)", true]]);
    assert.equal(await text("#main p.item-sub"), 'No wins match "alex" and these picks. Show all wins Clear the search');
    await page.click('#main p.item-sub [data-act="clear-q"]');
    await page.waitForFunction(() => window.__t.UI.q === "");
    await nRows(1);
    // Show all wins: both go, and the focus goes to the Date picker.
    await page.click('#main .rf-filtered [data-act="raffle-unfilter"]');
    await nRows(4);
    assert.deepEqual([await picks(), await focused(), await page.$("#main .rf-filtered")], [["", ""], ["raffle-day", ""], null]);
    // The keyboard: a picker changed with an arrow key keeps the focus.
    await page.focus("#rf-prod");
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => window.__t.RAFFLE.pk !== "");
    assert.deepEqual([await picks(), await focused()], [["", "30th celebration ultra premium collection night"], ["raffle-prod", ""]]);
    await nRows(1);
    // Its wins all gone (another device's tidy, synced in): the pick is let go, and the list shows everything.
    await ev((k) => { const S = window.__t.S, m = Object.assign({}, S.settings.raffleWins); delete m[k]; S.settings.raffleWins = m; window.__t.persist(); window.__t.render(); }, K.C);
    await nRows(3);
    assert.deepEqual(await picks(), ["", ""]);
    await seed(SEED());
    // Reset at a lock.
    await page.selectOption("#rf-day", "2026-12-05");
    await nRows(2);
    await relock();
    await view();
    assert.deepEqual([await picks(), await page.$("#main .rf-filtered"), (await opts("rf-day"))[0]], [["", ""], null, ["", "All dates (4)", true]]);
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    await ev(() => document.activeElement.blur());
  });

  await test("web: letters typed in a picker go on picking (its type-ahead isn't reset by the redraw); the list narrows once they stop", async () => {
    const SK2 = "aaaa00000000000000000d02";
    await seed(Object.assign(SEED(), { [SK2]: { v: 1, src: "own", p: "Silver Tempest Box", due: T0(7, 10), tz: "CT", won: T0(6, 9), acct: "silver.sample@example.com", af: "to", ibx: "sample.inbox@example.com", pv: 1, at: T0(6, 9, 1) } }));
    await view();
    await page.focus("#rf-prod");
    await page.keyboard.type("Si");
    await page.waitForFunction(() => window.__t.RAFFLE.pk === "silver tempest box");
    await page.waitForFunction(() => document.querySelectorAll("#main .rf-row").length === 1);
    assert.deepEqual([(await rows()).filter((r) => r.k).map((r) => r.k), await focused()], [[SK2], ["raffle-prod", ""]]);
    // An arrow key draws it at once.
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction(() => window.__t.RAFFLE.pk === "sample tin");
    assert.equal(await ev(() => window.__t.RAFFLE.pickTimer), 0);
    await page.click('#main .rf-filtered [data-act="raffle-unfilter"]');
    await ev(() => document.activeElement.blur());
    await seed(SEED());
  });

  await test("web: a win whose email named no product: All products stays picked, and picking A Target drawing shows only it", async () => {
    const NK = "aaaa00000000000000000d01";
    await seed(Object.assign(SEED(), { [NK]: { v: 1, src: "own", p: "", due: T0(7, 10), tz: "CT", won: T0(6, 9), acct: "noname.sample@example.com", af: "to", ibx: "sample.inbox@example.com", pv: 1, at: T0(6, 9, 1) } }));
    await view();
    const opts = () => page.$$eval("#rf-prod option", (l) => l.map((o) => [o.value, o.textContent, o.selected]));
    const shownPick = () => page.$eval("#rf-prod", (x) => x.options[x.selectedIndex].textContent);
    assert.deepEqual((await opts())[0], ["", "All products (5)", true]);
    assert.deepEqual((await opts()).find((o) => o[0] === "|"), ["|", "A Target drawing (1)", false]);
    assert.equal(await shownPick(), "All products (5)");
    assert.equal((await opts()).filter((o) => o[2]).length, 1, "one option selected");
    await page.selectOption("#rf-prod", "|");
    await page.waitForFunction(() => document.querySelectorAll("#main .rf-row").length === 1);
    assert.deepEqual([await ev(() => window.__t.RAFFLE.pk), (await rows()).filter((r) => r.k).map((r) => r.k), await shownPick()], ["|", [NK], "A Target drawing (1)"]);
    assert.equal(await page.$eval("#main .rf-filtered span", (e) => e.textContent.replace(/\s+/g, " ")), "Showing 1 of 5 wins: A Target drawing");
    // Minimized and maximized by its own key, in the product view.
    await page.click('#main [data-act="raffle-view"][data-id="product"]');
    await page.click(`#main .rf-head[data-id="|"] .rf-fold`);
    assert.deepEqual((await settingsOf("raffleMin")).product, ["|"]);
    await page.click(`#main .rf-head[data-id="|"] .rf-fold`);
    assert.deepEqual((await settingsOf("raffleMin")).product, []);
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.click('#main .rf-filtered [data-act="raffle-unfilter"]');
    await ev(() => { delete window.__t.S.settings.raffleMin; window.__t.persist(); document.activeElement.blur(); });
    await seed(SEED());
  });

  await test("web: Settings → Target Raffle needs the vault's license key", async () => {
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#s-data");
    assert.equal(await page.$("#s-raffle"), null);
    assert.equal(await page.$('[data-act="set-jump"][data-id="s-raffle"]'), null);
    assert.equal(W.hookGets + W.gets.length, 0, "nothing asked without a key");
  });

  // ---- With the vault's license key
  await test("web: with the vault's license key, nothing asks for the seller's wins (GET /raffles) or sends any (POST /raffles), whatever runs", async () => {
    await ev((lic) => { window.__t.keepTypedLic(lic); window.__t.persist(); }, LIC);
    W.raffles = [{ id: "0a1b2c3d4e5f60718293", store: "target", storeName: "Target", profile: "Sam T3", product: "Sample Booster Bundle", cut: false, wonAt: NOWW - 2 * HOUR, due: T0(7, 10), tz: "CT", createdAt: NOWW - MIN }];
    const n0 = (await notes()).length;
    // A buyer's FAFO, then the owner's: a tick past 10 minutes, back online, the tab shown again.
    for (const prem of [{ premium: false, owner: false }, { premium: true, owner: true }]) {
      W.premium = prem;
      await ev(() => window.__t.refreshPremium(true));
      await until(async () => (await ev(() => window.__t.isPremiumOwner())) === prem.owner, "the premium answer");
      await page.clock.setFixedTime(NOWW + 11 * MIN);
      await ev(() => { window.__t.raffleTick(); window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); });
      await sleep(1500);
      await page.clock.setFixedTime(NOWW);
    }
    assert.deepEqual([W.gets, W.posts], [[], []]);
    assert.ok(!Object.keys(await wins()).some((k) => k[0] === "s"), "no seller's win");
    assert.equal((await notes()).length, n0, "no notice");
    W.premium = { premium: false, owner: false };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => !window.__t.isPremiumOwner());
    W.raffles = [];
  });

  await test("web: with sync on, the seller's wins go only from a copy that has caught up: the delete waits for the round; one a device before 1.9.168 syncs in goes too", async () => {
    await ev((lic) => { const S = window.__t.S; S._local = Object.assign(S._local, { on: true, lic, vid: 777, rev: 1, base: {}, seen: {}, mt: S._local.mt || {} }); window.__t.persist(); }, LIC);
    await ev(() => window.__t.syncRun());
    await until(async () => W.vault.puts >= 1 && !(await ev(() => window.__t.SYNC.busy)), "the first round");
    const S1 = "s0c0c0c0c0c0c0c0c0c0c", S2 = "s0d0d0d0d0d0d0d0d0d0d", n0 = (await notes()).length;
    const sw = (p) => ({ v: 1, src: "seller", p, due: T0(7, 10), tz: "CT", won: NOWW - HOUR, at: NOWW - 30 * MIN });
    // This copy has one (written before it updated), and a round starts that takes a while.
    await ev(({ S1, w }) => { const S = window.__t.S; S.settings.raffleWins = Object.assign({}, S.settings.raffleWins, { [S1]: w }); window.__t.persist(); }, { S1, w: sw("Sample Race Tin") });
    W.vault.wait = 1500;
    await ev(() => { window.__t.syncRun(); });   // not awaited: the round runs on
    await until(() => ev(() => window.__t.SYNC.busy), "the round");
    await ev(() => window.__t.raffleDropSeller());
    assert.ok((await wins())[S1], "not while the round runs");
    assert.equal(await ev(() => window.__t.RAFFLE.want.has("drop")), true);
    await until(async () => !(await wins())[S1], "deleted once the round has caught up", 15000);
    assert.equal(await ev(() => window.__t.RAFFLE.want.has("drop")), false);
    W.vault.wait = 0;
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round");
    // Another device of this vault, still on 1.9.167, syncs one in: merged, then the next tick deletes it.
    W.vault.record = await ev(async ({ S2, w, rev }) => {
      const T = window.__t, st = JSON.parse(JSON.stringify(T.syncPayloadState(T.S))), now = Date.now() + 1;
      st.settings.raffleWins = Object.assign({}, st.settings.raffleWins, { [S2]: w });
      return await T.syncSeal(T.KEY, T.VAULT.salt, T.VAULT.iter, { format: "orbit-sync-state", v: 1, seq: rev, vid: 777, at: now, device: "Laptop", mt: { "s:raffleWins": now }, state: st });
    }, { S2, w: sw("Sample Late Tin"), rev: W.vault.rev + 1 });
    W.vault.rev += 1;
    await ev(() => window.__t.syncRun());
    await until(async () => !!(await wins())[S2], "merged in", 15000);
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round");
    await ev(() => window.__t.raffleTick());
    await until(async () => !(await wins())[S2], "deleted again", 15000);
    await sleep(200);
    assert.equal((await notes()).length, n0, "no notice");
    assert.deepEqual(W.gets, [], "never asked for");
    // While a round can't merge (a window open), the drop starts no round of its own: each one downloaded the online copy only to
    // wait for the window, every 30 seconds (the first review of 1.9.168). Once the window closes, sync's own round merges and the
    // drop goes.
    const S3 = "s0e0e0e0e0e0e0e0e0e0e";
    await ev(() => { const T = window.__t; T.UI.view = "profiles"; T.render(); });
    await page.click('#main [data-act="new-profile"] >> nth=0');
    await page.waitForSelector("#layers .layer.is-open");
    W.vault.record = await ev(async ({ rev }) => {
      const T = window.__t, st = JSON.parse(JSON.stringify(T.syncPayloadState(T.S))), now = Date.now() + 1;
      return await T.syncSeal(T.KEY, T.VAULT.salt, T.VAULT.iter, { format: "orbit-sync-state", v: 1, seq: rev, vid: 777, at: now, device: "Laptop", mt: {}, state: st });
    }, { rev: W.vault.rev + 1 });
    W.vault.rev += 1;
    await ev(({ S3, w }) => { const S = window.__t.S; S.settings.raffleWins = Object.assign({}, S.settings.raffleWins, { [S3]: w }); window.__t.persist(); }, { S3, w: sw("Sample Window Tin") });
    await ev(() => { window.__t.syncRun(); });
    await until(() => ev(() => window.__t.SYNC.waiting && !window.__t.SYNC.busy), "the round waits for the window");
    const g0 = W.vault.gets.length;
    for (let i = 0; i < 3; i++) { await ev(() => window.__t.raffleTick()); await sleep(300); }
    assert.equal(W.vault.gets.length, g0, "no round while the window is open");
    assert.ok((await wins())[S3] && (await ev(() => window.__t.RAFFLE.want.has("drop"))), "the drop waits");
    await page.click("#layers .layer.is-open [data-close]");
    await until(async () => !(await wins())[S3], "deleted once the window closed and a round merged", 15000);
    assert.ok(W.vault.gets.length > g0);
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round");
    await view();
    await ev(() => { const S = window.__t.S; S._local.on = false; window.__t.persist(); });
  });

  await test("web: Settings → Target Raffle: Checking…, Off, Save (refused, then saved and posting at once), the masked link never sent back", async () => {
    W.hookWait = 600;
    await ev(() => Object.assign(window.__t.RAFFLE_HOOK, { known: false, askedAt: 0 }));   // as at unlock: not asked yet
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#s-raffle");
    // After Backups, or from 1.9.172 after Convert bot files, which follows Backups.
    const links = (await page.$$eval(".set-nav .set-link", (l) => l.map((b) => b.dataset.id || b.textContent))).filter((x) => x !== "s-convert");
    assert.equal(links[links.indexOf("s-data") + 1], "s-raffle");
    assert.equal(await text('[data-act="set-jump"][data-id="s-raffle"]'), "Target Raffle");
    const order = (await page.$$eval(".set-body > section", (l) => l.map((s) => s.id))).filter((x) => x !== "s-convert");
    assert.equal(order[order.indexOf("s-data") + 1], "s-raffle");
    assert.equal(await text("#s-raffle .rf-hook-state"), "Checking…");
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "Off", "the answer");
    W.hookWait = 0;
    assert.equal(await text("#s-raffle .set-eyebrow"), "Target Raffle");
    assert.equal(await text("#s-raffle .set-title"), "Post wins to Discord");
    assert.equal(await text("#s-raffle .set-lead"), "Each new Target drawing win posts once to a Discord channel of yours: the product, the buy-by time and the email that won.");
    assert.equal(await text("#s-raffle label[for=f_rf_hook]"), "Discord webhook link");
    assert.equal(await page.$eval("#f_rf_hook", (e) => e.placeholder), "https://discord.com/api/webhooks/…");
    assert.equal(await text("#s-raffle .rf-hook-note"), "In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL, then paste it here.");
    assert.deepEqual(await texts('#s-raffle .set-actions [data-act^="raffle-hook-"]'), ["Send test", "Save"], "no Turn off while it's off");
    assert.equal(await text("#s-raffle h3.set-sub"), "What your Discord channel shows (sample):");
    assert.deepEqual(await page.$$eval("#s-raffle .rf-dc", (l) => l.map((d) => d.innerText.replace(/\s+/g, " ").trim())), [
      "F FAFO Raffle APP " + cp(0x1f389) + " Target drawing won Product Sample Collection: Night Won by sam.sample@example.com Buy by Mon, Dec 7, 10 AM CT · in 5 hours FAFO · Target Raffle",
      "F FAFO Raffle APP " + cp(0x1f389) + " Target drawing won Product Sample Booster Bundle Won by pat.sample@example.com Buy by Mon, Dec 7, 10 AM CT · in 5 hours FAFO · Target Raffle"]);
    // Empty, then a link the worker refuses: its words; nothing kept.
    await page.click('[data-act="raffle-hook-save"]');
    assert.equal(await text("#rf-hook-msg"), "Paste your Discord webhook link first.");
    assert.equal(W.puts.length, 0);
    W.putAnswer = (b) => [400, { error: "That isn't a Discord webhook link." }];
    await page.fill("#f_rf_hook", "https://example.com/not-a-hook");
    await page.click('[data-act="raffle-hook-save"]');
    await until(async () => (await text("#rf-hook-msg")) === "That isn't a Discord webhook link.", "the refusal");
    assert.deepEqual(W.puts, [{ url: "https://example.com/not-a-hook" }]);
    // The worker's trouble (a D1 failure answers 500 {error:"server error"}): the page's words, not the worker's.
    W.putAnswer = () => [500, { error: "server error" }];
    await page.click('[data-act="raffle-hook-save"]');
    await until(async () => (await text("#rf-hook-msg")) === "The license server couldn't take it just now. Try again.", "a 500");
    W.putAnswer = null;
    const LINK = "https://discord.com/api/webhooks/1234567890/sampleTokenABCD", t0 = (await toasts()).length, m0 = W.mine.length;
    await page.fill("#f_rf_hook", "  " + LINK + " ");
    await page.click('[data-act="raffle-hook-save"]');
    await until(async () => (await toasts()).slice(t0).includes("Saved. Your Discord channel has a test message from FAFO."), "the toast");
    assert.deepEqual(W.puts[2], { url: LINK });
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "On · posted 0 wins", "On");
    assert.equal(await page.$eval("#f_rf_hook", (e) => e.value), mask(LINK));
    assert.deepEqual(await texts('#s-raffle .set-actions [data-act^="raffle-hook-"]'), ["Send test", "Save", "Turn off"]);
    // Saved: the open wins post at once, by their first email (one per win); never closed ones, nor the seller's wins.
    await until(() => W.mine.length > m0, "POST /raffles/mine");
    const b = W.mine[m0], w = await wins();
    assert.deepEqual(b.wins.map((x) => x.mail), [K.C, K.E, K.F, K.A], "open, one per win, the first stored of each");
    assert.deepEqual(b.wins[3], { mail: K.A, account: "sam.sample.t1@example.com", product: w[K.A].p, cut: false, wonAt: w[K.A].won, due: w[K.A].due, tz: "CT" });
    assert.deepEqual(b.wins[2], { mail: K.F, account: "pat.sample@example.com", product: "Sample Tin", cut: false, wonAt: w[K.F].won, due: null, tz: "" });
    assert.equal("passed" in b, false, "no seller's win, by id or otherwise");
    // Save again with the masked link in the box: nothing sent.
    await page.click('[data-act="raffle-hook-save"]');
    assert.equal(await text("#rf-hook-msg"), "This link is already saved.");
    assert.equal(W.puts.length, 3);
  });

  await test("web: Send test (the saved link as {}, a typed one), every answer's words; the pill's states; Turn off", async () => {
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "Sent. Check your Discord channel.", "sent");
    assert.deepEqual(W.tests, [{}], "the saved link: never the masked one sent back");
    W.testAnswer = () => [200, { ok: false, error: "Discord answered 404" }];
    await page.fill("#f_rf_hook", "https://discord.com/api/webhooks/1/other");
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "Discord didn't take it: Discord answered 404.", "refused");
    assert.deepEqual(W.tests[1], { url: "https://discord.com/api/webhooks/1/other" });
    W.testAnswer = () => [429, { error: "limit" }];
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "You can send 10 tests a day. Try again tomorrow.", "the limit");
    W.testAnswer = () => [400, { error: "That isn't a Discord webhook link." }];
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "That isn't a Discord webhook link.", "400");
    W.testAnswer = () => [500, { error: "server error" }];
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "The license server couldn't take it just now. Try again.", "500");
    W.testAnswer = () => [401, { error: "license not recognized" }];
    await page.click('[data-act="raffle-hook-test"]');
    await until(async () => (await text("#rf-hook-msg")) === "Your license wasn't recognized.", "401");
    W.testAnswer = null;
    // The pill: a post that failed, then a count.
    W.hook = Object.assign({}, W.hook, { lastError: "Discord answered 404" });
    await ev(() => { window.__t.RAFFLE_HOOK.askedAt = 0; return window.__t.loadRaffleHook(); });
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "Couldn't post: Discord answered 404", "the warning");
    assert.ok(await page.$("#s-raffle .rf-hook-state .pill.pill-warn"));
    W.hook = Object.assign({}, W.hook, { lastError: null, posted: 1 });
    await ev(() => window.__t.loadRaffleHook());
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "On · posted 1 win", "one win");
    W.hook = Object.assign({}, W.hook, { posted: 2 });
    await ev(() => window.__t.loadRaffleHook());
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "On · posted 2 wins", "two wins");
    assert.ok(await page.$("#s-raffle .rf-hook-state .pill.pill-on"));
    // The tab's line while it's on, and its link to Settings.
    await view();
    assert.equal(await text("#main .rf-hook-line"), "New wins post to your Discord channel. Change it in Settings");
    await page.click('#main .rf-hook-line [data-act="raffle-hook-go"]');
    await page.waitForSelector("#s-raffle");
    await until(async () => Math.abs(await page.$eval("#s-raffle", (e) => e.getBoundingClientRect().top)) < 160, "scrolled to it");
    const t0 = (await toasts()).length;
    await page.click('[data-act="raffle-hook-off"]');
    await until(async () => (await toasts()).slice(t0).includes("Turned off. New wins won't post to Discord."), "off");
    assert.deepEqual(W.puts[W.puts.length - 1], { url: "" });
    assert.equal(await text("#s-raffle .rf-hook-state"), "Off");
    assert.equal(await page.$eval("#f_rf_hook", (e) => e.value), "");
    await view();
    assert.equal(await text("#main .rf-hook-line"), "Post new wins to your Discord channel too: add its link in Settings");
  });

  await test("web: the keyboard's focus in Settings → Target Raffle: the tab's link goes to the field; Send test, Save and Turn off keep it while they wait (off by aria-disabled, looking as before), Turn off then the field", async () => {
    // The tab's line: its link (Enter) opens Settings at Target Raffle with the cursor in the link field.
    await view();
    await page.focus('#main .rf-hook-line [data-act="raffle-hook-go"]');
    await page.keyboard.press("Enter");
    await page.waitForSelector("#s-raffle");
    await until(async () => JSON.stringify(await focused()) === JSON.stringify(["#f_rf_hook", ""]), "the link field");
    await until(async () => Math.abs(await page.$eval("#s-raffle", (e) => e.getBoundingClientRect().top)) < 160, "scrolled to it");
    const LINK2 = "https://discord.com/api/webhooks/2345678901/sampleTokenEFGH";
    await page.fill("#f_rf_hook", LINK2);
    const look = () => page.$$eval('#s-raffle [data-act^="raffle-hook-"]', (l) => l.map((b) => [b.dataset.act, b.getAttribute("aria-disabled"), b.disabled, getComputedStyle(b).opacity, getComputedStyle(b).cursor]));
    assert.deepEqual(await look(), [["raffle-hook-test", null, false, "1", "pointer"], ["raffle-hook-save", null, false, "1", "pointer"]]);
    // Send test (Enter): every button off while it waits, as disabled looked, and the focus stays on it; a press meanwhile sends nothing.
    const hold = () => { let open; W.actHold = new Promise((r) => { open = r; }); return () => { W.actHold = null; open(); }; };
    let release = hold();
    const t0 = W.tests.length;
    await page.focus('#s-raffle [data-act="raffle-hook-test"]');
    await page.keyboard.press("Enter");
    await until(() => W.tests.length > t0, "the request");
    assert.deepEqual(await look(), [["raffle-hook-test", "true", false, "0.5", "not-allowed"], ["raffle-hook-save", "true", false, "0.5", "not-allowed"]]);
    assert.deepEqual(await focused(), ["raffle-hook-test", ""]);
    await page.keyboard.press("Enter");
    await sleep(150);
    release();
    await until(async () => (await text("#rf-hook-msg")) === "Sent. Check your Discord channel.", "sent");
    assert.equal(W.tests.length, t0 + 1, "a press while it waits sends nothing");
    assert.deepEqual(W.tests[t0], { url: LINK2 });
    assert.deepEqual(await look(), [["raffle-hook-test", null, false, "1", "pointer"], ["raffle-hook-save", null, false, "1", "pointer"]]);
    assert.deepEqual(await focused(), ["raffle-hook-test", ""]);
    // Save (Enter): the section is drawn again (On), then again once the state is read: the focus stays on Save.
    const p0 = W.puts.length, g0 = W.hookGets;
    release = hold();
    await page.focus('#s-raffle [data-act="raffle-hook-save"]');
    await page.keyboard.press("Enter");
    await until(() => W.puts.length > p0, "the request");
    assert.deepEqual(await focused(), ["raffle-hook-save", ""]);
    assert.equal(await page.$eval('#s-raffle [data-act="raffle-hook-save"]', (b) => b.getAttribute("aria-disabled")), "true");
    release();
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "On " + cp(0xb7) + " posted 0 wins", "On");
    assert.deepEqual(W.puts[p0], { url: LINK2 });
    await until(async () => W.hookGets > g0 && !(await ev(() => window.__t.RAFFLE_HOOK.busy)), "the state read again");
    assert.deepEqual(await focused(), ["raffle-hook-save", ""]);
    assert.deepEqual((await look()).map((x) => x.slice(0, 3)), [["raffle-hook-test", null, false], ["raffle-hook-save", null, false], ["raffle-hook-off", null, false]]);
    // The state coming in again while the focus is on Send test: the section drawn again, the focus still there.
    const marked = (sel) => ev((sel) => { document.querySelector(sel).dataset.mark = "1"; }, sel), redrawn = (sel) => ev((sel) => document.querySelector(sel).dataset.mark === undefined, sel);
    await until(async () => !(await ev(() => window.__t.RAFFLE_HOOK.busy || window.__t.RAFFLE_HOOK.acting)), "nothing under way");
    await page.focus('#s-raffle [data-act="raffle-hook-test"]');
    await marked("#s-raffle .set-actions");
    await ev(() => { window.__t.RAFFLE_HOOK.askedAt = 0; return window.__t.loadRaffleHook(); });
    assert.ok(await redrawn("#s-raffle .set-actions"), "drawn again");
    assert.deepEqual(await focused(), ["raffle-hook-test", ""]);
    // Turn off (Enter): off while it waits with the focus on it; once off, its button is gone and the focus is in the field.
    const p1 = W.puts.length;
    release = hold();
    await page.focus('#s-raffle [data-act="raffle-hook-off"]');
    await page.keyboard.press("Enter");
    await until(() => W.puts.length > p1, "the request");
    assert.deepEqual(await focused(), ["raffle-hook-off", ""]);
    assert.deepEqual((await look()).map((x) => x.slice(0, 2)), [["raffle-hook-test", "true"], ["raffle-hook-save", "true"], ["raffle-hook-off", "true"]]);
    release();
    await until(async () => (await text("#s-raffle .rf-hook-state")) === "Off", "off");
    assert.deepEqual(W.puts[p1], { url: "" });
    assert.deepEqual(await focused(), ["#f_rf_hook", ""]);
    // On the tab, the Discord state coming in draws it again: a row's Copy email keeps the focus.
    await view();
    await until(async () => !(await ev(() => window.__t.RAFFLE_HOOK.busy)), "nothing under way");
    await page.focus(`#main [data-rf="${K.F}"] [data-act="raffle-copy"]`);
    await marked("#main .rf-list");
    await ev(() => { window.__t.RAFFLE_HOOK.askedAt = 0; return window.__t.loadRaffleHook(); });
    assert.ok(await redrawn("#main .rf-list"), "drawn again");
    assert.deepEqual(await focused(), ["raffle-copy", K.F]);
    await ev(() => document.activeElement.blur());
  });

  await test("web: posting to Discord: off stops it for 10 minutes; what was posted isn't sent again; a closed win never is", async () => {
    await seed(Object.assign(SEED(), XWIN()));
    let m0 = W.mine.length;
    await ev(() => { window.__t.RAFFLE.hookOffAt = 0; window.__t.RAFFLE.hookDone.clear(); return window.__t.raffleHookReport(); });
    await until(() => W.mine.length > m0, "a request");
    await sleep(200);
    assert.equal(await ev(() => window.__t.RAFFLE_HOOK.set), false);
    m0 = W.mine.length;
    await ev(() => window.__t.raffleHookReport());
    await sleep(300);
    assert.equal(W.mine.length, m0, "off: nothing for 10 minutes");
    // Set again: posted ones go into what's done and aren't sent again.
    W.hook = { set: true, posted: 0, masked: mask("https://discord.com/api/webhooks/1/sampleXYZW") };
    await ev(() => { const T = window.__t; T.RAFFLE_HOOK.set = true; T.RAFFLE.hookOffAt = 0; return T.raffleHookReport(); });
    await until(() => W.mine.length > m0, "posted");
    const sent = W.mine[m0];
    assert.ok(!sent.wins.some((x) => x.mail === K.X) && !("passed" in sent), "a closed win never goes, nor the seller's");
    assert.deepEqual(sent.wins.map((x) => x.mail).sort(), [K.A, K.C, K.E, K.F].sort(), "the open ones");
    m0 = W.mine.length;
    await ev(() => window.__t.raffleHookReport());
    await sleep(300);
    assert.equal(W.mine.length, m0, "nothing left to post");
    // A failed post is tried again by the next run.
    await ev(() => window.__t.RAFFLE.hookDone.clear());
    W.mineAnswer = (b) => ({ ok: true, failed: b.wins.length, res: b.wins.map(() => "failed"), passedRes: [] });
    await ev(() => window.__t.raffleHookReport());
    await until(() => W.mine.length > m0, "failed");
    W.mineAnswer = null; m0 = W.mine.length;
    await sleep(1300);
    await ev(() => window.__t.raffleHookReport());
    await until(() => W.mine.length > m0, "again");
  });

  await test("web: each product's SKU: the Interests list's Target one of the same name, else Add SKU; one typed shows on every win of it and syncs; Change and take off; copied; searched (1.9.168)", async () => {
    // The open dialog's (a closing one fades out with its fields still in the page).
    const PD = ".layer:not([inert]) #pd", PDGO = ".layer:not([inert]) #pd-go", PDERR = ".layer:not([inert]) #pd-err", PDL = ".layer:not([inert]) label[for=pd]";
    W.interests = [{ sku: "1010892074", store: "target", name: "Mega Evolution Elite Trainer Box", about: "", set: "", ref: "" },
      { sku: "10-10315-108", store: "pokemoncenter", name: "Sample Tin", about: "", set: "", ref: "" }];
    await ev(() => window.__t.refreshInterests(true));
    await until(async () => (await ev(() => window.__t.interestItems().length)) === 2, "the Interests list");
    await seed(SEED());
    await view();
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    // By date, beside each row's product: Pokémon Center's Sample Tin isn't Target's.
    const CH = "Change SKU for Mega Evolution Elite Trainer Box";
    assert.deepEqual(await skus(), [[K.A, "SKU 1010892074", CH], [K.F, "Add SKU", ""], [K.C, "Add SKU", ""], [K.E, "Add SKU", ""]], "Change beside the list's SKU too");
    assert.deepEqual(await page.$eval(`#main [data-rf="${K.A}"] .rf-sku`, (b) => [b.tagName, b.title, b.getAttribute("aria-label")]), ["BUTTON", "Copy SKU", "Copy SKU 1010892074"]);
    assert.equal(await page.$eval(`#main [data-rf="${K.F}"] .rf-addsku`, (b) => b.getAttribute("aria-label")), "Add SKU for Sample Tin");
    // Copied.
    let t0 = (await toasts()).length;
    await page.click(`#main [data-rf="${K.A}"] .rf-sku`);
    await until(async () => (await toasts()).length > t0, "the toast");
    assert.equal((await toasts()).slice(t0)[0], "Copied SKU 1010892074");
    assert.equal(await ev(() => navigator.clipboard.readText()), "1010892074");
    // Add SKU: a SKU, or the product's Target link; nothing else.
    await page.click(`#main [data-rf="${K.C}"] [data-act="raffle-sku"]`);
    await page.waitForSelector(PD);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Add SKU");
    assert.equal(await page.$eval(PDL, (l) => l.textContent), "Target SKU for 30th Celebration Ultra-Premium Collection: Night");
    await page.fill(PD, "12");
    await page.click(PDGO);
    assert.equal(await text(PDERR), "Enter its SKU (3 to 24 letters, digits or dashes), or paste the product's Target link.");
    await page.fill(PD, "https://www.target.com/p/pokemon-trading-card-game-30th-celebration-ultra-premium-collection-night/-/A-1009876543#lnk=sametab");
    t0 = (await toasts()).length;
    await page.click(PDGO);
    await until(async () => (await toasts()).length > t0, "saved");
    assert.equal((await toasts()).slice(t0)[0], "Saved SKU 1009876543 for 30th Celebration Ultra-Premium Collection: Night");
    const PK = "30th celebration ultra premium collection night";
    assert.deepEqual(await settingsOf("raffleSkus"), { [PK]: { sku: "1009876543", at: NOWW } });
    assert.deepEqual(await skus(), [[K.A, "SKU 1010892074", CH], [K.F, "Add SKU", ""], [K.C, "SKU 1009876543", "Change SKU for 30th Celebration Ultra-Premium Collection: Night"], [K.E, "Add SKU", ""]]);
    await until(async () => JSON.stringify(await focused()) === JSON.stringify(["raffle-sku", PK]), "the focus on Change");
    // Synced (a setting every device has), and another email about the product shows it too: by product, on its header.
    assert.equal(await ev(() => "raffleSkus" in window.__t.syncPayloadState(window.__t.S).settings), true);
    await page.click('#main [data-act="raffle-view"][data-id="product"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "product");
    assert.deepEqual(await skus(), [["mega evolution elite trainer box", "SKU 1010892074", CH], ["sample tin", "Add SKU", ""], ["delta reign booster bundle", "Add SKU", ""],
      [PK, "SKU 1009876543", "Change SKU for 30th Celebration Ultra-Premium Collection: Night"]]);
    // The heading names the product alone: the SKU is beside it, not in it.
    assert.equal(await page.$eval('#main .rf-head[data-id="mega evolution elite trainer box"] h2', (h) => h.textContent), "Mega Evolution Elite Trainer Box");
    // Clicking a header's SKU copies it, never minimizing the section.
    t0 = (await toasts()).length;
    await page.click('#main .rf-head[data-id="mega evolution elite trainer box"] .rf-sku');
    await until(async () => (await toasts()).length > t0, "copied");
    assert.deepEqual([(await toasts()).slice(t0)[0], (await settingsOf("raffleMin") || {}).product || []], ["Copied SKU 1010892074", []]);
    // Searched.
    await page.fill("#q", "1009876543");
    await page.waitForFunction(() => window.__t.UI.q === "1009876543");
    assert.deepEqual((await rows()).filter((r) => r.k).map((r) => r.k), [K.C]);
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.fill("#q", "");
    await page.waitForFunction(() => window.__t.UI.q === "");
    // Change, then empty: taken off (kept as "" so a merge doesn't bring it back), Add SKU again.
    await page.click(`#main [data-rf="${K.C}"] .rf-sku-edit`);
    await page.waitForSelector(PD);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Change SKU");
    assert.equal(await page.$eval(PD, (e) => e.value), "1009876543");
    await page.fill(PD, "");
    t0 = (await toasts()).length;
    await page.click(PDGO);
    await until(async () => (await toasts()).length > t0, "taken off");
    assert.equal((await toasts()).slice(t0)[0], "Took the SKU off 30th Celebration Ultra-Premium Collection: Night");
    assert.deepEqual(await settingsOf("raffleSkus"), { [PK]: { sku: "", at: NOWW } });
    assert.deepEqual((await skus()).find((x) => x[0] === K.C), [K.C, "Add SKU", ""]);
    // Empty in Add SKU saves nothing.
    await page.click(`#main [data-rf="${K.C}"] [data-act="raffle-sku"]`);
    await page.waitForSelector(PD);
    await page.click(PDGO);
    assert.equal(await text(PDERR), "Enter its SKU.");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #pd"));
    // Saved as it was, a list SKU isn't pinned as typed (the review of 1.9.168): nothing kept, and the list's correction shows.
    await page.click(`#main [data-rf="${K.A}"] .rf-sku-edit`);
    await page.waitForSelector(PD);
    assert.equal(await page.$eval(PD, (e) => e.value), "1010892074");
    t0 = (await toasts()).length;
    await page.click(PDGO);
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #pd"));
    await sleep(300);
    assert.deepEqual([(await toasts()).slice(t0), await settingsOf("raffleSkus")], [[], { [PK]: { sku: "", at: NOWW } }]);
    W.interests[0].sku = "1010892099";
    await ev(() => window.__t.refreshInterests(true));
    await until(async () => (await skus()).some((x) => x[0] === K.A && x[1] === "SKU 1010892099"), "the list's correction");
    W.interests[0].sku = "1010892074";
    await ev(() => window.__t.refreshInterests(true));
    await until(async () => (await skus()).some((x) => x[0] === K.A && x[1] === "SKU 1010892074"), "back");
    // The list's SKU can be changed here: one typed shows instead; taken off, the list's shows again.
    await page.click(`#main [data-rf="${K.A}"] .rf-sku-edit`);
    await page.waitForSelector(PD);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Change SKU");
    assert.deepEqual([await page.$eval(PD, (e) => e.value), (await text(".layer:not([inert]) .hint")).includes("This one is from your Interests list: a SKU you type here shows instead.")], ["1010892074", true]);
    await page.fill(PD, "88897899");
    t0 = (await toasts()).length;
    await page.click(PDGO);
    await until(async () => (await toasts()).length > t0, "saved");
    assert.deepEqual((await skus()).find((x) => x[0] === K.A), [K.A, "SKU 88897899", CH], "one typed wins over the list's");
    await page.click(`#main [data-rf="${K.A}"] .rf-sku-edit`);
    await page.waitForSelector(PD);
    assert.ok((await text(".layer:not([inert]) .hint")).includes("Leave it empty to show your Interests list's (1010892074) again."));
    await page.fill(PD, "");
    t0 = (await toasts()).length;
    await page.click(PDGO);
    await until(async () => (await toasts()).length > t0, "taken off");
    assert.equal((await toasts()).slice(t0)[0], "Took off the SKU you typed for Mega Evolution Elite Trainer Box: your Interests list's 1010892074 shows again");
    assert.deepEqual((await skus()).find((x) => x[0] === K.A), [K.A, "SKU 1010892074", CH]);
    await until(async () => JSON.stringify(await focused()) === JSON.stringify(["raffle-sku", "mega evolution elite trainer box"]), "the focus back on Change");
    // A typed SKU wins over the list's; one for a win whose email named no product is never asked.
    await ev(() => { const T = window.__t; T.S.settings.raffleSkus = { "mega evolution elite trainer box": { sku: "88897899", at: 1 } }; T.persist(); T.renderMain(); });
    assert.deepEqual((await skus()).find((x) => x[0] === K.A), [K.A, "SKU 88897899", CH]);
    await seed(Object.assign(SEED(), { aaaa00000000000000000d05: { v: 1, src: "own", p: "", due: T0(7, 10), tz: "CT", won: T0(6, 9), acct: "noname.sample@example.com", af: "to", ibx: "sample.inbox@example.com", pv: 1, at: T0(6, 9, 1) } }));
    assert.ok(!(await skus()).some((x) => x[0] === "aaaa00000000000000000d05"));
    await ev(() => { const T = window.__t; delete T.S.settings.raffleSkus; T.persist(); });
    W.interests = [];
    await ev(() => window.__t.refreshInterests(true));   // the page's copy of the list, emptied too
    await until(async () => (await ev(() => window.__t.interestItems().length)) === 0, "the list emptied");
    await seed(SEED());
  });

  await test("web: a win's two emails with no deadline found: listed until 2 days after the later one; the tick takes a row whose time passed off the view even after the sidebar counted it (1.9.168)", async () => {
    // Two emails of one win (one row: the same two-day bucket), the first's 2 days past at NOWW, the second's not.
    const N1 = Date.UTC(2026, 11, 5, 2), N2 = Date.UTC(2026, 11, 6, 2), TW = { v: 1, src: "own", p: "Sample Twin Box", due: 0, tz: "", acct: "nina.sample@example.com", af: "to", ibx: "nina.inbox@example.com", pv: 1 };
    await seed(Object.assign(SEED(), { aaaa00000000000000000d11: Object.assign({ won: N1, at: N1 + MIN }, TW), aaaa00000000000000000d12: Object.assign({ won: N2, at: N2 + MIN }, TW) }));
    await ev(() => { window.__t.quiet(); window.__t.raffleDropSeller(); });
    await view();
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    const twin = async () => (await rows()).find((r) => /^aaaa00000000000000000d1[12]$/.test(r.k || ""));
    const t = await twin();
    assert.ok(t, "listed: its later email is under 2 days old");
    assert.equal(t.due, "No deadline found in the email \u00b7 listed until Mon, Dec 7, 8 PM");
    // Past the later email's 2 days: the sidebar draws first (counting it), then the tick takes the row off the view.
    await page.clock.setFixedTime(N2 + 2 * DAY + MIN);
    await ev(() => window.__t.renderSide());
    assert.ok(await twin(), "still drawn: only the sidebar was");
    await ev(() => { window.__t.RAFFLE.tenAt = Date.now(); window.__t.raffleTick(); });
    assert.equal(await twin(), undefined, "the tick took it off");
    await page.clock.setFixedTime(NOWW);
    await seed(SEED());
  });

  await test("web: the keyboard's focus on a row whose deadline passes moves to the same control on the next row (1.9.168)", async () => {
    await seed(SEED());
    await ev(() => { window.__t.quiet(); window.__t.raffleDropSeller(); });
    await view();
    await page.click('#main [data-act="raffle-view"][data-id="date"]');
    await page.waitForFunction(() => window.__t.S.settings.raffleView === "date");
    await page.focus(`#main [data-rf="${K.A}"] [data-act="raffle-copy"]`);
    await page.clock.setFixedTime(NOWW + 6 * HOUR);   // K.A's deadline (10 AM) passes
    await ev(() => { window.__t.RAFFLE.tenAt = Date.now(); window.__t.raffleTick(); });
    assert.equal(await page.$(`#main [data-rf="${K.A}"]`), null);
    assert.deepEqual(await focused(), ["raffle-copy", K.F], "the next row's Copy email");
    await page.clock.setFixedTime(NOWW);
    await ev(() => { window.__t.raffleTick(); document.activeElement.blur(); });
  });

  await test("web: Target Raffle asks for the Interests list when it's drawn, at most every 10 minutes, so its SKUs follow the list (1.9.168)", async () => {
    await ev(() => { window.__t.UI.view = "orders"; window.__t.render(); });
    await until(() => ev(() => !window.__t.INTEREST.busy), "no ask out");
    await ev(() => { window.__t.INTEREST.at = 0; });   // the list last asked for over 10 minutes ago (by the page's own clock)
    const g0 = W.interestGets;
    await view();
    await until(() => W.interestGets > g0, "the list asked for");
    await until(() => ev(() => !window.__t.INTEREST.busy), "its answer");
    const g1 = W.interestGets;
    await ev(() => window.__t.renderMain());
    await sleep(400);
    assert.equal(W.interestGets, g1, "not again within 10 minutes");
  });

  await test("web: a new Target order a desktop waits on (rwait) is held here until that desktop's check lets it go (rck), 24 hours at most; one with no rwait as before (1.9.168)", async () => {
    const held = (o, extra) => ev(({ o, extra }) => { const T = window.__t, S = T.S, now = Date.now();
      if (extra && extra.stampAgo != null) S.settings.raffleChecked = { [T.stamp("sam.sample@gmail.com")]: now - extra.stampAgo };
      return T.raffleHeld(Object.assign({ id: "h1", store: "target", orderNo: "912000000000901", item: "Sample Web Tin", inbox: "sam.sample@gmail.com", sentTo: "sam.sample+t1@gmail.com", at: "2026-12-07", stage: "placed" }, o, { createdAt: now - o.createdAgo, rwait: o.rwaitAgo == null ? undefined : now - o.rwaitAgo }), now); }, { o, extra });
    assert.equal(await held({ createdAgo: HOUR, rwaitAgo: HOUR }, { stampAgo: 7 * HOUR }), true, "a desktop waits on it: held whatever the stamp");
    assert.equal(await held({ createdAgo: 23 * HOUR, rwaitAgo: 23 * HOUR }), true);
    assert.equal(await held({ createdAgo: 25 * HOUR, rwaitAgo: 25 * HOUR }), false, "24 hours at most");
    assert.equal(await held({ createdAgo: HOUR, rwaitAgo: HOUR, rck: NOWW }), false, "its check let it go");
    assert.equal(await held({ createdAgo: HOUR, rwaitAgo: HOUR, raffle: "d0000000000000000000beef" }), false, "a drawing purchase: kept apart anyway");
    assert.equal(await held({ createdAgo: HOUR, rwaitAgo: HOUR, buyerTold: { placed: 1 } }), false, "it went already");
    assert.equal(await held({ createdAgo: HOUR, rwaitAgo: HOUR, store: "pokemoncenter" }), false, "Target only");
    assert.equal(await held({ createdAgo: HOUR }, { stampAgo: HOUR }), true, "no rwait (a page before): while a desktop's stamp is under 6 hours old");
    assert.equal(await held({ createdAgo: HOUR }, { stampAgo: 7 * HOUR }), false);
    assert.equal(await held({ createdAgo: 3 * HOUR }, { stampAgo: HOUR }), false, "2 hours from when it was added");
    // The owner's web: a remembered address sends it only once its check lets it go.
    W.premium = { premium: true, owner: true };
    await ev((lic) => { const S = window.__t.S; S._local = Object.assign(S._local || {}, { lic }); window.__t.persist(); }, LIC);
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => window.__t.isPremiumOwner());
    await ev(({ b }) => { const T = window.__t, S = T.S, now = Date.now(), addr = "100 Sample St\nAustin, TX 78701", key = T.shareAddrKey(addr);
      S.orders = [{ id: "h1", store: "target", orderNo: "912000000000901", item: "Sample Web Tin", qty: "1", total: "$12.99", inbox: "sam.sample@gmail.com", sentTo: "sam.sample+t1@gmail.com", shipTo: "Sam Sample", shipAddr: addr,
        at: "2026-12-07", stage: "placed", createdAt: now - 3600000, updatedAt: now, rwait: now - 3600000, tracking: [] }];
      S.settings.buyerAddrs = { [key + "|" + b.id]: { key, id: b.id, name: b.name, addr, at: now - 2 * 86400000, set: now - 2 * 86400000 } };
      S.settings.raffleChecked = { [T.stamp("sam.sample@gmail.com")]: now - 7 * 3600000 };
      T.persist(); }, { b: BUYER });
    const s0 = W.shares.length;
    await ev(() => window.__t.reportSharedOrders());
    await sleep(400);
    assert.equal(W.shares.length, s0, "held: nothing sent");
    await ev(() => { const T = window.__t; T.S.orders[0].rck = Date.now(); T.persist(); });
    await ev(() => window.__t.reportSharedOrders());
    await until(() => W.shares.length > s0, "the share once its check let it go");
    assert.deepEqual([...new Set(W.shares.slice(s0).flatMap((x) => x.events.map((e) => e.orderNo)))], ["912000000000901"]);
    W.premium = { premium: false, owner: false };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => !window.__t.isPremiumOwner());
    await ev(() => { const S = window.__t.S; S.orders = []; delete S.settings.buyerAddrs; delete S.settings.raffleChecked; window.__t.persist(); });
  });

  await test("web: the words' contrast is 4.5:1 or more in all five themes; phones at 375 and 320 px scroll nowhere sideways", async () => {
    await seed(Object.assign(SEED(), { [K.E]: Object.assign(SEED()[K.E], { fold: "spam", unv: 1 }) }), { [K.A]: { at: NOWW, r: "sent", s: "x", pf: "Sam T3" } });   // a 1.9.167 result: never shown
    await ev(() => { const T = window.__t; T.S.settings.raffleSkus = { "mega evolution elite trainer box": { sku: "88897899", at: 1 } }; T.persist(); });   // a SKU to measure (1.9.168)
    W.hook = { set: true, posted: 3, masked: mask("https://discord.com/api/webhooks/1/sampleXYZW") };
    await ev(() => window.__t.loadRaffleHook());
    await ev(() => { window.__t.RAFFLE.fail = { "sample.inbox@example.com": { email: "sample.inbox@example.com", id: "nope", provider: "gmail", error: "x", at: 1 } }; });
    await view();
    assert.ok((await rows()).every((r) => !r.k || r.told === "") && !(await page.$("#main .rf-told")), "no Passed on line");
    const CONTRAST = (sel) => {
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
      return [...document.querySelectorAll(sel)].filter((el) => el.textContent.trim() && el.getClientRects().length).map((el) => ({ what: el.className + " " + el.textContent.trim().slice(0, 30), r: Math.round(ratio(rgba(getComputedStyle(el).color), bgOf(el)) * 100) / 100 }));
    };
    const SEL = "#main .view-sub, #main .rf-note, #main .rf-note .link, #main .rf-note strong, #main .p-kpi, #main .p-kpi strong, #main .rf-fail span, #main .rf-bar .o-sort-l, #main .rf-head-t, #main .rf-head-s, #main .rf-title, #main .rf-sub, #main .rf-sub b, #main .ppill, #main .rf-due, #main .rf-pick select, #main .rf-tools .btn, #main .rf-sku, #main .rf-addsku";
    // The pickers' line, a section minimized and Minimize all off, measured apart (a pick leaves fewer rows).
    const SEL2 = "#main .rf-filtered span, #main .rf-filtered strong, #main .rf-filtered .link, #main .rf-head-s, #main .rf-pick select, #main .rf-tools .btn";
    const lowest = {};
    for (const [name, attr] of [["default", null], ["light", "light"], ["space", "space"], ["space-light", "space-light"], ["space-blue", "space-blue"]]) {
      await ev((attr) => { const d = document.documentElement; if (attr) d.setAttribute("data-theme", attr); else d.removeAttribute("data-theme"); if (attr && /^space/.test(attr)) d.setAttribute("data-stars", ""); else d.removeAttribute("data-stars"); }, attr);
      const all = await page.evaluate(`(${CONTRAST})(${JSON.stringify(SEL)})`);
      // Own wins only since 1.9.168 (the seller's rows went), with the pickers and Minimize all and Maximize all.
      assert.ok(all.length >= 30 && ["All dates", "All products", "Minimize all", "Maximize all", "rf-sku SKU", "rf-addsku Add SKU", "A win leaves this list"].every((w) => all.some((x) => x.what.includes(w))), name + " " + JSON.stringify(all.map((x) => x.what)));
      assert.deepEqual(all.filter((x) => x.r < 4.5), [], name);
      await ev(() => { const T = window.__t; T.RAFFLE.day = "2026-12-06"; T.S.settings.raffleMin = { date: ["2026-12-05"] }; T.renderMain(); });
      const more = await page.evaluate(`(${CONTRAST})(${JSON.stringify(SEL2)})`);
      await ev(() => { const T = window.__t; T.RAFFLE.day = ""; T.S.settings.raffleMin = { date: [] }; T.renderMain(); });
      assert.ok(more.length >= 6 && more.some((x) => /rf-filtered|Showing/.test(x.what)), name + " " + JSON.stringify(more.map((x) => x.what)));
      assert.deepEqual(more.filter((x) => x.r < 4.5), [], name + " (pickers)");
      lowest[name] = Math.min(...all.map((x) => x.r), ...more.map((x) => x.r));
    }
    // The sample posts are Discord's own dark look, whatever the theme.
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#s-raffle .rf-dc");
    const dc = await page.evaluate(`(${CONTRAST})(${JSON.stringify("#s-raffle .rf-dc-n, #s-raffle .rf-dc-bot, #s-raffle .rf-dc-t, #s-raffle .rf-dc-fn, #s-raffle .rf-dc-fv, #s-raffle .rf-dc-ts, #s-raffle .rf-dc-foot")})`);
    assert.deepEqual(dc.filter((x) => x.r < 4.5), []);
    console.log("    (lowest: " + Object.entries(lowest).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ") + `; the sample posts ${Math.min(...dc.map((x) => x.r)).toFixed(2)})`);
    await ev(() => { const d = document.documentElement; d.removeAttribute("data-theme"); d.removeAttribute("data-stars"); });
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 740 });
      for (const v of ["raffle", "settings-view"]) {
        await ev((v) => { window.__t.UI.view = v; window.__t.render(); }, v);
        await page.waitForSelector(v === "raffle" ? "#main .rf-list" : "#s-raffle");
        if (v === "settings-view") await ev(() => document.getElementById("s-raffle").scrollIntoView());
        assert.ok(await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${width} px, ${v}: ${await ev(() => document.documentElement.scrollWidth)}`);
        if (v === "raffle") {
          // The pill and its due line on a row of their own, under the title, inside the card.
          const box = await page.$eval(`#main [data-rf="${K.E}"]`, (e) => { const r = e.getBoundingClientRect(), p = e.querySelector("[data-rf-due]").getBoundingClientRect(), t = e.querySelector(".rf-title").getBoundingClientRect(); return { r: [r.left, r.right], p: [p.left, p.right, p.top], t: t.bottom }; });
          assert.ok(box.p[0] >= box.r[0] && box.p[1] <= box.r[1] && box.p[2] >= box.t, JSON.stringify(box));
          // The two pickers share a row, each inside the page, with Minimize all and Maximize all under them, whole.
          const bar = await page.$$eval("#main .rf-pick, #main .rf-tools .btn", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), e.scrollWidth <= e.clientWidth + 1]; }));
          assert.equal(bar.length, 4);
          assert.ok(bar.every(([l, r]) => l >= 0 && r <= width), JSON.stringify(bar));
          assert.equal(bar[0][2], bar[1][2], "the pickers on one row: " + JSON.stringify(bar));
          assert.ok(bar[2][2] > bar[0][2] && bar[2][2] === bar[3][2] && bar[2][3] && bar[3][3], "the buttons under them, whole: " + JSON.stringify(bar));
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await ev(() => { window.__t.RAFFLE.fail = {}; });
  });
  await page.context().close();
  console.log(`  (${passed} so far)`);

  // ======================== 3. Chromium, the desktop app ========================
  // window.pvDesktop as desktop 16 (findRaffleWins) or 15 (none), and the license as an installed FAFO keeps it (once per tab, so
  // a reload keeps what the page did with it). The stub's mailboxes (__desk.mail, by the address a mail server reads) answer a
  // call as desktop 16 does: newest first, what came within cfg.days; a win when its id isn't in opts.skip, else skipped with its
  // folder's kind; 200 at most (then partial). An answer queued for the inbox (__desk.byId) or for any call (__desk.answers)
  // answers instead, over a plain ok with every field. __desk.hold keeps each call waiting until __desk.release().
  const DESK_INIT = (o) => {
    try { if (!sessionStorage.getItem("rf-seeded")) { localStorage.setItem("pv-license", JSON.stringify({ key: o.lic, list: null, src: "gh", checkedAt: 0 })); sessionStorage.setItem("rf-seeded", "1"); } } catch (e) {}
    const none = async () => null, noop = () => {};
    const mk = (e) => { e = String(e || "").trim().toLowerCase(); const at = e.lastIndexOf("@"); let l = e.slice(0, at).replace(/\+.*$/, ""), d = e.slice(at + 1); if (d === "gmail.com" || d === "googlemail.com") { l = l.replace(/\./g, ""); d = "gmail.com"; } return l + "@" + d; };
    const D = window.__desk = { mk, calls: [], answers: [], byId: {}, mail: {}, hold: false, release: null, waiting: [], syncs: [], emails: {} };
    window.pvDesktop = { version: o.v, onSyncProgress: noop, onUpdateStatus: noop, updateInfo: none, checkForUpdates: none, setUpdateSource: none,
      restartToUpdate: none, appReady: noop, focusApp: noop, attention: async () => {}, scanPromos: none, trashPromos: none, rescueSpam: none,
      listSpam: none, spamToInbox: none, trashOrderMail: none, testInbox: none, findOrderMail: none, forwardMail: none,
      // An email sync answers the order emails a test queued for that inbox (__desk.emails[id]), once.
      syncInbox: async (cfg) => { D.syncs.push(cfg.id); const em = D.emails[cfg.id] || []; delete D.emails[cfg.id]; return { ok: true, emails: em, scanned: em.length }; } };
    if (o.v < 16) return;
    window.pvDesktop.findRaffleWins = async (cfg, opts) => {
      const call = { cfg: JSON.parse(JSON.stringify(cfg)), opts: JSON.parse(JSON.stringify(opts)), wins: [] };
      D.calls.push(call);
      // Held calls wait in order: release() lets the oldest go (null once none waits); a test can let any go from waiting.
      if (D.hold) await new Promise((r) => { D.waiting.push(r); D.release = () => { const f = D.waiting.shift(); if (!D.waiting.length) D.release = null; if (f) f(); }; });
      const out = { ok: true, wins: [], skipped: [], known: 0, scanned: 0, partial: false, boxes: ["INBOX", "[Gmail]/Spam", "[Gmail]/Trash"], missed: [], checked: [], fallback: [] };
      const q = D.byId[cfg.id], a = q && q.length ? q.shift() : D.answers.length ? D.answers.shift() : null;
      if (a && a.throw) throw new Error(a.throw);
      if (a) Object.assign(out, a);
      else {
        const skip = new Set(opts.skip), from = Date.now() - cfg.days * 86400000;
        const list = (D.mail[mk(cfg.email)] || []).filter((e) => e.at >= from).sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1));
        const fresh = list.filter((e) => !skip.has(e.id));
        Object.assign(out, { wins: fresh.slice(0, 200), partial: fresh.length > 200, scanned: list.length,
          skipped: list.filter((e) => skip.has(e.id)).map((e) => ({ id: e.id, kind: e.kind, verified: e.verified })) });
        out.known = out.skipped.length;
      }
      call.wins = out.wins.map((e) => e.id);
      return JSON.parse(JSON.stringify(out));
    };
  };
  Object.assign(W, { premium: { premium: false, owner: false }, raffles: [], rafflesStatus: 200, gets: [], hook: { set: false }, hookWait: 0, posts: [], postAnswer: null,
    postStatus: 200, accounts: [], accountsGets: 0, senderGets: 0, mine: [], mineAnswer: null, alertPosts: [], alertHold: null, shares: [], interests: [], vault: { rev: 1, created: 777, record: null, wait: 0, gets: [], puts: 0 } });
  let CLOCK = NOWW;
  const tick = async (ms) => { CLOCK += ms; await page.clock.setFixedTime(CLOCK); };
  const DUE8 = Date.UTC(2026, 11, 8, 16, 0);   // Tue, Dec 8, 10 AM CT
  const hx = (n) => "d" + n.toString(16).padStart(23, "0");
  // A win email in a mailbox of the stub, as desktop 16 returns one: its id, when it came, the To, the product, the deadline.
  const dmail = (n, o) => winMail(Object.assign({ id: hx(n), uid: 100 + n, at: o.at, date: new Date(o.at).toISOString(), to: [o.to || "sam.sample+t1@gmail.com"],
    deliveredTo: ["samsample@gmail.com"], text: "You were selected in the drawing!", plain: "",
    preheader: `You have until ${o.until || "Dec 8 at 10am CT"} to complete your purchase for ${o.p || "Sample Booster Bundle"}` }, o.x || {}));
  const callsNow = () => ev(() => window.__desk.calls.length);
  const callsFrom = (n) => ev((n) => JSON.parse(JSON.stringify(window.__desk.calls.slice(n))), n);
  const errToasts = () => ev(() => window.__errToasts.slice());
  const idle = () => until(() => ev(() => { const T = window.__t; return !T.RAFFLE.running && !T.RAFFLE.busy && T.RAFFLE_CHECKING.size === 0 && !T.RAFFLE.queue.length && !T.RAFFLE.want.has("check"); }), "the checks", 20000);
  const setMail = (email, list) => ev(({ email, list }) => { const D = window.__desk; D.mail[D.mk(email)] = list; }, { email, list });
  const addMail = (email, list) => ev(({ email, list }) => { const D = window.__desk, k = D.mk(email); D.mail[k] = (D.mail[k] || []).concat(list); }, { email, list });
  const answer = (list, id) => ev(({ list, id }) => { if (id) window.__desk.byId[id] = list; else window.__desk.answers = list; }, { list, id });
  // An email sync of the inbox (6 minutes after the last, as its mailbox's check waits 5), then its check: what the stub was asked.
  const synced = async (id, wait = 6 * MIN) => {
    if (wait) await tick(wait);
    const n = await callsNow();
    await ev((id) => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === id), true), id);
    await idle();
    return callsFrom(n);
  };
  const ibx = (id) => ev((id) => JSON.parse(JSON.stringify(window.__t.S.inboxes.find((i) => i.id === id))), id);
  const seedD = (map, told) => ev(({ map, told }) => { const S = window.__t.S; S.settings.raffleWins = map; S.settings.raffleTold = told || {}; window.__t.persist(); }, { map, told });
  const putWins = (map) => ev((map) => { const S = window.__t.S; S.settings.raffleWins = Object.assign({}, S.settings.raffleWins, map); window.__t.persist(); }, map);
  const INB = (id, email) => { const g = /@gmail\.com$/i.test(email); return { id, email, password: "sample-app-pw", host: g ? "imap.gmail.com" : "imap.example.com", port: 993, provider: g ? "gmail" : "custom", auto: false }; };
  const addInbox = (ib) => ev((ib) => { window.__t.S.inboxes.push(ib); window.__t.persist(); }, ib);
  const AUTH = "Sign-in failed. Use an app password, not your normal password, and check the email address.";
  // Check inboxes with an inbox: [off while it runs (aria-disabled), its words]. Never disabled, which drops a keyboard's focus.
  const checkBtn = () => page.$eval('#main [data-act="raffle-check"]', (b) => { if (b.disabled) throw new Error("Check inboxes is disabled: a keyboard's focus would drop to the page"); return [b.getAttribute("aria-disabled") === "true", b.textContent.trim()]; });
  const deskOpen = async (v) => {
    ({ page } = await context({ init: DESK_INIT, arg: { v, lic: LIC } }));
    CLOCK = NOWW;
    await page.clock.setFixedTime(CLOCK);
    await page.goto("https://app.fafoaco.com/");
    await page.waitForFunction(() => window.__t && window.__t.DESK === true);
    await page.waitForSelector("#lic-retry, #lic-key");
    await ev(() => window.__t.renderLock());
    await page.waitForSelector("#pw2");
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
    await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
    await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
    await ev(() => { window.__t.quiet(); window.__t.S.settings.autoLockMin = 0; window.__t.persist(); });
  };
  // Unlocks again (the lock screen opens as soon as the password is typed).
  const deskUnlock = async () => {
    await page.fill("#pw1", PW);
    await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
    await ev(() => window.__t.quiet());
  };
  // Sync on, with the pretend copy, and a first round that sends this vault (and any round that follows it).
  const syncOnNow = async () => {
    W.vault = { rev: 1, created: 777, record: null, wait: 0, gets: [], puts: 0 };
    await ev((lic) => { const S = window.__t.S, L = S._local || {}; S._local = Object.assign(L, { on: true, lic, vid: 777, rev: 1, base: {}, seen: {}, mt: L.mt || {} }); window.__t.persist(); }, LIC);
    await ev(() => window.__t.syncRun());
    await until(async () => W.vault.puts >= 1 && !(await ev(() => window.__t.SYNC.busy)), "the first round");
    await sleep(1800);
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the rounds after it");
  };

  await deskOpen(16);
  await test("desktop 16: no inbox yet: Add an inbox first, Check inboxes off, and pressed anyway a red toast", async () => {
    assert.equal(await ev(() => window.__t.CAN_RAFFLE), true);
    await view();
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won · not checked yet");
    assert.deepEqual(await page.$eval('#main [data-act="raffle-check"]', (b) => [b.disabled, b.title, b.textContent.trim(), b.className, !!b.querySelector("svg")]), [true, "Add an inbox first", "Check inboxes", "btn btn-primary", true]);
    assert.equal(await text("#main .empty h2"), "Add an inbox first");
    assert.equal(await text("#main .empty p"), "FAFO looks for Target's drawing emails in the inboxes you set up on Store logins.");
    assert.equal(await text('#main .empty [data-act="view"][data-id="logins"]'), "Go to Store logins");
    await ev(() => window.__t.raffleCheckAll());
    await until(async () => (await errToasts()).includes("Add an inbox first: Store logins, then Add inbox."), "the red toast");
    assert.equal(await callsNow(), 0);
  });

  await test("desktop 16: an email sync checks its mailbox: the page's rules, 60 days then 3, skip, raffleOk on this computer only, the shared stamp at most hourly", async () => {
    await addInbox(INB("ibA", "sam.sample@gmail.com"));
    await setMail("sam.sample@gmail.com", [dmail(1, { at: CLOCK - HOUR })]);
    const n0 = (await notes()).length, t0 = (await toasts()).length;
    const c1 = await synced("ibA", 0);
    assert.equal(c1.length, 1);
    assert.deepEqual(c1[0].cfg, { id: "ibA", email: "sam.sample@gmail.com", password: "sample-app-pw", host: "imap.gmail.com", port: 993, days: 60 });
    assert.deepEqual(c1[0].opts, { rules: await ev(() => window.__t.RAFFLE_RULES), skip: [] });
    assert.deepEqual(c1[0].wins, [hx(1)]);
    assert.deepEqual((await wins())[hx(1)], { v: 1, src: "own", p: "Sample Booster Bundle", due: DUE8, tz: "CT", won: CLOCK - HOUR, acct: "sam.sample+t1@gmail.com", af: "to", ibx: "sam.sample@gmail.com", pv: 1, at: CLOCK });
    const RK = await ev(() => window.__t.RAFFLE_RULES_KEY), stamp = await ev(() => window.__t.stamp("sam.sample@gmail.com"));
    assert.deepEqual((await ibx("ibA")).raffleOk, { at: CLOCK, k: RK, b: "samsample@gmail.com" });
    const sent = await ev(() => JSON.parse(JSON.stringify(window.__t.syncPayloadState(window.__t.S))));
    assert.ok(sent.inboxes.length === 1 && !("raffleOk" in sent.inboxes[0]), "raffleOk stays on this computer");
    assert.deepEqual(sent.settings.raffleChecked, { [stamp]: CLOCK }, "the stamp every device sees");
    assert.deepEqual((await notes()).slice(n0), [{ title: "You won Target's drawing", body: "Sample Booster Bundle " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", tag: "pv-raffle" }]);
    assert.ok((await toasts()).slice(t0).includes("You won Target's drawing: Sample Booster Bundle " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT"));
    await view();
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won " + cp(0xb7) + " checked just now");
    assert.deepEqual((await kpis()).find(([l]) => l === "Inboxes checked"), ["Inboxes checked", "1 of 1", false]);
    assert.deepEqual(await checkBtn(), [false, "Check inboxes"]);
    // Another sync within 5 minutes of the check: none.
    assert.deepEqual(await synced("ibA", 4 * MIN), [], "within 5 minutes");
    // The mailbox saved twice (a dot and +tag version): one check, raffleOk on both, 3 days back, what's here in skip.
    await addInbox(INB("ibA2", "Sam.Sample+t2@gmail.com"));
    await addMail("sam.sample@gmail.com", [dmail(2, { at: CLOCK - 30 * MIN, p: "Sample Mini Tin" })]);
    await tick(2 * MIN);
    const n = await callsNow();
    await ev(async () => { const T = window.__t; for (const id of ["ibA", "ibA2"]) await T.syncOneInbox(T.S.inboxes.find((i) => i.id === id), true); });
    await idle();
    const c2 = await callsFrom(n);
    assert.equal(c2.length, 1, "one check for the mailbox");
    assert.equal(c2[0].cfg.days, 3);
    assert.deepEqual(c2[0].opts.skip, [hx(1)]);
    assert.deepEqual(c2[0].wins, [hx(2)]);
    for (const id of ["ibA", "ibA2"]) assert.deepEqual((await ibx(id)).raffleOk, { at: CLOCK, k: RK, b: "samsample@gmail.com" }, id);
    assert.deepEqual(await settingsOf("raffleChecked"), { [stamp]: NOWW }, "6 minutes newer: the stamp stays");
    const c3 = await synced("ibA", 55 * MIN);
    assert.equal(c3.length, 1);
    assert.deepEqual(await settingsOf("raffleChecked"), { [stamp]: CLOCK }, "an hour newer: it moves");
  });

  await test("desktop 16: partial answers: up to 3 calls while one adds or changes something; a folder it couldn't open doesn't hold raffleOk back; a failed check says why", async () => {
    // A win in Spam the mail provider didn't confirm: kept with its warning.
    await answer([{ wins: [dmail(3, { at: CLOCK - 20 * MIN, p: "Sample Spam Tin", x: { kind: "spam", folder: "[Gmail]/Spam", verified: "" } })] }]);
    await synced("ibA");
    let w = await wins();
    assert.deepEqual([w[hx(3)].fold, w[hx(3)].unv], ["spam", 1]);
    await view();
    assert.equal((await rows()).find((r) => r.k === hx(3)).sub, "Won by sam.sample+t1@gmail.com " + cp(0xb7) + " in sam.sample@gmail.com " + cp(0xb7) + " found in Spam (your mail provider didn't confirm it's from Target)");
    const ok0 = (await ibx("ibA")).raffleOk.at, ch0 = await settingsOf("raffleChecked");
    // Partial: another call while the last added or changed something (the second only moves the Spam win to the Inbox); 3 at most.
    await answer([{ partial: true, wins: [dmail(4, { at: CLOCK - 10 * MIN, p: "Sample Pin Collection" })] },
      { partial: true, skipped: [{ id: hx(3), kind: "main", verified: "" }] },
      { partial: true, wins: [dmail(5, { at: CLOCK - 9 * MIN, p: "Sample Sticker Box" })] },
      { wins: [dmail(6, { at: CLOCK - 8 * MIN, p: "Sample Deck Box" })] }]);
    const c = await synced("ibA");
    await answer([]);
    assert.equal(c.length, 3);
    w = await wins();
    assert.ok(w[hx(4)] && w[hx(5)] && !w[hx(6)]);
    assert.deepEqual([w[hx(3)].fold, w[hx(3)].unv], [undefined, undefined], "out of Spam: its folder and its warning go");
    assert.equal((await ibx("ibA")).raffleOk.at, ok0, "a partial check isn't one that went through");
    assert.deepEqual(await settingsOf("raffleChecked"), ch0);
    await answer([{ missed: [{ folder: "[Gmail]/Spam", error: "Couldn't open the folder." }] }]);
    await synced("ibA");
    assert.equal((await ibx("ibA")).raffleOk.at, CLOCK, "a folder it couldn't open doesn't hold it back");
    // Refused: its words, with Fix password; one that throws; then one that works.
    await answer([{ ok: false, partial: true, error: AUTH }]);
    await synced("ibA");
    await view();
    assert.equal(await text("#main .rf-fail > span"), "Couldn't check sam.sample@gmail.com: the email or app password was refused.");
    assert.deepEqual(await page.$eval("#main .rf-fail button", (b) => [b.className, b.dataset.act, b.dataset.id, b.textContent]), ["link", "edit-inbox", "ibA", "Fix password"]);
    assert.equal((await ibx("ibA")).raffleOk.at, CLOCK - 6 * MIN, "a failed check isn't one that went through");
    await answer([{ throw: "IPC failed" }]);
    await synced("ibA");
    await view();
    assert.equal(await text("#main .rf-fail > span"), "Couldn't check sam.sample@gmail.com: The check stopped unexpectedly.");
    assert.equal(await page.$("#main .rf-fail button"), null);
    await synced("ibA");
    await view();
    assert.equal(await page.$("#main .rf-fail"), null);
  });

  await test("desktop 16: notifications: once per win, none for another email about a win already here; a win already past none (1.9.168: it isn't listed), after an email sync", async () => {
    // The open wins earlier tests announced aren't on this test's notification list.
    await ev(() => { window.__t.RAFFLE.told = []; });
    const n0 = (await notes()).length;
    let t0 = (await toasts()).length;
    await addMail("sam.sample@gmail.com", [dmail(7, { at: CLOCK - 2 * DAY, until: "Dec 5 at 10am CT", p: "Sample Past Tin" })]);
    await synced("ibA");
    assert.equal((await notes()).length, n0);
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing/.test(x)), [], "no notice for a win already past");
    assert.ok((await wins())[hx(7)], "kept, unseen, so the next check doesn't add it again");
    // Two emails about one new win, and another email about a win already here: one notification.
    t0 = (await toasts()).length;
    await addMail("sam.sample@gmail.com", [dmail(8, { at: CLOCK - 5 * MIN, p: "Sample Night Collection" }), dmail(9, { at: CLOCK - 4 * MIN, p: "Sample Night Collection" }), dmail(10, { at: CLOCK - 3 * MIN })]);
    const c = await synced("ibA");
    assert.deepEqual(c[0].wins.slice().sort(), [hx(8), hx(9), hx(10)]);
    assert.deepEqual((await notes()).slice(n0), [{ title: "You won Target's drawing", body: "Sample Night Collection " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", tag: "pv-raffle" }]);
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing/.test(x)), ["You won Target's drawing: Sample Night Collection " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT"]);
    // Check inboxes counts its own, the open ones (1.9.168: a past win isn't listed): a past win found there is no new win.
    t0 = (await toasts()).length;
    await addMail("sam.sample@gmail.com", [dmail(11, { at: CLOCK - DAY, until: "Dec 6 at 10am CT", p: "Sample Past Box" })]);
    await view();
    await page.click('#main [data-act="raffle-check"]');
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x)), ["Checked 1 inbox: no new wins"]);
    assert.ok((await wins())[hx(11)], "kept, unseen");
    assert.equal((await notes()).length, n0 + 1);
    assert.match(await text("#main p.rf-note:not(.rf-hook-line)"), /^FAFO looks in each inbox you've set up for Target's /);
    // Another email about a win already here (hx(10)'s: the same To, product and deadline, another id): no new win, as no
    // notification says either (the toast counts as raffleNotify does).
    const winRows = async () => (await rows()).filter((r) => r.k).length, wins0 = (await kpis()).find(([l]) => l === "Wins"), rows0 = await winRows();
    t0 = (await toasts()).length;
    await addMail("sam.sample@gmail.com", [dmail(12, { at: CLOCK - 2 * MIN })]);
    await page.click('#main [data-act="raffle-check"]');
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
    assert.ok((await wins())[hx(12)], "the email is kept");
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x)), ["Checked 1 inbox: no new wins"]);
    assert.equal((await notes()).length, n0 + 1);
    assert.equal(await winRows(), rows0);
    assert.deepEqual((await kpis()).find(([l]) => l === "Wins"), wins0);
    // A new win and another email about one already here: one new win, one notification.
    t0 = (await toasts()).length;
    await addMail("sam.sample@gmail.com", [dmail(13, { at: CLOCK - MIN, p: "Sample Holiday Tin" }), dmail(14, { at: CLOCK - MIN, p: "Sample Night Collection" })]);
    await page.click('#main [data-act="raffle-check"]');
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
    assert.ok((await wins())[hx(13)] && (await wins())[hx(14)]);
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x)), ["You won Target's drawing: Sample Holiday Tin " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", "Checked 1 inbox: 1 new win"]);
    // The notification replaces the last (one tag), so it lists the earlier open win too, the newest first; the toast names the new one.
    assert.deepEqual((await notes()).slice(n0 + 1), [{ title: "2 Target drawing wins", body: "Sample Holiday Tin " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT\nSample Night Collection " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", tag: "pv-raffle" }]);
    assert.equal(await winRows(), rows0 + 1);
    assert.deepEqual((await kpis()).find(([l]) => l === "Wins"), ["Wins", String(+wins0[1] + 1), false]);
  });

  await test("desktop 16: Check inboxes: off while it runs, its progress, a copy that can't sign in then the next, the toast, wins left and folders it couldn't open", async () => {
    await addInbox(INB("ibB", "pat@example.com"));
    await setMail("pat@example.com", [dmail(20, { at: CLOCK - 2 * HOUR, to: "pat.t2@example.com", p: "Sample Mini Tin", x: { deliveredTo: ["pat@example.com"] } })]);
    // ibA is the copy whose last sync is the latest, so it's tried first; it can't sign in, so its other copy is tried.
    await ev((t) => { const S = window.__t.S; S.inboxes.find((i) => i.id === "ibA").lastSync = t; S.inboxes.find((i) => i.id === "ibA2").lastSync = t - 60000; window.__t.persist(); }, CLOCK);
    await answer([{ ok: false, partial: true, error: AUTH }], "ibA");
    await ev(() => { window.__desk.hold = true; });
    await view();
    const t0 = (await toasts()).length, n = await callsNow();
    await page.click('#main [data-act="raffle-check"]');
    const held = (k) => until(async () => (await callsNow()) >= n + k && (await ev(() => !!window.__desk.release)), "call " + k);
    await held(1);
    assert.deepEqual(await checkBtn(), [true, "Checking" + cp(0x2026)]);
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won " + cp(0xb7) + " checking" + cp(0x2026));
    assert.equal(await text("#rf-progress"), "Checking 1 of 2: sam.sample@gmail.com");
    await ev(() => window.__desk.release());
    await held(2);
    assert.equal(await text("#rf-progress"), "Checking 1 of 2: sam.sample@gmail.com", "its other copy");
    await ev(() => window.__desk.release());
    await held(3);
    assert.equal(await text("#rf-progress"), "Checking 2 of 2: pat@example.com");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "the toast");
    assert.deepEqual((await callsFrom(n)).map((x) => x.cfg.id), ["ibA", "ibA2", "ibB"]);
    assert.deepEqual((await toasts()).slice(t0).filter((x) => x.startsWith("Checked")), ["Checked 2 inboxes: 1 new win"]);
    assert.equal(await page.$("#main .rf-fail"), null, "its other copy went through");
    assert.equal(await page.$("#rf-progress"), null);
    assert.deepEqual(await checkBtn(), [false, "Check inboxes"]);
    assert.ok((await wins())[hx(20)]);
    assert.deepEqual((await kpis()).find(([l]) => l === "Inboxes checked"), ["Inboxes checked", "2 of 2", false]);
    // Every copy of one mailbox refused, and the other's wins not all read and a folder it couldn't open: named, not red.
    const press = async () => { const t = (await toasts()).length; await page.click('#main [data-act="raffle-check"]'); await until(async () => (await toasts()).slice(t).some((x) => x.startsWith("Checked")), "the toast"); return (await toasts()).slice(t).filter((x) => x.startsWith("Checked")); };
    await answer([{ ok: false, partial: true, error: AUTH }], "ibA");
    await answer([{ ok: false, partial: true, error: AUTH }], "ibA2");
    await answer([{ partial: true, missed: [{ folder: "Junk", error: "Couldn't open the folder." }] }], "ibB");
    let e0 = (await errToasts()).length;
    assert.deepEqual(await press(), ["Checked 1 of 2 inboxes: no new wins. Couldn't check sam.sample@gmail.com"]);
    assert.equal((await errToasts()).length, e0, "not red: one inbox was checked");
    assert.deepEqual(await texts("#main .rf-fail > span"), ["Couldn't check Sam.Sample+t2@gmail.com: the email or app password was refused.",
      "Some wins in pat@example.com weren't read yet: press Check inboxes again.", "Couldn't check Junk in pat@example.com"]);
    // None could be checked: red.
    for (const id of ["ibA", "ibA2", "ibB"]) await answer([{ ok: false, partial: true, error: AUTH }], id);
    e0 = (await errToasts()).length;
    assert.deepEqual(await press(), ["Checked 0 of 2 inboxes: no new wins. Couldn't check sam.sample@gmail.com, pat@example.com"]);
    assert.equal((await errToasts()).length, e0 + 1);
    assert.deepEqual(await press(), ["Checked 2 inboxes: no new wins"]);
    assert.equal(await page.$("#main .rf-fail"), null);
    // Pressed with Enter: the focus stays on it through every redraw (its start, each mailbox's, the end); off while it runs,
    // looking as disabled did, and a press meanwhile starts nothing.
    await ev(() => { window.__desk.hold = true; });
    const t1 = (await toasts()).length, n1 = await callsNow();
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(async () => (await callsNow()) > n1 && (await ev(() => !!window.__desk.release)), "the first call");
    assert.deepEqual(await checkBtn(), [true, "Checking" + cp(0x2026)]);
    assert.deepEqual(await page.$eval('#main [data-act="raffle-check"]', (b) => [getComputedStyle(b).opacity, getComputedStyle(b).cursor]), ["0.5", "not-allowed"]);
    assert.deepEqual(await focused(), ["raffle-check", ""]);
    await page.keyboard.press("Enter");
    await ev(() => window.__desk.release());
    await until(async () => (await callsNow()) > n1 + 1 && (await ev(() => !!window.__desk.release)), "the second call");
    assert.deepEqual(await focused(), ["raffle-check", ""]);
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await until(async () => (await toasts()).slice(t1).some((x) => x.startsWith("Checked")), "the toast");
    // Longer than raffleCheckAll's 250 ms wait for a mailbox another check holds: a second run would have toasted and called by
    // now (the review of 1.9.167: without this, a raffleCheckAll with no busy guard still passed).
    await sleep(1000);
    assert.deepEqual((await toasts()).slice(t1).filter((x) => x.startsWith("Checked")), ["Checked 2 inboxes: no new wins"]);
    assert.equal(await callsNow(), n1 + 2, "one run: the press while it ran started nothing");
    assert.deepEqual(await checkBtn(), [false, "Check inboxes"]);
    assert.deepEqual(await focused(), ["raffle-check", ""]);
    await ev(() => document.activeElement.blur());
  });

  await test("desktop 16: locking while a check runs writes nothing", async () => {
    await addMail("sam.sample@gmail.com", [dmail(21, { at: CLOCK - HOUR, p: "Sample Lock Tin" })]);
    const state = () => ev(() => { const S = window.__t.S; return JSON.stringify([S.settings.raffleWins, S.settings.raffleChecked, S.inboxes.map((i) => i.raffleOk)]); });
    const before = await state(), n = await callsNow(), n0 = (await notes()).length, t0 = (await toasts()).length;
    await ev(() => { window.__desk.hold = true; });
    await view();
    await page.click('#main [data-act="raffle-check"]');
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "the call");
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await sleep(400);
    await deskUnlock();
    assert.equal(await state(), before);
    assert.equal((await notes()).length, n0);
    assert.ok(!(await toasts()).slice(t0).some((x) => /drawing|Checked/.test(x)));
    assert.equal(await callsNow(), n + 1, "and no other call");
  });

  // ---- The owner's FAFO (it sends order alerts): its wins stay here, from 1.9.168
  const own = (o) => Object.assign({ v: 1, src: "own", p: "Sample Booster Bundle", due: DUE8, tz: "CT", won: CLOCK - 3 * HOUR, acct: "sam.sample+t1@gmail.com", af: "to", ibx: "sam.sample@gmail.com", pv: 1, at: CLOCK - 3 * HOUR + MIN }, o);
  const G = (n) => hx(300 + n);
  await test("desktop 16, the owner's FAFO: wins on accounts it gave out stay here: no POST /raffles, no Passed on line or Sent to buyers count, whatever 1.9.167 wrote", async () => {
    assert.deepEqual(W.gets, [], "as a buyer's desktop until now, it never asked for the seller's wins (GET /raffles)");
    W.premium = { premium: true, owner: true };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => window.__t.isPremiumOwner());
    W.accounts = [{ email: "Sam.Sample+t1@gmail.com", store: "target" }, { email: "Pat.T2@example.com", store: "target" }];
    await ev(() => { window.__desk.mail = {}; });
    const pat = { acct: "pat.t2@example.com", ibx: "pat@example.com" };
    const map = { [G(1)]: own({}), [G(7)]: own(Object.assign({ p: "Sample Tin", won: CLOCK - 5 * HOUR, at: CLOCK - 5 * HOUR + MIN }, pat)) };
    // A 1.9.167 copy of this FAFO had passed G(1) on to a buyer, and asked about G(7) with an account the worker didn't know.
    await ev(({ map, since, now }) => { const T = window.__t, S = T.S; S.settings.raffleWins = map;
      S.settings.raffleTold = { [Object.keys(map)[0]]: { at: now, r: "sent", s: "abc", pf: "Sam T3" }, [Object.keys(map)[1]]: { at: now, r: "unknown", s: "def" } };
      S.settings.orderAlerts = { on: true, since }; T.OALERT.accounts = null; T.persist(); }, { map, since: CLOCK - 20 * DAY, now: CLOCK });
    const p0 = W.posts.length;
    // What ran 1.9.167's report: a tick past 10 minutes, and a check that found a win on an account it gave out.
    await tick(11 * MIN);
    await ev(() => window.__t.raffleTick());
    await addInbox(INB("ibS", "seller.box@example.com"));
    await setMail("seller.box@example.com", [dmail(31, { at: CLOCK - 30 * MIN, to: "pat.t2@example.com", p: "Sample New Collection", x: { deliveredTo: ["seller.box@example.com"] } })]);
    await synced("ibS");
    assert.ok((await wins())[hx(31)], "the new win is here");
    await sleep(3500);
    assert.equal(W.posts.length, p0, "no POST /raffles");
    await view();
    const rs = await rows();
    assert.deepEqual(rs.filter((r) => r.k).map((r) => r.k).sort(), [G(1), G(7), hx(31)].sort());
    assert.ok(rs.every((r) => !r.k || r.told === ""), "no Passed on line");
    assert.deepEqual((await kpis()).map(([l]) => l), ["Wins", "Products", "Inboxes checked"]);
    assert.ok((await text("#main .rf-note")).endsWith("Wins stay in your FAFO: none go to a buyer's FAFO, even on an account you gave them. A win leaves this list once its deadline passes."), await text("#main .rf-note"));
    assert.doesNotMatch(await page.$eval("#main", (e) => e.innerText), /Passed on|Sent to buyers|Sam T3|seller gave you|Order alerts for buyers/);
    // What 1.9.167 wrote: the result saying a win was passed on becomes kept (no buyer's profile), the other stays as it was.
    assert.deepEqual(Object.values(await settingsOf("raffleTold")).map((t) => [t.r, t.pf || null]).sort(), [["kept", null], ["unknown", null]]);
    // Settings → Order alerts for buyers no longer says the wins go to buyers.
    await page.click('#side [data-id="settings-view"]');
    await page.waitForSelector("#s-raffle");
    const oa = await page.$$eval(".set-body section", (l) => l.map((x) => x.innerText).filter((t) => /Order alerts for buyers/.test(t)));
    assert.equal(oa.length, 1);
    assert.match(oa[0], /When an order is placed on an account you gave out, the buyer who has it gets an alert in their FAFO/);
    assert.doesNotMatch(oa[0], /drawing/i);
    await view();
  });


  // The owner: "For raffles, don't send invoice or wins to any buyers. That will be a separate process." G(1) is Sample Booster
  // Bundle won on sam.sample+t1@gmail.com, G(7) Sample Tin on pat.t2@example.com, both accounts given out (the test above).
  const dayOf = (t) => ev((t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, t);
  const ordOf = async (id, x) => Object.assign({ id, store: "target", qty: "1", total: "$54.99", inbox: "sam.sample@gmail.com", stage: "placed", createdAt: CLOCK - 3 * HOUR, updatedAt: CLOCK, tracking: [] },
    x, { at: x.at || await dayOf(x.mailAt || CLOCK) });
  const alertEvents = (from) => W.alertPosts.slice(from).flatMap((b) => b.events);
  await test("desktop 16, the owner's FAFO: a drawing win's purchase gets no order alert: the first order of its product on that account after the win, one per win; one already sent goes on as before (1.9.168)", async () => {
    const w = await wins(), won1 = w[G(1)].won, won7 = w[G(7)].won;
    const BB = "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle";
    const orders = [
      await ordOf("o-before", { orderNo: "912000000000100", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 - 2 * HOUR }),   // a checkout before the win
      await ordOf("o-raffle", { orderNo: "912000000000101", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + 30 * MIN }),   // its purchase
      await ordOf("o-again", { orderNo: "912000000000102", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + HOUR }),        // a second order of it
      await ordOf("o-other", { orderNo: "912000000000103", item: "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Elite Trainer Box", sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + 40 * MIN }),
      await ordOf("o-sent", { orderNo: "912000000000104", item: "Sample Tin", sentTo: "pat.t2@example.com", inbox: "pat@example.com", mailAt: won7 + 10 * MIN, stage: "shipped",   // alerted by a FAFO before 1.9.168
        buyerTold: { placed: 1 }, buyerTrk: "[]", tracking: [{ number: "9400100000000000000001", carrier: "usps" }] }),
    ];
    await ev((orders) => { const T = window.__t; T.S.orders = orders; T.OALERT.accounts = null; T.persist(); }, orders);
    const a0 = W.alertPosts.length;
    await ev(() => window.__t.reportOrderAlerts());
    await until(() => W.alertPosts.length > a0, "the alerts");
    assert.deepEqual(alertEvents(a0).map((e) => [e.orderNo, e.stage, (e.tracking || []).length]).sort(), [["912000000000100", "placed", 0], ["912000000000102", "placed", 0], ["912000000000103", "placed", 0], ["912000000000104", "shipped", 1]],
      "the purchase alone isn't sent; the one sent before goes on, with its tracking");
    assert.deepEqual(await ev(() => Object.fromEntries(window.__t.S.orders.map((o) => [o.id, o.raffle || ""]))), { "o-before": "", "o-raffle": G(1), "o-again": "", "o-other": "", "o-sent": "" });
    assert.equal(await ev(() => "raffle" in window.__t.syncPayloadState(window.__t.S).orders.find((o) => o.id === "o-raffle")), true, "synced, so it stays once the win is tidied away");
    // Its later steps never go, its cancel neither.
    await ev(() => { const o = window.__t.S.orders.find((x) => x.id === "o-raffle"); o.stage = "shipped"; o.tracking = [{ number: "9400100000000000000002", carrier: "usps" }]; window.__t.persist(); });
    const a1 = W.alertPosts.length;
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.deepEqual(alertEvents(a1).map((e) => e.orderNo), []);
    await ev(() => { const o = window.__t.S.orders.find((x) => x.id === "o-raffle"); o.stage = "canceled"; o.dates = { canceled: o.at }; window.__t.persist(); });
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.deepEqual(alertEvents(a1).map((e) => e.orderNo), []);
    await ev(() => { const o = window.__t.S.orders.find((x) => x.id === "o-raffle"); o.stage = "placed"; delete o.dates; window.__t.persist(); });
  });

  await test("desktop 16, the owner's FAFO: a purchase that comes in the same email sync as its win waits for that mailbox's check, then never goes; the other new order goes after it (1.9.168)", async () => {
    await addMail("sam.sample@gmail.com", [dmail(77, { at: CLOCK - 20 * MIN, to: "sam.sample+t1@gmail.com", p: "Sample Race Box" })]);
    const fresh = [await ordOf("o-race", { orderNo: "912000000000201", item: "Sample Race Box", sentTo: "sam.sample+t1@gmail.com", mailAt: CLOCK - 10 * MIN, createdAt: CLOCK }),
      await ordOf("o-new", { orderNo: "912000000000202", item: "Sample New Tin", sentTo: "sam.sample+t1@gmail.com", mailAt: CLOCK - 5 * MIN, createdAt: CLOCK })];
    await ev((fresh) => { const T = window.__t; T.S.orders = T.S.orders.concat(fresh); T.persist(); }, fresh);
    // Just added: held until a check of their mailbox that started after them.
    const a0 = W.alertPosts.length;
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.deepEqual(alertEvents(a0).map((e) => e.orderNo), [], "held: nothing sent before the check");
    // The email sync's check finds the win and lets them go: the purchase marked and never sent, the other order sent.
    await synced("ibA");
    await until(() => alertEvents(a0).length > 0, "the alert after the check");
    await sleep(300);
    assert.deepEqual(alertEvents(a0).map((e) => [e.orderNo, e.stage]), [["912000000000202", "placed"]]);
    const os = await ev(() => Object.fromEntries(window.__t.S.orders.filter((o) => /^o-(race|new)$/.test(o.id)).map((o) => [o.id, [o.raffle || "", typeof o.rck === "number"]])));
    assert.deepEqual(os, { "o-race": [hx(77), true], "o-new": ["", true] });
  });

  await test("desktop 16, the owner's FAFO: Send to buyer asks before a drawing win's purchase: Don't send, the others only, or a regular checkout sent anyway and never marked again (1.9.168)", async () => {
    const dlg = async () => { await page.waitForSelector(".layer:not([inert]) #cf-go"); return [await text(".layer:not([inert]) .panel-head h2"), await text(".layer:not([inert]) [data-cf-no]"), await text(".layer:not([inert]) #cf-go")]; };
    // Its confirm takes a press only after a moment, and looks it until then (aria-disabled): a press at once, made in the page so
    // it can't come late, doesn't take (the third and fourth reviews).
    const early = await ev(async () => {
      const t0 = performance.now();
      window.__t.openSendToBuyer(new Set(["o-raffle"]));
      const b = document.querySelector(".layer:not([inert]) #cf-go"), held = b.getAttribute("aria-disabled");
      b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      await new Promise((res) => setTimeout(res, 700 - (performance.now() - t0)));   // just past its 600 ms hold
      return [held, b.getAttribute("aria-disabled")];
    });
    assert.deepEqual(early, ["true", null], "its confirm looks held, and not once its hold is over (the last review: nothing pinned when the look ends)");
    assert.deepEqual(await dlg(), ["This is a Target drawing win's purchase", "Don't send", "It's a regular checkout: send it"], "too soon: the press didn't take");
    // It names the order, the cursor starting on Don't send (the third review).
    assert.ok((await text(".layer:not([inert]) .panel-body")).startsWith("#912000000000101 (Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle). It was bought on the account that won the drawing"), await text(".layer:not([inert]) .panel-body"));
    await page.waitForFunction(() => document.activeElement && document.activeElement.matches("[data-cf-no]"));
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #cf-go").hasAttribute("aria-disabled"), null, { timeout: 3000 });   // then it looks ready
    await page.click(".layer:not([inert]) [data-cf-no]");
    await sleep(400);
    assert.equal(await page.$(".layer:not([inert]) #sb-send"), null, "nothing sent, nothing opened");
    // With another order: the others only.
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle", "o-other"])));
    assert.deepEqual((await dlg())[1], "Send the others only");
    await page.click(".layer:not([inert]) [data-cf-no]");
    await page.waitForSelector(".layer:not([inert]) #sb-send");
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Send 1 order to a buyer");
    assert.ok((await page.$eval(".layer:not([inert]) .panel-body", (e) => e.innerText)).includes("1 Target drawing win's purchase you picked isn't sent: Target Raffle stays apart from buyers."));
    await page.click(".layer:not([inert]) [data-close]");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #sb-send"));
    // A regular checkout after all: the window opens with it, and nothing changes until it's sent (the second review of 1.9.168:
    // the window closed, it stayed unmarked for a remembered address to send).
    const st = (id) => ev((id) => { window.__t.raffleMarkOrders(); const x = window.__t.S.orders.find((y) => y.id === id); return [x.raffle || "", typeof x.raffleNot === "number", !!x.shareTo]; }, id);
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle"])));
    await dlg();
    await sleep(700);
    await page.click(".layer:not([inert]) #cf-go");
    await page.waitForSelector(".layer:not([inert]) #sb-send");
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Send 1 order to a buyer");
    assert.equal(await page.$eval(".layer:not([inert]) .panel-body", (e) => e.innerText.includes("drawing")), false, "no note: it goes");
    await page.click(".layer:not([inert]) [data-close]");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #sb-send"));
    assert.deepEqual(await st("o-raffle"), [G(1), false, false], "closed: still marked, nothing kept");
    // Sent: it goes, and it's never marked again.
    const s0 = W.shares.length, t0 = (await toasts()).length;
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle"])));
    await dlg();
    await sleep(700);
    await page.click(".layer:not([inert]) #cf-go");
    await page.waitForSelector('.layer:not([inert]) #sb-list input[value="b1c2d3e4f5a60718"]');
    await page.click('.layer:not([inert]) #sb-list input[value="b1c2d3e4f5a60718"]');
    await page.click(".layer:not([inert]) #sb-send");
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Sent")), "the toast");
    assert.deepEqual([...new Set(W.shares.slice(s0).flatMap((b) => b.events.map((e) => e.orderNo)))], ["912000000000101"]);
    assert.match((await toasts()).slice(t0).find((x) => x.startsWith("Sent")), /^Sent 1 order to .*Sam Buyer\. Its updates go there too\./);
    assert.deepEqual(await st("o-raffle"), ["", true, true], "never marked again");
    assert.deepEqual(await st("o-again"), ["", false, false], "the win's next order went to its buyer already (its alert above): it takes up the win, unmarked");
    await ev(() => { window.__t.S.orders = []; window.__t.persist(); });
  });

  // The orders of the tests below, as the test above started from: G(1)'s purchase marked, a second order of it, another product.
  const sendOrders = async () => {
    const won1 = (await wins())[G(1)].won, BB = "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle";
    const list = [await ordOf("o-raffle", { orderNo: "912000000000101", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + 30 * MIN, raffle: G(1), rck: CLOCK }),
      await ordOf("o-again", { orderNo: "912000000000102", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + HOUR, rck: CLOCK }),
      await ordOf("o-other", { orderNo: "912000000000103", item: "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Elite Trainer Box", sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + 40 * MIN, rck: CLOCK })];
    // Order alerts off meanwhile: a run (the unlock's 20-second one) would alert o-again, which then can't be a purchase.
    await ev((list) => { const T = window.__t; T.S.orders = list; T.S.settings.orderAlerts = Object.assign({}, T.S.settings.orderAlerts, { on: false }); T.persist(); }, list);
  };
  const alertsBack = () => ev(() => { const T = window.__t; T.S.settings.orderAlerts = Object.assign({}, T.S.settings.orderAlerts, { on: true }); T.persist(); });
  const DLG = ".layer:not([inert]) #cf-go", SBW = ".layer:not([inert]) #sb-send";
  await test("desktop 16, the owner's FAFO: Send to buyer: once one purchase is a regular checkout, the win's next order picked is its purchase, and FAFO asks about that one too (1.9.168)", async () => {
    await sendOrders();
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle", "o-again", "o-other"])));
    await page.waitForSelector(DLG);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "This is a Target drawing win's purchase");
    await sleep(700);
    await page.click(DLG);   // o-raffle: a regular checkout
    // Asked again, about o-again (as o-raffle goes unmarked, the win's purchase is it), not the window: another question, which
    // names it (the third review: an identical one was answered unread).
    await page.waitForSelector(`${DLG}, ${SBW}`);
    assert.ok(await page.$(DLG), "asked about the next order of that win");
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "#912000000000102 is the win's purchase now");
    assert.ok((await text(".layer:not([inert]) .panel-body")).startsWith("#912000000000102 (Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle): with the order you said is a regular checkout sent as such, this is now the purchase of that win."), await text(".layer:not([inert]) .panel-body"));
    assert.equal(await text(".layer:not([inert]) [data-cf-no]"), "Send the others only");
    await page.click(".layer:not([inert]) [data-cf-no]");
    await page.waitForSelector(SBW);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Send 2 orders to a buyer");
    assert.ok((await page.$eval(".layer:not([inert]) .panel-body", (e) => e.innerText)).includes("1 Target drawing win's purchase you picked isn't sent: Target Raffle stays apart from buyers."));
    const s0 = W.shares.length, t0 = (await toasts()).length;
    await page.click('.layer:not([inert]) #sb-list input[value="b1c2d3e4f5a60718"]');
    await page.click(SBW);
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Sent")), "the toast");
    assert.deepEqual([...new Set(W.shares.slice(s0).flatMap((b) => b.events.map((e) => e.orderNo)))].sort(), ["912000000000101", "912000000000103"]);
    assert.match((await toasts()).slice(t0).find((x) => x.startsWith("Sent")), /^Sent 2 orders to /);
    const marks = await ev(() => { window.__t.raffleMarkOrders(); return Object.fromEntries(window.__t.S.orders.map((o) => [o.id, [o.raffle || "", !!o.raffleNot, !!o.shareTold]])); });
    assert.deepEqual(marks, { "o-raffle": ["", true, true], "o-again": [G(1), false, false], "o-other": ["", false, true] });
    await ev(() => { window.__t.S.orders = []; window.__t.persist(); });
  });

  await test("desktop 16, the owner's FAFO: a double click, or a second press soon after, on It's a regular checkout answers nothing in what opens under it (1.9.168)", async () => {
    await sendOrders();
    // Two orders of one win. The presses are made in the page, on the follow-up's own confirm, so none lands elsewhere or late
    // (the fourth review: a real double click's second click missed it, as it opens a little lower, and a press meant to come
    // within its 1-second hold could come after it on a busy machine).
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle", "o-again"])));
    await page.waitForSelector(DLG);
    await sleep(700);
    const r0 = await ev(async () => {
      const q = () => document.querySelector(".layer:not([inert]) #cf-go"), wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const click = (b, detail) => b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
      const first = q();
      click(first, 1);   // o-raffle: a regular checkout
      let b = null;
      for (let i = 0; i < 400 && !b; i++){ const x = q(); if (x && x !== first) b = x; else await wait(5); }
      if (!b) return "no follow-up";
      const t0 = performance.now(), title = document.querySelector(".layer:not([inert]) .panel-head h2").textContent, held = b.getAttribute("aria-disabled");
      click(b, 2);   // the double click's second click, on its confirm
      await wait(50);
      const dbl = q() === b;
      await wait(700 - (performance.now() - t0));   // a press about 700 ms on: within its 1-second hold
      click(b, 1);
      await wait(50);
      const r = [title, held, dbl, q() === b, b.getAttribute("aria-disabled")];
      await wait(1100 - (performance.now() - t0));   // just past its 1-second hold
      return r.concat([b.getAttribute("aria-disabled")]);
    });
    assert.deepEqual(r0, ["#912000000000102 is the win's purchase now", "true", true, true, "true", null], "neither the double click's second click nor a press 700 ms on answered it; it looks held, and not once its hold is over");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.textContent.trim()), "Send the others only", "the cursor starts on the other button");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #cf-go").hasAttribute("aria-disabled"), null, { timeout: 3000 });   // past its hold it looks ready
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "#912000000000102 is the win's purchase now");
    await page.click(".layer:not([inert]) [data-cf-no]");
    await page.waitForSelector(SBW);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Send 1 order to a buyer");
    await page.click(".layer:not([inert]) [data-close]");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #sb-send"));
    assert.deepEqual(await ev(() => window.__t.S.orders.map((o) => [o.id, o.raffle || "", !!o.raffleNot])), [["o-raffle", G(1), false], ["o-again", "", false], ["o-other", "", false]], "nothing changed");
    // The double click's second click landing on Add to their invoice (as the window opens under the pointer): dropped.
    await ev(() => window.__t.openSendToBuyer(new Set(["o-raffle"])));
    await page.waitForSelector(DLG);
    await sleep(700);
    const r = await ev(async () => {
      document.querySelector(".layer:not([inert]) #cf-go").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      await new Promise((res) => setTimeout(res, 60));
      const bill = document.querySelector(".layer:not([inert]) #sb-bill");
      bill.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 2 }));
      const after = bill.checked;
      await new Promise((res) => setTimeout(res, 500));
      bill.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));   // a click of its own still goes
      return [after, bill.checked];
    });
    assert.deepEqual(r, [true, false]);
    await page.click(".layer:not([inert]) [data-close]");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #sb-send"));
    await ev(() => { window.__t.S.orders = []; window.__t.persist(); });
  });

  await test("desktop 16, the owner's FAFO: three orders of one win: each question about the win's next order names it, so the third reads as another, and its confirm looks held at first (1.9.168)", async () => {
    await sendOrders();
    const won1 = (await wins())[G(1)].won, BB = "Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle";
    const third = await ordOf("o-third", { orderNo: "912000000000105", item: BB, sentTo: "sam.sample+t1@gmail.com", mailAt: won1 + 2 * HOUR, rck: CLOCK });
    await ev((o) => { const T = window.__t; T.S.orders.push(o); T.persist(); }, third);
    // Each question as it opens (read in the page, as the confirm looks held only for its first second), then answered "regular".
    const ask = () => ev(async () => {
      const q = () => document.querySelector(".layer:not([inert]) #cf-go"), wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const was = q();
      if (was){ await wait(Math.max(0, 1100 - (performance.now() - window.__askAt))); was.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); }
      let b = null;
      for (let i = 0; i < 400 && !b; i++){ const x = q(); if (x && x !== was) b = x; else if (document.querySelector(".layer:not([inert]) #sb-send")) return null; else await wait(5); }
      if (!b) return "none";
      window.__askAt = performance.now();
      const L = b.closest(".layer");
      return [L.querySelector(".panel-head h2").textContent, L.querySelector(".panel-body").textContent.slice(0, 120), b.getAttribute("aria-disabled"), L.querySelector("[data-cf-no]").textContent];
    });
    await ev(() => { window.__askAt = performance.now(); window.__t.openSendToBuyer(new Set(["o-raffle", "o-again", "o-third"])); });
    const q1 = await ev(() => { const L = document.querySelector(".layer:not([inert])"); return [L.querySelector(".panel-head h2").textContent, L.querySelector("#cf-go").getAttribute("aria-disabled")]; });
    assert.deepEqual(q1, ["This is a Target drawing win's purchase", "true"]);
    const q2 = await ask(), q3 = await ask();
    const B = (no, said) => "#" + no + " (Pok" + cp(0xe9) + "mon Trading Card Game: Sample Booster Bundle): with " + said + " sent as such, this is now the purchase of that win.";
    assert.deepEqual(q2, ["#912000000000102 is the win's purchase now", B("912000000000102", "the order you said is a regular checkout").slice(0, 120), "true", "Send the others only"]);
    assert.deepEqual(q3, ["#912000000000105 is the win's purchase now", B("912000000000105", "the 2 orders you said are regular checkouts").slice(0, 120), "true", "Send the others only"]);
    assert.notEqual(q3[0], q2[0], "the third question's title isn't the second's");
    await page.click(".layer:not([inert]) [data-cf-no]");
    await page.waitForSelector(SBW);
    assert.equal(await text(".layer:not([inert]) .panel-head h2"), "Send 2 orders to a buyer");
    await page.click(".layer:not([inert]) [data-close]");
    await page.waitForFunction(() => !document.querySelector(".layer:not([inert]) #sb-send"));
    assert.deepEqual(await ev(() => window.__t.S.orders.map((o) => [o.id, o.raffle || "", !!o.raffleNot])), [["o-raffle", G(1), false], ["o-again", "", false], ["o-other", "", false], ["o-third", "", false]], "nothing changed until Send");
    await ev(() => { window.__t.S.orders = []; window.__t.persist(); });
  });

  await test("desktop 16, the owner's FAFO: an order picked for Send to buyer that turns out to be a drawing win's purchase as it sends isn't sent, and the toast says so (1.9.168)", async () => {
    const late = await ordOf("o-late", { orderNo: "912000000000301", item: "Sample Late Box", sentTo: "sam.sample+t1@gmail.com", mailAt: CLOCK - 30 * MIN, rck: CLOCK });
    // Sam Buyer's forwarding address is another buyer's too: Send with a new one takes it off them, which the toast says too.
    await ev(({ o, b }) => { const T = window.__t; T.S.orders = [o]; T.S.settings.orderAlerts = Object.assign({}, T.S.settings.orderAlerts, { on: false });
      T.S.settings.buyerEmails = { [b]: { email: "shared.inbox@example.com", name: "Sam Buyer", at: 1 }, c0ffee0000000001: { email: "shared.inbox@example.com", name: "Other Buyer", at: 1 } }; T.persist(); }, { o: late, b: BUYER.id });
    await ev(() => window.__t.openSendToBuyer(new Set(["o-late"])));
    await page.waitForSelector(SBW);   // not a drawing purchase yet: no question
    // A check finds its win while the window is open.
    await putWins({ [G(40)]: own({ p: "Sample Late Box", won: CLOCK - HOUR, at: CLOCK - HOUR + MIN }) });
    const s0 = W.shares.length, t0 = (await toasts()).length;
    await page.click('.layer:not([inert]) #sb-list input[value="b1c2d3e4f5a60718"]');
    await page.fill(".layer:not([inert]) #sb-fwd", "sam.own@example.com");
    await page.click(SBW);
    await until(async () => (await toasts()).length > t0, "the toast");
    await sleep(300);
    assert.deepEqual((await toasts()).slice(t0), ["1 Target drawing win's purchase you picked isn't sent: Target Raffle stays apart from buyers. Other Buyer had shared.inbox@example.com too: it was taken off them as well, so their orders' emails aren't forwarded until you give them an address in Send to buyer."]);
    assert.deepEqual(Object.keys(await settingsOf("buyerEmails")), [BUYER.id]);
    assert.deepEqual(W.shares.slice(s0).flatMap((b) => b.events.map((e) => e.orderNo)), []);
    assert.equal(await ev(() => window.__t.S.orders[0].raffle), G(40));
    await ev(() => { const S = window.__t.S; S.orders = []; delete S.settings.buyerEmails; window.__t.persist(); });
    await alertsBack();
  });

  await test("desktop 16: the 600-win cap: a check looks back no further than the oldest win kept, what tidy cuts goes in skip, and nothing is downloaded twice", async () => {
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id === "ibA" || i.id === "ibB"); window.__desk.mail = {}; window.__t.persist(); });
    await addInbox(INB("ibC", "cap.sample@example.com"));
    const map = {}, mails = [];
    for (let i = 0; i < 600; i++) {
      const won = CLOCK - HOUR - i * 2 * HOUR;
      map[hx(1000 + i)] = { v: 1, src: "own", p: `Sample Pack ${i}`, due: 0, tz: "", won, acct: "cap.t1@example.com", af: "to", ibx: "cap.sample@example.com", pv: 1, at: won + MIN };
      mails.push(dmail(1000 + i, { at: won, to: "cap.t1@example.com", p: `Sample Pack ${i}` }));
    }
    const oldest = CLOCK - HOUR - 599 * 2 * HOUR;
    for (let j = 0; j < 50; j++) mails.push(dmail(2000 + j, { at: oldest - (j + 1) * 20 * MIN, to: "cap.t1@example.com", p: `Sample Old Pack ${j}` }));
    await seedD(map, {});
    await setMail("cap.sample@example.com", mails);
    const n0 = (await notes()).length, t0 = (await toasts()).length;
    const c1 = await synced("ibC");
    assert.equal(c1.length, 1);
    assert.equal(c1[0].cfg.days, Math.ceil((CLOCK - oldest) / DAY) + 1, "back to a day before the oldest kept");
    assert.ok(c1[0].cfg.days < 60);
    assert.ok(Object.keys(map).every((k) => c1[0].opts.skip.includes(k)));
    assert.equal(c1[0].wins.length, 50);
    const w = await wins();
    assert.equal(Object.keys(w).length, 600, "tidy keeps 600");
    assert.ok(Object.keys(map).every((k) => w[k]) && mails.slice(600).every((m) => !w[m.id]), "the 50 older ones cut");
    assert.equal((await notes()).length, n0);
    assert.ok(!(await toasts()).slice(t0).some((x) => /drawing/.test(x)), "nothing announced");
    const c2 = await synced("ibC");
    assert.equal(c2.length, 1);
    assert.ok(mails.slice(600).every((m) => c2[0].opts.skip.includes(m.id)), "what tidy cut is in skip");
    assert.deepEqual(c2[0].wins, [], "nothing downloaded twice");
    assert.equal(c2[0].cfg.days, 3);
  });

  await test("desktop 16, a copy behind the online one: Check inboxes waits for it, at most 20 seconds", async () => {
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id === "ibA"); S.settings.raffleWins = {}; S.settings.raffleTold = {}; window.__desk.mail = {}; window.__t.persist(); });
    await syncOnNow();
    await setMail("sam.sample@gmail.com", [dmail(40, { at: CLOCK - HOUR, p: "Sample Behind Tin" })]);
    // A round that hangs: this copy isn't caught up while it runs.
    W.vault.wait = 120000;
    const g = W.vault.gets.length;
    await ev(() => { window.__t.syncRun(); });
    await until(() => W.vault.gets.length > g, "the round's GET");
    const n = await callsNow(), t0 = (await toasts()).length;
    await view();
    await page.click('#main [data-act="raffle-check"]');
    await sleep(1200);
    assert.equal(await callsNow(), n, "it waits for the round");
    assert.equal(await text("#rf-progress"), "Checking" + cp(0x2026));
    assert.deepEqual(await checkBtn(), [true, "Checking" + cp(0x2026)]);
    await tick(21000);   // 20 seconds on: it goes anyway
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
    assert.deepEqual((await toasts()).slice(t0).filter((x) => x.startsWith("Checked")), ["Checked 1 inbox: 1 new win"]);
    assert.equal(await ev(() => window.__t.SYNC.busy), true, "the round still runs");
    W.vault.wait = 0; W.vault.release();
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round");
  });

  await test("desktop 16, a stale copy at unlock: no check before the first merge, then the win another computer found is skipped, not announced again", async () => {
    W.accounts = [{ email: "Sam.Sample+t1@gmail.com", store: "target" }];
    await ev(() => { window.__t.S.inboxes[0].auto = true; window.__t.persist(); });   // its email sync runs at unlock
    await sleep(1800);
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round it started");
    const KS = hx(50), entry = { v: 1, src: "own", p: "Sample Stale Tin", due: DUE8, tz: "CT", won: CLOCK - 30 * MIN, acct: "sam.sample+t1@gmail.com", af: "to", ibx: "sam.sample@gmail.com", pv: 1, at: CLOCK - 25 * MIN };
    await addMail("sam.sample@gmail.com", [dmail(50, { at: entry.won, p: "Sample Stale Tin" })]);
    // Another computer (still on 1.9.167) found it, passed it on and synced, while this one is locked.
    W.vault.record = await ev(async ({ KS, entry, rev }) => {
      const T = window.__t, st = JSON.parse(JSON.stringify(T.syncPayloadState(T.S))), now = Date.now() + 1;
      st.settings.raffleWins = Object.assign({}, st.settings.raffleWins, { [KS]: entry });
      st.settings.raffleTold = Object.assign({}, st.settings.raffleTold, { [KS]: { at: entry.at + 60000, r: "sent", s: "abc", pf: "Sam T3" } });
      return await T.syncSeal(T.KEY, T.VAULT.salt, T.VAULT.iter, { format: "orbit-sync-state", v: 1, seq: rev, vid: 777, at: now, device: "Laptop", mt: { "s:raffleWins": now, "s:raffleTold": now }, state: st });
    }, { KS, entry, rev: W.vault.rev + 1 });
    W.vault.rev += 1; W.vault.wait = 120000;
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    const n = await callsNow(), s0 = await ev(() => window.__desk.syncs.length), n0 = (await notes()).length, t0 = (await toasts()).length, p0 = W.posts.length;
    await deskUnlock();
    await until(() => ev((s0) => window.__desk.syncs.length > s0, s0), "the email sync at unlock");
    await sleep(800);
    assert.equal(await callsNow(), n, "no check before the first merge");
    assert.equal(await ev(() => window.__t.RAFFLE.want.has("check")), true);
    W.vault.wait = 0; W.vault.release();
    await until(async () => (await callsNow()) > n, "the check after the merge", 15000);
    await idle();
    const c = await callsFrom(n);
    assert.equal(c.length, 1);
    assert.ok(c[0].opts.skip.includes(KS), "the win another computer found is skipped");
    assert.deepEqual(c[0].wins, []);
    assert.deepEqual((await wins())[KS], entry);
    assert.equal((await notes()).length, n0, "not announced again");
    assert.ok(!(await toasts()).slice(t0).some((x) => /drawing/.test(x)));
    assert.equal(W.posts.length, p0, "nothing sent to buyers");
    await ev(() => { const S = window.__t.S; S._local.on = false; S.inboxes[0].auto = false; window.__t.persist(); });
  });

  await test("desktop 16, a parser change (RAFFLE_PV 2 in this copy of the page): old parses are read again, back to the oldest; one a merge brings back is read again", async () => {
    const Q1 = hx(60), Q2 = hx(61);
    const map = { [Q1]: own({ p: "Sample Old Parse", due: 0, tz: "", won: CLOCK - 10 * DAY, at: CLOCK - 10 * DAY + MIN }), [Q2]: own({ p: "Sample Recent Parse", won: CLOCK - DAY, at: CLOCK - DAY + MIN }) };
    await seedD(map, {});
    SERVE.page = pageOf(HTML.replace("const RAFFLE_PV = 1;", "const RAFFLE_PV = 2;"));
    assert.ok(SERVE.page.includes("const RAFFLE_PV = 2;"));
    try {
      await page.reload();
      await page.waitForFunction(() => window.__t && window.__t.DESK === true);
      await page.waitForSelector("#lic-retry, #lic-key");
      await ev(() => window.__t.renderLock());
      await page.waitForSelector("#pw1");
      await deskUnlock();
      assert.equal(await ev(() => window.__t.RAFFLE_PV), 2);
      await setMail("sam.sample@gmail.com", [dmail(60, { at: map[Q1].won, until: "Dec 1 at 10am CT", p: "Sample Old Parse (Night)" }), dmail(61, { at: map[Q2].won, p: "Sample Recent Parse (Night)" })]);
      const n0 = (await notes()).length;
      // The rules' key changed with it: 60 days back, and skip leaves out every old parse.
      const c1 = await synced("ibA");
      assert.equal(c1[0].cfg.days, 60);
      assert.ok(!c1[0].opts.skip.includes(Q1) && !c1[0].opts.skip.includes(Q2));
      let w = await wins();
      assert.deepEqual([w[Q1].pv, w[Q1].p, w[Q1].at, w[Q1].due > 0], [2, "Sample Old Parse (Night)", map[Q1].at, true]);
      assert.deepEqual([w[Q2].pv, w[Q2].p, w[Q2].at], [2, "Sample Recent Parse (Night)", map[Q2].at]);
      assert.equal((await notes()).length, n0, "a newer parse isn't a new win");
      // A merge brings back Q1 as the old parser read it: the next check (3 days back otherwise) looks back to it and reads it again.
      await ev((k) => { const S = window.__t.S, m = Object.assign({}, S.settings.raffleWins); m[k] = Object.assign({}, m[k], { pv: 1, p: "Sample Old Parse" }); S.settings.raffleWins = m; window.__t.persist(); }, Q1);
      const c2 = await synced("ibA");
      w = await wins();
      assert.equal(c2[0].cfg.days, Math.min(60, Math.ceil((CLOCK - w[Q1].won) / DAY) + 2));
      assert.ok(c2[0].cfg.days > 3);
      assert.ok(!c2[0].opts.skip.includes(Q1) && c2[0].opts.skip.includes(Q2));
      assert.deepEqual([w[Q1].pv, w[Q1].p], [2, "Sample Old Parse (Night)"]);
    } finally { SERVE.page = null; }
  });

  // Check inboxes pressed while the automatic check after an email sync is under way on the same mailbox (the review of
  // 1.9.167): what that check finds is the button's own, so its toast counts it, with one notification as ever, and a past win
  // has no toast of its own. In a vault of its own, with one inbox.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: Check inboxes pressed while the automatic check runs counts what that check finds", async () => {
    await addInbox(INB("ibH", "hand.off@gmail.com"));
    await view();
    const cases = [[31, CLOCK - HOUR, "Dec 8 at 10am CT", "Sample Handoff Box", ["You won Target's drawing: Sample Handoff Box " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", "Checked 1 inbox: 1 new win"], 1],
      [32, CLOCK - DAY, "Dec 6 at 10am CT", "Sample Handoff Past", ["Checked 1 inbox: no new wins"], 0]];   // past: not listed, so no new win (1.9.168)
    for (const [n, at, until_, p, want, notices] of cases) {
      await tick(6 * MIN);
      await setMail("hand.off@gmail.com", [dmail(n, { at, to: "hand.off+t1@gmail.com", until: until_, p })]);
      await view();
      const t0 = (await toasts()).length, n0 = (await notes()).length, c0 = await callsNow();
      await ev(() => { window.__desk.hold = true; });
      ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibH"), true)).catch(() => {});
      await until(async () => (await callsNow()) > c0 && (await ev(() => !!window.__desk.release)), "the automatic check");
      await page.focus('#main [data-act="raffle-check"]');
      await page.keyboard.press("Enter");
      await until(() => ev(() => window.__t.RAFFLE.busy === "manual"), "Check inboxes");
      await ev(() => { window.__desk.hold = false; window.__desk.release(); });
      await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "the toast");
      await idle();
      await sleep(500);
      assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x)), want, p);
      assert.equal((await notes()).length, n0 + notices, p);
      assert.equal(await callsNow(), c0 + 1, "the button waited for the automatic check of that mailbox: one call");
      assert.ok((await wins())[hx(n)], p);
    }
  });

  // What the automatic check finds while Check inboxes runs is notified as its check ends, not when the button's run does, so a
  // lock before the button ends loses nothing (the third review of 1.9.167). Two inboxes, in a vault of their own.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: a win the automatic check finds while Check inboxes runs is notified then: a lock before the button ends loses nothing", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await addInbox(INB("ibY", "y.two@example.com"));
    await view();
    await tick(6 * MIN);
    await setMail("x.one@gmail.com", [dmail(41, { at: CLOCK - HOUR, to: "x.one+t1@gmail.com", p: "Sample Handoff A", x: { deliveredTo: ["x.one@gmail.com"] } })]);
    const t0 = (await toasts()).length, n0 = (await notes()).length, W1 = "You won Target's drawing: Sample Handoff A " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT";
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "the automatic check of X");
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(() => ev(() => window.__t.RAFFLE.busy === "manual"), "Check inboxes");
    await ev(() => window.__desk.release());   // X's automatic check ends, with its win
    await until(async () => (await ev(() => window.__desk.waiting.length)) === 1 && (await callsFrom(0)).some((c) => c.cfg.id === "ibY"), "the button's check of Y");
    await sleep(300);
    assert.ok((await wins())[hx(41)], "the win is kept");
    assert.deepEqual((await notes()).slice(n0).map((x) => x.title), ["You won Target's drawing"], "notified as its check ended");
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await sleep(400);
    await deskUnlock();
    await sleep(1000);
    assert.deepEqual((await notes()).slice(n0).map((x) => x.title), ["You won Target's drawing"], "once, across the lock");
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x)), [W1], "its toast; the stopped run toasts nothing");
  });

  // One win's two emails in two mailboxes: Check inboxes finds the first (Y, before X), the automatic check it waits for the
  // second. The button's call on Y announces the win as it's applied (X's email isn't in the vault yet); X's email, which the
  // automatic check hands to the button, then isn't a new win: one notification, and the button's toast counts it once.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: one win's two emails, one found by Check inboxes and one by the automatic check it waited for: one notification, counted once", async () => {
    await addInbox(INB("ibY", "y.two@example.com"));
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await view();
    await tick(6 * MIN);
    const o = { at: CLOCK - HOUR, to: "shared+t1@example.com", p: "Sample Split Win" };
    await setMail("y.two@example.com", [dmail(61, Object.assign({ x: { deliveredTo: ["y.two@example.com"] } }, o))]);
    await setMail("x.one@gmail.com", [dmail(62, Object.assign({ x: { deliveredTo: ["x.one@gmail.com"] } }, o))]);
    const t0 = (await toasts()).length, n0 = (await notes()).length;
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "the automatic check of X");
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(() => ev(() => window.__desk.waiting.length === 2), "the button's check of Y");
    await ev(() => window.__desk.waiting.splice(1, 1)[0]());   // the button's call on Y first
    await until(async () => !!(await wins())[hx(61)], "Y's email kept");
    await sleep(300);
    assert.deepEqual((await notes()).slice(n0).map((x) => x.title), ["You won Target's drawing"], "announced as Y's call is applied");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });   // then X's automatic check
    await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "the toast");
    await idle();
    await sleep(800);
    assert.ok((await wins())[hx(62)], "X's email kept too");
    assert.deepEqual((await notes()).slice(n0).map((x) => x.title), ["You won Target's drawing"], "one notification");
    assert.deepEqual((await toasts()).slice(t0).filter((x) => x.startsWith("Checked")), ["Checked 2 inboxes: 1 new win"]);
  });

  // Every win a check keeps is announced as its call is applied, before the next await: a lock (or FAFO closing) before the run
  // ends would otherwise leave it kept and never announced, as raffleSkip hides it from every later check (the fourth review of
  // 1.9.167). Each in a vault of its own.
  const mailX = (n, p) => dmail(n, { at: CLOCK - HOUR, to: "x.one+t1@gmail.com", p, x: { deliveredTo: ["x.one@gmail.com"] } });
  const titles = async (n0) => (await notes()).slice(n0).map((x) => x.title);
  const lockAndBack = async () => {
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await ev(() => { window.__desk.hold = false; while (window.__desk.release) window.__desk.release(); });
    await sleep(400);
    await deskUnlock();
    await sleep(1200);
  };
  const ONE = ["You won Target's drawing"];
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: the automatic checks of two mailboxes, a lock during the second: the first's win is announced, once", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await addInbox(INB("ibY", "y.two@example.com"));
    await view();
    await tick(6 * MIN);
    await setMail("x.one@gmail.com", [mailX(91, "Sample Queue Win")]);
    const n0 = (await notes()).length;
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "X's check");
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibY"), true)).catch(() => {});
    await until(() => ev(() => window.__t.RAFFLE.queue.length === 1), "Y queued");
    await ev(() => window.__desk.release());
    await until(() => ev(() => window.__desk.waiting.length === 1 && window.__desk.calls.length === 2), "Y's check");
    await sleep(300);
    assert.deepEqual(await titles(n0), ONE, "announced before the lock");
    await lockAndBack();
    assert.ok((await wins())[hx(91)], "kept across the lock");
    assert.deepEqual(await titles(n0), ONE, "once, across the lock");
  });
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: Check inboxes, a lock during its second mailbox: the first's win is announced, once", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await addInbox(INB("ibY", "y.two@example.com"));
    await view();
    await setMail("x.one@gmail.com", [mailX(92, "Sample Button Win")]);
    const n0 = (await notes()).length;
    await ev(() => { window.__desk.hold = true; });
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(() => ev(() => window.__desk.waiting.length === 1), "X");
    await ev(() => window.__desk.release());
    await until(() => ev(() => window.__desk.waiting.length === 1 && window.__desk.calls.length === 2), "Y");
    await sleep(300);
    await lockAndBack();
    assert.ok((await wins())[hx(92)], "kept across the lock");
    assert.deepEqual(await titles(n0), ONE, "announced once");
  });
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: a partial call's win saved by another check's save, a lock before the run ends: announced, once", async () => {
    await addInbox(INB("ibY", "y.two@example.com"));
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await view();
    await tick(6 * MIN);
    await answer([{ partial: true, wins: [mailX(93, "Sample Partial Win")] }, { partial: false, wins: [] }], "ibX");
    const n0 = (await notes()).length;
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "X's call 1");
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(() => ev(() => window.__desk.waiting.length === 2), "the button's Y call");
    await ev(() => window.__desk.release());   // X's call 1
    await until(() => ev(() => window.__desk.calls.length === 3 && window.__desk.waiting.length === 2), "X's call 2");
    await ev(() => window.__desk.release());   // Y's call: its check ends and saves the vault
    await until(() => ev(() => window.__desk.waiting.length === 1), "Y done");
    await sleep(500);
    await lockAndBack();
    assert.ok((await wins())[hx(93)], "kept across the lock (saved by Y's check)");
    assert.deepEqual(await titles(n0), ONE, "announced once");
  });
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: one win's two emails in two calls of one check: one notification, one toast", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await view();
    await tick(6 * MIN);
    await answer([{ partial: true, wins: [mailX(94, "Sample Split Calls")] }, { partial: false, wins: [mailX(95, "Sample Split Calls")] }], "ibX");
    const n0 = (await notes()).length, t0 = (await toasts()).length;
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true));
    await idle();
    await sleep(500);
    const w = await wins();
    assert.ok(w[hx(94)] && w[hx(95)], "both emails kept");
    assert.deepEqual(await titles(n0), ONE, "one notification");
    assert.equal((await toasts()).slice(t0).filter((x) => /drawing/.test(x)).length, 1, "one toast");
  });

  // What an automatic check announced before Check inboxes was pressed isn't counted again by the button's toast: only what its
  // calls apply while the button runs is handed over (the fifth review of 1.9.167). Each in a vault of its own.
  for (const [n, past, p, before, notices] of [
    [96, true, "Sample Past First", [], 0],
    [97, false, "Sample Open First", ["You won Target's drawing: Sample Open First " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT"], 1]]) {
    await page.context().close();
    await deskOpen(16);
    await test(`desktop 16: a win the automatic check announced before Check inboxes was pressed isn't counted again (${past ? "past" : "open"})`, async () => {
      await addInbox(INB("ibX", "x.one@gmail.com"));
      await view();
      await tick(6 * MIN);
      const mail = dmail(n, { at: past ? CLOCK - DAY : CLOCK - HOUR, to: "x.one+t1@gmail.com", until: past ? "Dec 6 at 10am CT" : "Dec 8 at 10am CT", p, x: { deliveredTo: ["x.one@gmail.com"] } });
      await answer([{ partial: true, wins: [mail] }, { partial: false, wins: [] }], "ibX");
      const t0 = (await toasts()).length, n0 = (await notes()).length, c0 = await callsNow();
      const said = async () => (await toasts()).slice(t0).filter((x) => /drawing|Checked/.test(x));
      await ev(() => { window.__desk.hold = true; });
      ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
      await until(() => ev(() => window.__desk.waiting.length === 1), "call 1");
      await ev(() => window.__desk.release());   // applied before the button is pressed
      await until(async () => (await ev(() => window.__desk.waiting.length)) === 1 && (await callsNow()) === c0 + 2, "call 2");
      await sleep(300);
      assert.deepEqual(await said(), before, "announced as it was applied");
      await page.focus('#main [data-act="raffle-check"]');
      await page.keyboard.press("Enter");
      await until(() => ev(() => window.__t.RAFFLE.busy === "manual"), "Check inboxes");
      await ev(() => { window.__desk.hold = false; window.__desk.release(); });
      await until(async () => (await said()).some((x) => x.startsWith("Checked")), "the toast");
      await idle();
      await sleep(500);
      assert.deepEqual(await said(), before.concat(["Checked 1 inbox: no new wins"]), p);
      assert.equal((await notes()).length, n0 + notices, p);
      assert.equal(await callsNow(), c0 + 2, "the button waited for the automatic check: no call of its own");
      assert.ok((await wins())[hx(n)], p);
    });
  }

  // The automatic run asks again before each mailbox whether this copy has caught up: an email sync meanwhile holds merges back,
  // and a win another computer found and synced would be announced again (the fifth review of 1.9.167).
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: the automatic run checks its next mailbox only from a copy that has caught up again: a win another computer synced meanwhile isn't announced", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await addInbox(INB("ibY", "y.two@example.com"));
    await syncOnNow();
    await view();
    await tick(6 * MIN);
    await ev(() => window.__t.syncRun());   // a round at the new time, so the run starts caught up
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "a round now");
    const K = hx(81), mailK = dmail(81, { at: CLOCK - HOUR, to: "y.two+t1@example.com", p: "Sample Behind Box", x: { deliveredTo: ["y.two@example.com"] } });
    await setMail("y.two@example.com", [mailK]);
    const t0 = (await toasts()).length, n0 = (await notes()).length, c0 = await callsNow();
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "X's check");
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibY"), true)).catch(() => {});
    await until(() => ev(() => window.__t.RAFFLE.queue.length === 1), "Y queued");
    // Z's email sync runs on (a round's merge waits for it) while another computer's copy with Y's win comes in.
    await addInbox(INB("ibZ", "z.three@example.com"));
    await ev(() => { const D = window.__desk, orig = window.pvDesktop.syncInbox; window.pvDesktop.syncInbox = (cfg) => cfg.id === "ibZ" ? new Promise((r) => { D.zDone = () => r({ ok: true, emails: [], scanned: 0 }); }) : orig(cfg); });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibZ"), true)).catch(() => {});
    const entry = { v: 1, src: "own", p: "Sample Behind Box", due: DUE8, tz: "CT", won: mailK.at, acct: "y.two+t1@example.com", af: "to", ibx: "y.two@example.com", pv: 1, at: CLOCK - 30 * MIN };
    W.vault.record = await ev(async ({ K, entry, rev }) => {
      const T = window.__t, st = JSON.parse(JSON.stringify(T.syncPayloadState(T.S))), now = Date.now() + 1;
      st.settings.raffleWins = Object.assign({}, st.settings.raffleWins, { [K]: entry });
      return await T.syncSeal(T.KEY, T.VAULT.salt, T.VAULT.iter, { format: "orbit-sync-state", v: 1, seq: rev, vid: 777, at: now, device: "Laptop", mt: { "s:raffleWins": now }, state: st });
    }, { K, entry, rev: W.vault.rev + 1 });
    W.vault.rev += 1;
    const g = W.vault.gets.length;
    await ev(() => { window.__t.syncRun(); });
    await until(async () => W.vault.gets.length > g && !(await ev(() => window.__t.SYNC.busy)), "the round");
    assert.equal(await ev(() => window.__t.SYNC.waiting), true, "the round waits for Z's email sync");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });   // X's check ends
    await until(async () => !(await ev(() => window.__t.RAFFLE.running)), "the run");
    await sleep(1000);
    assert.deepEqual((await callsFrom(c0)).map((c) => c.cfg.id), ["ibX"], "Y isn't checked from a copy behind");
    assert.deepEqual(await ev(() => window.__t.RAFFLE.queue.map((q) => q.id)), ["ibY"]);
    assert.equal(await ev(() => window.__t.RAFFLE.want.has("check")), true);
    await ev(() => window.__desk.zDone());   // Z's email sync ends: the round that waited merges, then Y is checked
    await until(async () => (await callsNow()) >= c0 + 2, "Y's check after the merge", 30000);
    await idle();
    await sleep(800);
    const c = (await callsFrom(c0))[1];
    assert.equal(c.cfg.id, "ibY");
    assert.ok(c.opts.skip.includes(K), "the win another computer found is skipped");
    assert.deepEqual(c.wins, []);
    assert.deepEqual((await wins())[K], entry);
    assert.equal((await notes()).length, n0, "not announced again");
    assert.ok(!(await toasts()).slice(t0).some((x) => /drawing/.test(x)));
    await ev(() => { window.__t.S._local.on = false; window.__t.persist(); });
  });

  // After a parser change a check reads the older parse's wins again with the rest, newest first: one read in a later call joins
  // another email of it read before (one row), and that email, read first, is announced as a new win: CLAUDE.md's known limit
  // for a page that raises RAFFLE_PV (the fifth to seventh reviews of 1.9.167). RAFFLE_PV 2 in this copy of the page.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16, a parser change (RAFFLE_PV 2) over two calls: the older parse's win read again joins another email of it, one row; the known limit", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    SERVE.page = pageOf(HTML.replace("const RAFFLE_PV = 1;", "const RAFFLE_PV = 2;"));
    try {
      await page.reload();
      await page.waitForFunction(() => window.__t && window.__t.DESK === true);
      await page.waitForSelector("#lic-retry, #lic-key");
      await ev(() => window.__t.renderLock());
      await page.waitForSelector("#pw1");
      await deskUnlock();
      assert.equal(await ev(() => window.__t.RAFFLE_PV), 2);
      await view();
      await tick(6 * MIN);
      const A = hx(98), B = hx(99), C = hx(100), won = CLOCK - 3 * HOUR;
      await seedD({ [A]: { v: 1, src: "own", p: "Sample Box", due: DUE8, tz: "CT", won, acct: "x.one+t1@gmail.com", af: "to", ibx: "x.one@gmail.com", pv: 1, at: won + MIN } }, {});
      const m = (n, at, p, until_) => dmail(n, { at, to: "x.one+t1@gmail.com", p, until: until_, x: { deliveredTo: ["x.one@gmail.com"] } });
      // The first call brings B (another email of A's win, read by the newer parser) and C (a new win on that account); the
      // second reads A again.
      await answer([{ partial: true, wins: [m(99, CLOCK - HOUR, "Sample Box (Night)"), m(100, CLOCK - 2 * HOUR, "Sample Other Tin", "Dec 9 at 10am CT")] },
        { partial: false, wins: [m(98, won, "Sample Box (Night)")] }], "ibX");
      const t0 = (await toasts()).length, n0 = (await notes()).length;
      await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true));
      await idle();
      await sleep(500);
      const w = await wins();
      assert.deepEqual([w[A].p, w[A].pv], ["Sample Box (Night)", 2], "the old parse read again");
      assert.ok(w[B] && w[C], "both new emails kept");
      assert.equal((await rows()).filter((r) => r.k).length, 2, "A and B one row, C another");
      const lineB = "Sample Box (Night) " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT", lineC = "Sample Other Tin " + cp(0xb7) + " buy by Wed, Dec 9, 10 AM CT";
      assert.deepEqual((await notes()).slice(n0).map((x) => [x.title, x.body]), [["2 Target drawing wins", lineB + "\n" + lineC]], "C, and B (the known limit: read before A)");
      assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing/.test(x)), ["2 Target drawing wins"]);
    } finally { SERVE.page = null; }
  });

  // One tag, so each notification replaces the last: it lists every open win announced in the last day, the newest first, across
  // a lock, so a later mailbox's or run's never takes an earlier win off the notification center (the fifth and sixth reviews of
  // 1.9.167).
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: wins in two mailboxes of one run, another run, then Check inboxes: each notification lists every open win announced in the last day, across a lock", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await addInbox(INB("ibY", "y.two@example.com"));
    await view();
    await tick(6 * MIN);
    const mY = (n, p) => dmail(n, { at: CLOCK - HOUR, to: "y.two+t1@example.com", p, x: { deliveredTo: ["y.two@example.com"] } });
    const L = (p) => p + " " + cp(0xb7) + " buy by Tue, Dec 8, 10 AM CT";
    const got = async (from) => (await notes()).slice(from).map((x) => [x.title, x.body, x.tag]);
    await setMail("x.one@gmail.com", [mailX(101, "Sample X Box")]);
    await setMail("y.two@example.com", [mY(102, "Sample Y Tin")]);
    const n0 = (await notes()).length;
    await ev(() => { window.__desk.hold = true; });
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibX"), true)).catch(() => {});
    await until(() => ev(() => window.__desk.waiting.length === 1), "X's check");
    ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibY"), true)).catch(() => {});
    await until(() => ev(() => window.__t.RAFFLE.queue.length === 1), "Y queued");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await idle();
    await sleep(300);
    assert.deepEqual(await got(n0), [["You won Target's drawing", L("Sample X Box"), "pv-raffle"],
      ["2 Target drawing wins", L("Sample Y Tin") + "\n" + L("Sample X Box"), "pv-raffle"]], "one run, two mailboxes");
    // Another run (X's next email sync) with one more: all three.
    await addMail("x.one@gmail.com", [mailX(103, "Sample X Two")]);
    const n1 = (await notes()).length;
    await synced("ibX");
    await sleep(300);
    assert.deepEqual(await got(n1), [["3 Target drawing wins", [L("Sample X Two"), L("Sample Y Tin"), L("Sample X Box")].join("\n"), "pv-raffle"]], "another run");
    // Check inboxes finds one more: four, three lines and "+ 1 more"; its toast names the new one.
    await addMail("y.two@example.com", [mY(104, "Sample Y Two")]);
    const n2 = (await notes()).length, t2 = (await toasts()).length;
    await page.focus('#main [data-act="raffle-check"]');
    await page.keyboard.press("Enter");
    await until(async () => (await toasts()).slice(t2).some((x) => x.startsWith("Checked")), "the toast");
    await idle();
    assert.deepEqual(await got(n2), [["4 Target drawing wins", [L("Sample Y Two"), L("Sample X Two"), L("Sample Y Tin")].join("\n") + "\n+ 1 more", "pv-raffle"]], "Check inboxes");
    assert.deepEqual((await toasts()).slice(t2).filter((x) => /drawing|Checked/.test(x)), ["You won Target's drawing: " + L("Sample Y Two"), "Checked 2 inboxes: 1 new win"]);
    // Across a lock too (only keys and times are kept; the lines are read from the unlocked vault).
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await deskUnlock();
    await addMail("x.one@gmail.com", [mailX(105, "Sample After Lock")]);
    const n3 = (await notes()).length;
    await synced("ibX");
    await sleep(300);
    assert.deepEqual(await got(n3), [["5 Target drawing wins", [L("Sample After Lock"), L("Sample Y Two"), L("Sample X Two")].join("\n") + "\n+ 2 more", "pv-raffle"]], "after a lock");
    // A win gone from the vault (and its email from the mailbox) isn't listed.
    await ev((k) => { const S = window.__t.S, m = Object.assign({}, S.settings.raffleWins), D = window.__desk, mk = D.mk("x.one@gmail.com"); delete m[k]; S.settings.raffleWins = m; window.__t.persist(); D.mail[mk] = D.mail[mk].filter((e) => e.id !== k); }, hx(105));
    await addMail("x.one@gmail.com", [mailX(106, "Sample Last One")]);
    const n4 = (await notes()).length;
    await synced("ibX");
    await sleep(300);
    assert.deepEqual(await got(n4), [["5 Target drawing wins", [L("Sample Last One"), L("Sample Y Two"), L("Sample X Two")].join("\n") + "\n+ 2 more", "pv-raffle"]], "a deleted win isn't listed");
  });

  // The notification's list leaves out a win whose deadline passed and one announced over a day ago, and counts every open one,
  // past 100 too (the eighth review of 1.9.167). Each in a vault of its own.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: the notification's list drops a win whose deadline passed and one announced over a day ago", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await view();
    await tick(6 * MIN);
    const got = async (from) => (await notes()).slice(from).map((x) => [x.title, x.body]);
    const m = (n, p, until_, tag) => dmail(n, { at: CLOCK - 10 * MIN, to: `x.one+${tag}@gmail.com`, p, until: until_, x: { deliveredTo: ["x.one@gmail.com"] } });
    const line = (p, d) => p + " " + cp(0xb7) + " buy by " + d;
    const FAR = "Sat, Dec 12, 10 AM CT";
    // A, open for days, and B, due in 2 hours.
    await setMail("x.one@gmail.com", [m(301, "Sample Far Box", "Dec 12 at 10am CT", "a"), m(302, "Sample Soon Tin", "Dec 7 at 7am CT", "b")]);
    let n = (await notes()).length;
    await synced("ibX");
    assert.deepEqual(await got(n), [["2 Target drawing wins", line("Sample Far Box", FAR) + "\n" + line("Sample Soon Tin", "Mon, Dec 7, 7 AM CT")]]);
    // 3 hours on, B's deadline has passed: C's notification lists C and A.
    await tick(3 * HOUR);
    await addMail("x.one@gmail.com", [m(303, "Sample Third Tin", "Dec 12 at 10am CT", "c")]);
    n = (await notes()).length;
    await synced("ibX");
    assert.deepEqual(await got(n), [["2 Target drawing wins", line("Sample Third Tin", FAR) + "\n" + line("Sample Far Box", FAR)]], "B's deadline passed");
    // 25 hours on, A and C were announced over a day ago (still open): D's lists D alone.
    await tick(25 * HOUR);
    await addMail("x.one@gmail.com", [m(304, "Sample Fourth Box", "Dec 12 at 10am CT", "d")]);
    n = (await notes()).length;
    await synced("ibX");
    assert.deepEqual(await got(n), [["You won Target's drawing", line("Sample Fourth Box", FAR)]], "a day later");
  });
  await test("desktop 16: clicking a win's notification opens Target Raffle with no search and nothing picked, and maximizes the sections of the wins it lists, only those", async () => {
    const k = hx(304), kA = hx(301);
    assert.equal((await notes()).at(-1).tag, "pv-raffle");
    const keyOf = (by, key) => ev(({ by, key }) => { const T = window.__t; return T.raffleRows(T.S.settings.raffleWins, { now: Date.now(), by }).groups.find((g) => g.rows.some((r) => r.k === key)).g; }, { by, key });
    const dayD = await keyOf("date", k), dayA = await keyOf("date", kA), pkD = await keyOf("product", k), pkA = await keyOf("product", kA);
    assert.notEqual(dayD, dayA);
    for (const by of ["date", "product"]) {
      // A's day and product picked, a search for it, and D's and A's sections minimized: the new win, D, is hidden.
      await ev(({ by, min }) => { const T = window.__t; T.S.settings.raffleView = by; T.S.settings.raffleMin = { [by]: min }; T.persist(); }, { by, min: by === "date" ? [dayD, dayA] : [pkD, pkA] });
      await view();
      await ev(({ dayA, pkA }) => { const T = window.__t; T.RAFFLE.day = dayA; T.RAFFLE.pk = pkA; T.UI.q = "far"; document.querySelector("#q").value = "far"; T.renderMain(); }, { dayA, pkA });
      assert.equal(await page.$(`#main [data-rf="${k}"]`), null, by + ": hidden before");
      await ev(() => { const T = window.__t; T.UI.view = "orders"; T.render(); });
      await ev(() => window.__lastNote.onclick());
      await page.waitForSelector(`#main [data-rf="${k}"]`);
      assert.deepEqual(await ev(() => { const T = window.__t; return [T.UI.view, T.UI.q, document.querySelector("#q").value, T.RAFFLE.day, T.RAFFLE.pk]; }), ["raffle", "", "", "", ""], by);
      assert.deepEqual((await settingsOf("raffleMin"))[by], [by === "date" ? dayA : pkA], by + ": only the listed win's section is maximized");
      assert.equal(await page.$(`#main [data-rf="${kA}"]`), null, by + ": A's section stays minimized");
    }
    await ev(() => { const T = window.__t; delete T.S.settings.raffleMin; T.S.settings.raffleView = "date"; T.persist(); T.renderMain(); });
  });
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: 150 open wins at once: the notification counts them all, as the toast does, and the next win makes 151", async () => {
    await addInbox(INB("ibX", "x.one@gmail.com"));
    await view();
    await tick(6 * MIN);
    const m = (n) => dmail(n, { at: CLOCK - HOUR, to: `x.one+t${n}@gmail.com`, p: "Sample Box " + n, x: { deliveredTo: ["x.one@gmail.com"] } });
    const list = []; for (let n = 400; n < 550; n++) list.push(m(n));
    await answer([{ partial: false, wins: list }], "ibX");
    const t0 = (await toasts()).length, n0 = (await notes()).length;
    await synced("ibX");
    const last = (x) => [x.title, x.body.split("\n").length, x.body.split("\n").pop()];
    assert.deepEqual((await notes()).slice(n0).map(last), [["150 Target drawing wins", 4, "+ 147 more"]]);
    assert.deepEqual((await toasts()).slice(t0).filter((x) => /drawing/.test(x)), ["150 Target drawing wins"]);
    await answer([{ partial: false, wins: [m(600)] }], "ibX");
    const n1 = (await notes()).length;
    await synced("ibX");
    assert.deepEqual((await notes()).slice(n1).map(last), [["151 Target drawing wins", 4, "+ 148 more"]]);
  });

  // A check refused on a mistyped address, then the address fixed in the inbox editor (the same inbox, another mailbox): the note
  // naming the old address goes at once; a mailbox saved twice keeps its note while its other copy has it (the ninth review of
  // 1.9.167).
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: a refused check's note goes once the inbox's address is fixed; a mailbox saved twice keeps it on its other copy", async () => {
    const raffleNotes = () => page.$$eval("#main .rf-fail", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    const fixIds = () => page.$$eval('#main .rf-fail [data-act="edit-inbox"]', (els) => els.map((e) => e.dataset.id));
    const AUTH_ERR = "Invalid credentials (Failure)", REFUSED = (e) => `Couldn't check ${e}: the email or app password was refused.Fix password`;
    const press = async () => {
      const t0 = (await toasts()).length;
      await page.click('#main [data-act="raffle-check"]');
      await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
      await idle();
      await sleep(200);
      return (await toasts()).slice(t0).filter((x) => x.startsWith("Checked"));
    };
    await addInbox(INB("ibX", "x.oen.sample@gmail.com"));
    await view();
    await tick(6 * MIN);
    await answer([{ ok: false, error: AUTH_ERR }], "ibX");
    assert.deepEqual(await press(), ["Checked 0 of 1 inbox: no new wins. Couldn't check x.oen.sample@gmail.com"]);
    assert.deepEqual(await raffleNotes(), [REFUSED("x.oen.sample@gmail.com")]);
    assert.deepEqual(await fixIds(), ["ibX"]);
    // Fix password opens the editor; the address is corrected there and saved.
    await page.click('#main .rf-fail [data-act="edit-inbox"]');
    await page.waitForSelector("#i-save");
    await sleep(400);
    await page.fill('[name="i_email"]', "x.one.sample@gmail.com");
    await page.click("#i-save");
    await page.waitForSelector("#i-save", { state: "detached" });
    await sleep(300);
    if ((await ev(() => window.__t.UI.view)) !== "raffle") await view();
    assert.deepEqual(await raffleNotes(), [], "no note naming the old address");
    await tick(6 * MIN);
    await answer([{ ok: true, wins: [] }], "ibX");
    assert.deepEqual(await press(), ["Checked 1 inbox: no new wins"]);
    assert.deepEqual(await raffleNotes(), []);
    // A mailbox saved twice, refused: its copy named by the note moves to another mailbox, and the note stays on the other copy.
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id !== "ibX"); window.__t.persist(); });
    await addInbox(INB("ibA", "sam.sample@gmail.com"));
    await addInbox(INB("ibA2", "Sam.Sample+t2@gmail.com"));
    await view();
    await tick(6 * MIN);
    await answer([{ ok: false, error: AUTH_ERR }], "ibA");
    await answer([{ ok: false, error: AUTH_ERR }], "ibA2");
    assert.deepEqual(await press(), ["Checked 0 of 1 inbox: no new wins. Couldn't check sam.sample@gmail.com"]);
    const before = await raffleNotes();
    assert.equal(before.length, 1);
    const failed = await ev(() => (window.__t.RAFFLE.fail["samsample@gmail.com"] || {}).id), other = failed === "ibA" ? "ibA2" : "ibA";
    await ev((id) => { const ib = window.__t.S.inboxes.find((i) => i.id === id); ib.email = "pat.other.sample@gmail.com"; window.__t.persist(); window.__t.renderMain(); }, failed);
    assert.deepEqual(await raffleNotes(), before, "the mailbox is still saved, on its other copy");
    assert.deepEqual(await fixIds(), [other], "Fix password on that copy");
    // A copy with no app password (as an import can save a Gmail dot version) isn't one a check uses: it doesn't keep the note.
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id !== "ibA" && i.id !== "ibA2"); window.__t.persist(); });
    await addInbox(Object.assign(INB("ibP", "lee.sample@gmail.com"), { password: "" }));
    await addInbox(INB("ibL", "leesample@gmail.com"));
    await view();
    await tick(6 * MIN);
    await answer([{ ok: false, error: AUTH_ERR }], "ibL");
    assert.deepEqual(await press(), ["Checked 0 of 1 inbox: no new wins. Couldn't check leesample@gmail.com"]);
    assert.deepEqual(await raffleNotes(), [REFUSED("leesample@gmail.com")]);
    assert.deepEqual(await fixIds(), ["ibL"]);
    await ev(() => { const ib = window.__t.S.inboxes.find((i) => i.id === "ibL"); ib.email = "pat.third.sample@gmail.com"; window.__t.persist(); window.__t.renderMain(); });
    assert.deepEqual(await raffleNotes(), [], "only a copy with no app password has the mailbox");
    await tick(6 * MIN);
    await answer([{ ok: true, wins: [] }], "ibL");
    assert.deepEqual(await press(), ["Checked 1 inbox: no new wins"]);
    assert.deepEqual(await raffleNotes(), []);
  });

  // A vault opened without a lock before it starts with none of the last one's Target Raffle state (the eighth review of
  // 1.9.167): a restore while unlocked, and Erase vault then a new vault, here with an inbox of the same address, so only that
  // reset keeps the old notes out; an inbox deleted since takes its notes with it.
  await page.context().close();
  await deskOpen(16);
  await test("desktop 16: a restore while unlocked, or Erase vault then a new vault, shows none of the last one's Check inboxes notes", async () => {
    const raffleNotes = () => page.$$eval("#main .rf-fail", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    const IB = INB("ibX", "old.owner.sample@gmail.com");
    const leave = async () => {
      await view();
      await tick(6 * MIN);
      await answer([{ partial: true, wins: [], missed: [{ folder: "[Gmail]/Spam", error: "Sample refusal" }] }], "ibX");
      const t0 = (await toasts()).length;
      await page.click('#main [data-act="raffle-check"]');
      await until(async () => (await toasts()).slice(t0).some((x) => x.startsWith("Checked")), "Check inboxes");
      await idle();
      assert.deepEqual(await raffleNotes(), ["Some wins in old.owner.sample@gmail.com weren't read yet: press Check inboxes again.", "Couldn't check [Gmail]/Spam in old.owner.sample@gmail.com"]);
    };
    await addInbox(IB);
    await ev(() => window.__t.persist());
    await sleep(300);
    const backup = await ev(() => JSON.stringify(window.__t.VAULT));   // a backup with the inbox
    await leave();
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id !== "ibX"); window.__t.persist(); window.__t.renderMain(); });
    assert.deepEqual(await raffleNotes(), [], "an inbox deleted since: its notes go");
    await addInbox(IB);
    // Restored while unlocked, the inbox in the backup too.
    await ev(() => { window.__t.UI.view = "settings-view"; window.__t.render(); });
    await page.click('[data-act="settings-restore"]');
    await page.waitForSelector("#rs-text");
    await page.fill("#rs-text", backup);
    await page.fill("#rs-pw", PW);
    await page.click("#rs-go");
    await page.waitForSelector("#cf-go");
    await page.click("#cf-go");
    await until(async () => (await toasts()).some((x) => x.startsWith("Restored")), "the restore", 20000);
    await ev(() => window.__t.quiet());
    assert.equal(await ev(() => window.__t.RAFFLE.last), null);
    await view();
    assert.deepEqual(await raffleNotes(), [], "after the restore");
    // Erase vault, then a new vault with an inbox of the same address.
    await leave();
    await ev(() => { window.__t.UI.view = "settings-view"; window.__t.render(); });
    await page.click('[data-act="settings-erase"]');
    await page.waitForSelector("#cw");
    await page.fill("#cw", "ERASE");
    await page.click("#cf-go");
    await page.waitForSelector("#pw2", { timeout: 15000 });
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
    await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
    await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
    await ev(() => { window.__t.quiet(); window.__t.S.settings.autoLockMin = 0; window.__t.persist(); });
    assert.equal(await ev(() => window.__t.RAFFLE.last), null);
    await addInbox(IB);
    await view();
    assert.deepEqual(await raffleNotes(), [], "the new vault");
  });
  await page.context().close();

  // ---- The hold (the second review of 1.9.168): a new Target order waits for a check of its mailbox that started after it.
  await deskOpen(16);
  // A Target confirmation as desktop 16's email sync returns one.
  const omail = (no, item, at) => ({ uid: 9000 + (no % 1000), subject: "Thanks for your order, Sam!", from: "Target <orders@oe.target.com>", to: "sam.sample+t1@gmail.com", date: new Date(at).toISOString(), images: [],
    text: ["Thanks for your order, Sam!", "Order #" + no, "Delivers to:", "Sam Sample, 100 Sample St, Austin, TX 78701", item, "Qty: 1", "$54.99 / ea", "Subtotal (1 item)", "$54.99", "Estimated tax", "$4.54", "Total", "$59.53", "Visa ****1234"].join("\n") });
  const queueMail = (list) => ev((list) => { window.__desk.emails.ibA = list; }, list);
  const ord = (no) => ev((no) => { const o = window.__t.S.orders.find((x) => x.orderNo === no); return o ? JSON.parse(JSON.stringify(o)) : null; }, no);
  const sentNos = (from) => alertEvents(from).map((e) => e.orderNo);
  const MISSED = { wins: [], missed: [{ folder: "[Gmail]/Spam", error: "NO [UNAVAILABLE] Try again later" }], scanned: 0 };
  await test("desktop 16, the owner's FAFO: an email sync that brings a drawing win's purchase: kept with its email's time, held (rwait, synced), its mailbox checked at once, then marked and never sent; the other new order goes (1.9.168)", async () => {
    W.premium = { premium: true, owner: true };
    W.accounts = [{ email: "Sam.Sample+t1@gmail.com", store: "target" }];
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => window.__t.isPremiumOwner());
    await ev((since) => { const T = window.__t; T.S.settings.orderAlerts = { on: true, since }; T.OALERT.accounts = null; T.persist(); }, CLOCK - 20 * DAY);
    await addInbox(INB("ibA", "sam.sample@gmail.com"));
    const parsed = await ev((m) => { const r = window.__t.parseOrderEmail([m.subject, m.from, m.text].join("\n")); return r && [r.orderNo, r.item]; }, omail(912000000000801, "Sample Sync Box", CLOCK));
    assert.deepEqual(parsed, ["912000000000801", "Sample Sync Box"], "the sample email reads as a Target order");
    // An order keeps when its email was sent from the start (planOrderImport), before any confirmation repairs it.
    assert.deepEqual(await ev((t) => window.__t.planOrderImport([{ store: "target", orderNo: "912000000000899", item: "Sample", at: "2026-12-07", mailAt: t }]).add.map((o) => o.mailAt), CLOCK - HOUR), [CLOCK - HOUR]);
    await synced("ibA", 0);   // a check now: the next email sync comes within 5 minutes of it
    const a0 = W.alertPosts.length;
    await addMail("sam.sample@gmail.com", [dmail(81, { at: CLOCK - 40 * MIN, p: "Sample Sync Box", until: "Dec 9 at 10am CT" })]);
    await queueMail([omail(912000000000801, "Sample Sync Box", CLOCK - 20 * MIN), omail(912000000000802, "Sample Plain Tin", CLOCK - 15 * MIN)]);
    const c = await synced("ibA", 0);
    assert.equal(c.length, 1, "checked at once, though the last check ended under 5 minutes ago: orders came");
    const o1 = await ord("912000000000801");
    assert.deepEqual([o1.mailAt, o1.rwait, o1.raffle, typeof o1.rck], [CLOCK - 20 * MIN, o1.createdAt, hx(81), "number"]);
    assert.equal(await ev(() => window.__t.syncPayloadState(window.__t.S).orders.find((o) => o.orderNo === "912000000000801").rwait > 0), true, "rwait syncs, so every device holds it");
    await until(() => sentNos(a0).includes("912000000000802"), "the other order's alert");
    await sleep(300);
    assert.deepEqual(sentNos(a0), ["912000000000802"], "the purchase never went");
  });

  await test("desktop 16, the owner's FAFO: an order first seen from a later email takes its confirmation's earlier time; one from before 1.9.168 never takes a later email's (1.9.168)", async () => {
    // A 1.9.167 order (no email time, bought weeks ago): a refund email about it now gives it none (the third review).
    await ev((o) => { const T = window.__t; T.S.orders.push(o); T.persist(); }, { id: "o-old", store: "target", orderNo: "912000000000810", item: "Sample Old Tin", qty: "1", total: "$9.99",
      inbox: "sam.sample@gmail.com", sentTo: "sam.sample+t1@gmail.com", at: "2026-11-20", createdAt: Date.UTC(2026, 10, 20, 18), updatedAt: Date.UTC(2026, 10, 20, 18), stage: "delivered", buyerTold: { placed: 1, delivered: 1 }, tracking: [] });
    await queueMail([Object.assign(omail(912000000000810, "Sample Old Tin", CLOCK - 5 * MIN), { subject: "We've processed your refund", uid: 9810 })]);
    await synced("ibA");
    assert.equal((await ord("912000000000810")).mailAt, undefined, "a later email: no time");
    await queueMail([omail(912000000000810, "Sample Old Tin", Date.UTC(2026, 10, 20, 17))]);
    await synced("ibA");
    assert.equal((await ord("912000000000810")).mailAt, Date.UTC(2026, 10, 20, 17), "its confirmation: when it was placed");
    await queueMail([Object.assign(omail(912000000000809, "Sample Late Mail Tin", CLOCK - 5 * MIN), { subject: "Your Target order #912000000000809", uid: 9809 })]);
    await synced("ibA");
    const at1 = (await ord("912000000000809")).mailAt;
    assert.equal(at1, CLOCK - 6 * MIN - 5 * MIN);
    await queueMail([omail(912000000000809, "Sample Late Mail Tin", CLOCK - HOUR)]);
    await synced("ibA");
    assert.equal((await ord("912000000000809")).mailAt, CLOCK - 6 * MIN - HOUR, "the confirmation's time");
  });

  await test("desktop 16, the owner's FAFO: locked while that check runs and back 26 hours later: held until a check of its mailbox has ended, then marked and never sent (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await addMail("sam.sample@gmail.com", [dmail(82, { at: CLOCK - 30 * MIN, p: "Sample Lock Box", until: "Dec 9 at 10am CT" })]);
    await queueMail([omail(912000000000803, "Sample Lock Box", CLOCK - 10 * MIN)]);
    await ev(() => { window.__desk.hold = true; });
    await tick(6 * MIN);
    const n = await callsNow();
    await ev(() => { window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true); });
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "the check's call");
    assert.ok((await ord("912000000000803")).rwait > 0);
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await tick(26 * HOUR);   // a weekend away counts for nothing on the desktop that checks (the fourth review)
    await deskUnlock();
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(600);
    assert.ok(!sentNos(a0).includes("912000000000803"), "held: no check has ended since it came (the lock stopped that one)");
    // The tick checks its mailbox again at once (the lock forgot when it was last checked), with no email sync: ibA is Auto off.
    const n2 = await callsNow(), s2 = await ev(() => window.__desk.syncs.length);
    await ev(() => window.__t.raffleTick());
    await idle();
    assert.deepEqual([(await callsNow()) - n2, (await ev(() => window.__desk.syncs.length)) - s2], [1, 0]);
    const o = await ord("912000000000803");
    assert.deepEqual([o.raffle, typeof o.rck], [hx(82), "number"]);
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000803"), "never sent");
  });

  await test("desktop 16, the owner's FAFO: a check that couldn't open Spam lets nothing go; the next reads it, finds the win there and marks the purchase; one with no win goes 2 hours on, when a check ends (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await queueMail([omail(912000000000804, "Sample Spam Box", CLOCK - 5 * MIN)]);
    await answer([MISSED], "ibA");
    await synced("ibA");
    let o = await ord("912000000000804");
    assert.deepEqual([o.rck, o.raffle], [undefined, undefined], "Spam unread: not let go");
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000804"));
    await addMail("sam.sample@gmail.com", [dmail(84, { at: CLOCK - 20 * MIN, p: "Sample Spam Box", until: "Dec 9 at 10am CT" })]);
    await synced("ibA");
    o = await ord("912000000000804");
    assert.deepEqual([o.raffle, typeof o.rck], [hx(84), "number"]);
    // An order with no win whose mailbox's checks keep leaving Spam unread: a sleep doesn't let it go, 2 hours of FAFO running does,
    // its mailbox checked again every 15 minutes meanwhile (the third review: by the clock, one failed check after a night's sleep
    // let a purchase go).
    await queueMail([omail(912000000000805, "Sample Quiet Tin", CLOCK - 5 * MIN)]);
    await answer(Array(30).fill(MISSED), "ibA");
    await synced("ibA");
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(400);
    assert.ok(!sentNos(a0).includes("912000000000805"), "held");
    await tick(3 * HOUR);   // asleep
    await ev(() => { window.__t.raffleTick(); window.__t.reportOrderAlerts(); });
    await sleep(400);
    assert.ok(!sentNos(a0).includes("912000000000805"), "a sleep of 3 hours doesn't count");
    const c0 = await callsNow();
    for (let i = 0; i < 70 && !sentNos(a0).includes("912000000000805"); i++) { await tick(2 * MIN); await ev(() => window.__t.raffleTick()); await sleep(40); }
    await until(() => sentNos(a0).includes("912000000000805"), "sent after 2 hours of FAFO running");
    const n = (await callsNow()) - c0;
    assert.ok(n >= 6 && n <= 10, `its mailbox checked again every 15 minutes meanwhile (${n})`);
    assert.equal((await ord("912000000000805")).rck, undefined, "never let go by a check: by the 2 hours");
    await answer([], "ibA");
    assert.ok(!sentNos(a0).includes("912000000000804"));
  });

  await test("desktop 16, the owner's FAFO: asleep with its check out, the check failing on waking lets nothing go; the next finds the win and marks the purchase (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await addMail("sam.sample@gmail.com", [dmail(85, { at: CLOCK - 30 * MIN, p: "Sample Sleep Box", until: "Dec 9 at 10am CT" })]);
    await queueMail([omail(912000000000811, "Sample Sleep Box", CLOCK - 10 * MIN)]);
    await answer([{ ok: false, error: "The mail server stopped answering partway through." }], "ibA");
    await ev(() => { window.__desk.hold = true; });
    await tick(16 * MIN);
    const n = await callsNow();
    await ev(() => { window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true); });
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "the check's call");
    await tick(8 * HOUR);   // the computer sleeps with the check out; on waking it fails
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await idle();
    await ev(() => { window.__t.raffleTick(); window.__t.reportOrderAlerts(); });
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000811"), "one failed check after a sleep lets nothing go");
    await synced("ibA", 16 * MIN);
    const o = await ord("912000000000811");
    assert.deepEqual([o.raffle, typeof o.rck], [hx(85), "number"]);
    await sleep(400);
    assert.ok(!sentNos(a0).includes("912000000000811"), "never sent");
  });

  await test("desktop 16, the owner's FAFO: 2 hours of FAFO running with no check able to run let nothing go; the first check after does (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await queueMail([omail(912000000000812, "Sample Blocked Tin", CLOCK - 5 * MIN)]);
    await ev(() => { window.__desk.hold = true; });
    await tick(16 * MIN);
    const n = await callsNow();
    await ev(() => { window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true); });
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "its check's call, held open");
    // The check never ends (it hangs): no check can tell for 2.5 hours of FAFO running.
    for (let i = 0; i < 75; i++) { await tick(2 * MIN); await ev(() => window.__t.raffleTick()); }
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000812"), "held: no check reached its mailbox");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await idle();
    assert.equal(typeof (await ord("912000000000812")).rck, "number");
    await until(() => sentNos(a0).includes("912000000000812"), "its alert once a check let it go");
  });

  await test("desktop 16, the owner's FAFO: checks that fail on the network for 2 hours of FAFO running let nothing go; the first that signs in does (1.9.168)", async () => {
    const a0 = W.alertPosts.length, NET = { ok: false, error: "The mail server stopped answering partway through (a network hiccup or a busy server). Try again in a moment." };
    await queueMail([omail(912000000000815, "Sample Offline Tin", CLOCK - 5 * MIN)]);
    await answer(Array(30).fill(NET), "ibA");
    await synced("ibA");
    const c0 = await callsNow();
    for (let i = 0; i < 75; i++) { await tick(2 * MIN); await ev(() => window.__t.raffleTick()); await sleep(20); }
    await idle();
    assert.ok((await callsNow()) - c0 >= 6, "checked again every 15 minutes");
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000815"), "held: none of those checks reached its mailbox");
    await answer([], "ibA");
    await tick(16 * MIN);
    await ev(() => window.__t.raffleTick());
    await idle();
    assert.equal(typeof (await ord("912000000000815")).rck, "number");
    await until(() => sentNos(a0).includes("912000000000815"), "its alert once a check signed in");
  });

  await test("desktop 16, the owner's FAFO: the recheck signs in with the copy of a mailbox whose last sync worked (1.9.168)", async () => {
    // A stale copy of the same mailbox saved first, its last sync failing.
    await ev(() => { const S = window.__t.S; S.inboxes.unshift({ id: "ibA0", email: "Sam.Sample@gmail.com", password: "old-app-pw", host: "imap.gmail.com", port: 993, provider: "gmail", auto: false, syncError: "Sign-in failed." });
      S.inboxes.find((i) => i.id === "ibA").lastSync = Date.now(); window.__t.persist(); });
    await queueMail([omail(912000000000813, "Sample Copy Tin", CLOCK - 5 * MIN)]);
    await ev(() => { window.__desk.hold = true; });
    await tick(16 * MIN);
    await ev(() => { window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true); });
    await until(async () => await ev(() => !!window.__desk.release), "its check's call");
    await ev(() => window.__t.lock());   // the lock cuts the check and forgets when it ran
    await page.waitForSelector("#pw1");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await deskUnlock();
    const n = await callsNow();
    await ev(() => window.__t.raffleTick());
    await idle();
    assert.deepEqual((await callsFrom(n)).map((c) => c.cfg.id), ["ibA"], "not the stale copy");
    await ev(() => { const S = window.__t.S; S.inboxes = S.inboxes.filter((i) => i.id !== "ibA0"); window.__t.persist(); });
  });

  await test("desktop 16, the owner's FAFO: a sync that brings orders while Check inboxes reads that mailbox gets a check of its own after it, which lets them go (1.9.168)", async () => {
    const a0 = W.alertPosts.length, n = await callsNow();
    await ev(() => { window.__desk.hold = true; });
    await tick(6 * MIN);
    await ev(() => { window.__t.raffleCheckAll(); });
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "Check inboxes' call");
    await queueMail([omail(912000000000806, "Sample Queue Tin", CLOCK - 5 * MIN)]);
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true));
    assert.equal(await ev(() => window.__t.RAFFLE.queue.length), 1, "queued behind Check inboxes");
    await ev(() => { const D = window.__desk; D.hold = false; while (D.release) D.release(); });
    await idle();
    assert.deepEqual((await callsFrom(n)).map((c) => c.cfg.id), ["ibA", "ibA"]);
    assert.equal(typeof (await ord("912000000000806")).rck, "number");
    await until(() => sentNos(a0).includes("912000000000806"), "its alert");
  });

  await test("desktop 16, the owner's FAFO: a check that lets orders go while another order alert run is out: they go when that run ends (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await ev(async (o) => { const T = window.__t; T.S.orders.push(o); T.persist(); }, { id: "o-ship", store: "target", orderNo: "912000000000807", item: "Sample Ship Tin", qty: "1", total: "$9.99", inbox: "sam.sample@gmail.com", sentTo: "sam.sample+t1@gmail.com",
      at: await dayOf(CLOCK - DAY), mailAt: CLOCK - DAY, createdAt: CLOCK - DAY, updatedAt: CLOCK, stage: "shipped", buyerTold: { placed: 1 }, buyerTrk: "[]", tracking: [], rck: CLOCK - DAY });
    let open;
    W.alertHold = new Promise((r) => { open = r; });
    await queueMail([omail(912000000000808, "Sample Rerun Tin", CLOCK - 5 * MIN)]);
    await ev(() => { window.__desk.hold = true; });
    await tick(6 * MIN);
    const n = await callsNow();
    await ev(() => { window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true); });
    await until(() => sentNos(a0).includes("912000000000807"), "the shipped step's request, held open");
    await until(async () => (await callsNow()) > n && (await ev(() => !!window.__desk.release)), "the check's call");
    await ev(() => { window.__desk.hold = false; window.__desk.release(); });
    await until(async () => typeof (await ord("912000000000808")).rck === "number", "let go by the check");
    await sleep(300);
    assert.ok(!sentNos(a0).includes("912000000000808"), "the other run is still out");
    W.alertHold = null; open();
    await until(() => sentNos(a0).includes("912000000000808"), "sent when that run ended");
  });

  await test("desktop 16, the owner's FAFO: with sync on and a window holding a newer online copy back, a held order's mailbox is still checked and the purchase marked (1.9.168)", async () => {
    const a0 = W.alertPosts.length;
    await syncOnNow();
    // Another device's save, and a window open: rounds can't merge it, so the copy isn't caught up.
    W.vault.record = await ev(async (rev) => {
      const T = window.__t, st = JSON.parse(JSON.stringify(T.syncPayloadState(T.S))), now = Date.now() + 1;
      st.settings.sampleOther = 1;
      return await T.syncSeal(T.KEY, T.VAULT.salt, T.VAULT.iter, { format: "orbit-sync-state", v: 1, seq: rev, vid: 777, at: now, device: "Laptop", mt: { "s:sampleOther": now }, state: st });
    }, W.vault.rev + 1);
    W.vault.rev += 1;
    await ev(() => { const T = window.__t; T.UI.view = "orders"; T.render(); });
    await page.click('#main [data-act="new-order"] >> nth=0');
    await page.waitForSelector(".layer:not([inert])");
    await ev(() => window.__t.syncRun());
    await until(async () => !(await ev(() => window.__t.SYNC.busy)), "the round, left waiting");
    await tick(MIN);   // past the 30 seconds a round's read counts as caught up
    assert.equal(await ev(() => window.__t.raffleCaughtUp()), false, "the copy is behind, and can't merge while the window is open");
    // An email sync that brings nothing new queues the mailbox, with no order held there: it waits for a round.
    await queueMail([]);
    await tick(6 * MIN);
    const n0 = await callsNow();
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true));
    await sleep(300);
    assert.deepEqual([await ev(() => window.__t.RAFFLE.queue.map((q) => q.id)), (await callsNow()) - n0], [["ibA"], 0], "queued, waiting for a round");
    // The next email sync brings the purchase and its win: the mailbox, queued already, is checked now (the fifth review: nothing ran
    // the queue for it, so it waited the whole time the window was open).
    await addMail("sam.sample@gmail.com", [dmail(86, { at: CLOCK - 30 * MIN, p: "Sample Window Box", until: "Dec 9 at 10am CT" })]);
    await queueMail([omail(912000000000814, "Sample Window Box", CLOCK - 10 * MIN)]);
    // Another mailbox, with no order held, queued first: it waits for a round, and doesn't keep the held one's check waiting.
    await addInbox(INB("ibC", "pat.sample@gmail.com"));
    await ev(() => { const T = window.__t; T.RAFFLE.queue.push({ id: "ibC", box: T.cleanBoxKey("pat.sample@gmail.com") }); });
    const n = await callsNow();
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true));
    await until(async () => (await callsNow()) > n, "its check, with the window still open", 15000);
    await until(() => ev(() => { const T = window.__t; return !T.RAFFLE.running && T.RAFFLE_CHECKING.size === 0; }), "the held mailbox's check", 20000);
    const o = await ord("912000000000814");
    assert.deepEqual([o.raffle, typeof o.rck], [hx(86), "number"]);
    const calls = await callsFrom(n);
    assert.ok(calls.length > 0 && calls.every((c) => c.cfg.id === "ibA"), "only the held mailbox: " + calls.map((c) => c.cfg.id));
    assert.deepEqual(await ev(() => window.__t.RAFFLE.queue.map((q) => q.id)), ["ibC"], "the other one waits");
    assert.ok(await ev(() => window.__t.RAFFLE.want.has("check")), "for a round");
    await sleep(400);
    assert.ok(!sentNos(a0).includes("912000000000814"));
    // Queued again with none held, then an order held there that no email sync brought (another desktop's, synced in): the tick's
    // recheck runs the queue for it.
    await queueMail([]);
    await tick(6 * MIN);
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes.find((i) => i.id === "ibA"), true));
    await sleep(300);
    assert.deepEqual(await ev(() => window.__t.RAFFLE.queue.map((q) => q.id)), ["ibC", "ibA"], "queued again, waiting");
    await ev((o) => { const T = window.__t; T.S.orders.push(o); T.persist(); }, { id: "o-merged", store: "target", orderNo: "912000000000818", item: "Sample Merged Tin", qty: "1", total: "$9.99",
      inbox: "sam.sample@gmail.com", sentTo: "sam.sample+t1@gmail.com", at: await dayOf(CLOCK), mailAt: CLOCK - 3 * MIN, createdAt: CLOCK - 2 * MIN, updatedAt: CLOCK, rwait: CLOCK - 2 * MIN, stage: "placed", tracking: [] });
    const n3 = await callsNow();
    await ev(() => window.__t.raffleTick());
    await until(async () => (await callsFrom(n3)).some((c) => c.cfg.id === "ibA"), "the held mailbox's check, from the tick", 15000);
    await until(async () => typeof (await ord("912000000000818")).rck === "number", "let go by it");
    assert.ok(await page.$(".layer:not([inert])"), "the window is still open");
    // Once the window closes, a round merges the other device's save and the other mailbox's check goes.
    await page.keyboard.press("Escape");
    await until(async () => !(await page.$(".layer")), "the window closed");
    await ev(() => window.__t.syncRun());
    await until(async () => (await callsFrom(n)).some((c) => c.cfg.id === "ibC"), "the other mailbox's check, once a round caught up", 15000);
    await idle();
    W.premium = { premium: false, owner: false }; W.accounts = [];
  });
  await page.context().close();

  // ---- The hold's limit by the clock, on a desktop of its own: its clock jumps a day and more.
  await deskOpen(16);
  await test("desktop 16, the owner's FAFO: checks that always leave Spam unread, in sessions under 2 hours: an order goes at the first check that reaches its mailbox 24 hours after it came, never at one from before a long sleep (1.9.168)", async () => {
    W.premium = { premium: true, owner: true };
    W.accounts = [{ email: "Sam.Sample+t1@gmail.com", store: "target" }];
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => window.__t.isPremiumOwner());
    await ev((since) => { const T = window.__t; T.S.settings.orderAlerts = { on: true, since }; T.OALERT.accounts = null; T.persist(); }, CLOCK - 20 * DAY);
    await addInbox(INB("ibA", "sam.sample@gmail.com"));
    const a0 = W.alertPosts.length;
    await answer(Array(40).fill(MISSED), "ibA");
    await queueMail([omail(912000000000816, "Sample Session Tin", CLOCK - 5 * MIN)]);
    await synced("ibA", 16 * MIN);
    assert.ok((await ord("912000000000816")).rwait > 0);
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(400);
    assert.ok(!sentNos(a0).includes("912000000000816"), "held: Spam unread");
    // Locked for 25 hours (a short session ends with the lock, which starts the running time over): back, held until a check reaches
    // its mailbox, then let go by it, minutes into the session (the fifth review: held for good with sessions under 2 hours).
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await tick(25 * HOUR);
    await deskUnlock();
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000816"), "held: no check since it was unlocked");
    const c0 = await callsNow();
    await ev(() => window.__t.raffleTick());   // its mailbox checked at once after the lock: Spam unread again, but it reached the mailbox
    await until(() => sentNos(a0).includes("912000000000816"), "sent once that check ended");
    assert.equal((await callsNow()) - c0, 1, "one check");
    assert.equal((await ord("912000000000816")).rck, undefined);
    // With no lock, a check that ended before a long sleep (under 24 hours after it came) doesn't let it go; the next check does.
    await queueMail([omail(912000000000817, "Sample Sleep Tin", CLOCK - 5 * MIN)]);
    await synced("ibA", 16 * MIN);
    await tick(26 * HOUR);   // asleep, unlocked
    await ev(() => window.__t.reportOrderAlerts());
    await sleep(500);
    assert.ok(!sentNos(a0).includes("912000000000817"), "held: its only check ended long before the 24 hours were up");
    await ev(() => window.__t.raffleTick());
    await until(() => sentNos(a0).includes("912000000000817"), "sent once a check after the sleep ended");
    await answer([], "ibA");
    await idle();
    W.premium = { premium: false, owner: false }; W.accounts = [];
  });
  await page.context().close();

  // ---- A desktop before 16
  await deskOpen(15);
  await test("desktop 15: the banner and its button, no Check inboxes and no check; raffleChecked.old once the first sync round is in", async () => {
    assert.equal(await ev(() => window.__t.CAN_RAFFLE), false);
    await addInbox(INB("ibA", "sam.sample@gmail.com"));
    await view();
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won " + cp(0xb7) + " needs the newest FAFO download");
    assert.equal(await page.$('#main [data-act="raffle-check"]'), null);
    assert.equal(await text("#main .upd-banner strong"), "Get the newest FAFO download to check your inboxes for wins");
    assert.equal(await text("#main .upd-banner .item-sub"), "This copy of FAFO can't look for Target's drawing emails. Replace your FAFO folder with the newest download; your vault, license and inboxes are kept. Wins your other computers find still show here.");
    assert.equal(await text('#main .upd-banner [data-act="upd-get"]'), "Get the newest FAFO");
    assert.equal(await text("#main .empty h2"), "No drawing wins yet");
    assert.equal(await page.$("#main .empty p"), null);
    await ev(() => window.__t.syncOneInbox(window.__t.S.inboxes[0], true));
    assert.equal(await ev(() => window.__t.RAFFLE.queue.length + window.__t.RAFFLE_CHECKING.size), 0, "nothing queued");
    // Sync on; then at unlock nothing is written before the first round is in, and `old` once it is.
    await syncOnNow();
    W.vault.wait = 120000;
    await ev(() => window.__t.lock());
    await page.waitForSelector("#pw1");
    await deskUnlock();
    await until(() => W.vault.gets.some((x) => !x.done), "the first round's GET");
    await ev(() => window.__t.raffleTick());
    assert.equal(await settingsOf("raffleChecked"), null, "before the first merge: nothing");
    W.vault.wait = 0; W.vault.release();
    await until(async () => !(await ev(() => window.__t.SYNC.busy || window.__t.SYNC.oneStoreDue)), "the first round");
    await ev(() => window.__t.raffleTick());
    assert.deepEqual(await settingsOf("raffleChecked"), { old: CLOCK });
    await view();
    assert.equal(await text("#main .view-sub"), "Drawings your inboxes won " + cp(0xb7) + " needs the newest FAFO download");
    await ev(() => { window.__t.S._local.on = false; window.__t.persist(); });
  });

  await test("desktop 15 with wins (another computer's, and a seller's from 1.9.167): the banner, and the note never says this copy looks; the owner's sentence and the one about deadlines", async () => {
    const SK = "s" + "7e".repeat(10);
    await seedD({ [hx(70)]: own({ p: "Sample Synced Tin" }), [SK]: { v: 1, src: "seller", p: "Sample Seller Tin", due: DUE8, tz: "CT", won: CLOCK - 2 * HOUR, at: CLOCK - 2 * HOUR + MIN } });
    const note = () => page.$$eval("#main p.rf-note:not(.rf-hook-line)", (l) => l.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    W.premium = { premium: false, owner: false };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => !window.__t.isPremiumOwner());
    await view();
    assert.equal(await text("#main .upd-banner strong"), "Get the newest FAFO download to check your inboxes for wins");
    assert.ok((await text("#main .upd-banner .item-sub")).endsWith("Wins your other computers find still show here."), await text("#main .upd-banner .item-sub"));
    assert.deepEqual((await rows()).filter((r) => r.k).map((r) => r.k), [hx(70)], "never the seller's");
    assert.deepEqual(await note(), ["A win leaves this list once its deadline passes."], "a buyer's FAFO: no sentence about sellers");
    // The seller's own FAFO: its sentence alone.
    W.premium = { premium: true, owner: true };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => window.__t.isPremiumOwner());
    await view();
    assert.ok(await page.$("#main .upd-banner"));
    assert.deepEqual(await note(), ["Wins stay in your FAFO: none go to a buyer's FAFO, even on an account you gave them. A win leaves this list once its deadline passes."]);
    // Neither (no license on this computer): the sentence about deadlines alone (1.9.168).
    W.premium = { premium: false, owner: false };
    await ev(() => window.__t.refreshPremium(true));
    await page.waitForFunction(() => !window.__t.isPremiumOwner());
    const none = await ev(() => {
      const k = localStorage.getItem("pv-license");
      localStorage.removeItem("pv-license");
      try { window.__t.renderMain(); return [document.querySelectorAll("#main p.rf-note").length, !!document.querySelector("#main .upd-banner"), document.querySelectorAll("#main .rf-row").length]; }
      finally { localStorage.setItem("pv-license", k); window.__t.renderMain(); }
    });
    assert.deepEqual(none, [1, true, 1]);
    assert.ok(!(await page.$eval("#main", (m) => m.textContent)).includes("FAFO looks in each inbox"));
    // Its seller's win goes too (this copy can't check, but deleting needs no check).
    await ev(() => window.__t.raffleDropSeller());
    await until(async () => !(await wins())[SK], "deleted");
  });
  await page.context().close();

  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
assert.deepEqual(errors, [], "no page errors");
