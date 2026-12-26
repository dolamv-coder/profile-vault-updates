// Outlook OAuth (desktop 17, pages from 1.9.178): some inboxes sign in with Microsoft's OAuth, not an app password. FAFO
// trades the refresh token for a short-lived access token, caches it, and signs in to IMAP and SMTP with XOAUTH2. This runs
// the token exchange, caching, tenant handling, the XOAUTH2 auth shapes, the error wording, and open()'s stub-on-failure
// against a pretend Microsoft token endpoint. The live XOAUTH2 handshake against real Outlook is the owner's own test.
// Sample, made-up values only — never a real token.
"use strict";
const assert = require("assert");
const http = require("http");
const imap = require("../imap-sync.js");
const { _oauth } = imap;

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.stack || e.message}`); process.exitCode = 1; } };

const GOOD_REFRESH = "M.sample-refresh-token-ok-not-real";
const ACCESS = "sample-outlook-access-token-not-real";
// Connect Outlook account (device code flow, 1.9.178). Sample values only.
const DEVICE_CODE_OK = "sample-device-code-ok-not-real";
const DEVICE_REFRESH = "M.sample-device-refresh-not-real";
const calls = [], deviceCalls = [], devicePolls = {};
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const p = new URLSearchParams(Buffer.concat(chunks).toString());
  const j = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  // Device-code start (/devicecode/<tenant>) and polling (the device_code grant on /token): kept out of `calls` so the
  // refresh-token tests' assertions on it stay clean. Polling a code is pending once, then mints a refresh token.
  if (/^\/devicecode\//.test(req.url)) {
    deviceCalls.push({ tenant: req.url.replace(/^\/devicecode\//, ""), clientId: p.get("client_id"), scope: p.get("scope") });
    if (!p.get("client_id")) return j(400, { error: "invalid_request", error_description: "sample: missing client_id" });
    return j(200, { device_code: DEVICE_CODE_OK, user_code: "ABCD-1234", verification_uri: "https://microsoft.com/devicelogin",
      interval: 1, expires_in: 900, message: "To sign in, open https://microsoft.com/devicelogin and enter the code ABCD-1234." });
  }
  if (p.get("grant_type") === "urn:ietf:params:oauth:grant-type:device_code") {
    const dc = p.get("device_code") || "";
    devicePolls[dc] = (devicePolls[dc] || 0) + 1;
    if (dc === "DENY") return j(400, { error: "authorization_declined", error_description: "sample: the user declined" });
    if (dc !== DEVICE_CODE_OK) return j(400, { error: "expired_token", error_description: "sample: unknown or expired device code" });
    if (devicePolls[dc] < 2) return j(400, { error: "authorization_pending", error_description: "sample: still waiting" });
    return j(200, { token_type: "Bearer", scope: p.get("scope"), expires_in: 3600, access_token: ACCESS, refresh_token: DEVICE_REFRESH });
  }
  calls.push({ tenant: req.url.replace(/^\/token\//, ""), clientId: p.get("client_id"), hasSecret: p.has("client_secret"),
    refresh: p.get("refresh_token"), scope: p.get("scope"), grant: p.get("grant_type") });
  if (p.get("grant_type") !== "refresh_token" || !p.get("client_id")) return j(400, { error: "invalid_request", error_description: "sample: missing client_id or grant_type" });
  if (p.get("refresh_token") !== GOOD_REFRESH) return j(400, { error: "invalid_grant", error_description: "AADSTS70000: The provided value for the 'refresh_token' is not valid (sample)." });
  j(200, { token_type: "Bearer", scope: p.get("scope"), expires_in: 3600, ext_expires_in: 3600, access_token: ACCESS });
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const tokenUrl = `http://127.0.0.1:${server.address().port}/token/{tenant}`;
  const deviceUrl = `http://127.0.0.1:${server.address().port}/devicecode/{tenant}`;
  const base = (o = {}) => Object.assign({ email: "sam.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real",
    refreshToken: GOOD_REFRESH, clientSecret: "", tenant: "consumers", host: "outlook.office365.com", port: "993", msTokenUrl: tokenUrl }, o);

  await t("isOauth: authMethod oauth, or a Client ID and a refresh token with no password; never a password inbox", () => {
    assert.ok(_oauth.isOauth(base()));
    assert.ok(_oauth.isOauth({ clientId: "a", refreshToken: "b" }));
    assert.ok(!_oauth.isOauth({ email: "x@gmail.com", password: "p", host: "imap.gmail.com" }));
    assert.ok(!_oauth.isOauth({ clientId: "a", refreshToken: "b", password: "p" }));
  });

  await t("msAccessToken: trades the refresh token for an access token, with the IMAP+SMTP scope, consumers tenant, no secret", async () => {
    _oauth.cache.clear(); calls.length = 0;
    assert.equal(await _oauth.msAccessToken(base()), ACCESS);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { tenant: "consumers", clientId: "sample-client-id-not-real", hasSecret: false, refresh: GOOD_REFRESH, scope: _oauth.MS_SCOPE, grant: "refresh_token" });
    assert.ok(/IMAP\.AccessAsUser\.All/.test(_oauth.MS_SCOPE) && /SMTP\.Send/.test(_oauth.MS_SCOPE) && /offline_access/.test(_oauth.MS_SCOPE), _oauth.MS_SCOPE);
  });

  await t("msAccessToken: caches per refresh token (one HTTP call); a client secret and the organizations tenant go through", async () => {
    _oauth.cache.clear(); calls.length = 0;
    await _oauth.msAccessToken(base());
    await _oauth.msAccessToken(base());   // same credentials → served from the cache
    assert.equal(calls.length, 1, "the second call hit the cache");
    await _oauth.msAccessToken(base({ clientSecret: "sample-secret-not-real", tenant: "organizations" }));
    assert.equal(calls.length, 2);
    assert.deepEqual([calls[1].tenant, calls[1].hasSecret], ["organizations", true]);
  });

  await t("msAccessToken: an unknown tenant falls back to consumers", async () => {
    _oauth.cache.clear(); calls.length = 0;
    await _oauth.msAccessToken(base({ tenant: "bogus" }));
    assert.equal(calls[0].tenant, "consumers");
    assert.equal(_oauth.msTenant("common"), "common");
    assert.equal(_oauth.msTenant("nope"), "consumers");
  });

  await t("msAccessToken: a refused refresh token throws an oauth auth error, and friendlyError keeps its words", async () => {
    _oauth.cache.clear();
    await assert.rejects(_oauth.msAccessToken(base({ refreshToken: "M.sample-refresh-token-bad-not-real" })), (e) => {
      assert.ok(e.oauth && e.authenticationFailed, "flagged oauth + authenticationFailed");
      assert.match(e.message, /AADSTS70000/);
      assert.equal(imap.friendlyError(e), e.message, "not the app-password advice");
      return true;
    });
  });

  await t("msAccessToken: a missing Client ID or refresh token is an oauth error before any request", async () => {
    _oauth.cache.clear(); calls.length = 0;
    await assert.rejects(_oauth.msAccessToken(base({ clientId: "" })), (e) => e.oauth && e.authenticationFailed);
    await assert.rejects(_oauth.msAccessToken(base({ refreshToken: "" })), (e) => e.oauth && e.authenticationFailed);
    assert.equal(calls.length, 0, "nothing was sent");
  });

  await t("msAccessToken: a network failure is a NoConnection error, read as a network problem (not the inbox's)", async () => {
    _oauth.cache.clear();
    await assert.rejects(_oauth.msAccessToken(base({ msTokenUrl: "http://127.0.0.1:1/token/{tenant}" })), (e) => {
      assert.equal(e.code, "NoConnection");
      assert.match(imap.friendlyError(e), /stopped answering partway|try again/i);
      return true;
    });
  });

  await t("imapAuth / smtpAuth: XOAUTH2 shapes with an access token, app-password shapes without", () => {
    assert.deepEqual(_oauth.imapAuth({ email: "a@o.com", accessToken: "tok" }), { user: "a@o.com", accessToken: "tok" });
    assert.deepEqual(_oauth.imapAuth({ email: "a@o.com", password: "pw" }), { user: "a@o.com", pass: "pw" });
    assert.deepEqual(_oauth.smtpAuth({ email: "a@o.com", accessToken: "tok" }), { type: "OAuth2", user: "a@o.com", accessToken: "tok" });
    assert.deepEqual(_oauth.smtpAuth({ email: "a@o.com", password: "pw" }), { user: "a@o.com", pass: "pw" });
  });

  await t("smtpOptions carries the OAuth2 auth for an access-token cfg (so forwarding signs in with XOAUTH2)", () => {
    const o = imap._forward.smtpOptions({ email: "a@o.com", accessToken: "tok" }, { host: "smtp-mail.outlook.com", port: 587 });
    assert.deepEqual(o.auth, { type: "OAuth2", user: "a@o.com", accessToken: "tok" });
    const pw = imap._forward.smtpOptions({ email: "a@o.com", password: "pw" }, { host: "smtp.gmail.com", port: 465 });
    assert.deepEqual(pw.auth, { user: "a@o.com", pass: "pw" });
  });

  await t("withToken: fills the access token for an OAuth cfg; leaves a password cfg and an already-tokened cfg as they are", async () => {
    _oauth.cache.clear(); calls.length = 0;
    const got = await _oauth.withToken(base());
    assert.equal(got.accessToken, ACCESS);
    const pw = { email: "x@gmail.com", password: "p", host: "imap.gmail.com" };
    assert.strictEqual(await _oauth.withToken(pw), pw);
    const already = base({ accessToken: "pre-minted" });
    assert.strictEqual(await _oauth.withToken(already), already, "a token already minted isn't traded again");
  });

  await t("open: a failed token exchange returns a stub whose connect() rejects, so test() answers {ok:false} with the oauth words", async () => {
    _oauth.cache.clear();
    const r = await imap.test(base({ refreshToken: "M.sample-refresh-token-bad-not-real" }));
    assert.equal(r.ok, false);
    assert.match(r.error, /Outlook sign-in failed/);
  });

  await t("open: a good token builds a real IMAP client (not the stub), carrying the access token", async () => {
    _oauth.cache.clear();
    const c = await _oauth.open(base());
    assert.ok(c && typeof c.connect === "function" && typeof c.getMailboxLock === "function", "a real ImapFlow, not the 4-key stub");
    try { c.close(); } catch {}
  });

  // Connect Outlook account (device code flow, 1.9.178): the desktop polls Microsoft directly.
  await t("deviceStart: returns a user code and device code, asking for offline_access + IMAP + SMTP", async () => {
    deviceCalls.length = 0; for (const k of Object.keys(devicePolls)) delete devicePolls[k];
    const r = await _oauth.deviceStart({ clientId: "fafo-app-id", tenant: "consumers", msDeviceUrl: deviceUrl });
    assert.ok(r.ok);
    assert.deepEqual([r.userCode, r.deviceCode, r.verificationUri, r.interval], ["ABCD-1234", DEVICE_CODE_OK, "https://microsoft.com/devicelogin", 1]);
    assert.match(r.message, /ABCD-1234/);
    assert.deepEqual(deviceCalls, [{ tenant: "consumers", clientId: "fafo-app-id", scope: _oauth.MS_DEVICE_SCOPE }]);
    assert.ok(/offline_access/.test(_oauth.MS_DEVICE_SCOPE) && /IMAP\.AccessAsUser\.All/.test(_oauth.MS_DEVICE_SCOPE) && /SMTP\.Send/.test(_oauth.MS_DEVICE_SCOPE), _oauth.MS_DEVICE_SCOPE);
  });

  await t("devicePoll: pending while the user signs in, then the refresh token (never the access token)", async () => {
    for (const k of Object.keys(devicePolls)) delete devicePolls[k];
    const start = await _oauth.deviceStart({ clientId: "c", msDeviceUrl: deviceUrl });
    assert.deepEqual(await _oauth.devicePoll({ clientId: "c", deviceCode: start.deviceCode, msTokenUrl: tokenUrl }), { status: "pending" });
    const ok = await _oauth.devicePoll({ clientId: "c", deviceCode: start.deviceCode, msTokenUrl: tokenUrl });
    assert.deepEqual(ok, { status: "ok", refreshToken: DEVICE_REFRESH });
  });

  await t("devicePoll: denied, expired, and a network failure each have their own status", async () => {
    assert.deepEqual(await _oauth.devicePoll({ clientId: "c", deviceCode: "DENY", msTokenUrl: tokenUrl }), { status: "denied" });
    assert.deepEqual(await _oauth.devicePoll({ clientId: "c", deviceCode: "bogus", msTokenUrl: tokenUrl }), { status: "expired" });
    assert.deepEqual(await _oauth.devicePoll({ clientId: "c", deviceCode: "x", msTokenUrl: "http://127.0.0.1:1/token/{tenant}" }), { status: "connect" });
  });

  await t("deviceStart: no Client ID is an error with no request; a network failure is an error too", async () => {
    deviceCalls.length = 0;
    assert.equal((await _oauth.deviceStart({ clientId: "", msDeviceUrl: deviceUrl })).ok, false);
    assert.equal(deviceCalls.length, 0, "nothing was sent");
    assert.equal((await _oauth.deviceStart({ clientId: "c", msDeviceUrl: "http://127.0.0.1:1/devicecode/{tenant}" })).ok, false);
  });

  server.close();
  console.log(`oauth.test: ${pass} passed`);
})();
