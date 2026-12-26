// Target Raffle (desktop 16): findRaffleWins against a pretend mail server that records every folder it opens, every search
// and every fetch, and throws on anything that would change the mailbox; then the real imapflow against a plain-TCP pretend
// server, to see the commands on the wire (EXAMINE and BODY.PEEK only). What's searched (wins only, never cut), what's read at
// each stage, what comes back for each win, known ids (skip, skipped), the rules the page sends, the budget, and the text
// readers on hostile HTML. Sample addresses and Message-IDs only.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const net = require("net");
const crypto = require("crypto");
const { simpleParser } = require("mailparser");
const libmime = require("libmime");   // decodes an envelope's subject, as imapflow does
const imap = require("../imap-sync.js");
const { _raffle: R, _forward: { mailKey } } = imap;
const { findRaffleWinsOn } = R;

const LIMITS = Object.assign({}, R.RAFFLE_LIMITS);
let pass = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}: ${e.stack || e.message}`); process.exitCode = 1; }
  finally { Object.assign(R.RAFFLE_LIMITS, LIMITS); }
};

const DAY = 86400000, NOW = Date.now();
const rfc = (ms) => new Date(ms).toUTCString().replace("GMT", "+0000");
const sha24 = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 24);
const WIN = "You were selected in the drawing!";
const TARGET = "Target <orders@oe1.target.com>";
const GMAIL_AUTH = "Authentication-Results: mx.google.com;\r\n dkim=pass header.i=@oe1.target.com header.s=sample;\r\n spf=pass smtp.mailfrom=oe1.target.com;\r\n dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=oe1.target.com\r\n";

// An email as it reaches the mailbox. extra: more header lines (each ending in CRLF).
function email({ id, from = TARGET, to = "Sam Sample <s.a.m.sample@gmail.com>", subject = WIN, date, at = NOW - DAY, extra = "", html, text, noId, noDate }) {
  let head = "";
  if (!noId) head += `Message-ID: <${id}@sample.invalid>\r\n`;
  head += `From: ${from}\r\n`;
  if (to != null) head += `To: ${to}\r\n`;
  if (!noDate) head += `Date: ${date || rfc(at)}\r\n`;
  head += `Subject: ${subject}\r\n${extra}MIME-Version: 1.0\r\n`;
  if (html == null && text != null) return head + `Content-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n`;
  if (text == null) return head + `Content-Type: text/html; charset=utf-8\r\n\r\n${html != null ? html : `<div class="preheader" style="display:none">You have until Nov 22 at 10am CT to complete your purchase for Sample Box ${id}</div><h1>You were selected</h1>`}\r\n`;
  return head + `Content-Type: multipart/alternative; boundary="b-${id}"\r\n\r\n--b-${id}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n--b-${id}\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${html}\r\n--b-${id}--\r\n`;
}
const msg = (uid, opts) => ({ uid, at: opts.at != null ? opts.at : NOW - DAY, src: email(opts), size: opts.size, broken: opts.broken });

const headOf = (src) => src.slice(0, src.indexOf("\r\n\r\n"));
function header(src, name) {   // one header's value, folded lines joined
  const m = headOf(src).replace(/\r\n[ \t]+/g, " ").match(new RegExp("^" + name + ":[ \\t]*(.*)$", "mi"));
  return m ? m[1] : "";
}
function addrOf(v) {   // "Name <a@b>" or "a@b"
  const m = String(v).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1], address: m[2] } : { name: "", address: String(v).trim() };
}
// The header fields asked for, as BODY.PEEK[HEADER.FIELDS (…)] gives them: each with its folded lines.
function headerFields(src, names) {
  const want = new Set(names.map(n => n.toLowerCase()));
  return headOf(src).split(/\r\n(?![ \t])/).filter(f => want.has(f.slice(0, f.indexOf(":")).toLowerCase())).join("\r\n") + "\r\n\r\n";
}

// boxes: {path: {v: uidValidity, use: special-use flag, msgs: [{uid, at, src, size?, broken?}]}}. gmail: X-GM-EXT-1. refuse: {gmraw,
// since, subject, or: true or [paths] (answered false), lock: [paths], fetch: [paths] (a NO)}. onFetch(what): the test's clock.
function fakeClient({ gmail = false, boxes, refuse = {}, listThrows = false, onFetch, gone }) {
  const calls = { locks: [], searches: [], fetches: [], writes: [] };
  let open = null;
  const no = (msg) => Object.assign(new Error(msg), { responseStatus: "NO", responseText: msg });
  const write = (name) => async () => { calls.writes.push(name); throw new Error("the mailbox must not change: " + name); };
  const c = {
    calls, mailbox: null, usable: true,
    capabilities: new Map(gmail ? [["X-GM-EXT-1", true]] : []),
    list: async () => { if (listThrows) throw new Error("LIST refused"); return Object.keys(boxes).map(p => ({ path: p, specialUse: boxes[p].use || "" })); },
    getMailboxLock: async (p, o) => {
      calls.locks.push({ path: p, readOnly: !!(o && o.readOnly) });
      if (!boxes[p] || (refuse.lock || []).includes(p)) throw no("Mailbox doesn't exist: " + p);
      open = p; c.mailbox = { path: p, uidValidity: BigInt(boxes[p].v), readOnly: !!(o && o.readOnly) };
      return { release() { open = null; } };
    },
    search: async (q) => {
      assert.ok(open, "a search with a folder open");
      const key = q.gmraw ? "gmraw" : q.or ? "or" : q.subject ? "subject" : "since";
      calls.searches.push({ box: open, key, q });
      if (gone && gone(key, open)) { c.usable = false; return false; }   // the connection dropped: imapflow answers false
      const r = refuse[key]; if (r === true || (Array.isArray(r) && r.includes(open))) return false;
      const msgs = boxes[open].msgs;
      if (q.gmraw) {
        if (refuse.missingExt) { const e = new Error("Server does not support X-GM-EXT-1 extension required for X-GM-RAW"); e.code = "MissingServerExtension"; throw e; }
        const m = q.gmraw.match(/^\((.*)\) after:(\d{4})\/(\d{2})\/(\d{2})$/);
        if (!m) return false;
        const after = Date.UTC(+m[2], +m[3] - 1, +m[4]);
        const words = ((m[1].match(/subject:\(([^)]*)\)/) || [])[1] || (m[1].match(/subject:(\S+)/) || [])[1] || "").split(/\s+/).filter(Boolean);
        return msgs.filter(x => x.at >= after && words.every(w => new RegExp("\\b" + w + "\\b", "i").test(header(x.src, "Subject")))).map(x => x.uid);
      }
      const words = q.or ? q.or.map(x => x.subject) : q.subject ? [q.subject] : null;
      return msgs.filter(x => x.at >= q.since.getTime() && (!words || words.some(w => header(x.src, "Subject").toLowerCase().includes(w.toLowerCase())))).map(x => x.uid);
    },
    fetch: async function* (uids, q) {
      assert.ok(open, "a fetch with a folder open");
      const what = q.source ? "source" : Array.isArray(q.headers) ? "headers" : q.envelope ? "envelope" : "other";
      calls.fetches.push({ box: open, uids: uids.slice(), what, q });
      if (onFetch) onFetch(what);
      if ((refuse.fetch || []).includes(open)) throw no("Some messages could not be FETCHed");
      for (const x of boxes[open].msgs) {
        if (!uids.includes(x.uid)) continue;
        if (what === "envelope") {
          const f = addrOf(header(x.src, "From"));
          yield { uid: x.uid, envelope: { subject: libmime.decodeWords(header(x.src, "Subject")), date: new Date(x.at), from: [f] }, internalDate: x.at ? new Date(x.at) : undefined, size: x.size || Buffer.byteLength(x.src) };
        } else if (what === "headers") yield { uid: x.uid, headers: Buffer.from(headerFields(x.src, q.headers)) };
        else if (what === "source") yield { uid: x.uid, source: x.broken ? { length: 10 } : Buffer.from(x.src) };
      }
    },
    messageMove: write("move"), messageCopy: write("copy"), messageDelete: write("delete"), messageFlagsAdd: write("flag"),
    messageFlagsSet: write("flag"), messageFlagsRemove: write("flag"), append: write("append"), mailboxCreate: write("create"),
    mailboxDelete: write("delete folder"), mailboxRename: write("rename")
  };
  return c;
}
const fakes = [];
const fake = (o) => { const c = fakeClient(o); fakes.push(c); return c; };
const GMAIL = { email: "s.a.m.sample@gmail.com", host: "imap.gmail.com", days: 60 };
const OTHER = { email: "sam@sample.example", host: "imap.sample.example", days: 60 };
const gmailBoxes = (main, trash = [], spam = []) => ({ INBOX: { v: 1, msgs: [] }, "[Gmail]/All Mail": { v: 7, use: "\\All", msgs: main },
  "[Gmail]/Trash": { v: 8, use: "\\Trash", msgs: trash }, "[Gmail]/Spam": { v: 9, use: "\\Junk", msgs: spam } });
const otherBoxes = (main, trash = [], junk = []) => ({ INBOX: { v: 11, msgs: main }, Trash: { v: 12, msgs: trash }, Junk: { v: 13, msgs: junk } });
const fetched = (c, what) => c.calls.fetches.filter(f => f.what === what);
const sourceUids = (c) => fetched(c, "source").flatMap(f => f.uids).sort((a, b) => a - b);
const FIELDS = ["ok", "wins", "skipped", "known", "scanned", "partial", "boxes", "missed", "checked", "fallback"];
const STALLED = /^The mail server stopped answering partway through/;
const REFUSED = "The mail server couldn't search this inbox just now. Try again in a moment.";

(async () => {
  await t("1. Gmail: All Mail, Trash and Spam opened read-only, X-GM-RAW with after:, and every match read", async () => {
    R.RAFFLE_LIMITS.scan = 50;   // never a cut, whatever this says
    const main = Array.from({ length: 120 }, (_, i) => msg(i + 1, { id: "g" + i, at: NOW - 30 * DAY + i * 3600000 }));
    const c = fake({ gmail: true, boxes: gmailBoxes(main.concat([msg(500, { id: "hello", subject: "Hello from a friend", from: "Pat <pat.example@example.com>" })])) });
    const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: [] });
    assert.strictEqual(r.ok, true);
    assert.deepStrictEqual(c.calls.locks, [{ path: "[Gmail]/All Mail", readOnly: true }, { path: "[Gmail]/Trash", readOnly: true }, { path: "[Gmail]/Spam", readOnly: true }]);
    const since = new Date(NOW - 60 * DAY).toISOString().slice(0, 10).replace(/-/g, "/");
    assert.strictEqual(c.calls.searches[0].q.gmraw.slice(0, -10), "(subject:(selected drawing)) after:");
    assert.ok([since, new Date(Date.now() - 60 * DAY).toISOString().slice(0, 10).replace(/-/g, "/")].includes(c.calls.searches[0].q.gmraw.slice(-10)), c.calls.searches[0].q.gmraw);
    assert.deepStrictEqual(c.calls.searches.map(s => [s.box, s.key]), [["[Gmail]/All Mail", "gmraw"], ["[Gmail]/Trash", "since"], ["[Gmail]/Trash", "subject"], ["[Gmail]/Spam", "since"], ["[Gmail]/Spam", "subject"]],
      "Trash and Spam: SINCE's newest and every SUBJECT match");
    assert.strictEqual(r.scanned, 120, "every X-GM-RAW match read, past RAFFLE_LIMITS.scan");
    assert.strictEqual(r.wins.length, 120);
    assert.strictEqual(r.partial, false);
    assert.deepStrictEqual(r.boxes, ["[Gmail]/All Mail", "[Gmail]/Trash", "[Gmail]/Spam"]);
    assert.deepStrictEqual(r.fallback, ["from", "subject", "gmail", "words"], "no rules sent: each built-in, named");
    assert.deepStrictEqual(Object.keys(r).sort(), FIELDS.slice().sort());
    assert.ok(r.wins.every((w, i, a) => i === 0 || a[i - 1].at >= w.at), "newest first");
    assert.deepStrictEqual(c.calls.writes, []);
  });

  await t("2. the 3,200-entry mailbox: 3 wins under 3,200 newer entry emails, on Gmail and on another server", async () => {
    const wins = [40, 30, 20].map((d, i) => msg(i + 1, { id: "win" + d, at: NOW - d * DAY }));
    const entries = (apos) => Array.from({ length: 3200 }, (_, i) => msg(10 + i, { id: "entry" + i, from: "Target <orders@oe.target.com>", subject: `You${apos}re in the drawing`, at: NOW - 19 * DAY + i * 5 * 60000 }));
    {
      const c = fake({ gmail: true, boxes: gmailBoxes(wins.concat(entries("\u2019"))) });
      const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.ok, r.partial, r.wins.length, r.scanned], [true, false, 3, 3], "Gmail: only the wins' envelopes read");
      assert.deepStrictEqual(sourceUids(c), [1, 2, 3]);
    }
    {
      const c = fake({ boxes: otherBoxes(wins.concat(entries("'"))) });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.ok, r.partial, r.wins.length], [true, false, 3], "another server: the wins, not partial");
      assert.strictEqual(r.scanned, 203, "SUBJECT selected's 3 and SINCE's newest 200");
      assert.deepStrictEqual(sourceUids(c), [1, 2, 3], "only the wins downloaded");
      assert.deepStrictEqual(r.wins.map(w => w.at), [20, 30, 40].map(d => NOW - d * DAY));
    }
  });

  await t("3. only wins come back, and only wins are downloaded", async () => {
    const list = [
      msg(1, { id: "win" }),
      msg(2, { id: "entry1", from: "Target <orders@oe.target.com>", subject: "You're in the drawing" }),
      msg(3, { id: "entry2", from: "Target <orders@oe.target.com>", subject: "You\u2019re in the drawing" }),
      msg(4, { id: "order", subject: "Thanks for your order #902000000000001" }),
      msg(5, { id: "lookalike", from: "Target <orders@oe1.target.com.evil.example>" }),
      msg(6, { id: "fwd", from: "Pat Example <pat.example@example.com>", subject: "Fwd: " + WIN }),
      msg(7, { id: "walmart", from: "Walmart <orders_at_oe1_walmart_com_abcdefghijkl_mnopqr@icloud.com>" }),
      msg(8, { id: "relay", from: "Target <orders_at_oe1_target_com_abcdefghijkl_mnopqr@icloud.com>" }),
      msg(9, { id: "hyphen", from: "Target <orders@oe1-target.com>" }),
      msg(10, { id: "nottarget", from: "Target <orders@nottarget.com>" }),
      msg(11, { id: "today", subject: "Sam, you were selected in today\u2019s drawing" }),
      msg(12, { id: "entity", subject: "You were selected in today&#39;s drawing" }),
      msg(13, { id: "zwsp", subject: "You were selected\u200B in the drawing" }),
      msg(14, { id: "encoded", subject: "=?UTF-8?Q?Sam=2C_you_were_selected_in_today=E2=80=99s_drawing!?=" })];
    const c = fake({ boxes: otherBoxes(list) });
    const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
    assert.deepStrictEqual(r.wins.map(w => w.uid).sort((a, b) => a - b), [1, 8, 11, 12, 13, 14]);
    assert.deepStrictEqual(sourceUids(c), [1, 8, 11, 12, 13, 14], "nothing else downloaded");
    assert.strictEqual(r.wins.find(w => w.uid === 14).subject, "Sam, you were selected in today\u2019s drawing!", "an encoded subject, decoded");
    assert.strictEqual(r.wins.find(w => w.uid === 8).from, "orders_at_oe1_target_com_abcdefghijkl_mnopqr@icloud.com", "Hide My Email's relay of Target");
    assert.strictEqual(r.wins.find(w => w.uid === 12).subject, "You were selected in today's drawing", "the subject as plain text");
    assert.strictEqual(r.wins.find(w => w.uid === 13).subject, "You were selected in the drawing", "an invisible character out");
  });

  await t("4. one win whole, and one without a Date header", async () => {
    const html = '<html><head><title>Target</title><style>.p{display:none}</style></head><body>'
      + '<div class="preheader" style="display:none">You have until Nov 22 at 10am CT to complete your purchase for Pok&amp;#233;mon Sample Box&#847; &zwnj;&nbsp;&#847; &zwnj;&nbsp;</div>'
      + '<h1>You were <b>selected</b> in the drawing</h1><p>Hi Sam,</p><p>Complete your purchase for Pok&eacute;mon Sample Box.</p>'
      + '<img src="https://images.sample.invalid/is/image/Sample/box?wid=300&amp;fmt=webp" alt="Pok&eacute;mon Sample Box" width="300">'
      + '<img src="https://pixel.sample.invalid/track.gif" width="1"></body></html>';
    const extra = "Delivered-To: samsample@gmail.com\r\nX-Original-To: sam.alias@sample.example\r\n" + GMAIL_AUTH;
    const at = NOW - 2 * DAY;
    const src = email({ id: "whole", to: "Sam Sample <S.A.M.Sample+t1@Gmail.com>", date: "Sat, 21 Nov 2026 15:02:11 +0000", extra, html,
      text: "You were selected in the drawing!\r\n\r\n\r\n\r\nComplete your purchase   for Sample Box.", at });
    const c = fake({ gmail: true, boxes: gmailBoxes([{ uid: 42, at, src }, msg(43, { id: "nodate", noDate: true, at: NOW - 3 * DAY })]) });
    const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: [] });
    assert.strictEqual(r.wins.length, 2);
    const w = r.wins[0];
    assert.deepStrictEqual(Object.keys(w), ["id", "folder", "kind", "uid", "uidValidity", "date", "at", "from", "fromName", "to", "deliveredTo", "originalTo", "subject",
      "verified", "preheader", "heading", "text", "plain", "images"]);
    assert.deepStrictEqual(w, {
      id: sha24("<whole@sample.invalid>"), folder: "[Gmail]/All Mail", kind: "main", uid: 42, uidValidity: "7",
      date: "2026-11-21T15:02:11.000Z", at,
      from: "orders@oe1.target.com", fromName: "Target",
      to: ["s.a.m.sample+t1@gmail.com"], deliveredTo: ["samsample@gmail.com"], originalTo: ["sam.alias@sample.example"],
      subject: WIN, verified: "target.com",
      preheader: "You have until Nov 22 at 10am CT to complete your purchase for Pok\u00e9mon Sample Box",
      heading: "You were selected in the drawing",
      text: "You have until Nov 22 at 10am CT to complete your purchase for Pok\u00e9mon Sample Box\nYou were selected in the drawing\nHi Sam,\nComplete your purchase for Pok\u00e9mon Sample Box.",
      plain: "You were selected in the drawing!\n\nComplete your purchase for Sample Box.",
      images: [{ src: "https://images.sample.invalid/is/image/Sample/box?wid=300&fmt=webp", alt: "Pok\u00e9mon Sample Box" }]
    });
    const nd = r.wins[1];
    assert.strictEqual(nd.date, "", "no Date header: date is empty");
    assert.strictEqual(nd.at, NOW - 3 * DAY, "at is the INTERNALDATE");
    assert.strictEqual(nd.plain, "", "an HTML-only email has no text part");
    // An invalid Date header is "" too (mailparser would say when it was read).
    const bad = await simpleParser(Buffer.from("Date: someday soon\r\n\r\n"));
    assert.strictEqual(R.headerDate(bad), "");
    assert.strictEqual(R.headerDate(await simpleParser(Buffer.from("Date: Sat, 21 Nov 2026 09:02:11 -0600 (CST)\r\n\r\n"))), "2026-11-21T15:02:11.000Z");
  });

  await t("5. entities decoded twice and three times, the padding gone, an emoji with ZWJ kept, AT&T unchanged", async () => {
    assert.strictEqual(R.decodeAll("Pok&amp;#233;mon"), "Pok\u00e9mon", "twice");
    assert.strictEqual(R.decodeAll("Pok&amp;amp;#233;mon"), "Pok\u00e9mon", "three times");
    assert.strictEqual(R.decodeAll("Pok&amp;amp;amp;#233;mon"), "Pok&#233;mon", "never more than three");
    assert.strictEqual(R.decodeAll("AT&T & R&D"), "AT&T & R&D");
    assert.strictEqual(R.decodeAll("AT&T &amp; R&D"), "AT&T & R&D");
    assert.strictEqual(R.oneLine("&amp;lt;b&amp;gt;Sample&amp;lt;/b&amp;gt;", 100), "<b>Sample</b>", "an encoded tag is text, not a tag");
    const family = "\u{1F469}\u200D\u{1F469}\u200D\u{1F467}";
    assert.strictEqual(R.oneLine(`\u200D Win ${family} box \u200D`, 100), `Win ${family} box`, "ZWJ kept inside, off the ends");
    const padded = "<div class=\"preheader\">Complete your purchase&#847; &zwnj;&nbsp;&#847; &zwnj;&nbsp;&#8203;&#xFEFF;&#x2060;&#x2066;x&#x2069;&shy;</div>";
    assert.strictEqual(R.preheaderOf(R.dropBlocks(padded)), "Complete your purchase x");
    assert.strictEqual(R.decodeAll("a\u2028b\u2029c\u00a0d\u3000e"), "a b c d e", "spaces as spaces");
    assert.strictEqual(R.lineText("  Sample\u00a0\u00a0Name \u200B ", 200), "Sample Name");
  });

  await t("6. addresses: as written, several To, undisclosed-recipients, Delivered-To in order, X-Original-To", async () => {
    const twenty = Array.from({ length: 25 }, (_, i) => `acct${i}@sample.example`).join(", ");
    const list = [
      msg(1, { id: "a1", to: "S.A.M.Sample+t1@Gmail.com, Pat Example <pat.example@sample.example>, s.a.m.sample+t1@gmail.com",
        extra: "Delivered-To: samsample@gmail.com\r\nDelivered-To: Sam.Sample+T1@gmail.com\r\nX-Original-To: alias.one@sample.example\r\nX-Original-To: <alias.two@sample.example>\r\n" }),
      msg(2, { id: "a2", to: "undisclosed-recipients:;" }),
      msg(3, { id: "a3", to: "Team: one@sample.example, two@sample.example;, three@sample.example" }),
      msg(4, { id: "a4", to: twenty }),
      msg(5, { id: "a5", to: null })];
    const c = fake({ boxes: otherBoxes(list) });
    const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
    const by = (uid) => r.wins.find(w => w.uid === uid);
    assert.deepStrictEqual(by(1).to, ["s.a.m.sample+t1@gmail.com", "pat.example@sample.example"], "lowercase, dots and +tags as written, each once");
    assert.deepStrictEqual(by(1).deliveredTo, ["samsample@gmail.com", "sam.sample+t1@gmail.com"]);
    assert.deepStrictEqual(by(1).originalTo, ["alias.one@sample.example", "alias.two@sample.example"]);
    assert.deepStrictEqual(by(2).to, [], "undisclosed-recipients");
    assert.deepStrictEqual(by(3).to, ["one@sample.example", "two@sample.example", "three@sample.example"], "a group walked");
    assert.strictEqual(by(4).to.length, 20, "20 at most");
    assert.deepStrictEqual(by(5).to, []);
    assert.deepStrictEqual([by(2).deliveredTo, by(2).originalTo], [[], []]);
    // headerAddrs: only those header lines, in order, 5 at most, nothing that isn't an address.
    const lines = [{ key: "delivered-to", line: "Delivered-To: <a@x.example>, b@x.example; not-an-address; c@x" }, { key: "to", line: "To: z@x.example" },
      { key: "delivered-to", line: "Delivered-To: (comment) D@X.example" }, ...Array.from({ length: 6 }, (_, i) => ({ key: "delivered-to", line: `Delivered-To: n${i}@x.example` }))];
    assert.deepStrictEqual(R.headerAddrs({ headerLines: lines }, ["delivered-to"], 5), ["a@x.example", "b@x.example", "d@x.example", "n0@x.example", "n1@x.example"]);
  });

  await t("7. ids: a Message-ID's mailKey; without one, two accounts' wins in the same second get two ids", async () => {
    const date = "Sat, 21 Nov 2026 15:02:11 +0000", at = NOW - DAY;
    const list = [msg(1, { id: "withid", at }), msg(2, { noId: true, to: "one@sample.example", date, at }), msg(3, { noId: true, to: "two@sample.example", date, at })];
    const c = fake({ boxes: otherBoxes(list, [], [msg(9, { noId: true, to: "two@sample.example", date, at })]) });
    const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
    const head = await simpleParser(Buffer.from(headerFields(list[0].src, R.RAFFLE_HEADERS)));
    assert.strictEqual(r.wins.find(w => w.uid === 1).id, mailKey(head));
    assert.strictEqual(mailKey(head), sha24("<withid@sample.invalid>"));
    const a = r.wins.find(w => w.uid === 2), b = r.wins.find(w => w.uid === 3);
    assert.notStrictEqual(a.id, b.id);
    assert.strictEqual(a.id, sha24(`noid|orders@oe1.target.com|2026-11-21T15:02:11.000Z|${WIN}|one@sample.example|${at}`));
    assert.strictEqual(b.id, sha24(`noid|orders@oe1.target.com|2026-11-21T15:02:11.000Z|${WIN}|two@sample.example|${at}`));
    assert.strictEqual(r.wins.length, 3, "the copy in Junk (same sender, Date, subject, To, INTERNALDATE) is the same email, returned once");
  });

  await t("8. skip and skipped: known wins stop at the headers, each once, with where they were met and the provider's check", async () => {
    const spamAuth = GMAIL_AUTH;
    const A = msg(1, { id: "known-main" }), D = msg(2, { id: "in-two-folders" });
    const B = msg(21, { id: "spam-unverified" }), C = msg(22, { id: "spam-verified", extra: spamAuth }), D2 = msg(23, { id: "in-two-folders" });
    const boxes = gmailBoxes([A, D], [], [B, C, D2]);
    const first = await findRaffleWinsOn(fake({ gmail: true, boxes }), GMAIL, { rules: {}, skip: [] });
    assert.deepStrictEqual(first.wins.map(w => [w.uid, w.kind, w.verified]).sort(), [[1, "main", ""], [2, "main", ""], [21, "spam", ""], [22, "spam", "target.com"]], "one email in two folders, once, from the main folder");
    const ids = first.wins.map(w => w.id);
    const c = fake({ gmail: true, boxes });
    const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: ids.concat(["not-an-id", "ABCDEFABCDEFABCDEFABCDEF", 5]) });
    assert.deepStrictEqual(r.wins, []);
    assert.strictEqual(r.known, 4);
    const id = (m) => first.wins.find(w => w.uid === m.uid).id;
    assert.deepStrictEqual(r.skipped, [{ id: id(A), kind: "main", verified: "" }, { id: id(D), kind: "main", verified: "" },
      { id: id(B), kind: "spam", verified: "" }, { id: id(C), kind: "spam", verified: "target.com" }]);
    assert.deepStrictEqual(fetched(c, "source"), [], "known ones aren't downloaded");
    // At most RAFFLE_LIMITS.skipped entries; known counts them all.
    R.RAFFLE_LIMITS.skipped = 2;
    const capped = await findRaffleWinsOn(fake({ gmail: true, boxes }), GMAIL, { rules: {}, skip: ids });
    assert.deepStrictEqual([capped.skipped.length, capped.known], [2, 4]);
  });

  await t("9. another server: INBOX, Trash and Junk; an old win by SUBJECT; SUBJECT refused; SINCE refused", async () => {
    const newer = Array.from({ length: 250 }, (_, i) => msg(100 + i, { id: "hello" + i, from: "Pat <pat.example@sample.example>", subject: "Hello " + i, at: NOW - 5 * DAY + i * 60000 }));
    const old = msg(1, { id: "old-win", at: NOW - 30 * DAY });
    const boxes = otherBoxes([old].concat(newer), [msg(500, { id: "trash-win" })], [msg(600, { id: "junk-win" })]);
    {
      const c = fake({ boxes });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual(c.calls.locks.map(l => l.path), ["INBOX", "Trash", "Junk"]);
      assert.ok(c.calls.locks.every(l => l.readOnly));
      // Newest first; at the same time, the main folder, then Trash, then Spam.
      assert.deepStrictEqual(r.wins.map(w => [w.uid, w.kind, w.folder]), [[500, "trash", "Trash"], [600, "spam", "Junk"], [1, "main", "INBOX"]]);
      assert.ok(r.wins.some(w => w.uid === 1), "the old win, outside SINCE's newest 200, found by SUBJECT");
      assert.strictEqual(r.scanned, 201 + 1 + 1);
      assert.deepStrictEqual([r.partial, r.fallback], [false, ["from", "subject", "gmail", "words"]]);
    }
    {
      R.RAFFLE_LIMITS.scan = 50;
      const c = fake({ boxes, refuse: { subject: true } });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.strictEqual(r.ok, true);
      assert.strictEqual(r.partial, true, "SUBJECT refused and SINCE had more than RAFFLE_LIMITS.scan");
      assert.ok(r.fallback.includes("subject-search"));
      assert.ok(!r.wins.some(w => w.uid === 1), "the old win wasn't read");
      assert.deepStrictEqual(fetched(c, "envelope").filter(f => f.box === "INBOX").flatMap(f => f.uids).length, 50, "SINCE's newest RAFFLE_LIMITS.scan");
    }
    {
      const c = fake({ boxes: otherBoxes([msg(1, { id: "w" })]), refuse: { subject: true } });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.partial, r.fallback.includes("subject-search"), r.wins.length], [false, true, 1], "refused, but SINCE had fewer: not partial");
    }
    {
      const c = fake({ boxes, refuse: { since: ["Junk"] } });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.strictEqual(r.ok, true);
      assert.deepStrictEqual(r.missed, [{ folder: "Junk", error: REFUSED }]);
      assert.deepStrictEqual(r.boxes, ["INBOX", "Trash"]);
      assert.strictEqual(r.partial, false);
    }
    {
      const c = fake({ boxes, refuse: { since: ["INBOX"] } });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.ok, r.error, r.partial], [false, REFUSED, true]);
      assert.deepStrictEqual(Object.keys(r).sort(), FIELDS.concat("error").sort(), "an ok:false answer keeps every field");
      assert.deepStrictEqual(c.calls.locks.map(l => l.path), ["INBOX"], "nothing after the main folder");
    }
    {
      // A folder that can't be opened, or fetched from (NO): Trash and Spam are missed; the main folder isn't.
      const r = await findRaffleWinsOn(fake({ boxes, refuse: { lock: ["Trash"], fetch: ["Junk"] } }), OTHER, { rules: {}, skip: [] });
      assert.strictEqual(r.ok, true);
      assert.deepStrictEqual(r.missed.map(m => m.folder), ["Trash", "Junk"]);
      assert.ok(r.missed.every(m => typeof m.error === "string" && m.error.length > 0));
      assert.deepStrictEqual(r.wins.map(w => w.uid), [1]);
      const m = await findRaffleWinsOn(fake({ boxes, refuse: { lock: ["INBOX"] } }), OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual([m.ok, m.wins.length], [false, 0]);
    }
    {
      // No folder list: the main folder only.
      const c = fake({ boxes, listThrows: true });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.ok, r.boxes, c.calls.locks.map(l => l.path)], [true, ["INBOX"], ["INBOX"]]);
    }
    {
      // A connection that drops during a search is said as such (imapflow answers false for both), never as a refusal.
      const c = fake({ boxes, gone: (key, box) => box === "Junk" && key === "since" });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.strictEqual(r.ok, false);
      assert.ok(STALLED.test(r.error), r.error);
      assert.deepStrictEqual(r.wins.map(w => w.uid).sort((a, b) => a - b), [1, 500], "the wins found before it, whole");
      assert.deepStrictEqual(r.missed, []);
    }
  });

  await t("9b. Gmail: X-GM-RAW refused, or a Gmail address on a server without it: as another server", async () => {
    for (const refuse of [{ gmraw: true }, { missingExt: true }]) {
      const c = fake({ gmail: true, boxes: gmailBoxes([msg(1, { id: "w1" }), msg(2, { id: "e", subject: "You're in the drawing", from: "Target <orders@oe.target.com>" })]), refuse });
      const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: [] });
      assert.deepStrictEqual([r.ok, r.partial, r.wins.map(w => w.uid)], [true, false, [1]]);
      assert.ok(r.fallback.includes("x-gm-raw"));
      assert.deepStrictEqual(c.calls.searches.filter(s => s.box === "[Gmail]/All Mail").map(s => s.key), ["gmraw", "since", "subject"]);
    }
  });

  await t("10. room for RAFFLE_LIMITS.find new wins a call, the next call going on; too big or unreadable: checked", async () => {
    R.RAFFLE_LIMITS.find = 2;
    const list = [1, 2, 3, 4, 5].map(i => msg(i, { id: "n" + i, at: NOW - (10 - i) * DAY }));
    const boxes = otherBoxes(list);
    const one = await findRaffleWinsOn(fake({ boxes }), OTHER, { rules: {}, skip: [] });
    assert.deepStrictEqual([one.wins.map(w => w.uid), one.partial], [[5, 4], true], "the newest first");
    const two = await findRaffleWinsOn(fake({ boxes }), OTHER, { rules: {}, skip: one.wins.map(w => w.id) });
    assert.deepStrictEqual([two.wins.map(w => w.uid), two.partial, two.known], [[3, 2], true, 2]);
    const three = await findRaffleWinsOn(fake({ boxes }), OTHER, { rules: {}, skip: one.wins.concat(two.wins).map(w => w.id) });
    assert.deepStrictEqual([three.wins.map(w => w.uid), three.partial, three.known], [[1], false, 4]);

    R.RAFFLE_LIMITS.find = 200;
    R.RAFFLE_LIMITS.sourceMax = 4000;
    const big = msg(7, { id: "big", html: "<p>" + "x".repeat(5000) + "</p>" });
    const told = msg(8, { id: "told-small", size: 100, html: "<p>" + "y".repeat(5000) + "</p>" });   // the server said it was small
    const broken = msg(9, { id: "broken", broken: true });
    const c = fake({ boxes: otherBoxes([msg(6, { id: "fine" }), big, told, broken]) });
    const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
    assert.deepStrictEqual(r.wins.map(w => w.uid), [6]);
    const idOf = async (m) => mailKey(await simpleParser(Buffer.from(headerFields(m.src, R.RAFFLE_HEADERS))));
    assert.deepStrictEqual(r.checked.slice().sort(), [await idOf(big), await idOf(told), await idOf(broken)].sort());
    assert.ok(!sourceUids(c).includes(7), "one RFC822.SIZE says is too big isn't downloaded");
    assert.strictEqual(r.partial, false);
  });

  await t("11. the budget: each stage runs once, then the call is partial", async () => {
    Object.assign(R.RAFFLE_LIMITS, { envBatch: 2, headBatch: 2, batch: 1 });
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      const list = [1, 2, 3, 4, 5, 6].map(i => msg(i, { id: "b" + i, at: NOW - i * DAY }));
      const c = fake({ boxes: otherBoxes(list, [msg(50, { id: "trash" })]), onFetch: () => { now += 200000; } });
      const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
      assert.deepStrictEqual(c.calls.fetches.map(f => f.what), ["envelope", "headers", "source"], "one fetch of each stage");
      assert.deepStrictEqual([r.ok, r.partial, r.wins.length], [true, true, 1]);
      assert.deepStrictEqual(c.calls.locks.map(l => l.path), ["INBOX"], "no folder opened once the budget is spent");
    } finally { Date.now = realNow; }
  });

  await t("12. the page's rules: used when they're good, else the built-in, named in fallback", async () => {
    // Good rules: used.
    const good = { from: "^winner@raffle\\.sample\\.example$", subject: "\\bjackpot\\b", gmail: "subject:jackpot", words: ["jackpot"] };
    {
      const c = fake({ boxes: otherBoxes([msg(1, { id: "target" }), msg(2, { id: "jack", from: "W <winner@raffle.sample.example>", subject: "JACKPOT for you" })]) });
      const r = await findRaffleWinsOn(c, OTHER, { rules: good, skip: [] });
      assert.deepStrictEqual([r.wins.map(w => w.uid), r.fallback], [[2], []]);
      assert.deepStrictEqual(c.calls.searches.filter(s => s.box === "INBOX").map(s => s.q.subject || null), [null, "jackpot"]);
      const g = fake({ gmail: true, boxes: gmailBoxes([msg(1, { id: "jack", from: "W <winner@raffle.sample.example>", subject: "Jackpot" })]) });
      const gr = await findRaffleWinsOn(g, GMAIL, { rules: good, skip: [] });
      assert.deepStrictEqual(gr.wins.map(w => w.uid), [1]);
      assert.ok(g.calls.searches[0].q.gmraw.startsWith("(subject:jackpot) after:"));
    }
    // Each refused: "(", 2,001 characters, a CRLF in a word, a Gmail query with its own date.
    const rr = R.raffleRules({ from: "(", subject: "x".repeat(2001), gmail: "subject:(selected drawing) after:2020/01/01", words: ["sel\r\nected"] });
    assert.deepStrictEqual(rr.fallback, ["from", "subject", "gmail", "words"]);
    assert.deepStrictEqual([rr.from, rr.subject, rr.gmail, rr.words], [R.RAFFLE_FROM, R.RAFFLE_SUBJECT, R.RAFFLE_GMAIL, R.RAFFLE_WORDS]);
    for (const g of ["older_than:3d subject:x", "newer_than:1d", "x before:2026/01/01", "Newer:1", "", "   ", "x".repeat(501)])
      assert.deepStrictEqual(R.raffleRules({ gmail: g }).fallback.includes("gmail"), true, g);
    assert.deepStrictEqual(R.raffleRules({ from: "" }).fallback.includes("from"), true, "an empty rule would match everything");
    // Control characters in Gmail's query are spaces (IMAP never sees a line break), and the rule is kept.
    const cr = R.raffleRules({ gmail: " subject:(selected\r\ndrawing)\u0000 " });
    assert.deepStrictEqual([cr.gmail, cr.fallback.includes("gmail")], ["subject:(selected  drawing)", false]);
    // words: the good ones kept (3 at most), the rest dropped; none good is the built-in.
    assert.deepStrictEqual(R.raffleRules({ words: ["selected", "x", "drawing", "fourth"] }).words, ["selected", "drawing"], "3 at most, as main.js sends them");
    assert.deepStrictEqual(R.raffleRules({ words: ["x", "won!", "you're in", "drawing"] }).words, ["you're in"]);
    assert.deepStrictEqual(R.raffleRules({ words: ["selected", "x"] }).fallback.includes("words"), false);
    {
      const c = fake({ boxes: otherBoxes([msg(1, { id: "w" })]) });
      await findRaffleWinsOn(c, OTHER, { rules: { words: ["selected", "drawing"] }, skip: [] });
      assert.deepStrictEqual(c.calls.searches.find(s => s.box === "INBOX" && s.key === "or").q.or, [{ subject: "selected" }, { subject: "drawing" }]);
    }
    // The built-ins are the page's RAFFLE_RULES (page 1.9.167), as regex literals and strings.
    assert.strictEqual(R.RAFFLE_FROM.source, "^(?:[^@\\s]+@(?:[a-z0-9-]+\\.)*target\\.com|[^@\\s]+?_at_(?:[a-z0-9-]+_)*target_com_[a-z0-9]{12,16}_[a-z0-9]{6,10}@icloud\\.com)$");
    assert.strictEqual(R.RAFFLE_SUBJECT.source, "\\bselected\\s+in\\s+(?:the|today['\\u2019]?s)\\s+drawing\\b");
    assert.deepStrictEqual([R.RAFFLE_FROM.flags, R.RAFFLE_SUBJECT.flags, R.RAFFLE_GMAIL, R.RAFFLE_WORDS], ["i", "i", "subject:(selected drawing)", ["selected"]]);
    for (const a of ["orders@oe1.target.com", "ORDERS@OE.TARGET.COM", "orders@target.com", "orders_at_oe1_target_com_abcdefghijkl_mnopqr@icloud.com"]) assert.ok(R.RAFFLE_FROM.test(a), a);
    for (const a of ["orders@target.com.evil.example", "orders@oe1-target.com", "orders@nottarget.com", "orders_at_oe1_walmart_com_abcdefghijkl_mnopqr@icloud.com", "orders@target.co"]) assert.ok(!R.RAFFLE_FROM.test(a), a);
  });

  await t("13. verified: the mail provider's own header only", async () => {
    const forged = "Authentication-Results: mx.google.com; dmarc=fail (p=REJECT) header.from=oe1.target.com\r\nAuthentication-Results: mx.google.com; dmarc=pass header.from=oe1.target.com\r\n";
    const arc = "ARC-Authentication-Results: i=1; mx.google.com; dmarc=pass (p=REJECT) header.from=oe1.target.com\r\n";
    const list = [msg(1, { id: "own", extra: GMAIL_AUTH }), msg(2, { id: "arc", extra: arc }), msg(3, { id: "forged", extra: forged })];
    const r = await findRaffleWinsOn(fake({ gmail: true, boxes: gmailBoxes(list) }), GMAIL, { rules: {}, skip: [] });
    assert.deepStrictEqual(r.wins.map(w => [w.uid, w.verified]).sort(), [[1, "target.com"], [2, ""], [3, ""]]);
    const ip = "Authentication-Results: 192.0.2.10; dmarc=pass header.from=oe1.target.com\r\n";
    const r2 = await findRaffleWinsOn(fake({ boxes: otherBoxes([msg(1, { id: "ip", extra: ip })]) }), { host: "192.0.2.10", days: 60 }, { rules: {}, skip: [] });
    assert.strictEqual(r2.wins[0].verified, "", "an IP address isn't a domain to share");
    const relay = await findRaffleWinsOn(fake({ gmail: true, boxes: gmailBoxes([msg(1, { id: "relay", from: "Target <orders_at_oe1_target_com_abcdefghijkl_mnopqr@icloud.com>", extra: GMAIL_AUTH })]) }), GMAIL, { rules: {}, skip: [] });
    assert.strictEqual(relay.wins[0].verified, "", "a relay's own domain isn't Target's");
  });

  await t("14. text: comments, scripts and titles out; an unclosed <head>; MSO comments; preheaders; a text-only email", async () => {
    const read = (html) => R.raffleWin({ id: "x", uid: 1, from: "orders@oe1.target.com" }, { html, text: "" }, { path: "INBOX", kind: "main" }, "1");
    let w = read('<html><head><title>Hidden title</title><script>var s = "complete your purchase for Fake";</script><style>p{x:1}</style></head>'
      + '<body><!-- complete your purchase for Fake2 --><template><p>tmpl</p></template><p>Real text</p></body></html>');
    assert.strictEqual(w.text, "Real text");
    w = read('<html><head><meta charset="utf-8"><body><div class="preheader">Real preheader</div><p>After</p>');
    assert.deepStrictEqual([w.preheader, w.text], ["Real preheader", "Real preheader\nAfter"], "an unclosed <head> stays");
    w = read('<p>Start</p><!--[if mso]><p>Outlook only</p><![endif]--><!--[if !mso]><!--><p>Everyone else</p><!--<![endif]--><p>End</p>');
    assert.strictEqual(w.text, "Start\nEveryone else\nEnd");
    w = read('<span style="display:none">x</span><div style="color:red; display: none;max-height:0">Hidden preheader text</div><p>Body</p>');
    assert.strictEqual(w.preheader, "Hidden preheader text", "no class: the first hidden one with 8 characters or more");
    w = read('<div style="display:none">Hidden first, long enough</div><span class="preview-text">The classed one</span>');
    assert.strictEqual(w.preheader, "The classed one", "a class says it's the preheader");
    w = read('<div class="pre-header"><div><span>Nested</span> text</div> here</div><div>after</div>');
    assert.strictEqual(w.preheader, "Nested text here");
    w = read('<div class="preheader">Unclosed text ' + "<p>more body text</p>".repeat(100));
    assert.ok(w.preheader.startsWith("Unclosed text more body text") && w.preheader.length <= 600, w.preheader.length);
    w = read('<h1><img src="https://images.sample.invalid/logo.png"></h1><h2>The heading</h2>');
    assert.strictEqual(w.heading, "The heading", "the first heading with text");
    w = read('<p>One<br>Two<br/>Three<BR class="x">Four</p><table><tr><td>A</td><td>B</td></tr></table><p>&nbsp;</p><p></p><p>End</p>');
    assert.strictEqual(w.text, "One\nTwo\nThree\nFour\nA\nB\n\nEnd", "line breaks kept, at most one empty line");
    const plain = R.raffleWin({ id: "x", uid: 1, from: "a@b.example" }, { html: false, text: "Hi  Sam,\r\n\r\n\r\nYou were   selected.\r\n" }, { path: "INBOX", kind: "main" }, "1");
    assert.deepStrictEqual([plain.preheader, plain.heading, plain.text, plain.images, plain.plain], ["", "", "", [], "Hi Sam,\n\nYou were selected."], "a text-only email");
    // Through the parser too: a text-only email and one with a cid: picture (left a link, never inlined).
    const src = email({ id: "t", text: "You were selected in the drawing!\r\nComplete your purchase for Sample Kit." });
    const c = fake({ boxes: otherBoxes([{ uid: 1, at: NOW - DAY, src }]) });
    const r = await findRaffleWinsOn(c, OTHER, { rules: {}, skip: [] });
    assert.deepStrictEqual([r.wins[0].text, r.wins[0].plain], ["", "You were selected in the drawing!\nComplete your purchase for Sample Kit."]);
  });

  await t("15. hostile 600 KB inputs, each read in under a second", async () => {
    const N = 600000, rep = (s) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
    const inputs = {
      lt: rep("<"), tagOpen: rep("<a "), img: rep("<img "), imgSrc: '<img src="' + rep("a"), br: rep("<br"), brSpace: "<br" + " ".repeat(N) + "x",
      close: rep("</p"), closeSpace: rep("</p          "), comment: rep("<!--"), style: rep("<style>"), script: rep("<script "), title: rep("<title"),
      pre: rep('<div class="preheader">'), preOpen: rep('<div class="preheader"'), hidden: rep('<div style="display:none">x'), h1: rep("<h1>"),
      amp: rep("&"), ampAmp: rep("&amp;"), hash: rep("&#"), hashX: rep("&#x"), digits: "&#" + "9".repeat(N) + ";", zwj: "a" + "\u200D".repeat(N) + "b",
      spaces: " ".repeat(N) + "x", newlines: "\n".repeat(N) + "x", nlSpace: rep(" \n"), attr: '<div class="' + rep("class=") + '">', quotes: rep('"'),
      mixed: rep("<div class='preheader' style='display:none'>&amp;#233;\u200B<br><!--x--></div>"), nested: rep("<div><span>")
    };
    const readers = {
      dropBlocks: (s) => R.dropBlocks(s), htmlText: (s) => R.htmlText(R.dropBlocks(s), 12000), preheaderOf: (s) => R.preheaderOf(R.dropBlocks(s)),
      headingOf: (s) => R.headingOf(R.dropBlocks(s)), imgTags: (s) => R.imgTags(s), images: (s) => imap._raffle.productImages(null, R.imgTags(s)),
      stripTags: (s) => R.stripTags(s, " "), dropScriptStyle: (s) => R.dropScriptStyle(s, " "), tidyText: (s) => R.tidyText(s, 4000), oneLine: (s) => R.oneLine(s, 600),
      decodeAll: (s) => R.decodeAll(s), lineText: (s) => R.lineText(s, 300), raffleWin: (s) => R.raffleWin({ id: "x", uid: 1, from: "a@b.example" }, { html: s, text: s }, { path: "INBOX", kind: "main" }, "1"),
      headerAddrs: (s) => R.headerAddrs({ headerLines: Array.from({ length: 60 }, () => ({ key: "delivered-to", line: "Delivered-To: " + s })) }, ["delivered-to"], 5),
      headerDate: (s) => R.headerDate({ headerLines: [{ key: "date", line: "Date: " + s }] })
    };
    const slow = [];
    for (const [rn, read] of Object.entries(readers)) for (const [inName, s] of Object.entries(inputs)) {
      const t0 = Date.now(); read(s); const ms = Date.now() - t0;
      if (ms >= 1000) slow.push(`${rn}(${inName}) ${ms} ms`);
    }
    assert.deepStrictEqual(slow, []);
    // Addresses: a huge To list and a deep group from mailparser's own parser.
    const many = Array.from({ length: 20000 }, (_, i) => `a${i}@x.example`).join(", ");
    const t0 = Date.now();
    const head = await simpleParser(Buffer.from(`To: ${many}\r\nTo: ${"G: ".repeat(2000)}z@x.example${";".repeat(2000)}\r\n\r\n`));
    const to = R.addrList(head.to, 20);
    assert.ok(Date.now() - t0 < 3000 && to.length === 20, Date.now() - t0);
    // Authentication-Results: a forged one of 1 MB under the provider's own is cut before verifiedFrom's search runs over it.
    const big = `Authentication-Results: mx.google.com; dmarc=pass header.from=target.com.evil.example\r\nAuthentication-Results: mx.google.com; ${"dmarc=pass ".repeat(100000)}\r\n`;
    const c = fake({ gmail: true, boxes: gmailBoxes([msg(1, { id: "auth", extra: big })]) });
    const t1 = Date.now();
    const r = await findRaffleWinsOn(c, GMAIL, { rules: {}, skip: [] });
    assert.ok(Date.now() - t1 < 3000, Date.now() - t1);
    assert.strictEqual(r.wins[0].verified, "");
  });

  await t("16. through imapflow on the wire: EXAMINE and BODY.PEEK only", async () => {
    for (const gmail of [true, false]) {
      const s = await wireServer({ gmail });
      const r = await imap.findRaffleWins({ email: "sam@sample.example", password: "app-password", host: "127.0.0.1", port: s.port, secure: false, days: 30 },
        { rules: {}, skip: [] });
      s.stop();
      const sent = s.cmds.map(l => l.replace(/^\S+\s+/, ""));
      assert.strictEqual(r.ok, true, JSON.stringify(r));
      assert.deepStrictEqual([r.wins.length, r.wins[0].subject, r.wins[0].preheader], [1, WIN, "You have until Nov 22 at 10am CT to complete your purchase for Pok\u00e9mon Sample Box"]);
      assert.deepStrictEqual(r.boxes, gmail ? ["[Gmail]/All Mail", "[Gmail]/Trash", "[Gmail]/Spam"] : ["INBOX", "Trash", "Junk"]);
      assert.strictEqual(sent.filter(l => /^EXAMINE /i.test(l)).length, 3, "each folder examined");
      assert.ok(!sent.some(l => /^(SELECT|STORE|COPY|MOVE|EXPUNGE|APPEND|DELETE|RENAME|CREATE)\b|^UID (STORE|COPY|MOVE|EXPUNGE)\b/i.test(l)), sent.join("\n"));
      const fetches = sent.filter(l => /^UID FETCH /i.test(l));
      assert.ok(fetches.some(l => /BODY\.PEEK\[HEADER\.FIELDS \(/i.test(l)) && fetches.some(l => /BODY\.PEEK\[\]/i.test(l)), fetches.join("\n"));
      assert.ok(!fetches.some(l => /\bBODY\[|\bRFC822\b(?!\.SIZE)|\bBINARY\[/i.test(l)), "never a fetch that marks the email read: " + fetches.join("\n"));
      if (gmail) assert.ok(sent.some(l => /^UID SEARCH X-GM-RAW "\(subject:\(selected drawing\)\) after:\d{4}\/\d{2}\/\d{2}"$/i.test(l)), sent.join("\n"));
      else assert.ok(sent.some(l => /^UID SEARCH SINCE \S+ SUBJECT selected$/i.test(l)), sent.join("\n"));
    }
  });

  await t("17. the source: preload, the handler, the folders, and no raw invisible character", async () => {
    const dir = path.join(__dirname, "..");
    const pre = fs.readFileSync(path.join(dir, "preload.js"), "utf8");
    const ver = Number((pre.match(/version:\s*(\d+),/) || [])[1]);
    assert.ok(ver >= 16, "pvDesktop.version >= 16 (findRaffleWins, desktop 16): " + ver);
    assert.ok(pre.includes('findRaffleWins: (cfg, opts) => ipcRenderer.invoke("imap:find-raffle-wins", cfg, opts),'));
    // main.js's handler, run with a stand-in for imap-sync.js (main.js needs Electron).
    const main = fs.readFileSync(path.join(dir, "main.js"), "utf8");
    const cleanSrc = main.match(/const clean = \(cfg\) => \(\{[\s\S]*?\n\}\);/)[0];
    // The handler's gate uses haveCreds/credErr (desktop 17), defined right after clean; include them.
    const helpers = (main.match(/const haveCreds = [^\n]*\n/) || [""])[0] + (main.match(/const credErr = [^\n]*\n/) || [""])[0];
    assert.ok(/haveCreds/.test(helpers) && /credErr/.test(helpers), "haveCreds/credErr are in main.js");
    const at = main.indexOf('ipcMain.handle("imap:find-raffle-wins", '), end = main.indexOf("\n});", at);
    assert.ok(at > 0 && end > at, "the handler is in main.js");
    const handlerSrc = main.slice(at + 'ipcMain.handle("imap:find-raffle-wins", '.length, end + 2);
    let got = null;
    const handler = new Function("imap", cleanSrc + "\n" + helpers + "\nreturn (" + handlerSrc + ");")({ findRaffleWins: async (c, o) => { got = { c, o }; return { ok: true }; } });
    const id = "0123456789abcdef01234567";
    const res = await handler(null, { email: " sam@sample.example ", password: "pw", host: "imap.sample.example", days: 999 },
      { rules: { from: "f".repeat(2000), subject: "s".repeat(2001), gmail: "g".repeat(501), words: ["selected", 5, "w".repeat(41), "fourth"] },
        skip: [id, id.toUpperCase(), "short", 7, null].concat(Array.from({ length: 20005 }, () => id)) });
    assert.deepStrictEqual(res, { ok: true });
    assert.deepStrictEqual([got.c.email, got.c.days], ["sam@sample.example", 365]);
    assert.deepStrictEqual(got.o.rules, { from: "f".repeat(2000), subject: "", gmail: "", words: ["selected", "", ""] }, "each rule whole or dropped");
    assert.strictEqual(got.o.skip.length, 1 + 19995, "the first 20,000, then only 24-hex ids");
    assert.ok(got.o.skip.every(x => x === id));
    got = null;
    await handler(null, { email: "sam@sample.example", password: "pw", host: "imap.sample.example" }, null);
    assert.deepStrictEqual([got.c.days, got.o], [90, { rules: { from: "", subject: "", gmail: "", words: [] }, skip: [] }], "nothing sent: the built-ins, 90 days");
    assert.deepStrictEqual(await handler(null, { email: "", password: "pw", host: "h" }, {}), { ok: false, error: "Email, app password and server are all needed." });
    // An Outlook OAuth inbox has no password: clean() carries its Client ID / refresh token / tenant, and the gate accepts it.
    got = null;
    await handler(null, { email: "o@outlook.com", host: "outlook.office365.com", authMethod: "oauth", clientId: "cid", refreshToken: "rt", clientSecret: "cs", tenant: "consumers" }, {});
    assert.deepStrictEqual([got.c.authMethod, got.c.clientId, got.c.refreshToken, got.c.clientSecret, got.c.tenant], ["oauth", "cid", "rt", "cs", "consumers"], "OAuth creds carried through clean()");
    assert.deepStrictEqual(await handler(null, { email: "o@outlook.com", host: "h", authMethod: "oauth", clientId: "", refreshToken: "" }, {}), { ok: false, error: "Email, Client ID, refresh token and server are all needed." });
    // raffleFolders reads the folders pickMailboxes reads, with their kinds.
    const lists = [
      [{ path: "INBOX" }, { path: "[Gmail]/All Mail", specialUse: "\\All" }, { path: "[Gmail]/Trash", specialUse: "\\Trash" }, { path: "[Gmail]/Spam", specialUse: "\\Junk" }],
      [{ path: "INBOX" }, { path: "Deleted Items" }, { path: "Junk Email" }], [{ path: "INBOX" }, { path: "INBOX/Trash" }, { path: "Bulk Mail" }],
      [{ path: "INBOX" }, { path: "Both", specialUse: "\\Trash" }, { path: "Both2", specialUse: "\\Junk" }], [{ path: "INBOX" }], [],
      [{ path: "INBOX" }, { path: "Same", specialUse: "\\Trash" }, { path: "Same", specialUse: "\\Junk" }]];
    for (const list of lists) for (const isGmail of [true, false]) {
      const c = { list: async () => list };
      const picked = await R.pickMailboxes(c, isGmail), folders = await R.raffleFolders(c, isGmail);
      assert.deepStrictEqual(folders.map(f => f.path), picked, JSON.stringify(list));
      assert.strictEqual(folders[0].kind, "main");
    }
    assert.deepStrictEqual(await R.raffleFolders({ list: async () => { throw new Error("no"); } }, true), [{ path: "INBOX", kind: "main" }]);
    // No raw character of the page's invisible and space classes (§3.6) in imap-sync.js: escapes only.
    const set = new Set([0xad, 0x34f, 0x61c, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180e, 0x200b, 0x200c, 0x200e, 0x200f, 0x3164, 0xfeff, 0xffa0, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000]);
    for (const [a, b] of [[0x202a, 0x202e], [0x2060, 0x206f], [0x0, 0x9], [0xb, 0xc], [0xe, 0x1f], [0x7f, 0x9f], [0x2000, 0x200a]]) for (let x = a; x <= b; x++) set.add(x);
    for (const f of ["imap-sync.js", "main.js", "preload.js"]) {
      const src = fs.readFileSync(path.join(dir, f), "utf8"), bad = [];
      for (let i = 0; i < src.length; i++) if (set.has(src.charCodeAt(i))) bad.push(i);
      assert.deepStrictEqual(bad, [], f + ": a raw character at these offsets");
    }
  });

  await t("the connection: one that can't be made is ok:false with every field; nothing ever changed the mailbox", async () => {
    const srv = net.createServer(); await new Promise(r => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port; await new Promise(r => srv.close(r));
    const r = await imap.findRaffleWins({ email: "sam@sample.example", password: "pw", host: "127.0.0.1", port, secure: false, days: 7 }, {});
    assert.deepStrictEqual(Object.keys(r).sort(), FIELDS.concat("error").sort());
    assert.deepStrictEqual([r.ok, r.partial, r.wins, r.skipped, r.known], [false, true, [], [], 0]);
    assert.ok(/connect/i.test(r.error), r.error);
    assert.deepStrictEqual(fakes.flatMap(c => c.calls.writes), [], "no fake was asked to move, copy, delete, flag or append");
    assert.ok(fakes.every(c => c.calls.locks.every(l => l.readOnly)), "every folder opened read-only");
  });

  console.log(`\n${pass} passed${process.exitCode ? ", some failed" : ""}`);
})().catch((e) => { console.error(e); process.exit(1); });

// A plain-TCP IMAP server for the real imapflow: answers what imapflow sends and records each command line.
function wireServer({ gmail }) {
  const at = Date.now() - 2 * DAY;
  const winSrc = email({ id: "wire-win", to: "Sam Sample <s.a.m.sample@gmail.com>", at, extra: GMAIL_AUTH,
    html: '<div class="preheader" style="display:none">You have until Nov 22 at 10am CT to complete your purchase for Pok&amp;#233;mon Sample Box</div><h1>You were selected</h1>' });
  const otherSrc = email({ id: "wire-order", subject: "Your order is on its way", at });
  const boxes = gmail
    ? { INBOX: { flags: "", msgs: [] }, "[Gmail]/All Mail": { flags: "\\All", msgs: [{ uid: 1, src: winSrc }] }, "[Gmail]/Trash": { flags: "\\Trash", msgs: [] }, "[Gmail]/Spam": { flags: "\\Junk", msgs: [{ uid: 5, src: otherSrc }] } }
    : { INBOX: { flags: "", msgs: [{ uid: 1, src: winSrc }] }, Trash: { flags: "\\Trash", msgs: [] }, Junk: { flags: "\\Junk", msgs: [{ uid: 5, src: otherSrc }] } };
  const q = (s) => '"' + String(s).replace(/["\\]/g, "\\$&") + '"';
  const addr = (v) => { const a = addrOf(v), [m, h] = a.address.split("@"); return `((${a.name ? q(a.name) : "NIL"} NIL ${q(m)} ${q(h)}))`; };
  const idate = (ms) => { const d = new Date(ms), mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
    return `${String(d.getUTCDate()).padStart(2, "0")}-${mon}-${d.getUTCFullYear()} ${d.toISOString().slice(11, 19)} +0000`; };
  const cmds = [], socks = new Set();
  const srv = net.createServer((sock) => {
    socks.add(sock); sock.on("close", () => socks.delete(sock)); sock.on("error", () => {});
    sock.setEncoding("latin1");
    const caps = "IMAP4rev1 AUTH=PLAIN SPECIAL-USE" + (gmail ? " X-GM-EXT-1" : "");
    sock.write(`* OK [CAPABILITY ${caps}] ready\r\n`);
    let buf = "", box = null;
    sock.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const m = line.match(/^(\S+)\s+(\S+)(?:\s+(\S+))?/); if (!m) continue;
        const [, tag, cmd, sub] = m, C = cmd.toUpperCase();
        cmds.push(line);
        if (C === "CAPABILITY") sock.write(`* CAPABILITY ${caps}\r\n${tag} OK done\r\n`);
        else if (C === "LOGIN" || C === "AUTHENTICATE") sock.write(`${tag} OK Logged in\r\n`);
        else if (C === "LIST" && /LIST "" ""$/.test(line)) sock.write(`* LIST (\\Noselect) "/" ""\r\n${tag} OK done\r\n`);
        else if (C === "LIST") sock.write(Object.keys(boxes).map(p => `* LIST (\\HasNoChildren${boxes[p].flags ? " " + boxes[p].flags : ""}) "/" ${q(p)}\r\n`).join("") + `${tag} OK done\r\n`);
        else if (C === "SELECT" || C === "EXAMINE") {
          const name = (line.match(/"((?:[^"\\]|\\.)*)"\s*$/) || [])[1] || line.split(" ").pop();
          box = boxes[name.replace(/\\(.)/g, "$1")];
          if (!box) { sock.write(`${tag} NO no such folder\r\n`); continue; }
          sock.write(`* ${box.msgs.length} EXISTS\r\n* OK [UIDVALIDITY 7] ok\r\n* OK [UIDNEXT 100] ok\r\n${tag} OK [${C === "EXAMINE" ? "READ-ONLY" : "READ-WRITE"}] done\r\n`);
        } else if (C === "UID" && /^SEARCH$/i.test(sub)) sock.write(`* SEARCH${box.msgs.map(x => " " + x.uid).join("")}\r\n${tag} OK done\r\n`);
        else if (C === "UID" && /^FETCH$/i.test(sub)) {
          const set = line.split(" ")[3], want = new Set();
          for (const part of set.split(",")) { const [a, b] = part.split(":").map(Number); for (let u = a; u <= (b || a); u++) want.add(u); }
          const hf = line.match(/BODY\.PEEK\[(HEADER\.FIELDS \([^)]*\))\]/i);
          let out = "";
          box.msgs.forEach((x, n) => {
            if (!want.has(x.uid)) return;
            if (/BODY\.PEEK\[\]/i.test(line)) out += `* ${n + 1} FETCH (UID ${x.uid} BODY[] {${Buffer.byteLength(x.src, "latin1")}}\r\n${x.src})\r\n`;
            else if (hf) {
              const names = hf[1].replace(/^HEADER\.FIELDS \(|\)$/gi, "").split(/\s+/);
              const h = headerFields(x.src, names);
              out += `* ${n + 1} FETCH (UID ${x.uid} BODY[${hf[1]}] {${Buffer.byteLength(h, "latin1")}}\r\n${h})\r\n`;
            } else {
              out += `* ${n + 1} FETCH (UID ${x.uid} RFC822.SIZE ${Buffer.byteLength(x.src, "latin1")} INTERNALDATE "${idate(at)}" ENVELOPE (${q(header(x.src, "Date"))} ${q(header(x.src, "Subject"))} `
                + `${addr(header(x.src, "From"))} ${addr(header(x.src, "From"))} ${addr(header(x.src, "From"))} ${addr(header(x.src, "To"))} NIL NIL NIL ${q(header(x.src, "Message-ID"))}))\r\n`;
            }
          });
          sock.write(out + `${tag} OK done\r\n`);
        } else if (C === "LOGOUT") { sock.write(`* BYE\r\n${tag} OK done\r\n`); sock.end(); }
        else sock.write(`${tag} OK done\r\n`);
      }
    });
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res({ port: srv.address().port, cmds, stop: () => { for (const s of socks) s.destroy(); srv.close(); } })));
}
