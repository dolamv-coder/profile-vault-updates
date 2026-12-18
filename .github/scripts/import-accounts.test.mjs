// Tests Store logins → Import accounts reading account files and its drag-and-drop, in the newest page (index-X.Y.Z.html),
// from 1.9.176 (the owner's request, 2026-12-15, with a HayhaAIO 2.0 account export: "Learn this account format. Enable the
// ability to import the account login along with its inbox. Enable the drag and drop feature."). The window gets a drop /
// click-to-browse file box that reads the account formats the converter knows (HayhaAIO 2.0, StellarAIO, Hidden AIO, FAFO
// logins, email:password) with acctRead, writes them into the Accounts box as email:::password:::imap:::app lines, and imports
// each login with its inbox through the existing pipeline. The real page runs in Chromium (Playwright) as the web version at
// app.fafoaco.com, on a vault made with Use this browser only. Sample data only (never a real account file).
//   node .github/scripts/import-accounts.test.mjs [path/to/index-X.Y.Z.html]
// The newest page must have the drop box (id="ba-file"); a page named on the command line that doesn't is skipped.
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
if (!/id="ba-file"/.test(HTML)) {
  if (!process.argv[2]) { console.error(`${file} has no ba-file (Import accounts drop box): update this test if that's on purpose`); process.exit(1); }
  console.log(`${file}: no Import accounts drop box, skipped`); process.exit(0);
}
const END = "\ntry { if (window.pvDesktop && window.pvDesktop.appReady) window.pvDesktop.appReady(); } catch(e){}\n})();";
assert.equal(HTML.split(END).length, 2, "couldn't find the end of the app's code");
const PAGE = HTML.replace(END, "\nwindow.__t = {get S(){ return S; }, persist, render, openBulkAccounts};" + END);
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch (e) { console.error("This test needs Playwright: npm install --no-save playwright, then npx playwright install chromium"); process.exit(1); }

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("  ok  " + name); } catch (e) { console.log("  FAIL " + name); throw e; } };
const PW = "sample-pass-176";

// A sample HayhaAIO 2.0 account export: 3 Costco accounts, two sharing one inbox, the third with none. Sample data only.
const hayha = JSON.stringify([
  { imapUsername: "sam.inbox@gmail.com", imapPassword: "abcd efgh ijkl mnop", imapProvider: [{ value: "gmail", name: "Gmail" }], username: "sam.c1@example.com", password: "Costco-Pw-1", groupId: "g1", id: "a1", site: [{ name: "Costco", value: "costco" }], status: "Signed In", cookies: { cookies: [] } },
  { imapUsername: "sam.inbox@gmail.com", imapPassword: "abcd efgh ijkl mnop", imapProvider: [{ value: "gmail", name: "Gmail" }], username: "sam.c2@example.com", password: "Costco-Pw-2", groupId: "g1", id: "a2", site: [{ name: "Costco", value: "costco" }], status: "Signed In", cookies: { cookies: [] } },
  { username: "casey.c@example.com", password: "Costco-Pw-3", groupId: "g1", id: "a3", site: [{ name: "Costco", value: "costco" }], status: "Signed In", cookies: { cookies: [] } },
], null, 2);
const stellarCsv = "email;password\r\nst1@example.com;St-Pw-1\r\nst2@example.com;St-Pw-2";
const hiddenJson = JSON.stringify({ g1: { id: "g1", name: "Costco", accounts: [{ id: "h1", username: "hid1@example.com", password: "Hid-Pw-1" }] } });
const loginsTxt = "fl1@example.com:::FL-Pw-1:::fl1.inbox@gmail.com:::app pass one\r\nfl2@example.com:::FL-Pw-2::::::";
const epTxt = "ep1@example.com:Ep-Pw-1\r\nep2@example.com:Ep-Pw-2";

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
const LAYER = "#layers .layer:not([inert]) ";
const openAccounts = async () => {
  if (await page.$("#layers .layer")) {
    const c = await page.$(LAYER + "[data-close]");
    if (c) await c.click();
  }
  await page.waitForFunction(() => !document.querySelector("#layers .layer"));
  await ev(() => window.__t.openBulkAccounts());
  await page.waitForSelector(LAYER + "#ba-dz");
};
const drop = (name, mime, body) => page.setInputFiles(LAYER + "#ba-file", { name, mimeType: mime, buffer: Buffer.from(body, "utf8") });

