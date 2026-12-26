// FAFO's localhost IMAP bridge (desktop 18). A checkout bot on THIS PC reads verification codes through FAFO:
// it connects over IMAP to 127.0.0.1, logs in with the account's email as the username and a FAFO-generated
// bridge password, and FAFO signs in to the real account behind the scenes (app password or Outlook OAuth) and
// relays IMAP to it. The real account's password/token never reaches the bot.
//
// Only 127.0.0.1 is ever bound, so nothing is reachable from the network. It is read-only: the selected mailbox
// is opened read-only (the bot's SELECT is forwarded as EXAMINE) and every mailbox-changing command (STORE,
// APPEND, COPY, MOVE, EXPUNGE, CREATE, DELETE, RENAME, …) is refused, so the bot can't mark, move or delete a
// code — it stays for any other reader. FAFO is a relay to the real mailbox, not a mailbox of its own.
//
// Design: a credential-swapping proxy, not a re-implemented IMAP server, so the bot talks to the real Gmail/
// Outlook/iCloud server for everything except LOGIN and gets exactly its responses. The only parsing we do on
// the bot→upstream stream is to read each command's first word (to refuse mutations and rewrite SELECT), with
// IMAP literals tracked so literal bytes are never mistaken for a command.

const net = require("net");
const tls = require("tls");
let trust, imap;
try { trust = require("./trust"); } catch { trust = { ready: Promise.resolve(), tlsOptions: () => ({}) }; }
try { imap = require("./imap-sync"); } catch { imap = { _oauth: { isOauth: () => false, msAccessToken: async () => { throw new Error("no oauth"); } } }; }

const CRLF = "\r\n";
const MAX_CONNS = 20;
const MAX_LINE = 65536;            // a command line (before any literal) longer than this is hostile → drop
const AUTH_TIMEOUT_MS = 30000;     // a client that never signs in is dropped
const UPSTREAM_TIMEOUT_MS = 30000;
const GREETING = "* OK [CAPABILITY IMAP4rev1] FAFO IMAP bridge" + CRLF;
const CAP = "IMAP4rev1";          // LOGIN only (no AUTH= advertised, no LOGINDISABLED) → the bot uses the LOGIN command
const NO_WRITE = " NO read-only bridge: that command isn't allowed here" + CRLF;

// Commands that change a mailbox. EXAMINE (our forced read-only SELECT) already makes the server refuse
// STORE/EXPUNGE; these are refused outright so CREATE/DELETE/APPEND/COPY/MOVE can't run either.
const BLOCKED = new Set(["APPEND", "CREATE", "DELETE", "RENAME", "EXPUNGE", "STORE", "COPY", "MOVE", "XMOVE", "SETACL", "DELETEACL", "SETQUOTA", "SETMETADATA", "SETANNOTATION"]);
const UID_BLOCKED = new Set(["STORE", "COPY", "MOVE", "MOVED", "EXPUNGE"]);

let server = null;
const conns = new Set();
let cfg = { password: "", inboxes: new Map(), connect: null, token: null, port: 0 };

