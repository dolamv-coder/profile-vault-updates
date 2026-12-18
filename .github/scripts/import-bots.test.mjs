// Tests Import profiles reading Stellar AIO and HayhaAIO 2.0 profile files, and Import accounts reading Costco's logins file,
// in the newest page (index-X.Y.Z.html), from 1.9.170 (the owner's request, 2026-12-12: "Please teach FAFO to read Stellar and
// Hayha file", once Costco's slots reach the seller's channel as a Stellar list and a .Hayha file, with its logins as
// email:::password:::imap email:::app password). The real page runs in Chromium (Playwright), as the web version at
// app.fafoaco.com, on a vault made with Use this browser only. It checks that what the page's own exports (toStellar,
// toHayha) and the license worker's Costco files (stellarFromCsv, hayhaFromCsv, read from license-worker/src/index.js) write
// comes back as the same profiles, addresses and cards; that AYCD and FAFO files read as before; the window's words, its
// file picker taking .Hayha, a store picked for profiles the file names none for, and linking to store logins by email; and
// Costco's logins lines in Import accounts (an inbox or none, colons in a password, lines that can't be read, other forms as
// before). Sample data only (Sam Sample, test card numbers).
//   node .github/scripts/import-bots.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have stellarToFlat; a page named on the command line that doesn't is skipped.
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
if (!/function stellarToFlat\(/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no stellarToFlat (Import reading Stellar files): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no stellarToFlat, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, jsonToFlat, planImport, parseAccountLines, toStellar, toHayha, toAycd, flatProfile, slotRow, slotAycd, SLOT_COLS, openImport, openBulkAccounts};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

// The license worker's Costco files: index.js imports cloudflare:sockets, so it doesn't load in node; the functions are read
// from the file and run as they are.
const WSRC = readFileSync(join(root, "license-worker", "src", "index.js"), "utf8");
const fnSrc = (name) => { const i = WSRC.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, "the worker's " + name); return WSRC.slice(i, WSRC.indexOf("\n}\n", i) + 3); };
const constSrc = (name) => { const i = WSRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, "the worker's " + name); return WSRC.slice(i, WSRC.indexOf(";\n", i) + 2); };
const workerHayha = new Function([fnSrc("parseCsv"), constSrc("COUNTRIES"), constSrc("US_STATES"), constSrc("CA_PROVINCES"), constSrc("placeName"),
  constSrc("aycdState"), constSrc("HAYHA_NORM"), fnSrc("hayhaStateCode"), fnSrc("hayhaPhone"), fnSrc("hayhaFromCsv"), "return hayhaFromCsv;"].join("\n"))();
const workerStellar = new Function([fnSrc("parseCsv"), constSrc("US_STATES"), constSrc("CA_PROVINCES"), constSrc("AYCD_CARD"), constSrc("HAYHA_NORM"),
  fnSrc("hayhaStateCode"), fnSrc("hayhaPhone"), constSrc("STELLAR_TYPES"), fnSrc("stellarFromCsv"), "return stellarFromCsv;"].join("\n"))();

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const PW = "sample-pass-170";