try {
  await page.goto("https://app.fafoaco.com/");
  await page.click("#lock-local");
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "pw1");
  await page.fill("#pw1", PW); await page.fill("#pw2", PW); await page.click("#lock-go");
  await page.waitForSelector('#side [data-id="orders"]', { state: "attached", timeout: 30000 });
  // One Costco profile waiting for a login, so a dropped account links to it by email.
  await ev(() => {
    const { S, persist } = window.__t;
    S.addresses.push({ id: "ad1", nick: "", first: "Sam", last: "Sample", line1: "1 Sample St", line2: "", city: "Austin", state: "TX", zip: "78701", country: "US" });
    S.cards.push({ id: "cd1", createdAt: 1, nick: "V", number: "4111111111111111", holder: "Sam Sample", expM: "07", expY: "2030", cvv: "123" });
    S.profiles.push({ id: "pc1", createdAt: 1, updatedAt: 1, name: "Sam Costco", groupId: null, email: "sam.c1@example.com", phone: "5125550100", size: "", oneCheckout: false, shipId: "ad1", billSame: true, cardId: "cd1", stores: [{ store: "costco", storeName: "", mode: "login", loginId: null, email: "", verified: false }] });
    persist();
  });

  await test("the window has the drop box, its wording, and the file input takes .Hayha", async () => {
    await openAccounts();
    assert.equal(await text(LAYER + "#ba-fname"), "Drop a file or click to browse");
    assert.equal(await text(LAYER + "#ba-dz .dz-sub"), ".csv, .json and .Hayha (HayhaAIO, StellarAIO, Hidden AIO, FAFO logins or email:password)");
    const accept = await page.$eval(LAYER + "#ba-file", (e) => e.accept);
    assert.ok(accept.split(",").map((s) => s.trim()).includes(".Hayha"), accept);
    assert.match(await text(LAYER + 'label[for="ba-lines"]'), /paste instead/);
    // nothing read yet: the Accounts box is empty
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "");
  });

  await test("dropping a HayhaAIO 2.0 file reads login + inbox, auto-picks Costco, and imports with the inbox, linked by email", async () => {
    await drop("Master_Account.Hayha", "application/octet-stream", hayha);
    await page.waitForFunction((s) => /3 accounts ready/.test(document.querySelector(s + "#ba-sum").textContent), LAYER);
    assert.equal(await text(LAYER + "#ba-fname"), "Read as HayhaAIO 2.0 · 3 accounts");
    // The box filled with email:::password:::imap:::app lines (an inbox or, for the third, empty fields).
    const lines = (await page.$eval(LAYER + "#ba-lines", (e) => e.value)).split(/\r?\n/);
    assert.deepEqual(lines, [
      "sam.c1@example.com:::Costco-Pw-1:::sam.inbox@gmail.com:::abcd efgh ijkl mnop",
      "sam.c2@example.com:::Costco-Pw-2:::sam.inbox@gmail.com:::abcd efgh ijkl mnop",
      "casey.c@example.com:::Costco-Pw-3::::::",
    ]);
    // Costco auto-picked from the file's site (no store was chosen).
    assert.equal(await page.$eval(LAYER + '#ba-pills [data-pick="costco"]', (e) => e.getAttribute("aria-pressed")), "true");
    const sum = await text(LAYER + "#ba-sum");
    assert.match(sum, /2 with an inbox, 1 new inbox/);
    assert.match(sum, /1 account will be linked to the profile with the same email/);
    assert.equal(await text(LAYER + "#ba-go"), "Import 3 accounts");
    await page.click(LAYER + "#ba-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer.is-open"));
    const got = await ev(() => {
      const S = window.__t.S;
      const row = (em) => { const l = S.logins.find((x) => x.email === em && x.store === "costco"), i = l && S.inboxes.find((x) => x.id === l.inboxId); return [em, l && l.password, i ? [i.email, i.password, i.provider] : null]; };
      const p = S.profiles.find((x) => x.id === "pc1");
      return { rows: ["sam.c1@example.com", "sam.c2@example.com", "casey.c@example.com"].map(row), inboxes: S.inboxes.length, linked: p.stores[0].loginId && S.logins.find((l) => l.id === p.stores[0].loginId).email };
    });
    assert.deepEqual(got.rows, [
      ["sam.c1@example.com", "Costco-Pw-1", ["sam.inbox@gmail.com", "abcdefghijklmnop", "gmail"]],
      ["sam.c2@example.com", "Costco-Pw-2", ["sam.inbox@gmail.com", "abcdefghijklmnop", "gmail"]],
      ["casey.c@example.com", "Costco-Pw-3", null],
    ]);
    assert.equal(got.inboxes, 1, "the two sharing an inbox make one");
    assert.equal(got.linked, "sam.c1@example.com", "the matching Costco profile is linked");
  });

  await test("an account with an inbox email but no app password imports as a plain login, not skipped", async () => {
    await openAccounts();
    // A Hayha account with imapUsername but a missing app password: the inbox is dropped, the login still imports.
    const orphan = JSON.stringify([
      { imapUsername: "orphan.inbox@gmail.com", username: "orphan1@example.com", password: "Or-Pw-1", groupId: "g", id: "o1", site: [{ name: "Costco", value: "costco" }], status: "Signed In", cookies: { cookies: [] } },
    ], null, 2);
    await drop("orphan.Hayha", "application/octet-stream", orphan);
    await page.waitForFunction((s) => /1 account ready/.test(document.querySelector(s + "#ba-sum").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "orphan1@example.com:::Or-Pw-1::::::", "the orphan inbox is dropped, the login kept");
    assert.doesNotMatch(await text(LAYER + "#ba-sum"), /couldn't be read/);
    assert.match(await text(LAYER + "#ba-sum"), /0 with an inbox/);
  });

  await test("a StellarAIO CSV reads (no inbox, no auto-store: the owner picks)", async () => {
    await openAccounts();
    await drop("accounts-stellar.csv", "text/csv", stellarCsv);
    await page.waitForFunction((s) => /Read as/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await text(LAYER + "#ba-fname"), "Read as StellarAIO · 2 accounts");
    assert.deepEqual((await page.$eval(LAYER + "#ba-lines", (e) => e.value)).split(/\r?\n/), ["st1@example.com:::St-Pw-1::::::", "st2@example.com:::St-Pw-2::::::"]);
    // Stellar names no store, so none is auto-picked.
    assert.equal(await page.$eval(LAYER + '#ba-pills [data-pick="costco"]', (e) => e.getAttribute("aria-pressed")), "false");
    assert.match(await text(LAYER + "#ba-sum"), /Pick the store these accounts are for/);
    await page.click(LAYER + "#ba-pills [data-pick=\"target\"]");
    await page.waitForFunction((s) => /2 accounts ready/.test(document.querySelector(s + "#ba-sum").textContent), LAYER);
    assert.match(await text(LAYER + "#ba-sum"), /0 with an inbox/);
  });

  await test("Hidden AIO, FAFO logins and email:password files all read", async () => {
    await openAccounts();
    await drop("accounts-hidden.json", "application/json", hiddenJson);
    await page.waitForFunction((s) => /Read as Hidden AIO/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "hid1@example.com:::Hid-Pw-1::::::");

    await openAccounts();
    await drop("logins.txt", "text/plain", loginsTxt);
    await page.waitForFunction((s) => /Read as FAFO logins/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.deepEqual((await page.$eval(LAYER + "#ba-lines", (e) => e.value)).split(/\r?\n/), ["fl1@example.com:::FL-Pw-1:::fl1.inbox@gmail.com:::app pass one", "fl2@example.com:::FL-Pw-2::::::"]);

    await openAccounts();
    await drop("plain.txt", "text/plain", epTxt);
    await page.waitForFunction((s) => /Read as/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "ep1@example.com:::Ep-Pw-1::::::\nep2@example.com:::Ep-Pw-2::::::");
  });

  await test("a file that isn't an account file shows the reason and leaves the box empty", async () => {
    await openAccounts();
    // A Hayha *profile* list (shipping/cardInfo), not accounts.
    const profileList = JSON.stringify([{ name: "Sam", shipping: { firstName: "Sam", lastName: "Sample", address: "1 St", city: "Austin", state: { shortCode: "TX", name: "Texas" }, zipCode: "78701", country: "United States" }, cardInfo: { cardNumber: "4111111111111111", holder: "Sam", expMonth: "07", expYear: 2030, cvv: "123" }, sameAsBilling: true, billing: {}, groupId: "g", id: "1" }]);
    await drop("profiles.Hayha", "application/octet-stream", profileList);
    await page.waitForFunction((s) => /Expected/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await text(LAYER + "#ba-fname"), "Expected StellarAIO, HayhaAIO or Hidden AIO accounts.");
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "", "the box isn't filled");
  });

  await test("dropping a bad file after a good one clears the staged import, so it can't be imported by the error", async () => {
    await openAccounts();
    // A fresh Hayha (emails not imported above) so it stages a ready plan.
    const fresh = JSON.stringify([{ username: "fresh1@example.com", password: "Fr-Pw-1", groupId: "g", id: "f1", site: [{ name: "Costco", value: "costco" }], status: "Signed In", cookies: { cookies: [] } }]);
    await drop("good.Hayha", "application/octet-stream", fresh);
    await page.waitForFunction((s) => /\d account.? ready/.test(document.querySelector(s + "#ba-sum").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-go", (e) => e.disabled), false, "staged and enabled");
    // Now a wrong file: the error shows, the earlier file's lines are gone, and Import is disabled again.
    await drop("junk.json", "application/json", '{"nope":1}');
    await page.waitForFunction((s) => /Expected/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "", "the earlier file's lines are cleared");
    assert.equal(await page.$eval(LAYER + "#ba-go", (e) => e.disabled), true, "Import is disabled again");
    assert.equal(await page.$eval(LAYER + "#ba-sum", (e) => e.textContent.trim()), "", "the summary is cleared");
  });

  await test("drag-and-drop (a drop event with a file) reads it too", async () => {
    await openAccounts();
    await page.evaluate((s) => {
      const dz = document.querySelector(s + "#ba-dz");
      const dt = new DataTransfer();
      dt.items.add(new File(["drop1@example.com:Pw\r\ndrop2@example.com:Pw2"], "dropped.txt", { type: "text/plain" }));
      dz.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, LAYER);
    await page.waitForFunction((s) => /Read as/.test(document.querySelector(s + "#ba-fname").textContent), LAYER);
    assert.equal(await page.$eval(LAYER + "#ba-lines", (e) => e.value), "drop1@example.com:::Pw::::::\ndrop2@example.com:::Pw2::::::");
  });

  await test("pasting an email:::password line (no imap) is read as a login with no inbox (1.9.177)", async () => {
    await openAccounts();
    await page.click(LAYER + '#ba-pills [data-pick="costco"]');
    await page.fill(LAYER + "#ba-lines", "sample.costco@example.com:::Sample-Pw-1");
    await page.$eval(LAYER + "#ba-lines", (e) => e.dispatchEvent(new Event("change", { bubbles: true })));
    await page.waitForFunction((s) => /1 account ready/.test(document.querySelector(s + "#ba-sum").textContent), LAYER);
    assert.doesNotMatch(await text(LAYER + "#ba-sum"), /couldn't be read/);
    assert.match(await text(LAYER + "#ba-sum"), /0 with an inbox/);
    await page.click(LAYER + "#ba-go");
    await page.waitForFunction(() => !document.querySelector("#layers .layer.is-open"));
    const got = await ev(() => {
      const S = window.__t.S, l = S.logins.find((x) => x.email === "sample.costco@example.com" && x.store === "costco");
      return l ? [l.password, l.inboxId] : "not saved";
    });
    assert.deepEqual(got, ["Sample-Pw-1", null], "saved as a Costco login with no inbox");
  });

  assert.deepEqual(errors, [], "no errors on the page");
  console.log(`\n${passed} passed`);
} finally {
  await browser.close();
}
