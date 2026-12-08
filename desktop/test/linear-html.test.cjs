// The HTML regexes that took quadratic time (the v1.9.167 download): an email's HTML reaches them on Electron's main process
// in order sync, Clean emails (a forward's text), a canceled order's emails and Send to buyer's forwards, and on 600 KB of
// hostile HTML they took seconds. Each is now a linear helper. Here each helper gives exactly what its regex gave, on 300,000
// random strings (U+0130 and U+212A among them: a lowercase copy can change a string's length, and case-insensitive
// matching must stay ASCII); each reads 600 KB of hostile HTML in under 200 ms; the functions that use them give what they gave
// before; orderTokens trims a word's dashes as it did, at once on a long run of them; and no old regex is left in
// imap-sync.js's code.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const imap = require("../imap-sync.js");
const L = imap._linear;

let pass = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}: ${e.stack || e.message}`); process.exitCode = 1; }
};

// The regexes as they were.
const OLD = {
  stripTags: (s, repl) => s.replace(/<[^>]+>/g, repl),
  imgTags: (s) => s.match(/<img\b[^>]*>/gi) || [],
  dropScriptStyle: (s, repl) => s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, repl),
  styleBlocks: (s) => (s.match(/<style[\s\S]*?<\/style>/gi) || []).join(""),
  dropHead: (s) => s.replace(/<head[\s\S]*?<\/head>/gi, ""),
  dropDoctype: (s) => s.replace(/<!DOCTYPE[^>]*>/gi, ""),
  dropHtmlBody: (s) => s.replace(/<\/?(?:html|body)\b[^>]*>/gi, "")
};
// The functions that use them, as they were (sync's and forwardOf's text, mailText, forwardOf's body, productImages' tags).
const OLD_TEXT = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ");
const NEW_TEXT = (html) => L.stripTags(L.dropScriptStyle(String(html), " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n"), " ");
const OLD_MAILTEXT = (mail) => [mail.subject || "", mail.text || "", String(mail.html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d))].join("\n");
const OLD_BODY = (body) => ({ styles: (body.match(/<style[\s\S]*?<\/style>/gi) || []).join(""), body: body.replace(/<!DOCTYPE[^>]*>/gi, "").replace(/<head[\s\S]*?<\/head>/gi, "").replace(/<\/?(?:html|body)\b[^>]*>/gi, "") });

// Random strings from pieces of HTML (pseudo-random with a fixed seed, so a failure repeats).
let seed = 20261208;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const ALPHA = ["<", ">", "/", "!", " ", "\n", "x", "a", "s", "c", "r", "i", "p", "t", "y", "l", "e", "h", "d", "b", "o", "m", "g", "S", "T",
  "<script>", "</script>", "</SCRIPT>", "<Script ", "<style>", "</style>", "<STYLE>", "</Style>", "<style", "<img", "<IMG ", "<img src=x>", "<imgx>",
  "<head", "<header>", "</head>", "</HEAD>", "<!DOCTYPE", "<!doctype html", "<html", "</html>", "<body", "</BODY>", "<htmlx", "<bodyx>",
  "<br>", "<br/>", "</p>", "</div>", "<!--", "-->", "<>", "<<", ">>", "\u0130", "\u212a", "\u017f", "&nbsp;", "&amp;", "&#65;"];
const randomHtml = () => { let x = ""; const n = 1 + rnd(24); for (let i = 0; i < n; i++) x += ALPHA[rnd(ALPHA.length)]; return x; };

(async () => {
  await t("each helper gives what its regex gave, on 300,000 random strings", () => {
    for (let k = 0; k < 300000; k++) {
      const x = randomHtml(), repl = k % 3 ? " " : k % 2 ? "" : "\n";
      const pairs = [
        ["stripTags", OLD.stripTags(x, repl), L.stripTags(x, repl)],
        ["imgTags", JSON.stringify(OLD.imgTags(x)), JSON.stringify(L.imgTags(x))],
        ["dropScriptStyle", OLD.dropScriptStyle(x, repl), L.dropScriptStyle(x, repl)],
        ["styleBlocks", OLD.styleBlocks(x), L.styleBlocks(x)],
        ["dropHead", OLD.dropHead(x), L.dropHead(x)],
        ["dropDoctype", OLD.dropDoctype(x), L.dropDoctype(x)],
        ["dropHtmlBody", OLD.dropHtmlBody(x), L.dropHtmlBody(x)]];
      for (const [name, a, b] of pairs) if (a !== b) assert.fail(`${name} differs on ${JSON.stringify(x)}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    }
  });

  await t("the functions that use them give what they gave, on 50,000 random emails", () => {
    for (let k = 0; k < 50000; k++) {
      const html = randomHtml() + randomHtml(), text = k % 5 ? "" : "plain " + k;
      assert.strictEqual(NEW_TEXT(html), OLD_TEXT(html), JSON.stringify(html));
      const mail = { subject: "s", text, html };
      assert.strictEqual(L.mailText(mail), OLD_MAILTEXT(mail), JSON.stringify(html));
      const f = imap._forward.forwardOf({ html, text, subject: "Order", from: { text: "Store <s@x.example>" }, to: { text: "a@x.example" } }, "me@x.example", "b@x.example", "abc");
      const o = OLD_BODY(html);
      assert.ok(f.html.startsWith(o.styles + "<div") && f.html.endsWith("</div><br>" + o.body), JSON.stringify(html));
      if (!text) assert.ok(f.text.endsWith(OLD_TEXT(html).replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&amp;/gi, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim()), JSON.stringify(html));
      const imgs = L.productImages(html), oldTags = OLD.imgTags(html);
      assert.deepStrictEqual(imgs, L.productImages(null, oldTags), JSON.stringify(html));
    }
  });

  await t("each helper reads 600 KB of hostile HTML in under 200 ms", () => {
    const N = 600000, rep = (s) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
    const inputs = {
      lt: rep("<"), tag: rep("<a "), empty: rep("<>"), img: rep("<img "), imgNoSpace: rep("<img"), styleOpen: rep("<style>x "), style: rep("<style "),
      script: rep("<script "), both: rep("<script<style"), head: rep("<head "), header: rep("<header>"), doctype: rep("<!DOCTYPE "), html: rep("<html "),
      body: rep("</body "), dotted: rep("<\u0130mg <\u212aead "), closes: rep("</style></head></script>")
    };
    const helpers = {
      stripTags: (s) => L.stripTags(s, " "), imgTags: (s) => L.imgTags(s), dropScriptStyle: (s) => L.dropScriptStyle(s, " "), styleBlocks: (s) => L.styleBlocks(s),
      dropHead: (s) => L.dropHead(s), dropDoctype: (s) => L.dropDoctype(s), dropHtmlBody: (s) => L.dropHtmlBody(s)
    };
    const slow = [];
    for (const [hn, h] of Object.entries(helpers)) for (const [inName, s] of Object.entries(inputs)) {
      const t0 = Date.now(); h(s); const ms = Date.now() - t0;
      if (ms >= 200) slow.push(`${hn}(${inName}) ${ms} ms`);
    }
    assert.deepStrictEqual(slow, []);
  });

  await t("the functions that use them read 600 KB of hostile HTML in under a second", () => {
    const N = 600000, rep = (s) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
    const slow = [];
    for (const [name, html] of Object.entries({ tag: rep("<a "), img: rep("<img "), style: rep("<style "), script: rep("<script "), head: rep("<head "),
      doctype: rep("<!DOCTYPE "), html: rep("<html "), br: rep("<br "), mixed: rep("<style<head<!DOCTYPE<html<img<script ") })) {
      for (const [fn, run] of Object.entries({
        forwardOf: () => imap._forward.forwardOf({ html, subject: "Order", from: { text: "s@x.example" } }, "me@x.example", "b@x.example", "abc"),
        mailText: () => L.mailText({ subject: "s", html }),
        productImages: () => L.productImages(html),
        text: () => NEW_TEXT(html)
      })) { const t0 = Date.now(); run(); const ms = Date.now() - t0; if (ms >= 1000) slow.push(`${fn}(${name}) ${ms} ms`); }
    }
    assert.deepStrictEqual(slow, []);
  });

  // orderTokens (a canceled order's emails and Send to buyer's forwards read mailText's text with it): its dashes trimmed as
  // /^-+|-+$/g trimmed them, and a long run of dashes inside a word read at once (the review of the v1.9.167 download).
  await t("orderTokens gives what it gave, and reads 600,000 dashes inside a word at once", () => {
    const OLD_TOKENS = (text) => {
      const out = new Set();
      for (const w of String(text || "").toUpperCase().match(/[A-Z0-9-]{6,}/g) || []) {
        out.add(w.replace(/^-+|-+$/g, ""));
        for (const p of w.split("-")) if (p.length >= 6) out.add(p);
      }
      return out;
    };
    const tok = imap._orderMail.orderTokens, chars = "-----ab12-90X ";
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const cases = ["------", "--A1B2C3D4--", "-102000123456", "102000123456-", "a-b-c-d-e-f-g", "order-slug-for-902003840648514-x-y-z-the-sample-product-name-here-ok"];
    for (let k = 0; k < 300000; k++) { let x = ""; for (let n = rnd(24); n > 0; n--) x += chars[rnd(chars.length)]; cases.push(x); }
    for (const x of cases) assert.deepStrictEqual([...tok(x)], [...OLD_TOKENS(x)], JSON.stringify(x));
    const html = "<p>Order #102000123456</p><p>A" + "-".repeat(600000) + "B</p>";
    const t0 = Date.now(), got = tok(L.mailText({ subject: "Your order 102000123456", html })), ms = Date.now() - t0;
    assert.ok(got.has("102000123456"));
    assert.ok(ms < 200, ms + " ms");
  });

  await t("no old regex is left in imap-sync.js's code", () => {
    const code = fs.readFileSync(path.join(__dirname, "..", "imap-sync.js"), "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    for (const re of ["/<[^>]+>/", "<(script|style)[\\s\\S]*?", "<img\\b[^>]*>", "<style[\\s\\S]*?", "<head[\\s\\S]*?", "<!DOCTYPE[^>]*>", "(?:html|body)\\b[^>]*>"])
      assert.ok(!code.includes(re), "still in the code: " + re);
  });

  console.log(`\n${pass} passed${process.exitCode ? ", some failed" : ""}`);
})().catch((e) => { console.error(e); process.exit(1); });