// ---- The vault: four Target profiles (made-up people, test card numbers), and Costco store logins with the emails of two.
const ADDR = {
  a1: { first: "Sam", last: "Sample", line1: "123 Sample St", line2: "Apt 4", city: "Austin", state: "TX", zip: "78701", country: "US" },
  a2: { first: "Sam", last: "Sample", line1: "200 Test Ave", line2: "", city: "Austin", state: "TX", zip: "78702", country: "US" },
  a2b: { first: "Pat", last: "Payer", line1: "9 Bill Rd", line2: "Suite 5", city: "Dallas", state: "TX", zip: "75201", country: "US" },
  a3: { first: "Casey", last: "Maple", line1: "1 Maple Rd", line2: "", city: "Toronto", state: "ON", zip: "M5V 2T6", country: "CA" },
  a5: { first: "Dash", last: "Sample", line1: '7 Quote "Q" St, Unit B', line2: "", city: "Austin", state: "Texas", zip: "78703", country: "US" },
};
const CARDS = [
  { id: "c1", nick: "Amex", number: "378282246310005", holder: "Sam Sample", expM: "11", expY: "2033", cvv: "1234" },
  { id: "c2", nick: "Visa", number: "4111111111111111", holder: "", expM: "07", expY: "2030", cvv: "123" },   // no name: the billing name
  { id: "c3", nick: "Casey MC", number: "5555555555554444", holder: "Casey Maple", expM: "12", expY: "2029", cvv: "321" },
  { id: "c5", nick: "Dash JCB", number: "3530111333300000", holder: "Dash Sample", expM: "3", expY: "2031", cvv: "045" },
];
const tgt = { store: "target", storeName: "", mode: "login", loginId: null, email: "", verified: false };
const PROFILES = [
  { id: "p1", name: "Sam Amex", groupId: null, email: "sam.amex@example.com", phone: "(512) 555-0100", size: "", oneCheckout: true, shipId: "a1", billSame: true, cardId: "c1", stores: [tgt] },
  { id: "p2", name: "Sam Visa", groupId: null, email: "sam.visa@example.com", phone: "+1 512-555-0101", size: "", oneCheckout: false, shipId: "a2", billSame: false, billId: "a2b", cardId: "c2", stores: [tgt] },
  { id: "p3", name: "Casey Canada", groupId: null, email: "casey@example.com", phone: "416-555-0199", size: "", oneCheckout: false, shipId: "a3", billSame: true, cardId: "c3", stores: [tgt] },
  { id: "p5", name: "Dash Sample", groupId: null, email: "dash@example.com", phone: "512 555 0102", size: "", oneCheckout: false, shipId: "a5", billSame: true, cardId: "c5", stores: [tgt] },
];
// What each comes back as: addresses as FAFO saves them (state and country codes), the card's name or else the billing name,
// the expiry as MM and YYYY, the phone's 10 digits.
const WANT = {
  "Sam Amex": { email: "sam.amex@example.com", phone: "5125550100", once: true, ship: ADDR.a1, bill: null, card: ["378282246310005", "Sam Sample", "11", "2033", "1234"] },
  "Sam Visa": { email: "sam.visa@example.com", phone: "5125550101", once: false, ship: ADDR.a2, bill: ADDR.a2b, card: ["4111111111111111", "Pat Payer", "07", "2030", "123"] },
  "Casey Canada": { email: "casey@example.com", phone: "4165550199", once: false, ship: ADDR.a3, bill: null, card: ["5555555555554444", "Casey Maple", "12", "2029", "321"] },
  "Dash Sample": { email: "dash@example.com", phone: "5125550102", once: false, ship: Object.assign({}, ADDR.a5, { state: "TX" }), bill: null, card: ["3530111333300000", "Dash Sample", "03", "2031", "045"] },
};
const AK = ["first", "last", "line1", "line2", "city", "state", "zip", "country"];
const pick = (a) => a && Object.fromEntries(AK.map((k) => [k, a[k]]));
// A plan as plain values (no ids), by profile name.
const planView = (plan) => Object.fromEntries(plan.profiles.map((p) => {
  const ad = (id) => pick(plan.addresses.find((a) => a.id === id)), c = plan.cards.find((x) => x.id === p.cardId);
  return [p.name, { email: p.email, phone: p.phone, once: p.oneCheckout, ship: ad(p.shipId), bill: p.billSame ? null : ad(p.billId), store: p.stores.map((e) => e.store).join(","),
    card: c ? [c.number, c.holder, c.expM, c.expY, c.cvv] : null }];
}));
const wantView = (names, store, raw) => Object.fromEntries(names.map((n) => {
  const w = WANT[n];
  return [n, { email: w.email, phone: raw ? raw[n] : w.phone, once: w.once, ship: pick(w.ship), bill: pick(w.bill), store, card: w.card }];
}));

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route("**/*", async (route) => {
  const u = new URL(route.request().url());
  if (u.origin === "https://app.fafoaco.com") return u.pathname === "/" ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }) : route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 404, body: "" });
});
await ctx.addInitScript(() => { try { localStorage.setItem("orbit-guide", JSON.stringify({ later: Date.UTC(2100, 0, 1) })); } catch (e) {} });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
const ev = (fn, arg) => page.evaluate(fn, arg);
const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());

