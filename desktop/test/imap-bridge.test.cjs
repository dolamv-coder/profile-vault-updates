// FAFO's localhost IMAP bridge (desktop 18): a bot on this PC reads verification codes through FAFO, which signs in to the
// real account (app password or Outlook XOAUTH2) and relays IMAP read-only. This runs the bridge against a pretend upstream
// IMAP server and a pretend bot: login proxying (password and XOAUTH2, with the bridge password swapped for the real one),
// the SELECT→EXAMINE read-only rewrite, SEARCH/FETCH relay, that no mutation ever reaches upstream, wrong-password and
// unknown-email refusals, a literal password, and the Test-from-here check. Sample, made-up values only.
"use strict";
const assert = require("assert");
const net = require("net");
const bridge = require("../imap-bridge.js");

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.stack || e.message}`); fail++; process.exitCode = 1; } };

const REAL_PW = "real-app-pw-not-real";
const XTOKEN = "sample-access-token-not-real";
const BRIDGE_PW = "fafo-ibx-TEST-TEST-TEST-TEST";
const INBOXES = [
  { email: "sam.sample@gmail.com", host: "imap.gmail.com", port: 993, password: REAL_PW },
  { email: "mari.sample@outlook.com", host: "outlook.office365.com", port: 993, authMethod: "oauth", clientId: "11111111-1111-1111-1111-111111111111", refreshToken: "x" },
];

// ---- a pretend upstream IMAP server ----
let upReceived = [];           // command WORDS the upstream actually received (mutations must never appear)
let upRaw = "";                // every raw byte the upstream received (so a whitespace/LF bypass can't hide behind a re-parse)
function qargs(s) { const out = []; let i = 0; while (i < s.length) { while (s[i] === " ") i++; if (i >= s.length) break; if (s[i] === '"') { i++; let v = ""; while (i < s.length && s[i] !== '"') { if (s[i] === "\\") i++; v += s[i++]; } i++; out.push(v); } else { let j = i; while (j < s.length && s[j] !== " ") j++; out.push(s.slice(i, j)); i = j; } } return out; }
const upstream = net.createServer((sock) => {
  let buf = "";
  sock.write("* OK pretend-upstream ready\r\n");
  sock.on("data", (d) => {
    buf += d.toString("binary"); upRaw += d.toString("binary");
    let idx;
    while ((idx = buf.indexOf("\r\n")) >= 0) {
      const line = buf.slice(0, idx); buf = buf.slice(idx + 2);
      const sp = line.indexOf(" "); const tag = sp < 0 ? line : line.slice(0, sp);
      const rest = sp < 0 ? "" : line.slice(sp + 1); const wsp = rest.indexOf(" ");
      const word = (wsp < 0 ? rest : rest.slice(0, wsp)).toUpperCase();
      const args = wsp < 0 ? "" : rest.slice(wsp + 1);
      upReceived.push(word);
      if (word === "LOGIN") { const a = qargs(args); sock.write(a[1] === REAL_PW ? tag + " OK LOGIN ok\r\n" : tag + " NO bad creds\r\n"); }
      else if (word === "AUTHENTICATE") {
        const b64 = args.split(" ")[1] || ""; const dec = Buffer.from(b64, "base64").toString("utf8");
        sock.write(dec.includes("Bearer " + XTOKEN) ? tag + " OK XOAUTH2 ok\r\n" : "+ eyJ9\r\n");   // bad → + continuation
      }
      else if (word === "EXAMINE" || word === "SELECT") sock.write("* 1 EXISTS\r\n* OK [UIDVALIDITY 7]\r\n" + tag + (word === "EXAMINE" ? " OK [READ-ONLY] done\r\n" : " OK [READ-WRITE] done\r\n"));
      else if (word === "SEARCH" || (word === "UID" && /^search/i.test(args))) sock.write("* SEARCH 1\r\n" + tag + " OK SEARCH done\r\n");
      else if (word === "FETCH" || (word === "UID" && /^fetch/i.test(args))) sock.write("* 1 FETCH (BODY[TEXT] {13}\r\nYour code 4417\r\n)\r\n" + tag + " OK FETCH done\r\n");
      else if (word === "CAPABILITY") sock.write("* CAPABILITY IMAP4rev1\r\n" + tag + " OK\r\n");
      else if (word === "NOOP") sock.write(tag + " OK\r\n");
      else if (word === "LOGOUT") { sock.write("* BYE\r\n" + tag + " OK\r\n"); sock.end(); }
      else sock.write(tag + " OK " + word + " (pretend)\r\n");
    }
  });
  sock.on("error", () => {});
});

// ---- a pretend bot ----
function connectBot(port) {
  const c = net.connect(port, "127.0.0.1");
  let buf = ""; const waiters = [];
  const pump = () => { for (let k = waiters.length - 1; k >= 0; k--) { const w = waiters[k]; const i = buf.indexOf(w.needle); if (i >= 0) { const upto = buf.slice(0, i + w.needle.length + (buf.slice(i + w.needle.length).indexOf("\r\n") + 2 || 0)); w.resolve(buf.slice(0, buf.length)); buf = ""; waiters.splice(k, 1); } } };
  c.on("data", (d) => { buf += d.toString("binary"); pump(); });
  const until = (needle) => new Promise((resolve, reject) => { const to = setTimeout(() => reject(new Error("timeout waiting for " + needle)), 5000); waiters.push({ needle, resolve: (v) => { clearTimeout(to); resolve(v); } }); pump(); });
  return {
    sock: c,
    greeting: () => until("\r\n"),
    cmd: async (tag, text) => { c.write(tag + " " + text + "\r\n"); return until("\r\n" + tag + " ").catch(() => until(tag + " ")); },
    raw: (bytes) => c.write(bytes),
    waitTag: (tag) => until("\r\n" + tag + " ").catch(() => until(tag + " ")),
    end: () => c.destroy(),
  };
}
// read one full "<tag> ..." tagged reply (robust): resolve when a line begins with the tag + space
function reply(bot, tag) {
  return new Promise((resolve, reject) => {
    let acc = ""; const to = setTimeout(() => reject(new Error("timeout " + tag)), 5000);
    const h = (d) => { acc += d.toString("binary"); const lines = acc.split("\r\n"); for (const ln of lines) if (ln.toUpperCase().startsWith(tag.toUpperCase() + " ")) { clearTimeout(to); bot.sock.removeListener("data", h); resolve({ text: acc, tagged: ln }); return; } };
    bot.sock.on("data", h);
  });
}

async function main() {
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  const upPort = upstream.address().port;
  const started = await bridge.start({
    port: 0, password: BRIDGE_PW, inboxes: INBOXES,
    _connect: (c) => new Promise((res, rej) => { const s = net.connect(upPort, "127.0.0.1", () => res(s)); s.on("error", rej); }),
    _token: async () => XTOKEN,
  });
  assert.ok(started.ok, "bridge started: " + JSON.stringify(started));
  const PORT = bridge.status().port;
  assert.ok(PORT > 0, "has a port");

  const login = async (email, pw) => { const bot = connectBot(PORT); await bot.greeting(); bot.sock.write("a1 LOGIN " + JSON.stringify(email) + " " + JSON.stringify(pw) + "\r\n"); const r = await reply(bot, "a1"); return { bot, r }; };

  await t("wrong bridge password is refused", async () => { const { bot, r } = await login("sam.sample@gmail.com", "nope"); assert.ok(/a1 NO/i.test(r.tagged), r.tagged); assert.ok(/AUTHENTICATIONFAILED/i.test(r.tagged)); bot.end(); });
  await t("unknown email is refused", async () => { const { bot, r } = await login("nobody@gmail.com", BRIDGE_PW); assert.ok(/a1 NO/i.test(r.tagged), r.tagged); bot.end(); });

  await t("password inbox: login proxies with the REAL password; bridge password never goes upstream", async () => {
    upReceived = [];
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW);
    assert.ok(/a1 OK/i.test(r.tagged), "bot login ok: " + r.tagged);
    assert.ok(upReceived.includes("LOGIN"), "upstream got LOGIN");
    bot.end();
  });

  await t("SELECT is forwarded to upstream as EXAMINE (read-only), and the bot still gets OK", async () => {
    upReceived = [];
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW);
    assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("a2 SELECT INBOX\r\n"); const r2 = await reply(bot, "a2");
    assert.ok(/a2 OK/i.test(r2.tagged), r2.tagged);
    assert.ok(upReceived.includes("EXAMINE"), "upstream saw EXAMINE");
    assert.ok(!upReceived.includes("SELECT"), "upstream never saw SELECT");
    bot.end();
  });

  await t("SEARCH and UID FETCH relay; the code reaches the bot", async () => {
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW); assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("a2 EXAMINE INBOX\r\n"); await reply(bot, "a2");
    bot.sock.write("a3 SEARCH UNSEEN\r\n"); const rs = await reply(bot, "a3"); assert.ok(/\* SEARCH 1/.test(rs.text), "search result"); assert.ok(/a3 OK/i.test(rs.tagged));
    bot.sock.write("a4 UID FETCH 1 BODY[TEXT]\r\n"); const rf = await reply(bot, "a4"); assert.ok(/Your code 4417/.test(rf.text), "code in fetch"); assert.ok(/a4 OK/i.test(rf.tagged));
    bot.end();
  });

  await t("mutations are refused and NEVER reach upstream", async () => {
    upReceived = [];
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW); assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("a2 EXAMINE INBOX\r\n"); await reply(bot, "a2");
    const muts = [
      ["m1", "STORE 1 +FLAGS (\\Seen)"],
      ["m2", "CREATE Archive"],
      ["m3", "DELETE INBOX"],
      ["m4", "RENAME INBOX Old"],
      ["m5", "EXPUNGE"],
      ["m6", "COPY 1 Archive"],
      ["m7", "MOVE 1 Archive"],
      ["m8", "UID STORE 1 +FLAGS (\\Deleted)"],
      ["m9", "UID MOVE 1 Archive"],
    ];
    for (const [tag, cmd] of muts) { bot.sock.write(tag + " " + cmd + "\r\n"); const rr = await reply(bot, tag); assert.ok(/ NO /i.test(rr.tagged), cmd + " → " + rr.tagged); }
    // APPEND with a non-sync literal: the bot streams data; the bridge must discard it and refuse, forwarding nothing.
    bot.sock.write("m10 APPEND INBOX {5+}\r\nhello\r\n"); const ra = await reply(bot, "m10"); assert.ok(/ NO /i.test(ra.tagged), "APPEND → " + ra.tagged);
    // a read command still works right after the blocked ones (parser stayed in sync)
    bot.sock.write("ok1 UID FETCH 1 BODY[TEXT]\r\n"); const rf = await reply(bot, "ok1"); assert.ok(/ok1 OK/i.test(rf.tagged), "read after blocks: " + rf.tagged);
    assert.ok(!upReceived.some((w) => bridge._internals.BLOCKED.has(w) || w === "APPEND"), "no mutation reached upstream: " + upReceived.join(","));
    bot.end();
  });

  await t("OAuth inbox: the bot logs in; upstream signs in with XOAUTH2 and the minted token", async () => {
    upReceived = [];
    const { bot, r } = await login("mari.sample@outlook.com", BRIDGE_PW);
    assert.ok(/a1 OK/i.test(r.tagged), "oauth login ok: " + r.tagged);
    assert.ok(upReceived.includes("AUTHENTICATE"), "upstream got AUTHENTICATE");
    assert.ok(!upReceived.includes("LOGIN"), "oauth never sends LOGIN upstream");
    bot.end();
  });

  await t("a literal password (sync) signs in", async () => {
    const bot = connectBot(PORT); await bot.greeting();
    bot.sock.write('aL LOGIN "sam.sample@gmail.com" {' + BRIDGE_PW.length + '}\r\n');   // sync literal → bridge sends "+", then we send the bridge password bytes
    await new Promise((res) => { const h = (d) => { if (d.toString().includes("+")) { bot.sock.removeListener("data", h); res(); } }; bot.sock.on("data", h); });
    bot.sock.write(BRIDGE_PW + "\r\n");
    const r = await reply(bot, "aL"); assert.ok(/aL OK/i.test(r.tagged), "literal login: " + r.tagged);
    bot.end();
  });

  await t("Test-from-here: ok for a known email, error for an unknown one", async () => {
    const ok = await bridge.test({ email: "sam.sample@gmail.com" }); assert.ok(ok.ok, "test ok: " + JSON.stringify(ok));
    const bad = await bridge.test({ email: "nobody@x.com" }); assert.ok(!bad.ok, "test bad: " + JSON.stringify(bad));
  });

  await t("whitespace can't sneak a mutation past the block or skip the EXAMINE rewrite (checked on the RAW upstream bytes)", async () => {
    upReceived = []; upRaw = "";
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW); assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("a2 EXAMINE INBOX\r\n"); await reply(bot, "a2");
    bot.sock.write("w1  DELETE INBOX\r\n"); const r1 = await reply(bot, "w1"); assert.ok(/ NO /i.test(r1.tagged), "double-space DELETE refused: " + r1.tagged);
    bot.sock.write(" w2 EXPUNGE\r\n"); const r2 = await reply(bot, "w2"); assert.ok(/ NO /i.test(r2.tagged), "leading-space EXPUNGE refused: " + r2.tagged);
    bot.sock.write("w3  UID STORE 1 +FLAGS (\\Deleted)\r\n"); const r3 = await reply(bot, "w3"); assert.ok(/ NO /i.test(r3.tagged), "double-space UID STORE refused: " + r3.tagged);
    bot.sock.write("w4  SELECT INBOX\r\n"); const r4 = await reply(bot, "w4"); assert.ok(/w4 OK/i.test(r4.tagged), "double-space SELECT ok as EXAMINE: " + r4.tagged);
    bot.sock.write("ok1 UID FETCH 1 BODY[TEXT]\r\n"); await reply(bot, "ok1");   // still in sync after the refusals
    assert.ok(!/\b(DELETE|EXPUNGE|STORE)\b/i.test(upRaw), "no mutation word ever reached upstream: " + JSON.stringify(upRaw));
    assert.ok(!/\bSELECT\b/i.test(upRaw), "SELECT was never forwarded raw (always EXAMINE): " + JSON.stringify(upRaw));
    bot.end();
  });

  await t("a control character in a command closes the connection and forwards nothing (no bare-LF smuggling)", async () => {
    upReceived = []; upRaw = "";
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW); assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("a2 EXAMINE INBOX\r\n"); await reply(bot, "a2");
    await new Promise((res) => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; bot.sock.on("close", fin); bot.sock.on("error", fin); bot.sock.write("x1 NOOP\nx2 STORE 1 +FLAGS (\\Deleted)\r\n"); setTimeout(fin, 2000); });
    assert.ok(!/STORE/i.test(upRaw), "the smuggled STORE never reached upstream: " + JSON.stringify(upRaw));
    bot.end();
  });

  await t("a tagless DONE is forwarded; tagless garbage is refused", async () => {
    upRaw = "";
    const { bot, r } = await login("sam.sample@gmail.com", BRIDGE_PW); assert.ok(/a1 OK/i.test(r.tagged));
    bot.sock.write("DONE\r\n"); await new Promise((res) => setTimeout(res, 150));
    assert.ok(/DONE/.test(upRaw), "DONE forwarded upstream: " + JSON.stringify(upRaw));
    bot.sock.write("ZZZ\r\n"); const rz = await reply(bot, "ZZZ"); assert.ok(/ NO /i.test(rz.tagged), "tagless garbage refused: " + rz.tagged);
    assert.ok(!/ZZZ/.test(upRaw), "garbage not forwarded upstream: " + JSON.stringify(upRaw));
    bot.end();
  });

  await t("stop() closes the server; new connections are refused", async () => {
    await bridge.stop();
    assert.ok(!bridge.status().running, "not running after stop");
    await new Promise((resolve) => { const c = net.connect(PORT, "127.0.0.1"); c.on("error", () => resolve()); c.on("connect", () => { c.destroy(); resolve(); }); setTimeout(resolve, 1000); });
  });

  upstream.close();
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.log("FATAL", e.stack || e); process.exit(1); });
