// A mail server that stops answering once FAFO is signed in (the owner's screenshot, 2026-12-02: "A JavaScript error
// occurred in the main process … Uncaught Exception: Error: Socket timeout at TLSSocket… imapflow"). imapflow reports a
// connection that times out mid-command as an 'error' event; with no listener Node threw it in the main process, and
// Electron put up its error box. Every connection imap-sync.js makes now listens (client), and the call that was waiting
// fails with words the page reads as a network problem, not the inbox's.
"use strict";
const net = require("net");
const fs = require("fs");
const path = require("path");
const { ImapFlow } = require("imapflow");
const imap = require("../imap-sync.js");

let failed = 0, passed = 0;
const ok = (cond, name, got) => { if (cond) passed++; else failed++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "\n     got: " + JSON.stringify(got)}`); };

// Plain IMAP (no TLS, so the test needs no certificates): greeting, CAPABILITY and LOGIN answered, then `stallOn` never is.
function server(stallOn) {
  const socks = new Set();
  const srv = net.createServer((sock) => {
    socks.add(sock);
    sock.setEncoding("utf8");
    sock.on("error", () => {});
    sock.on("close", () => socks.delete(sock));
    sock.write("* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] ready\r\n");
    let buf = "";
    sock.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const m = line.match(/^(\S+)\s+(\S+)/); if (!m) continue;
        const [, tag, cmd] = m, C = cmd.toUpperCase();
        if (stallOn.includes(C)) continue;                       // never answered
        if (C === "CAPABILITY") sock.write(`* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n${tag} OK done\r\n`);
        else if (C === "LOGIN" || C === "AUTHENTICATE") sock.write(`${tag} OK Logged in\r\n`);
        else if (C === "LIST") sock.write(`* LIST () "/" "INBOX"\r\n* LIST (\\Junk) "/" "Spam"\r\n${tag} OK done\r\n`);
        else if (C === "SELECT" || C === "EXAMINE") sock.write(`* 5 EXISTS\r\n* OK [UIDVALIDITY 1] ok\r\n${tag} OK [READ-WRITE] done\r\n`);
        else if (C === "LOGOUT") { sock.write(`* BYE\r\n${tag} OK done\r\n`); sock.end(); }
        else sock.write(`${tag} OK done\r\n`);
      }
    });
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res({ srv, port: srv.address().port, stop: () => { for (const s of socks) s.destroy(); srv.close(); } })));
}

// Uncaught exceptions are recorded, not fatal, so the test can say what happened.
const uncaught = [];
process.on("uncaughtException", (e) => uncaught.push(String(e && e.message || e)));

const cfg = (port) => ({ email: "me@example.com", password: "app-password", host: "127.0.0.1", port, secure: false });
const STALLED = /^The mail server stopped answering partway through \(a network hiccup or a busy server\)\./;

(async () => {
  Object.assign(imap._timeouts, { socket: 800, greeting: 3000, connection: 3000 });

  // The bug, as it was: an ImapFlow client with no 'error' listener, on a server that stops answering EXAMINE. Its socket
  // timeout is thrown in the process. (Shows this test would catch it; FAFO's own clients come next.)
  {
    const s = await server(["EXAMINE", "SELECT"]);
    const c = new ImapFlow({ host: "127.0.0.1", port: s.port, secure: false, auth: { user: "a", pass: "b" }, logger: false, socketTimeout: 800 });
    let rejected = null;
    try { await c.connect(); await c.mailboxOpen("INBOX"); } catch (e) { rejected = e; }
    await new Promise((r) => setTimeout(r, 200));
    ok(uncaught.some((m) => m === "Socket timeout"), "without a listener, imapflow's socket timeout is thrown in the process (the owner's error)", uncaught);
    ok(!!rejected, "and the command that was waiting fails too", rejected && rejected.message);
    try { c.close(); } catch {}
    s.stop();
    uncaught.length = 0;
  }

  // FAFO's inbox test (Test, the step-by-step setup's check) on a server that stops answering once signed in.
  {
    const s = await server(["EXAMINE", "SELECT"]);
    const t0 = Date.now();
    const r = await imap.test(cfg(s.port));
    await new Promise((res) => setTimeout(res, 300));
    ok(uncaught.length === 0, "FAFO's connection: nothing thrown in the process", uncaught);
    ok(r && r.ok === false && STALLED.test(r.error), "Test says the server stopped answering", r);
    ok(Date.now() - t0 < 5000, "within the socket timeout, not hanging", Date.now() - t0);
    s.stop();
  }

  // Every way FAFO opens an inbox goes through client(), so the same holds for email sync, Clean emails, Find in Spam and
  // forwarding: one `new ImapFlow` in imap-sync.js, and it's client()'s.
  {
    const src = fs.readFileSync(path.join(__dirname, "..", "imap-sync.js"), "utf8");
    const made = src.match(/new ImapFlow\(/g) || [];
    ok(made.length === 1 && /function client\(cfg\) \{\s*const c = new ImapFlow\(/.test(src) && /c\.on\("error"/.test(src), "imap-sync.js makes every connection in client(), which listens for its errors", made.length);
  }

  // Find in Spam's list (another call that holds a connection), stalling on its search this time.
  {
    const s = await server(["UID", "SEARCH"]);
    const r = await imap.listSpam(Object.assign(cfg(s.port), { days: 7 }));
    await new Promise((res) => setTimeout(res, 300));
    ok(uncaught.length === 0, "Find in Spam's list: nothing thrown in the process", uncaught);
    ok(r && r.ok === false && typeof r.error === "string" && r.error.length > 0, "and it says it couldn't (its own words for a search that failed)", r);
    s.stop();
  }

  // Target Raffle's check (desktop 16), stalling on its search: imapflow answers a search false when the connection goes, as it
  // does when the server refuses one, and findRaffleWins says the server stopped answering, not that it couldn't search.
  {
    const s = await server(["UID", "SEARCH"]);
    const t0 = Date.now();
    const r = await imap.findRaffleWins(Object.assign(cfg(s.port), { days: 7 }), {});
    await new Promise((res) => setTimeout(res, 300));
    ok(uncaught.length === 0, "Target Raffle's check: nothing thrown in the process", uncaught);
    ok(r && r.ok === false && STALLED.test(r.error) && r.partial === true && Array.isArray(r.wins) && r.wins.length === 0, "it says the server stopped answering", r);
    ok(Date.now() - t0 < 5000, "within the socket timeout, not hanging", Date.now() - t0);
    s.stop();
  }

  // The words: imapflow's own errors for a dropped connection, and the page's reading of them as a network problem.
  ok(STALLED.test(imap.friendlyError(Object.assign(new Error("Connection not available"), { code: "NoConnection" }))), "Connection not available: the new words");
  ok(STALLED.test(imap.friendlyError(Object.assign(new Error("Socket timeout"), { code: "ETIMEOUT" }))), "Socket timeout: the new words");
  ok(/network/.test(imap.friendlyError({ code: "NoConnection", message: "Connection not available" })), "they say network, which pages read as this computer's or the server's trouble (mailError's net)");
  ok(/^Couldn't connect to the mail server\./.test(imap.friendlyError(new Error("connect ETIMEDOUT 1.2.3.4:993"))), "a connection that never opened keeps its words");
  ok(/^Sign-in failed/.test(imap.friendlyError({ authenticationFailed: true, message: "x" })), "a refused sign-in keeps its words");
  ok(/Try again in a moment\.$/.test(imap.friendlyError({ code: "NoConnection", message: "Connection not available" })) && !/next sync/.test(imap.friendlyError({ code: "ETIMEOUT", message: "Socket timeout" })),
    "no promise of a retry: Test, Delete canceled's Trash and Find in Spam's Move show these words as they are");

  // Forwarding (the review of 1.9.161): a pooled transport requeued a message without limit when its connection closed before the
  // server's greeting, so forwardMail never returned. FAFO's own options (smtpOptions) give up after one requeue.
  {
    const nodemailer = require("nodemailer");
    let conns = 0;
    const smtp = net.createServer((sock) => { conns++; sock.on("error", () => {}); sock.end(); });   // closes before its 220
    await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
    const port = smtp.address().port;
    const opts = imap._forward.smtpOptions({ email: "me@example.com", password: "app-password" }, { host: "127.0.0.1", port });
    ok(opts.pool === true && opts.maxRequeues === 1, "FAFO's SMTP options: pooled, one requeue at most", { pool: opts.pool, maxRequeues: opts.maxRequeues });
    const mail = { from: "me@example.com", to: "buyer@example.com", subject: "x", text: "x" };
    const settle = (p, ms) => Promise.race([p.then(() => "sent", (e) => "failed: " + (e && e.message)), new Promise((r) => setTimeout(() => r("still waiting"), ms))]);
    // As it was, with no limit: still waiting after 3 seconds, reconnecting all the while.
    const old = nodemailer.createTransport(Object.assign({}, opts, { maxRequeues: undefined }));
    old.on("error", () => {});
    const before = await settle(old.sendMail(mail), 3000);
    const oldConns = conns; old.close();
    ok(before === "still waiting" && oldConns > 3, "without a limit the message is requeued forever (the hang)", { before, oldConns });
    // FAFO's: it fails within seconds, after a couple of connections.
    conns = 0;
    const t = nodemailer.createTransport(opts);
    t.on("error", () => {});
    const t0 = Date.now(), after = await settle(t.sendMail(mail), 10000);
    t.close();
    ok(/^failed/.test(after) && Date.now() - t0 < 5000 && conns <= 3, "with FAFO's options it fails within seconds", { after, ms: Date.now() - t0, conns });
    smtp.close();
  }

  // main.js's safety net (it needs Electron, so its two lines are read from the file): a network error that something other
  // than imap-sync.js's connections throws is only logged; anything else still gets Electron's box.
  {
    const src = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
    const NET_CODES = eval(src.match(/const NET_CODES = (\/.*\/);/)[1]);
    const netError = eval(src.match(/const netError = (\(e\) => .*);/)[1]);
    const E = (code, message = "x") => Object.assign(new Error(message), code ? { code } : {});
    for (const e of [E("ETIMEOUT", "Socket timeout"), E(null, "Socket timeout"), E("NoConnection", "Connection not available"), E("ECONNRESET"), E("ETIMEDOUT"),
      E("EPIPE"), E("ESOCKET"), E("ECONNECTION"), E("ENOTFOUND"), E("ERR_SSL_WRONG_VERSION_NUMBER"), E("ERR_TLS_CERT_ALTNAME_INVALID"),
      E("ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE"), E("ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION"), E("ETLS"), E("EDNS"), E("EPROTOCOL"), E("ENETRESET"), E("EHOSTDOWN"),
      E("EADDRNOTAVAIL"), E("ERR_STREAM_PREMATURE_CLOSE"), E("ERR_SOCKET_CLOSED"), E("EConnectionClosed"), E("ClosedAfterConnectTLS"), E("ClosedAfterConnectText")])
      ok(netError(e), `safety net: ${e.code || e.message} is only logged`);
    for (const e of [new TypeError("Cannot read properties of undefined"), E("ENOENT"), E("EACCES"), E(null, "Socket timeout, then something else"), null, "Socket timeout"])
      ok(!netError(e), `safety net: ${e && (e.code || e.message) || String(e)} still gets Electron's box`);
    ok(/process\.on\("uncaughtException"/.test(src) && /if \(netError\(e\)\) return;/.test(src) && /dialog\.showErrorBox\(/.test(src) && NET_CODES instanceof RegExp, "main.js logs the network ones and shows the box for the rest");
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