try {
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  await ev(([ADDR, CARDS, PROFILES]) => {
    const { S, persist, render } = window.__t;
    for (const [id, a] of Object.entries(ADDR)) S.addresses.push(Object.assign({ id, nick: "" }, a));
    CARDS.forEach((c) => S.cards.push(Object.assign({ createdAt: 1 }, c)));
    PROFILES.forEach((p) => S.profiles.push(Object.assign({ createdAt: 1, updatedAt: 1 }, JSON.parse(JSON.stringify(p)))));
    persist(); render();
  }, [ADDR, CARDS, PROFILES]);
  const NAMES = PROFILES.map((p) => p.name);

  // The page's exports of the four, and its slots CSV and AYCD list for them, as Submit sends a Costco batch.
  const src = await ev(() => {
    const T = window.__t, cell = (v) => { const x = String(v == null ? "" : v); return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const ps = T.S.profiles.slice(), flat = ps.map(T.flatProfile), rows = ps.map((p) => ({ p, e: p.stores[0], l: null }));
    return { stellar: JSON.stringify(T.toStellar(flat), null, 2), hayha: JSON.stringify(T.toHayha(flat), null, 2), aycd: JSON.stringify(T.toAycd(flat), null, 2),
      fafo: JSON.stringify({ format: "profile-vault", version: 1, profiles: flat }),
      slots: [T.SLOT_COLS.join(",")].concat(rows.map((r) => T.slotRow(r).map(cell).join(","))).join("\r\n"), list: rows.map(T.slotAycd) };
  });
  // As into a vault with none of these cards or profiles (fresh), so each card comes from the file; else into this one.
  const plan = (txt, store, kept) => ev(([txt, store, kept]) => {
    const T = window.__t, S = T.S, was = [S.cards, S.profiles];
    if (!kept){ S.cards = []; S.profiles = []; }
    let flat, p;
    try { flat = T.jsonToFlat(txt); p = T.planImport(flat, store ? [{ store, storeName: "" }] : []); } finally { [S.cards, S.profiles] = was; }
    return { format: flat.format, n: flat.length, plan: { profiles: p.profiles, addresses: p.addresses, cards: p.cards, newCards: p.cards.length, logins: p.logins }, bare: p.bare, skipped: p.skipped };
  }, [txt, store, kept]);

  await test("a Stellar list (the page's StellarAIO export) reads as the same profiles, on the store picked", async () => {
    const r = await plan(src.stellar, "costco");
    assert.equal(r.format, "Stellar file"); assert.equal(r.n, 4);
    assert.deepEqual(planView(r.plan), wantView(NAMES, "costco"));
    const kept = await plan(src.stellar, "costco", true);
    assert.equal(kept.plan.newCards, 0, "into this vault, the cards are its own, not new ones");
    assert.equal(kept.plan.profiles.length, 4);
    const none = await plan(src.stellar, null, true);
    // Already here on Target, so with no store picked they're skipped; but Dash's address here has its state written out
    // ("Texas", which FAFO's own editor never saves) and the file's is TX, so it isn't the same address.
    assert.equal(none.skipped, 3, "already here on Target: no store picked skips them");
    assert.equal(none.bare, 1);
  });

  await test("a HayhaAIO 2.0 list (the page's .Hayha export) reads as the same profiles, its country written out and state as {shortCode, name}", async () => {
    const r = await plan(src.hayha, "costco");
    assert.equal(r.format, "Hayha file"); assert.equal(r.n, 4);
    assert.deepEqual(planView(r.plan), wantView(NAMES, "costco"));
    // Only the state's name, or a plain string, or no shortCode, still reads.
    const list = JSON.parse(src.hayha);
    list[0].shipping.state = { shortCode: "", name: "Texas" }; list[0].billing.state = "Texas";
    list[2].shipping.state = "ON"; list[2].billing.state = "ON";
    assert.deepEqual(planView((await plan(JSON.stringify(list), "costco")).plan), wantView(NAMES, "costco"));
  });

  await test("Costco's files in the seller's channel (the worker's stellarFromCsv and hayhaFromCsv on a slots CSV) read as the same profiles", async () => {
    let n = 0;
    const id = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, "0")}`;
    for (const [fmt, txt] of [["Stellar file", workerStellar(src.slots, src.list)], ["Hayha file", workerHayha(src.slots, src.list, id)],
      ["Stellar file", workerStellar(src.slots, null)], ["Hayha file", workerHayha(src.slots, null, id)]]) {
      const r = await plan(txt, "costco");
      assert.equal(r.format, fmt);
      const v = planView(r.plan);
      // The slots CSV's email column is the account the slot checks out with: none linked here, so the profile's.
      assert.deepEqual(Object.keys(v), NAMES, fmt);
      for (const nm of NAMES) {
        const w = wantView([nm], "costco")[nm];
        assert.deepEqual({ ship: v[nm].ship, bill: v[nm].bill, number: v[nm].card[0], exp: v[nm].card.slice(2), phone: v[nm].phone, store: v[nm].store },
          { ship: w.ship, bill: w.bill, number: w.card[0], exp: w.card.slice(2), phone: w.phone, store: "costco" }, fmt + " " + nm);
      }
      // With the page's AYCD list, the name on card and Only one checkout are the profile's own; without one, the billing name.
      assert.equal(v["Sam Visa"].card[1], "Pat Payer");
    }
    const withList = planView((await plan(workerStellar(src.slots, src.list), "costco")).plan);
    assert.equal(withList["Sam Amex"].once, true);
  });

  await test("AYCD and FAFO files read as before, and a list that isn't wholly one bot's isn't taken for it", async () => {
    assert.equal((await plan(src.aycd, "costco")).format, "AYCD JSON");
    assert.equal((await plan(src.fafo, "costco")).format, "FAFO JSON");
    const mixed = JSON.parse(src.stellar).slice(0, 1).concat(JSON.parse(src.hayha).slice(1, 2));
    assert.equal((await plan(JSON.stringify(mixed), "costco")).format, "FAFO JSON");
    // Rows with nothing in them (null) are passed over, as for AYCD.
    const r = await plan(JSON.stringify([null].concat(JSON.parse(src.stellar))), "costco");
    assert.equal(r.format, "Stellar file"); assert.equal(r.plan.profiles.length, 4);
    // A row with no card, or an empty card number, comes in without a card.
    const nc = JSON.parse(src.hayha); nc[0].cardInfo.cardNumber = "";
    const v = planView((await plan(JSON.stringify(nc), "costco")).plan);
    assert.equal(v["Sam Amex"].card, null);
    // A profile saved in the bot with no card (payment or cardInfo null, or left out) still reads as that bot's (the review of
    // 1.9.170): the rest come in whole, it without a card.
    for (const [fmt, txt, drop] of [["Stellar file", src.stellar, (x) => { x.payment = null; }], ["Stellar file", src.stellar, (x) => { delete x.payment; }],
      ["Hayha file", src.hayha, (x) => { x.cardInfo = null; }], ["Hayha file", src.hayha, (x) => { delete x.cardInfo; }]]) {
      const l = JSON.parse(txt); drop(l[1]);
      const r = await plan(JSON.stringify(l), "costco");
      assert.equal(r.format, fmt);
      const v = planView(r.plan), w = wantView(NAMES, "costco");
      w["Sam Visa"].card = null;
      assert.deepEqual(v, w, fmt);
    }
    const bad = await ev(() => { try { window.__t.jsonToFlat('{"x":1}'); return ""; } catch (e) { return e.message; } });
    assert.ok(["Expected AYCD, Stellar or Hayha profiles, or a FAFO export.", "Expected AYCD, Stellar, Hayha, Valor or Refract profiles, or a FAFO export."].includes(bad), bad);   // 1.9.172 names Valor and Refract
  });

  await test("the Import window: its words, a .Hayha file (with a byte order mark), Costco picked, linked to store logins by email", async () => {
    await ev(() => {
      const { S, persist } = window.__t;
      S.logins.push({ id: "lc1", store: "costco", storeName: "", label: "", email: "sam.amex@example.com", password: "Store-Pw-1", inboxId: null, groupId: null, createdAt: 1 },
        { id: "lc2", store: "costco", storeName: "", label: "", email: "casey@example.com", password: "Store-Pw-2", inboxId: null, groupId: null, createdAt: 1 });
      persist(); window.__t.openImport();
    });
    await page.waitForSelector("#layers .layer:not([inert]) #im-dz");
    const intro = await page.$eval("#layers .layer:not([inert]) .panel-body p", (e) => e.textContent.replace(/\s+/g, " ").trim());
    // 1.9.172 names Valor, Refract, Hidden and Shikari too (the converter's readers), by the page's own wording.
    const V172 = /Valor or Refract profiles/.test(HTML);
    assert.equal(intro, V172 ? "CSV (Google Sheets or Shikari), AYCD, Hidden, Stellar, Hayha, Valor or Refract files, a FAFO or Orbit export, or codes people sent you. Cards and logins you already have are reused; each profile gets addresses of its own."
      : "CSV (Google Sheets export), AYCD, Stellar or Hayha files, a FAFO or Orbit export, or codes people sent you. Cards and logins you already have are reused; each profile gets addresses of its own.");
    assert.equal(await text("#im-dz .dz-sub"), V172 ? ".csv, .json and .Hayha (AYCD, Hidden, Stellar, Hayha, Valor, Refract, Shikari, FAFO or Orbit), or .txt codes people sent you"
      : ".csv, .json and .Hayha (AYCD, Stellar, Hayha, FAFO or Orbit), or .txt codes people sent you");
    assert.ok((await page.$eval("#im-file", (e) => e.accept)).split(",").includes(".Hayha"));
    assert.equal(await page.$eval("#im-text", (e) => e.placeholder), V172 ? "PVSUB1.…, AYCD, Stellar, Hayha, Valor or Refract JSON, or CSV with a header row" : "PVSUB1.…, AYCD, Stellar or Hayha JSON, or CSV with a header row");
    const two = JSON.stringify(JSON.parse(src.hayha).filter((x) => x.name === "Sam Amex" || x.name === "Casey Canada"), null, 2);
    await page.setInputFiles("#im-file", { name: "sam_sample-costco-profile-hayha.Hayha", mimeType: "application/octet-stream", buffer: Buffer.from("\uFEFF" + two, "utf8") });
    await page.waitForFunction(() => /from Hayha file/.test(document.querySelector("#im-sum").textContent));
    assert.equal(await text("#im-fname"), "sam_sample-costco-profile-hayha.Hayha");
    assert.match(await text("#im-sum"), /^Nothing new to import from Hayha file/, "already here on Target, with no store picked");
    await page.click('#im-pills [data-pick="costco"]');
    await page.waitForFunction(() => /Ready to import 2 profiles/.test(document.querySelector("#im-sum").textContent));
    const sum = await text("#im-sum");
    assert.match(sum, /^Ready to import 2 profiles from Hayha file/);
    assert.match(sum, /2 new addresses, 0 new cards/);
    assert.match(sum, /Put on Costco where the file names no store/);
    assert.match(sum, /2 profiles will be linked to your store logins with the same email/);
    assert.equal(await text("#im-go"), "Import 2 profiles");
    await page.click("#im-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer.is-open"));
    const got = await ev(() => window.__t.S.profiles.filter((p) => p.stores[0] && p.stores[0].store === "costco").map((p) => [p.name, p.stores[0].mode, p.stores[0].loginId, p.email]).sort());
    assert.deepEqual(got, [["Casey Canada", "login", "lc2", "casey@example.com"], ["Sam Amex", "login", "lc1", "sam.amex@example.com"]]);
  });

  await test("the Import window takes a Stellar .json file too, and pasted Stellar text", async () => {
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));   // the last window gone, not fading
    await ev(() => window.__t.openImport());
    await page.waitForSelector("#layers .layer:not([inert]) #im-dz");
    const one = JSON.stringify(JSON.parse(src.stellar).filter((x) => x.profileName === "Dash Sample"), null, 2);
    await page.setInputFiles("#im-file", { name: "sam_sample-costco-profile-stellar.json", mimeType: "application/json", buffer: Buffer.from(one, "utf8") });
    await page.click('#im-pills [data-pick="costco"]');
    await page.waitForFunction(() => /Ready to import 1 profile from Stellar file/.test(document.querySelector("#im-sum").textContent));
    await page.click("#im-ptog");
    await page.fill("#im-text", JSON.stringify(JSON.parse(src.stellar).filter((x) => x.profileName === "Sam Visa")));
    await page.waitForFunction(() => /Ready to import 1 profile from Stellar file/.test(document.querySelector("#im-sum").textContent) && /1 new card|2 new addresses/.test(document.querySelector("#im-sum").textContent));
    assert.match(await text("#im-sum"), /2 new addresses, 0 new cards/, "Sam Visa's shipping and billing");
    await page.click("#im-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer.is-open"));
    const v = await ev(() => { const S = window.__t.S, p = S.profiles.find((x) => x.name === "Sam Visa" && x.stores[0].store === "costco"), b = S.addresses.find((a) => a.id === p.billId);
      return { billSame: p.billSame, bill: b && [b.first, b.last, b.line1, b.line2, b.city, b.state, b.zip], card: p.cardId }; });
    assert.deepEqual(v, { billSame: false, bill: ["Pat", "Payer", "9 Bill Rd", "Suite 5", "Dallas", "TX", "75201"], card: "c2" });
  });

  await test("Import accounts reads Costco's logins lines: email:::password:::imap email:::app password", async () => {
    const r = await ev(() => window.__t.parseAccountLines([
      "sam.c1@example.com:::Store-Pw-1:::sam.inbox@gmail.com:::abcd efgh ijkl mnop",
      "sam.c2@example.com:::Store-Pw-2::::::",
      "sam.c3@example.com:::pw:with:colons:::sam.inbox@gmail.com:::abcdefghijklmnop",
      "sam.c4@example.com:::pw:::with:::triples:::other.inbox@example.com:::app-pw",
      "sam.c5@example.com:::ends-in-colon::::other.inbox@example.com:::app-pw",
      "sam.c6@example.com:::ends-in-colon:::::::",
      "sam.c7@example.com:::Pw:::sam.inbox@gmail.com:::",
      "sam.c8@example.com:::Pw::::::app-pw",
      "sam.c9@example.com:::Pw:::not-an-email:::app-pw",
      "sam.c10@example.com:::Pw",
      "sam.c11@example.com::::::sam.inbox@gmail.com:::app",
      "plain@example.com:Pw-Plain",
      "four@example.com:Pw4:four.inbox@gmail.com:app4",
      'csv@example.com,"Pw:::csv"',
      "older@example.com:::pw:older.inbox@gmail.com:app5",
    ].join("\r\n")));
    assert.deepEqual(r.rows, [
      { email: "sam.c1@example.com", password: "Store-Pw-1", imapEmail: "sam.inbox@gmail.com", imapPassword: "abcd efgh ijkl mnop", line: 1 },
      { email: "sam.c2@example.com", password: "Store-Pw-2", line: 2 },
      { email: "sam.c3@example.com", password: "pw:with:colons", imapEmail: "sam.inbox@gmail.com", imapPassword: "abcdefghijklmnop", line: 3 },
      { email: "sam.c4@example.com", password: "pw:::with:::triples", imapEmail: "other.inbox@example.com", imapPassword: "app-pw", line: 4 },
      { email: "sam.c5@example.com", password: "ends-in-colon:", imapEmail: "other.inbox@example.com", imapPassword: "app-pw", line: 5 },
      { email: "sam.c6@example.com", password: "ends-in-colon:", line: 6 },
      // Two fields, no inbox (email:::password) now imports as a login with no inbox (Costco optional, 1.9.177).
      { email: "sam.c10@example.com", password: "Pw", line: 10 },
      { email: "plain@example.com", password: "Pw-Plain", line: 12 },
      { email: "four@example.com", password: "Pw4", imapEmail: "four.inbox@gmail.com", imapPassword: "app4", line: 13 },
      { email: "csv@example.com", password: "Pw:::csv", line: 14 },
      // An older form's line whose password starts with "::" (fewer than four ::: fields) reads as before (the review of 1.9.170).
      { email: "older@example.com", password: "::pw", imapEmail: "older.inbox@gmail.com", imapPassword: "app5", line: 15 },
    ]);
    assert.deepEqual(r.bad, [7, 8, 9, 11], "an inbox without its app password, an app password without its inbox, an inbox that isn't an email, no password (two fields email:::password now import, 1.9.177)");
  });

  await test("Import accounts saves Costco's logins with their inboxes and links them to the Costco profiles by email", async () => {
    await page.waitForFunction(() => !document.querySelector("#layers .layer"));
    await ev(() => window.__t.openBulkAccounts());
    await page.waitForSelector("#layers .layer:not([inert]) #ba-lines");
    assert.match(await page.$eval("#ba-lines", (e) => e.placeholder), /email:::password:::imapemail:::apppassword \(Costco's logins file\)/);
    await page.click('#ba-pills [data-pick="costco"]');
    // Sam Visa's Costco profile (imported above) waits for its login; the other account matches no profile.
    await page.fill("#ba-lines", "sam.visa@example.com:::Store-Pw-4:::visa.inbox@gmail.com:::abcd efgh ijkl mnop\r\nnew.costco@example.com:::Store-Pw-5::::::\r\n");
    await page.waitForFunction(() => /2 accounts ready/.test(document.querySelector("#ba-sum").textContent));
    const sum = await text("#ba-sum");
    assert.match(sum, /1 with an inbox, 1 new inbox/);
    assert.match(sum, /1 account will be linked to the profile with the same email/);
    assert.match(sum, /1 account matches no profile's email and will be saved without a link: new\.costco@example\.com/);
    await page.click("#ba-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer.is-open"));
    const got = await ev(() => { const S = window.__t.S;
      return ["sam.visa@example.com", "new.costco@example.com"].map((em) => { const l = S.logins.find((x) => x.email === em && x.store === "costco"), i = l && S.inboxes.find((x) => x.id === l.inboxId);
        const p = S.profiles.find((x) => x.email === em && x.stores[0].store === "costco");
        return [em, l && l.password, i ? [i.email, i.password, i.provider] : null, p ? p.stores[0].loginId === l.id : null]; }); });
    assert.deepEqual(got, [["sam.visa@example.com", "Store-Pw-4", ["visa.inbox@gmail.com", "abcdefghijklmnop", "gmail"], true], ["new.costco@example.com", "Store-Pw-5", null, null]]);
  });

  assert.deepEqual(errors, [], "no errors on the page");
  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