const imapQuote = (s) => '"' + String(s).replace(/([\\"])/g, "\\$1") + '"';
const safeEq = (a, b) => { a = String(a); b = String(b); if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// Upstream: a TLS socket to the real server, resolved once secure. Tests pass cfg.connect to use a local server.
function tlsConnect(c) {
  return new Promise((resolve, reject) => {
    const opts = Object.assign({ host: c.host, port: Number(c.port) || 993, servername: c.host },
      c.insecureTls ? { rejectUnauthorized: false } : (trust.tlsOptions ? trust.tlsOptions() : {}));
    let done = false;
    const s = tls.connect(opts, () => { done = true; resolve(s); });
    s.setTimeout(UPSTREAM_TIMEOUT_MS, () => s.destroy(Object.assign(new Error("Socket timeout"), { code: "ESOCKET" })));
    s.once("error", (e) => { if (!done) reject(e); });
  });
}

// A line reader over a socket, used only for the upstream sign-in handshake. release() stops it and hands back
// any bytes already buffered (normally none), to flush into the pipe.
function makeReader(sock) {
  let buf = Buffer.alloc(0), waiters = [], ended = null;
  const pump = () => {
    while (waiters.length) {
      const idx = buf.indexOf("\r\n");
      if (idx < 0) break;
      const line = buf.slice(0, idx).toString("utf8"); buf = buf.slice(idx + 2);
      waiters.shift().resolve(line);
    }
    if (ended) while (waiters.length) waiters.shift().reject(ended);
  };
  const onData = (d) => { buf = Buffer.concat([buf, d]); if (buf.length > 2 * 1024 * 1024) { ended = new Error("upstream sent an overlong line"); try { sock.destroy(); } catch {} } pump(); };
  const onEnd = () => { ended = ended || new Error("upstream closed"); pump(); };
  sock.on("data", onData); sock.once("end", onEnd); sock.once("close", onEnd);
  return {
    line: () => new Promise((resolve, reject) => { waiters.push({ resolve, reject }); pump(); }),
    release: () => { sock.removeListener("data", onData); const rest = buf; buf = Buffer.alloc(0); return rest; }
  };
}

// Send one command upstream and read to its tagged reply, returning {ok,text} or {cont,text} on a + continuation.
async function upstreamCmd(sock, reader, tag, cmd) {
  sock.write(tag + " " + cmd + CRLF);
  for (;;) {
    const line = await reader.line();
    if (line === "+" || line.startsWith("+ ")) return { cont: true, text: line.slice(1).trim() };
    if (line.startsWith(tag + " ")) {                        // tags are echoed exactly — match exactly
      const code = line.slice(tag.length + 1).trim().split(" ")[0].toUpperCase();
      return { ok: code === "OK", text: line.slice(tag.length + 1).trim() };
    }
    // untagged response (greeting-era CAPABILITY etc.) — ignore during the handshake
  }
}

// Connect to the real account and sign in (OAuth XOAUTH2 or LOGIN). Resolves {sock, leftover} or throws.
async function signInUpstream(c, register) {
  if (trust.ready) await trust.ready;
  const sock = await (cfg.connect ? cfg.connect(c) : tlsConnect(c));
  if (register) register(sock);                            // so the bot-side close() can destroy an in-flight upstream
  sock.setTimeout(UPSTREAM_TIMEOUT_MS, () => sock.destroy(Object.assign(new Error("Socket timeout"), { code: "ESOCKET" })));   // a stalled handshake fails, never hangs
  const reader = makeReader(sock);
  const greet = await reader.line();                       // * OK … (or * PREAUTH / * BYE)
  if (/^\* BYE/i.test(greet)) { sock.destroy(); throw new Error("server refused the connection"); }
  if (!/^\* PREAUTH/i.test(greet)) {
    if (imap._oauth && imap._oauth.isOauth(c)) {
      const token = cfg.token ? await cfg.token(c) : await imap._oauth.msAccessToken(c);
      const xo = Buffer.from("user=" + c.email + "\x01auth=Bearer " + token + "\x01\x01").toString("base64");
      let r = await upstreamCmd(sock, reader, "A1", "AUTHENTICATE XOAUTH2 " + xo);
      if (r.cont) { sock.write(CRLF); r = { ok: false }; for (;;) { const ln = await reader.line(); if (ln.startsWith("A1 ")) { r = { ok: /^A1 OK/i.test(ln) }; break; } } }   // error continuation → empty line, then the tagged reply
      if (!r.ok) { sock.destroy(); throw new Error("Outlook sign-in refused"); }
    } else {
      const r = await upstreamCmd(sock, reader, "A1", "LOGIN " + imapQuote(c.email) + " " + imapQuote(c.password));
      if (!r.ok) { sock.destroy(); throw new Error("sign-in refused"); }
    }
  }
  sock.setTimeout(0);                                      // handshake done; the proxy pipe manages the socket from here
  return { sock, leftover: reader.release() };
}

// ---- The bot-facing connection ----
function onConn(sock) {
  if (conns.size >= MAX_CONNS) { try { sock.on("error", () => {}); sock.end("* BYE too many connections" + CRLF); } catch {} return; }
  conns.add(sock);
  try { sock.setNoDelay(true); } catch {}
  let authed = false, upstream = null, upstreamSock = null, preBuf = Buffer.alloc(0);
  // pre-auth literal state (only LOGIN may carry a literal password)
  let litNeed = 0; const litChunks = []; let onLiteral = null;

  const close = () => {
    clearTimeout(authTimer);
    try { sock.destroy(); } catch {}
    if (upstreamSock) try { upstreamSock.destroy(); } catch {}   // destroys an in-flight upstream too (handshake not yet done)
    conns.delete(sock);
  };
  const say = (s) => { try { if (!sock.destroyed) sock.write(s); } catch {} };
  sock.on("error", close); sock.on("close", close);
  const authTimer = setTimeout(() => { if (!authed) { say("* BYE sign-in timeout" + CRLF); close(); } }, AUTH_TIMEOUT_MS);

  say(GREETING);

  // ---- proxy parser (after auth): bot → upstream, refusing mutations and forcing read-only SELECT ----
  let pbuf = Buffer.alloc(0), need = 0, skipping = false, inCmd = false, blockTag = null;
  const refuse = (tag) => say((tag || "*") + NO_WRITE);
  const feed = (chunk) => {
    pbuf = chunk && chunk.length ? Buffer.concat([pbuf, chunk]) : pbuf;
    for (;;) {
      if (need > 0) {
        const take = Math.min(need, pbuf.length);
        if (!take) break;
        const piece = pbuf.slice(0, take); pbuf = pbuf.slice(take); need -= take;
        if (!skipping && upstream) upstream.write(piece);
        continue;
      }
      const idx = pbuf.indexOf("\r\n");
      if (idx < 0) { if (pbuf.length > MAX_LINE) { say("* BYE line too long" + CRLF); close(); } break; }
      const line = pbuf.slice(0, idx).toString("utf8");
      const full = pbuf.slice(0, idx + 2); pbuf = pbuf.slice(idx + 2);
      // A command/continuation line is plain text ending in CRLF. Any other control byte (a bare CR or LF, a tab, a NUL)
      // could smuggle a second command past the word check into the real account, so refuse the whole connection.
      if (/[\u0000-\u001f\u007f]/.test(line)) { say("* BYE a command line had a control character" + CRLF); close(); return; }
      const m = /\{(\d+)(\+?)\}$/.exec(line);
      const lit = m ? { n: Math.min(parseInt(m[1], 10) || 0, 10 * 1024 * 1024), sync: !m[2] } : null;
      if (skipping) {                                   // discarding a blocked command's remaining input
        if (lit) { need = lit.n; } else { refuse(blockTag); skipping = false; blockTag = null; }
        continue;
      }
      if (inCmd) {                                      // continuation of an allowed command after a literal
        if (upstream) upstream.write(full);
        if (lit) need = lit.n; else inCmd = false;
        continue;
      }
      // command-start line: read tag + command word, whitespace-robustly — extra or leading spaces must never hide a
      // mutation from the block list or skip the SELECT→EXAMINE rewrite.
      const t2 = line.replace(/^ +/, "");
      const sp = t2.indexOf(" ");
      const tag = sp < 0 ? t2 : t2.slice(0, sp);
      // A tagless single token is only valid as DONE (ends IDLE); refuse anything else rather than forward it.
      if (sp < 0) { if (tag.toUpperCase() === "DONE") { if (upstream) upstream.write(full); } else refuse(tag || "*"); continue; }
      const rest = t2.slice(sp + 1).replace(/^ +/, "");
      const wsp = rest.indexOf(" ");
      const word = (wsp < 0 ? rest : rest.slice(0, wsp)).toUpperCase();
      let blocked = BLOCKED.has(word);
      if (word === "UID") { const sub = (rest.slice(wsp + 1).replace(/^ +/, "").split(" ")[0] || "").toUpperCase(); blocked = UID_BLOCKED.has(sub); }
      if (blocked) {
        if (lit && !lit.sync) { skipping = true; blockTag = tag; need = lit.n; }   // client streams data; discard it
        else refuse(tag);                                                          // sync literal: refuse instead of +, client won't send
        continue;
      }
      // allowed. Force read-only: SELECT → EXAMINE (keeps the tag and the mailbox argument).
      let out = full;
      if (word === "SELECT") out = Buffer.from(tag + " EXAMINE" + (wsp < 0 ? "" : rest.slice(wsp)) + CRLF);
      if (upstream) upstream.write(out);
      if (lit) { need = lit.n; inCmd = true; } else inCmd = false;
    }
  };

  // ---- pre-auth: handle lines ourselves until LOGIN succeeds ----
  const preLine = async (line) => {
    const sp = line.indexOf(" ");
    const tag = sp < 0 ? line : line.slice(0, sp);
    const rest = sp < 0 ? "" : line.slice(sp + 1);
    const wsp = rest.indexOf(" ");
    const word = (wsp < 0 ? rest : rest.slice(0, wsp)).toUpperCase();
    const args = wsp < 0 ? "" : rest.slice(wsp + 1);
    if (word === "CAPABILITY") { say("* CAPABILITY " + CAP + CRLF + tag + " OK CAPABILITY completed" + CRLF); return; }
    if (word === "NOOP") { say(tag + " OK NOOP completed" + CRLF); return; }
    if (word === "LOGOUT") { say("* BYE FAFO IMAP bridge signing off" + CRLF + tag + " OK LOGOUT completed" + CRLF); close(); return; }
    if (word === "LOGIN") { await doLogin(tag, args); return; }
    say(tag + " BAD sign in first (LOGIN)" + CRLF);
  };
  // Parse LOGIN's two args (atom / quoted / literal). The password may be a literal.
  const doLogin = async (tag, args) => {
    let user, pass;
    try { const p = parseArgs(args); user = p[0]; pass = p[1]; }
    catch { say(tag + " BAD LOGIN takes a username and password" + CRLF); return; }
    if (user == null) { say(tag + " BAD LOGIN takes a username and password" + CRLF); return; }
    if (user && typeof user === "object") { say(tag + " BAD send the username as text, not a literal" + CRLF); return; }   // a literal username isn't supported (an email never needs one)
    let passLiteral = false;
    if (pass && pass.literal != null) { passLiteral = true; pass = await readLiteral(pass.literal, pass.sync); }
    if (pass == null || typeof pass === "object") { say(tag + " BAD LOGIN takes a username and password" + CRLF); return; }
    if (!safeEq(pass, cfg.password)) { say(tag + " NO [AUTHENTICATIONFAILED] wrong bridge password" + CRLF); return; }
    const box = cfg.inboxes.get(String(user).trim().toLowerCase());
    if (!box) { say(tag + " NO [AUTHENTICATIONFAILED] no inbox for that email in FAFO" + CRLF); return; }
    let up;
    try { up = await signInUpstream(box, (s) => { upstreamSock = s; }); }
    catch (e) { if (!sock.destroyed) say(tag + " NO [UNAVAILABLE] FAFO couldn't sign in to that account" + CRLF); return; }
    if (sock.destroyed) { try { up.sock.destroy(); } catch {} return; }
    upstream = up.sock; upstreamSock = up.sock;
    authed = true; clearTimeout(authTimer);
    upstream.on("data", (d) => { try { if (!sock.destroyed) sock.write(d); } catch {} });
    upstream.on("error", close); upstream.on("close", close);
    say(tag + " OK [CAPABILITY " + CAP + "] LOGIN completed" + CRLF);
    if (up.leftover && up.leftover.length) { try { sock.write(up.leftover); } catch {} }
    // After a literal password, the LOGIN command's terminating CRLF is still buffered: drop it so it isn't a stray empty command.
    if (passLiteral && preBuf.slice(0, 2).toString("latin1") === "\r\n") preBuf = preBuf.slice(2);
    // Flush anything the bot pipelined after LOGIN: queued lines first (in order), then any trailing partial bytes.
    const pending = preQueue.splice(0);
    for (const ln of pending) feed(Buffer.from(ln + CRLF));
    const carry = preBuf; preBuf = Buffer.alloc(0);
    if (carry.length) feed(carry);
  };
  // read N literal bytes (sending + first for a sync literal); resolves the decoded string
  const readLiteral = (n, sync) => new Promise((resolve) => {
    n = Math.min(Math.max(0, n | 0), 4096);
    if (sync) say("+ go ahead" + CRLF);
    if (preBuf.length >= n) { const s = preBuf.slice(0, n).toString("utf8"); preBuf = preBuf.slice(n); return resolve(s); }
    litNeed = n; litChunks.length = 0; litChunks.push(preBuf); let have = preBuf.length; preBuf = Buffer.alloc(0);
    onLiteral = (d) => {
      litChunks.push(d); have += d.length;
      if (have >= litNeed) { const all = Buffer.concat(litChunks); const s = all.slice(0, litNeed).toString("utf8"); preBuf = all.slice(litNeed); onLiteral = null; resolve(s); }
    };
  });

  // split IMAP args into [user, pass] where pass may be {literal:N, sync:bool}; throws on bad quoting
  function parseArgs(s) {
    const out = []; let i = 0;
    while (i < s.length && out.length < 2) {
      while (s[i] === " ") i++;
      if (i >= s.length) break;
      if (s[i] === '"') {
        i++; let v = "";
        while (i < s.length && s[i] !== '"') { if (s[i] === "\\") i++; v += s[i++]; }
        if (s[i] !== '"') throw new Error("unterminated");
        i++; out.push(v);
      } else {
        let j = i; while (j < s.length && s[j] !== " ") j++;
        const atom = s.slice(i, j); i = j;
        const lm = /^\{(\d+)(\+?)\}$/.exec(atom);
        if (lm) out.push({ literal: parseInt(lm[1], 10) || 0, sync: !lm[2] });
        else out.push(atom);
      }
    }
    return out;
  }

  // pre-auth byte handler: feed literal bytes if awaited, else split CRLF lines and process one at a time
  let preBusy = false; const preQueue = [];
  const drainPre = async () => {
    if (preBusy) return; preBusy = true;
    while (preQueue.length) { const ln = preQueue.shift(); try { await preLine(ln); } catch { close(); } if (authed || sock.destroyed) break; }
    preBusy = false;
  };
  sock.on("data", (d) => {
    if (authed) { feed(d); return; }
    if (onLiteral) { onLiteral(d); return; }
    preBuf = Buffer.concat([preBuf, d]);
    for (;;) {
      if (onLiteral) return;                           // a LOGIN literal is now being awaited
      const idx = preBuf.indexOf("\r\n");
      if (idx < 0) { if (preBuf.length > MAX_LINE) { say("* BYE line too long" + CRLF); close(); } return; }
      const line = preBuf.slice(0, idx).toString("utf8"); preBuf = preBuf.slice(idx + 2);
      preQueue.push(line); drainPre();
      if (authed) { const carry = preBuf; preBuf = Buffer.alloc(0); if (carry.length) feed(carry); return; }
    }
  });
}

// ---- public API ----
function buildInboxes(list) {
  const m = new Map();
  for (const c of (Array.isArray(list) ? list : [])) {
    const email = String(c && c.email || "").trim().toLowerCase();
    if (email && !m.has(email)) m.set(email, c);
  }
  return m;
}

function start(opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const port = Math.min(65535, Math.max(1, Number(o.port) || 1143));
  return new Promise((resolve) => {
    stop().then(() => {
      cfg = { password: String(o.password || ""), inboxes: buildInboxes(o.inboxes), connect: typeof o._connect === "function" ? o._connect : null, token: typeof o._token === "function" ? o._token : null, port };
      if (!cfg.password) return resolve({ ok: false, error: "no bridge password" });
      let listened = false, settled = false;
      const s = net.createServer(onConn);
      s.on("error", (e) => { if (listened) return; server = null; if (!settled) { settled = true; resolve({ ok: false, error: e && e.code === "EADDRINUSE" ? "Port " + port + " is already in use. Pick another in Settings." : String((e && e.message) || e) }); } });   // only a listen failure; a later error leaves the server up
      s.listen(port, "127.0.0.1", () => { listened = true; server = s; if (!settled) { settled = true; resolve({ ok: true, port }); } });
    });
  });
}

function stop() {
  return new Promise((resolve) => {
    for (const c of conns) { try { c.destroy(); } catch {} }
    conns.clear();
    cfg = { password: "", inboxes: new Map(), connect: null, token: null, port: 0 };
    if (!server) return resolve({ ok: true });
    const s = server; server = null;
    try { s.close(() => resolve({ ok: true })); } catch { resolve({ ok: true }); }
  });
}

function status() { return { running: !!server, port: cfg.port, connections: conns.size, inboxes: cfg.inboxes.size }; }

// "Test from here": FAFO connects to its own bridge as the bot would, for one email, and checks LOGIN + EXAMINE INBOX.
function test(opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const email = String(o.email || "").trim();
  if (!server) return Promise.resolve({ ok: false, error: "The bridge isn't running." });
  return new Promise((resolve) => {
    let settled = false;
    const done = (r) => { if (settled) return; settled = true; try { c.destroy(); } catch {} resolve(r); };
    const c = net.connect(cfg.port, "127.0.0.1");
    const reader = makeReader(c);
    c.setTimeout(UPSTREAM_TIMEOUT_MS, () => done({ ok: false, error: "No answer from the bridge." }));
    c.on("error", (e) => done({ ok: false, error: String((e && e.message) || e) }));
    (async () => {
      try {
        await reader.line();                                   // greeting
        let r = await upstreamCmd(c, reader, "t1", "LOGIN " + imapQuote(email) + " " + imapQuote(cfg.password));
        if (!r.ok) return done({ ok: false, error: r.text && /AUTHENTICATIONFAILED|UNAVAILABLE/i.test(r.text) ? (/no inbox/i.test(r.text) ? "That email isn't saved in FAFO." : "FAFO couldn't sign in to that account.") : "Sign-in failed." });
        r = await upstreamCmd(c, reader, "t2", "EXAMINE INBOX");
        done(r.ok ? { ok: true } : { ok: false, error: "Signed in, but couldn't open the inbox." });
      } catch (e) { done({ ok: false, error: String((e && e.message) || e) }); }
    })();
  });
}

module.exports = { start, stop, status, test };
module.exports._internals = { imapQuote, safeEq, buildInboxes, BLOCKED, UID_BLOCKED };
