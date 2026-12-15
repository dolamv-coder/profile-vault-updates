// Tests Settings → Convert bot files and Generate as a tab of Profiles in the newest page (index-X.Y.Z.html), from 1.9.172
// (the owner's request, 2026-12-13, with an export from Hidden AIO, Refract, Shikari, StellarAIO and Valor: "learn all these bot
// format. 1 - create a format converter from one bot to another. for now put it in Settings 2 - move "generate" into Profiles,
// put it somewhere up there"). The real page runs in Chromium (Playwright), as the web version at app.fafoaco.com, on a vault
// made with Use this browser only. It checks:
//   - every format Export profiles writes reads back (convRead) as its own format and the same profiles, and writes back byte
//     for byte the same (random ids and times aside), in its own format and every other, but what the source has no place for
//     (the phone as typed, Only one checkout in Shikari and FAFO CSV, the name on card in Shikari);
//   - a file in each bot's own layout, as the owner's exports have them (sample data), reads as the same profile and writes back
//     as itself; FAFO's own JSON isn't taken for Valor; AYCD's layout is AYCD with FAFO's fields and Hidden AIO with notes;
//   - the section: the file box, Read as, the source format greyed, the picks, the note, Copy with one format, Download N files
//     (their names and text), Paste text instead, a file it can't read, Clear, the keyboard's focus kept, a lock forgetting it,
//     and a phone;
//   - Generate: no tab without premium, the Profiles and Generate tabs with it, no Generate in the sidebar or the phone's tabs,
//     and Profiles marked current while Generate shows.
// Sample data only (Sam Sample, test card numbers).
//   node .github/scripts/convert.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have convRead; a page named on the command line that doesn't is skipped.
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
if (!/function convRead\(/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no convRead (Settings → Convert bot files): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no convRead, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const HAS_ACCT = /function acctRead\(/.test(HTML);
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, lock, flatProfile, EXPORT_FORMATS, convRead, premiumHash, premiumApply, csvToFlat, jsonToFlat, closeAllLayers, setPremium(v){ premiumMem = v; try { localStorage.setItem(PREMIUM_STORE, JSON.stringify(v)); } catch(e){} }" + (HAS_ACCT ? ", acctRead, ACCT_FORMATS" : "") + "};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const PW = "sample-pass-172";
const KEY = "PVLT-AAAA-BBBB-CCCC-DDDD";

// ---- The vault: four profiles (made-up people, test card numbers): one billing elsewhere with no name on its card, a
// Canadian one, one whose card name isn't its billing name, Only one checkout on one.
const ADDR = {
  a1: { first: "Sam", last: "Sample", line1: "123 Sample St", line2: "Apt 4", city: "Austin", state: "TX", zip: "78701", country: "US" },
  a2: { first: "Alex", last: "Sample", line1: "200 Test Ave", line2: "", city: "Austin", state: "TX", zip: "78702", country: "US" },
  a2b: { first: "Pat", last: "Payer", line1: "9 Bill Rd", line2: "Suite 5", city: "Dallas", state: "TX", zip: "75201", country: "US" },
  a3: { first: "Casey", last: "Maple", line1: "1 Maple Rd", line2: "", city: "Toronto", state: "ON", zip: "M5V 2T6", country: "CA" },
  a4: { first: "Mia", last: "Example", line1: "45 Example Blvd", line2: "", city: "Portland", state: "OR", zip: "97201", country: "US" },
};
const CARDS = [
  { id: "c1", nick: "", number: "378282246310005", holder: "Sam Sample", expM: "11", expY: "2033", cvv: "1234" },
  { id: "c2", nick: "", number: "4111111111111111", holder: "", expM: "07", expY: "2030", cvv: "123" },
  { id: "c3", nick: "", number: "5555555555554444", holder: "Casey Maple", expM: "12", expY: "2029", cvv: "321" },
  { id: "c4", nick: "", number: "6011111111111117", holder: "M Example", expM: "02", expY: "2031", cvv: "456" },
];
const tgt = { store: "target", storeName: "", mode: "login", loginId: null, email: "", verified: false };
const P = (id, name, email, phone, once, shipId, cardId, billId) => ({ id, name, groupId: null, email, phone, size: "", oneCheckout: once, shipId,
  billSame: !billId, billId: billId || null, cardId, stores: [tgt], createdAt: 1, updatedAt: 1 });
const PROFILES = [
  P("p1", "Sam T1", "sam@example.com", "(512) 555-0100", true, "a1", "c1"),
  P("p2", "Alex T1", "alex@example.com", "512-555-0101", false, "a2", "c2", "a2b"),
  P("p3", "Casey C1", "casey@example.com", "416-555-0199", false, "a3", "c3"),
  P("p4", "Mia T2", "mia@example.com", "503 555 0102", false, "a4", "c4"),
];

// ---- One profile in each bot's own layout, as the owner's exports have them (sample values): Mia Example.
const MIA = { name: "Mia T2", email: "mia@example.com", first: "Mia", last: "Example", line1: "45 Example Blvd", city: "Portland", st: "OR", stName: "Oregon", zip: "97201" };
const BOT_FILES = {
  stellar: JSON.stringify([{ profileName: MIA.name, email: MIA.email, phone: "5035550102",
    shipping: { firstName: MIA.first, lastName: MIA.last, country: "US", address: MIA.line1, address2: "", state: MIA.st, city: MIA.city, zipcode: MIA.zip },
    billingAsShipping: true, oneCheckoutPerProfile: false,
    billing: { firstName: MIA.first, lastName: MIA.last, country: "US", address: MIA.line1, address2: "", state: MIA.st, city: MIA.city, zipcode: MIA.zip },
    payment: { cardName: "M Example", cardType: "Discover", cardNumber: "6011111111111117", cardMonth: "02", cardYear: "31", cardCvv: "456" } }], null, 2),
  valor: JSON.stringify({ "0f9b8e2a-3c4d-4e5f-8a6b-7c8d9e0f1a2b": { name: MIA.name, email: MIA.email, phoneNumber: "503-555-0102", billingSameAsShipping: true, oneCheckout: false, quickTask: false,
    card: { holder: "M Example", number: "6011 1111 1111 1117", expiration: "02/31", cvv: "456", type: "discover" },
    shipping: { firstName: MIA.first, lastName: MIA.last, addressLine1: MIA.line1, addressLine2: "", city: MIA.city, countryName: "United States", countryCode: "US", state: MIA.stName, zipCode: MIA.zip },
    billing: { firstName: MIA.first, lastName: MIA.last, addressLine1: MIA.line1, addressLine2: "", city: MIA.city, countryName: "United States", countryCode: "US", state: MIA.stName, zipCode: MIA.zip },
    id: "0f9b8e2a-3c4d-4e5f-8a6b-7c8d9e0f1a2b", totalSpent: 0 } }, null, 2),
  refract: JSON.stringify([{ name: MIA.name, email: MIA.email, oneTimeUse: false,
    shipping: { firstName: MIA.first, lastName: MIA.last, address1: MIA.line1, address2: "", city: MIA.city, province: MIA.stName, postalCode: MIA.zip, country: "United States", phone: "5035550102" },
    billing: { sameAsShipping: true, firstName: "", lastName: "", address1: "", address2: "", city: "", postalCode: "", phone: "" },
    payment: { name: "M Example", num: "6011111111111117", year: "2031", month: "02", cvv: "456" },
    id: "prf-1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", createdAt: 1765000000000, updatedAt: 1765000001000 }], null, 2),
  hidden: JSON.stringify([{ name: MIA.name, notes: "",
    billingAddress: { name: "Mia Example", email: MIA.email, phone: "5035550102", line1: MIA.line1, line2: "", line3: "", postCode: MIA.zip, city: MIA.city, country: "United States", state: MIA.stName },
    shippingAddress: { name: "Mia Example", email: MIA.email, phone: "5035550102", line1: MIA.line1, line2: "", line3: "", postCode: MIA.zip, city: MIA.city, country: "United States", state: MIA.stName },
    paymentDetails: { nameOnCard: "M Example", cardType: "Discover", cardNumber: "6011111111111117", cardExpMonth: "02", cardExpYear: "2031", cardCvv: "456" },
    sameBillingAndShippingAddress: true, onlyCheckoutOnce: false, matchNameOnCardAndAddress: false }], null, 2),
  shikari: "profile_name,first_name,last_name,email,phone_num,cc_number,cc_exp_month,cc_exp_year,cc_cvv,shipping_street,shipping_street_2,shipping_city,shipping_state,shipping_zip_code,shipping_country,billing_first_name,billing_last_name,billing_street,billing_street_2,billing_city,billing_state,billing_zip_code,billing_country\r\n"
    + `${MIA.name},${MIA.first},${MIA.last},${MIA.email},5035550102,6011111111111117,2,2031,456,${MIA.line1},,${MIA.city},${MIA.st},${MIA.zip},US,${MIA.first},${MIA.last},${MIA.line1},,${MIA.city},${MIA.st},${MIA.zip},US\r\n`,
};
// Random ids and times aside (Hayha's groupId and id, Refract's id and times, Valor's keys and ids), and line breaks.
const sameish = (t) => String(t).replace(/\r\n/g, "\n").replace(/"(groupId|id)": "[^"]*"/g, '"$1":"X"').replace(/"prf-[^"]*"/g, '"X"')
  .replace(/"(createdAt|updatedAt|totalSpent)": \d+/g, '"$1":0').replace(/"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{20,}"/g, '"X"').trim();

// ---- Sample account files (1.9.174; made-up credentials) for the account converter. StellarAIO (email;password CSV, CRLF,
// a password with a ; quoted), HayhaAIO 2.0 (a compact JSON list, one account with IMAP access and a session, one without),
// Hidden AIO (indent-2 grouped JSON, one logged in with lastLogin/sessionExpired, one logged out without them), FAFO's Costco
// logins lines, and plain email:password.
const ACCT = {
  stellar: 'email;password\r\nsam.sample@gmail.com;Passw0rd!1\r\nnina@yahoo.com;"Secret;2"\r\ncasey@outlook.com;p3',
  hayha: '[{"imapUsername":"sam.imap@gmail.com","imapPassword":"abcd efgh ijkl mnop","imapProvider":[{"value":"gmail","name":"Gmail"}],"username":"sam.sample@gmail.com","password":"Passw0rd!1","groupId":"g1","id":"a1","site":[{"name":"Costco","value":"costco"}],"status":"Signed In","cookies":{"cookies":[]}},{"username":"nina@yahoo.com","password":"p2","groupId":"g1","id":"a2","site":[{"name":"Costco","value":"costco"}],"status":"Signed In","cookies":{"cookies":[]}}]',
  hidden: JSON.stringify({ grp1: { id: "grp1", name: "Costco", platform: "Costco", accounts: [
    { id: "h1", name: "Sam", username: "sam.sample@gmail.com", password: "Passw0rd!1", twoFactorKey: "ABCD1234", otpSource: 0, isLoggedIn: true, lastLogin: "2026-12-10T00:00:00Z", sessionExpired: false },
    { id: "h2", name: "Nina", username: "nina@yahoo.com", password: "p2", twoFactorKey: "", otpSource: 0, isLoggedIn: false },
  ], otpSource: 0 } }, null, 2),
  logins: "sam.sample@gmail.com:::Passw0rd!1:::sam.imap@gmail.com:::abcd efgh ijkl mnop\r\nnina@yahoo.com:::p2::::::",
  ep: "sam.sample@gmail.com:Passw0rd!1\nnina@yahoo.com:p2",
};

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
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
const unlock = async () => {
  await page.waitForSelector("#pw1");
  await page.fill("#pw1", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
};
const openConvert = async () => {
  await page.click('#side [data-id="settings-view"]');
  await page.waitForSelector("#s-convert");
  await page.click('[data-act="set-jump"][data-id="s-convert"]');
};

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
    PROFILES.forEach((p) => S.profiles.push(JSON.parse(JSON.stringify(p))));
    persist(); render();
  }, [ADDR, CARDS, PROFILES]);

  // ---- The conversion itself.
  const grid = await ev(() => {
    const T = window.__t, flat = T.S.profiles.map(T.flatProfile), out = {};
    for (const F of T.EXPORT_FORMATS){
      const txt = F.make(flat), r = T.convRead(txt, "x");
      out[F.id] = { src: r.src, label: r.label, n: r.flat.length, names: r.flat.map((f) => f.name), to: {} };
      for (const G of T.EXPORT_FORMATS) if (G.id !== "json") out[F.id].to[G.id] = [G.make(flat), G.make(r.flat)];
    }
    return out;
  });
  const IDS = Object.keys(grid);
  await test("each format Export profiles writes reads back as its own format, with every profile", async () => {
    assert.deepEqual(IDS, ["hayha", "hidden", "refract", "shikari", "stellar", "valor", "aycd", "gsheet", "csv", "json"]);
    for (const id of IDS){
      assert.equal(grid[id].src, id, id); assert.equal(grid[id].n, 4, id);
      assert.deepEqual(grid[id].names, ["Sam T1", "Alex T1", "Casey C1", "Mia T2"], id);
    }
    assert.equal(grid.json.label, "FAFO backup (JSON)"); assert.equal(grid.hidden.label, "Hidden AIO"); assert.equal(grid.aycd.label, "AYCD");
  });
  // What a source has no place for: the phone as it was typed (AYCD and FAFO CSV keep it as typed, the others write digits),
  // Only one checkout (none in Shikari or FAFO CSV), and the name on the card (none in Shikari).
  const lossy = (src, to) => (to === "aycd" || to === "csv") && !["aycd", "json", "csv"].includes(src)
    || ["shikari", "csv"].includes(src) && to !== "shikari" && to !== "csv" || src === "shikari" && to === "csv";
  await test("converting writes byte for byte what FAFO's own export of those profiles writes, but what the source can't hold", async () => {
    for (const id of IDS) for (const [to, [want, got]] of Object.entries(grid[id].to)){
      if (lossy(id, to)) continue;
      assert.equal(sameish(got), sameish(want), `${id} → ${to}`);
    }
    // And each format written back as itself is the same file, every one of them.
    for (const id of IDS) if (id !== "json") assert.equal(sameish(grid[id].to[id][1]), sameish(grid[id].to[id][0]), id + " → itself");
  });
  await test("what's lost is only that: the phone's digits, Only one checkout, the name on the card", async () => {
    // Sam T1's phone, typed (512) 555-0100, comes out of Stellar as 5125550100 in AYCD.
    assert.match(grid.stellar.to.aycd[1], /"phone": "5125550100"/); assert.match(grid.stellar.to.aycd[0], /"phone": "\(512\) 555-0100"/);
    // Shikari has no Only one checkout: Sam T1's comes out false.
    assert.match(grid.shikari.to.stellar[0], /"oneCheckoutPerProfile": true/); assert.doesNotMatch(grid.shikari.to.stellar[1], /"oneCheckoutPerProfile": true/);
    // Shikari has no name on card: Mia's "M Example" becomes her billing name.
    const v = JSON.parse(grid.shikari.to.valor[1]), mia = Object.values(v).find((x) => x.name === "Mia T2");
    assert.equal(mia.card.holder, "Mia Example");
    // Everything else, by the Stellar profile: the same once those are put aside.
    const st = (t) => JSON.parse(t).map((x) => Object.assign(x, { oneCheckoutPerProfile: false, payment: Object.assign(x.payment, { cardName: "" }) }));
    assert.deepEqual(st(grid.shikari.to.stellar[1]), st(grid.shikari.to.stellar[0]));
  });

  await test("a file in each bot's own layout reads as the same profile and writes back as itself", async () => {
    const r = await ev((FILES) => {
      const T = window.__t, out = {};
      for (const [id, txt] of Object.entries(FILES)){
        const c = T.convRead(txt, id), f = c.flat[0], F = T.EXPORT_FORMATS.find((x) => x.id === id);
        out[id] = { src: c.src, n: c.flat.length, back: F.make(c.flat), core: { name: f.name, email: f.email, phone: f.phone.replace(/\D/g, "").slice(-10), ship: f.shipping, same: f.billingSameAsShipping,
          bill: f.billing, card: [f.card.number, f.card.expMonth, f.card.expYear, f.card.cvv, f.card.holder], once: f.onlyCheckoutOnce } };
      }
      return out;
    }, BOT_FILES);
    const want = { name: MIA.name, email: MIA.email, phone: "5035550102", ship: { nickname: "", firstName: MIA.first, lastName: MIA.last, address1: MIA.line1, address2: "", city: MIA.city, state: MIA.st, zip: MIA.zip, country: "US" },
      same: true, bill: null, card: ["6011111111111117", "02", "2031", "456", "M Example"], once: false };
    for (const id of Object.keys(BOT_FILES)){
      assert.equal(r[id].src, id, id); assert.equal(r[id].n, 1, id);
      assert.deepEqual(r[id].core, id === "shikari" ? Object.assign({}, want, { card: want.card.slice(0, 4).concat("") }) : want, id);
      assert.equal(sameish(r[id].back), sameish(BOT_FILES[id]), id + " written back");
    }
  });
  await test("FAFO's own JSON isn't taken for Valor, and AYCD's layout is AYCD or Hidden AIO by its fields", async () => {
    const r = await ev(() => {
      const T = window.__t, flat = T.S.profiles.map(T.flatProfile);
      const aycd = JSON.parse(T.EXPORT_FORMATS.find((f) => f.id === "aycd").make(flat)).map((x) => { delete x.size; delete x.profileGroup; return x; });
      return { bare: T.convRead(JSON.stringify(flat), "a").src, wrapped: T.convRead(JSON.stringify({ profiles: flat }), "b").src, plain: T.convRead(JSON.stringify(aycd), "c") };
    });
    assert.equal(r.bare, "json"); assert.equal(r.wrapped, "json");
    assert.equal(r.plain.src, ""); assert.equal(r.plain.label, "Hidden AIO or AYCD");
  });
  await test("Valor's own layout only: a FAFO-shaped row with phoneNumber stays FAFO JSON; a Valor file with a null entry still reads", async () => {
    const r = await ev((V) => {
      const T = window.__t, fafo = [{ name: "A", phoneNumber: "x", quickTask: true, shipping: { firstName: "S", lastName: "T", address1: "1 Main St", city: "Austin", state: "TX", zip: "78701", country: "US" },
        card: { number: "4111111111111111", expMonth: "7", expYear: "31", cvv: "1" } }];
      const f = T.jsonToFlat(JSON.stringify(fafo)), v = JSON.parse(V); v.zz = null;
      const g = T.jsonToFlat(JSON.stringify(v));
      return { fmt: f.format, line1: f[0].shipping.address1, vfmt: g.format, vn: g.length };
    }, BOT_FILES.valor);
    assert.deepEqual(r, { fmt: "FAFO JSON", line1: "1 Main St", vfmt: "Valor file", vn: 1 });
  });
  await test("Size and Only One Checkout columns are read, and counted as used, not under Columns not used", async () => {
    const r = await ev(() => { const f = window.__t.csvToFlat("Profile Name,Address 1,City,State,Zip,Card Number,Size,Only One Checkout\r\nA,1 Main St,Austin,TX,78701,4111111111111111,10,TRUE");
      return { size: f[0].size, once: f[0].onlyCheckoutOnce, ignored: f.ignored, used: f.used.includes("Size") && f.used.includes("Only One Checkout") }; });
    assert.deepEqual(r, { size: "10", once: true, ignored: [], used: true });
  });
  await test("a file it can't read says why", async () => {
    const r = await ev(() => { const T = window.__t, m = (t) => { try { T.convRead(t, "x"); return "read"; } catch (e) { return e.message; } };
      return [m(""), m("{nope"), m("PVSUB1.abc"), m("a,b\r\n1,2"), m("[]")]; });
    assert.equal(r[0], "This file is empty."); assert.equal(r[1], "This isn't valid JSON.");
    assert.match(r[2], /Import profiles/); assert.match(r[3], /Couldn't find address or card columns/); assert.match(r[4], /No profiles/);
  });

  // ---- The section.
  await test("Settings → Convert bot files: the menu link, the empty box, the formats off until a file is read", async () => {
    await openConvert();
    assert.equal(await text('[data-act="set-jump"][data-id="s-convert"]'), "Convert bot files");
    assert.equal(await text("#s-convert .set-title"), "Convert bot files");
    assert.match(await text("#s-convert .set-lead"), /Stellar, Hayha, Valor, Refract, Hidden, Shikari or AYCD\. Nothing is saved to FAFO\./);
    assert.equal(await text("#cv-dz .dz-title"), "Drop a bot's profile file or click to choose");
    const boxes = await page.$$eval('input[name="cvfmt"]', (a) => a.map((b) => [b.value, b.disabled]));
    assert.deepEqual(boxes.map((b) => b[0]), ["hayha", "hidden", "refract", "shikari", "stellar", "valor", "aycd", "gsheet", "csv"]);
    assert.ok(boxes.every((b) => b[1]));
    assert.ok(await page.$eval("#cv-dl", (b) => b.disabled)); assert.ok(await page.$eval("#cv-copy", (b) => b.disabled));
  });
  const stellarText = await ev(() => { const T = window.__t; return T.EXPORT_FORMATS.find((f) => f.id === "stellar").make(T.S.profiles.map(T.flatProfile)); });
  await test("a file chosen: Read as, the names, its own format greyed, the picks, the note, Copy with one format", async () => {
    await page.setInputFiles("#cv-file", { name: "stellar-export.json", mimeType: "application/json", buffer: Buffer.from(stellarText) });
    await page.waitForSelector(".cv-fread");
    assert.equal(await text(".cv-fname"), "stellar-export.json");
    assert.equal(await text(".cv-fread"), "Read as StellarAIO · 4 profiles: Sam T1, Alex T1, Casey C1 and 1 more");
    assert.equal(await text('.cv-row:has(input[value="stellar"]) .cv-ext'), "this file's format");
    assert.ok(await page.$eval('input[value="stellar"]', (b) => b.disabled && !b.checked));
    assert.equal(await text("#cv-note"), "Pick a format to convert to.");
    await page.check('input[name="cvfmt"][value="hayha"]');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.value), "hayha", "the focus stays on the box ticked");
    assert.match(await text("#cv-note"), /^1 file: HayhaAIO 2\.0\. It holds full card numbers and CVVs, so delete it once you've loaded it into your bot\./);
    assert.ok(!(await page.$eval("#cv-copy", (b) => b.disabled)));
    await page.check('input[name="cvfmt"][value="valor"]');
    assert.match(await text("#cv-note"), /^2 files: HayhaAIO 2\.0 and Valor\. They hold full card numbers and CVVs, so delete them once you've loaded them into your bot\. Nothing a format has no place for \(Stellar's card types, store logins\) carries over\. In Valor, import its file into a profile group/);
    assert.ok(await page.$eval("#cv-copy", (b) => b.disabled)); assert.equal(await page.getAttribute("#cv-copy", "title"), "Copy works with one format at a time");
    assert.equal(await text("#cv-dl"), "Download 2 files");
  });
  await test("Download 2 files saves each, named converted-…, with the text FAFO's export of those profiles has", async () => {
    const got = [];
    page.on("download", (d) => got.push(d));
    await page.click("#cv-dl");
    for (let i = 0; i < 50 && got.length < 2; i++) await page.waitForTimeout(100);
    assert.equal(got.length, 2);
    const d = new Date().toISOString().slice(0, 10);
    assert.deepEqual(got.map((x) => x.suggestedFilename()), [`converted-${d}-hayha.Hayha`, `converted-${d}-valor.json`]);
    const texts = await Promise.all(got.map(async (x) => readFileSync(await x.path(), "utf8")));
    assert.equal(sameish(texts[0]), sameish(grid.stellar.to.hayha[0])); assert.equal(sameish(texts[1]), sameish(grid.stellar.to.valor[0]));
    page.removeAllListeners("download"); page.on("pageerror", (e) => errors.push(String(e)));
  });
  await test("Copy with one format copies its text", async () => {
    await page.uncheck('input[name="cvfmt"][value="valor"]');
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://app.fafoaco.com" });
    await page.click("#cv-copy");
    await page.waitForFunction(() => /Copied 4 profiles/.test(document.body.textContent));
    assert.equal(sameish(await ev(() => navigator.clipboard.readText())), sameish(grid.stellar.to.hayha[0]));
  });
  await test("another file: a Shikari CSV dropped in its place greys Shikari and keeps the picks", async () => {
    const csv = grid.shikari.to.shikari[0];
    await page.setInputFiles("#cv-file", { name: "shikari.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.waitForFunction(() => /Shikari/.test((document.querySelector(".cv-fread") || {}).textContent || ""));
    assert.equal(await text(".cv-fread"), "Read as Shikari · 4 profiles: Sam T1, Alex T1, Casey C1 and 1 more");
    assert.ok(await page.$eval('input[value="hayha"]', (b) => b.checked)); assert.ok(await page.$eval('input[value="shikari"]', (b) => b.disabled));
    assert.ok(!(await page.$eval('input[value="stellar"]', (b) => b.disabled)), "Stellar is a format to pick again");
  });
  await test("Paste text instead reads what's pasted; a file it can't read says so; Clear empties the box", async () => {
    await page.click('[data-act="conv-paste"]');
    await page.waitForSelector("#cv-text");
    await page.fill("#cv-text", BOT_FILES.valor); await page.click("#cv-read");
    await page.waitForFunction(() => /Valor/.test((document.querySelector(".cv-fread") || {}).textContent || ""));
    assert.equal(await text(".cv-fname"), "Pasted text"); assert.equal(await text(".cv-fread"), "Read as Valor · 1 profile: Mia T2");
    await page.setInputFiles("#cv-file", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello there") });
    await page.waitForSelector(".cv-ferr");
    assert.equal(await text(".cv-fname"), "notes.txt"); assert.match(await text(".cv-ferr"), /Couldn't find address or card columns|needs a header row/);
    assert.ok(await page.$eval("#cv-dl", (b) => b.disabled));
    await page.click('[data-act="conv-clear"]');
    await page.waitForSelector("#cv-dz.dz-drop");
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), "cv-dz", "the focus goes to the empty box");
  });
  await test("a file picked while Settings draws itself again (a sync round) is still read", async () => {
    await page.click('[data-act="conv-clear"]').catch(() => {});
    await page.waitForSelector("#cv-dz.dz-drop");
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click("#cv-dz")]);
    const gone = await ev(() => { const a = document.getElementById("cv-file"); window.__t.render(); const b = document.getElementById("cv-file"); return a !== b && !a.isConnected; });
    assert.ok(gone, "the input was replaced while the picker was open");
    await fc.setFiles({ name: "stellar-export.json", mimeType: "application/json", buffer: Buffer.from(stellarText) });
    await page.waitForSelector(".cv-fread");
    assert.match(await text(".cv-fread"), /^Read as StellarAIO · 4 profiles/);
  });
  await test("locking forgets the file read and the picks", async () => {
    await page.setInputFiles("#cv-file", { name: "stellar-export.json", mimeType: "application/json", buffer: Buffer.from(stellarText) });
    await page.waitForSelector(".cv-fread");
    await ev(() => window.__t.lock());
    await unlock();
    await openConvert();
    assert.ok(await page.$("#cv-dz.dz-drop")); assert.ok(!(await page.$(".cv-fread")));
    assert.ok(await page.$$eval('input[name="cvfmt"]', (a) => a.every((b) => !b.checked)));
  });
  await test("on a phone the section fits: no sideways scroll, every format can be ticked", async () => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.waitForTimeout(500);   // the page draws itself again at a phone's width
    await page.setInputFiles("#cv-file", { name: "stellar-export.json", mimeType: "application/json", buffer: Buffer.from(stellarText) });
    await page.waitForSelector(".cv-fread");
    assert.ok(await ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll");
    for (const id of ["hayha", "valor", "csv"]){ await page.check(`input[name="cvfmt"][value="${id}"]`); }
    assert.equal(await text("#cv-dl"), "Download 3 files");
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  // ---- The account converter (1.9.174): a Profiles/Accounts toggle in the same section.
  if (HAS_ACCT) {
    const today = new Date().toISOString().slice(0, 10);
    const acct = await ev((A) => {
      const T = window.__t, out = {}, F = {};
      T.ACCT_FORMATS.forEach((f) => { F[f.id] = f; });
      const rd = (t) => { try { return T.acctRead(t, "x"); } catch (e) { return { err: e.message }; } };
      const pairs = (as) => (as || []).map((a) => a.email + "|" + a.password).sort();
      const S = rd(A.stellar), H = rd(A.hayha), D = rd(A.hidden), L = rd(A.logins), E = rd(A.ep);
      out.ids = T.ACCT_FORMATS.map((f) => f.id);
      out.stellar = { src: S.src, label: S.label, n: S.accts.length, emails: S.accts.map((a) => a.email) };
      out.hayha = { src: H.src, label: H.label, n: H.accts.length, imap: H.accts.filter((a) => a.imapEmail).length };
      out.hidden = { src: D.src, n: D.accts.length, first: { email: D.accts[0].email, name: D.accts[0].name, tfa: D.accts[0].tfa, loggedIn: D.accts[0].loggedIn }, secondLoggedIn: D.accts[1].loggedIn };
      out.logins = { src: L.src, n: L.accts.length, imap0: L.accts[0].imapEmail, imap1: L.accts[1].imapEmail || "" };
      out.ep = { src: E.src, n: E.accts.length };
      out.stellarRT = F.stellar.make(S.accts) === A.stellar;
      out.hayhaRT = F.hayha.make(H.accts) === A.hayha;
      out.sToHayha = JSON.stringify(pairs(S.accts)) === JSON.stringify(pairs(rd(F.hayha.make(S.accts)).accts));
      out.sToHidden = JSON.stringify(pairs(S.accts)) === JSON.stringify(pairs(rd(F.hidden.make(S.accts)).accts));
      out.sToLogins = JSON.stringify(pairs(S.accts)) === JSON.stringify(pairs(rd(F.logins.make(S.accts)).accts));
      out.sToEP = JSON.stringify(pairs(S.accts)) === JSON.stringify(pairs(rd(F.emailpass.make(S.accts)).accts));
      const sh = F.hidden.make(S.accts);
      out.sHiddenLoggedOut = sh.includes('"isLoggedIn": false') && !sh.includes('"lastLogin"');
      out.hayhaToLoginsImap = rd(F.logins.make(H.accts)).accts.filter((a) => a.imapEmail).length;
      out.dToStellar = JSON.stringify(pairs(D.accts)) === JSON.stringify(pairs(rd(F.stellar.make(D.accts)).accts));
      out.notProfile = rd(T.EXPORT_FORMATS.find((f) => f.id === "hayha").make(T.S.profiles.map(T.flatProfile))).err || "read!";
      out.names = T.ACCT_FORMATS.map((f) => f.file("2026-12-15"));
      return out;
    }, ACCT);
    await test("account readers: each format, the right src, counts, emails and fields", () => {
      assert.deepEqual(acct.ids, ["stellar", "hayha", "hidden", "logins", "emailpass"]);
      assert.deepEqual(acct.stellar, { src: "stellar", label: "StellarAIO", n: 3, emails: ["sam.sample@gmail.com", "nina@yahoo.com", "casey@outlook.com"] });
      assert.deepEqual(acct.hayha, { src: "hayha", label: "HayhaAIO 2.0", n: 2, imap: 1 });
      assert.deepEqual(acct.hidden.first, { email: "sam.sample@gmail.com", name: "Sam", tfa: "ABCD1234", loggedIn: true });
      assert.equal(acct.hidden.secondLoggedIn, false);
      assert.deepEqual(acct.logins, { src: "logins", n: 2, imap0: "sam.imap@gmail.com", imap1: "" });
      assert.deepEqual(acct.ep, { src: "emailpass", n: 2 });
    });
    await test("account writers: byte round-trips, cross-conversions keep email/password, no IMAP or login invented", () => {
      assert.ok(acct.stellarRT, "Stellar CSV written back byte for byte");
      assert.ok(acct.hayhaRT, "Hayha account JSON written back byte for byte");
      assert.ok(acct.sToHayha && acct.sToHidden && acct.sToLogins && acct.sToEP, "Stellar converts into every format, pairs kept");
      assert.ok(acct.sHiddenLoggedOut, "Stellar -> Hidden writes logged-out accounts, no lastLogin invented");
      assert.equal(acct.hayhaToLoginsImap, 1, "Hayha -> FAFO logins carries the IMAP access");
      assert.ok(acct.dToStellar, "Hidden -> Stellar keeps email/password");
      assert.match(acct.notProfile, /Expected StellarAIO, HayhaAIO or Hidden AIO accounts/);
      assert.deepEqual(acct.names, ["accounts-2026-12-15-stellar.csv", "accounts-2026-12-15-hayha.Hayha", "accounts-2026-12-15-hidden.json", "accounts-2026-12-15-logins.txt", "accounts-2026-12-15-email-pass.txt"]);
    });
    await test("the Accounts toggle: the lead, the box, the five formats, a convert, and switching back resets", async () => {
      await openConvert();
      await page.click('[data-act="conv-mode"][data-id="accounts"]');
      await page.waitForFunction(() => /StellarAIO, HayhaAIO, Hidden AIO, FAFO logins or email:password/.test((document.querySelector("#s-convert .set-lead") || {}).textContent || ""));
      assert.equal(await text("#cv-dz .dz-title"), "Drop a bot's account file or click to choose");
      assert.deepEqual(await page.$$eval('input[name="cvfmt"]', (a) => a.map((b) => b.value)), ["stellar", "hayha", "hidden", "logins", "emailpass"]);
      await page.setInputFiles("#cv-file", { name: "stellar.csv", mimeType: "text/csv", buffer: Buffer.from(ACCT.stellar) });
      await page.waitForSelector(".cv-fread");
      assert.equal(await text(".cv-fread"), "Read as StellarAIO · 3 accounts: sam.sample@gmail.com, nina@yahoo.com, casey@outlook.com");
      assert.equal(await text('.cv-row:has(input[value="stellar"]) .cv-ext'), "this file's format");
      await page.check('input[name="cvfmt"][value="hayha"]');
      assert.match(await text("#cv-note"), /^1 file: HayhaAIO 2\.0\. It holds full passwords in plain text, so delete it once you've loaded it into your bot\. HayhaAIO accounts hold a saved session/);
      await page.check('input[name="cvfmt"][value="logins"]');
      const got = [];
      page.on("download", (d) => got.push(d));
      await page.click("#cv-dl");
      for (let i = 0; i < 50 && got.length < 2; i++) await page.waitForTimeout(100);
      page.removeAllListeners("download");
      assert.deepEqual(got.map((x) => x.suggestedFilename()).sort(), [`accounts-${today}-hayha.Hayha`, `accounts-${today}-logins.txt`].sort());
      await page.click('[data-act="conv-mode"][data-id="profiles"]');
      await page.waitForFunction(() => /Stellar, Hayha, Valor, Refract, Hidden, Shikari or AYCD/.test((document.querySelector("#s-convert .set-lead") || {}).textContent || ""));
      assert.ok(await page.$("#cv-dz.dz-drop"), "the file is cleared on toggle");
    });
  }

  // ---- Generate, a tab of Profiles.
  await test("without premium: no Generate anywhere, no tabs on Profiles", async () => {
    await page.click('#side [data-id="profiles"]');
    assert.ok(!(await page.$('#side [data-id="generate"]'))); assert.ok(!(await page.$(".ptabs")));
  });
  await test("premium coming in while Profiles shows draws the tabs, and going away takes them off", async () => {
    // The answer coming in (refreshPremium, another tab) goes through premiumApply, with no render() of its own.
    await ev((KEY) => { const T = window.__t; T.S._local = T.S._local || {}; T.S._local.lic = KEY;
      T.setPremium({ h: T.premiumHash(KEY), p: true, o: false, at: Date.now() }); T.persist(); T.premiumApply(); }, KEY);
    await page.waitForSelector(".ptabs");
    await ev((KEY) => { const T = window.__t; T.setPremium({ h: T.premiumHash(KEY), p: false, o: false, at: Date.now() }); T.premiumApply(); }, KEY);
    await page.waitForSelector(".ptabs", { state: "detached" });
  });
  await test("with premium: the Profiles and Generate tabs, no Generate in the sidebar or the phone's tabs", async () => {
    await ev((KEY) => { const T = window.__t; T.S._local = T.S._local || {}; T.S._local.lic = KEY;
      T.setPremium({ h: T.premiumHash(KEY), p: true, o: false, at: Date.now() }); T.persist(); T.render(); }, KEY);
    await page.waitForSelector(".ptabs");
    assert.deepEqual(await page.$$eval(".ptab", (a) => a.map((b) => [b.dataset.id, b.getAttribute("aria-selected"), b.textContent.replace(/\s+/g, " ").trim()])),
      [["profiles", "true", "Profiles4"], ["generate", "false", "Generate0"]]);
    assert.ok(!(await page.$('#side [data-id="generate"]'))); assert.ok(!(await page.$('#mnav [data-id="generate"]')));
    await page.click('.ptab[data-id="generate"]');
    await page.waitForSelector('.ptab[data-id="generate"][aria-selected="true"]');
    assert.equal(await text("#main .view-title"), "Generate");
    assert.equal(await page.getAttribute('#side [data-id="profiles"]', "aria-current"), "true", "Profiles stays marked in the sidebar");
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(await page.getAttribute('#mnav [data-id="profiles"]', "aria-current"), "true", "and in the phone's tabs");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('.ptab[data-id="profiles"]');
    await page.waitForSelector('.ptab[data-id="profiles"][aria-selected="true"]');
    assert.equal(await text("#main .view-title"), "All profiles");
  });

  assert.deepEqual(errors, [], "no errors on the page");
  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
