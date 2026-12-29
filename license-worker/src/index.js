// Orbit license worker: "Continue with Discord" gives a new user a license key, and this
// worker serves the signed list of those keys that the app checks.
//
// Two modes:
//   automatic (default)       every Discord account that passes the checks gets a key at once
//   REQUIRE_APPROVAL = "true" each sign-in becomes a request posted to DISCORD_WEBHOOK_URL with a
//                             private review link; the owner approves or denies it there
// NOTIFY_USER_ID (optional secret): the Discord user ID (or several, comma-separated) that each new post
//                             to DISCORD_WEBHOOK_URL @mentions, so the owner gets a ping and a red badge
//
// The app (index-*.html) talks to it through LICENSE_RELAY:
//   GET  /discord/ready        {ready} – the app only shows the Discord button when true
//   GET  /discord/start?r=ID   browser: sends the user to Discord's sign-in
//   GET  /discord/callback     browser: Discord sends the user back here. A new user (no license, no request from before,
//                              never accepted the terms) gets FAFO's Terms of Service first (2026-11-17)
//   POST /discord/terms        browser: the terms page's form {state, nonce, agree, action}: Accept and continue (with agree)
//                              goes on to the request or the key as the callback did; Decline ends the sign-in. Only with
//                              the nonce the page Discord sent the user back to carries (never with the state alone)
//   GET  /terms                the Terms of Service, read-only, for anyone
//   GET  /discord/status/ID    app polls: pending | review | issued (with key + signed list) | error (the terms step
//                              answers pending)
//   GET  /licenses             {body, sig}: SHA-256 hashes of valid keys, ECDSA P-256 signed
// A copy of GitHub's files (app 1.9.83+), for networks that block raw.githubusercontent.com:
//   GET  /mirror/update.json, /mirror/index-X.Y.Z.html, /mirror/licenses.json   fetched from this repo's main
//                              branch here, nothing else. All of it is signed (updates with the publisher's key,
//                              licenses.json with the license key), so this copy can't change any of it.
// Product pictures (app 1.9.113, "Authorization: Bearer <license key>"):
//   GET  /pictures/find?q=NAME {found, name, product, source, image}: the sealed Pokémon TCG product in TCGplayer's
//                              catalog (tcgcsv.com) whose name is the order's, word for word, with its picture as a
//                              data: address; {found:false}; or {found:false, more:true} while the catalog's lists
//                              are read (ask again in a minute)
// Interests (page 1.9.142; the owner's request, 2026-11-12: products the owner lists for buyers to tick):
//   GET  /interests?rev=N      {rev, owner, items:[{sku, store, name, about, set, ref}]} (license Bearer); the owner's FAFO
//                              also gets each item's pic and tcg; {rev, owner, same:true} when N is the current rev.
//                              INTEREST_ADDS (2026-11-12: Friday's drop list) go onto the list once, saved or not. A
//                              buyer's answer, same or not, has `sent`: {at, sig} of their last POST /interests/send that
//                              posted, or null
//   POST /interests/send       a buyer's FAFO (page 1.9.155; the owner, 2026-11-17: "Include a submit button in Interests"):
//                              {interests:{storeKey:[sku]}, name}, 32 KB at most: the SKUs ticked that the list has, posted
//                              to DISCORD_WEBHOOK_URL as <buyer>-<store>-shikari-skus.txt (one a line) and
//                              -valor-skus.txt (commas) files per store, or a note that none are picked:
//                              {ok, at, counts:{storeKey:n}, sig}; {ok, same:true, at, sig} for the picks the last post
//                              had (nothing posted); 429 {error:"limit", limit:20} past 20 posts a day; 502
//                              {error:"discord"}; 403 for the owner's FAFO. sig: the first 16 hex of the SHA-256 of the
//                              kept picks as JSON, {storeKey:[sku]} with store keys sorted and SKUs in the list's order
//   PUT  /interests            the owner's FAFO only: {rev, items:[{sku, store, name, about, set, pic, tcg}]}, the whole
//                              list, answered as GET; 409 {error:"changed", rev} when another device saved since rev
//   POST /interests/pic        the owner's FAFO only: {data:"data:image/(webp|jpeg|png);base64,..."}, 150 KB at most: {ref}
//   GET  /interests/pic/REF    a picture the list shows, with no license (an <img> can't send one)
//   POST /submissions takes `interests` too: {storeKey: [sku]}, the products ticked; each store's go with the batch as
//                              <buyer>-<store>-shikari-skus.txt and -valor-skus.txt, after that store's other files
// Inbox test (page 1.9.149; the owner, 2026-11-14: "how come I can't test the connection while on the website?"):
//   POST /inbox/test           {email, password, host, port} (license Bearer): signs in to that inbox over IMAP (TLS, port
//                              993 only), opens INBOX read-only (EXAMINE) and signs out, as the desktop's Test does:
//                              {ok:true, messages} or {ok:false, why, text}. Keeps and logs nothing about the inbox. One at
//                              a time, 30 a day and 10 failed sign-ins a day per license, and 500 a day across every license
//                              (429 busy / limit / fails / everyone)
//   POST /oauth/device/start   {clientId?, tenant?} (license Bearer): starts Microsoft's device-code sign-in for Connect
//                              Outlook account, with the Client ID sent or FAFO's own app (env.MS_CLIENT_ID). Returns
//                              {userCode, verificationUri, deviceCode, interval, expiresIn, message} or {error}. 40 starts
//                              a day per license. Keeps and logs nothing.
//   POST /oauth/device/poll    {deviceCode, clientId?, tenant?} (license Bearer): {status: ok (with refreshToken) | pending |
//                              slow_down | expired | denied | connect | error (with text)}. The browser can't call Microsoft
//                              (no CORS), so these two proxy it; the desktop app polls Microsoft itself
// Slots (app sends "Authorization: Bearer <license key>"). Each store has its own limit (2026-11-18, page 1.9.158):
//   GET  /slots/limit          {limit, stores:{target, pokemoncenter, costco}, base, request, canRequest}: how many slots
//                              this license can have on at once at each store; limit is the smallest of them (what FAFO
//                              before 1.9.158 reads as one limit across every store, so it can't put more at one store
//                              than that store allows), base what a store with no number of its own has. On a monthly plan
//                              {limit, request, canRequest:false, plan:"monthly"}, as before. request: the latest, with
//                              stores:{k:{current, requested, granted}} when it has numbers per store
//   POST /slots/request        {stores:{target, pokemoncenter, costco}, name, note} (page 1.9.158+; a store left out keeps
//                              its limit) or {requested, name, note} (one total, from FAFO before 1.9.158): ask for more;
//                              posted to DISCORD_WEBHOOK_URL
// Submissions (slots sent from the Submit page):
//   GET  /submit/key           {pub, keyId}: the collecting key apps before 1.9.52 encrypt to (null until
//                              the owner confirms one)
//   POST /submit/key           {pub, name}: offer a collecting key; the owner confirms it in Discord
//   POST /submissions          {files, name, slots, stores, batch} (app 1.9.53+): posted to DISCORD_WEBHOOK_URL
//                              in plain text, with full card numbers, CVVs and passwords (the owner chose
//                              this over encryption): per store, its profiles as AYCD JSON and as a Shikari CSV
//                              (2026-10-09), and its logins (email:password) as a .txt, except Pokémon Center's,
//                              which checks out with just the email on each profile (2026-10-07), each file named
//                              <buyer>-<store>-aycd.json, -shikari.csv or -logins.txt. Each store's profiles come as a
//                              .csv in the owner's columns, which the Shikari CSV is made from (2026-10-06 to -09 it
//                              wasn't posted). App 1.9.87+ sends the AYCD list (kind "aycd"); for older apps it's made
//                              from the CSV. Page 1.9.147+ also sends each store's `imap` file (2026-11-13: the owner's
//                              "during submission only", "email - apppassword format", "same where all the slots go"):
//                              one email:app password line per inbox of its slots on the buyer's own accounts (never Use
//                              Assigned Account), posted as <buyer>-<store>-imap.txt after that store's logins file (or its
//                              Shikari CSV when there's none, as at Pokémon Center), never stored here. Costco's
//                              profiles go as a HayhaAIO 2.0 file, <buyer>-costco-profile-hayha.Hayha, in its Shikari CSV's place
//                              (2026-11-18: the owner's "keep aycd but you can remove shikari format for costco"), and
//                              its logins as email:::password:::imap email:::app password lines, with no imap file of its
//                              own (2026-11-19: the owner's "change costco-logins to
//                              email:::password:::imapemail:::apppassword format"; costcoLogins). Page 1.9.159+ writes
//                              them so (`fmt: "imap4"`) and sends Costco no imap file; an older page's email:password
//                              lines take their inbox from the imap file it sent, which isn't posted. Costco's AYCD
//                              list goes as a Stellar AIO profile list, <buyer>-costco-profile-stellar.json, in its
//                              place (2026-12-12: the owner's "replace the json format with a format for stellar";
//                              stellarFromCsv). Each store in `stores`
//                              may carry `seller`: how many of its slots ask the owner to assign an
//                              account. App 1.9.52 sends {csv, ...}, one .csv; older apps {code, keyId, ...},
//                              a code encrypted to the collecting key, posted as a .txt. None is kept here.
//                              Each batch's message has a link for the owner to approve or decline it (2026-10-06),
//                              and the answer says {review: "pending"}. `active` (app 1.9.99+): {storeKey: [profile
//                              names]} of the app's slots still out, so a profile sent again with none out gets back
//                              the account it had (2026-10-07).
//   GET  /submissions/status?ids=A,B   {batches:{A:{status, at}}}: whether the owner has decided on this license's
//                              batches (pending | approved | declined, and when); app 1.9.91+ shows Pending approval,
//                              then Success (1.9.92+ also Declined)
//   GET  /submissions/batches?since=MS&until=MS   {now, batches:[{id, at, slots, name, status, decided}]}: this
//                              license's batches since approvals began, oldest first. Apps before 1.9.91 kept no
//                              batch id, so app 1.9.98+ finds the batch of each slot they sent by when it went out
//   POST /pull                 {keyId, name, batch, slots}: slots pulled after being sent; posted to
//                              DISCORD_WEBHOOK_URL as a plain list, only for keys (or "CSV") this license
//                              sent submissions to
// Assigned accounts (app 1.9.58+; the owner's own store accounts for slots set to Use Assigned Account):
//   POST /accounts/offer       {store, storeName, name, accounts:[{email, password}]}: accounts sent from
//                              the owner's Orbit, added to the list once the owner approves them in Discord.
//                              A batch in /submissions then gets one per such slot (see assignAccounts).
//   POST /accounts/remove      {emails, name} (app 1.9.90+): emails to take off the list, from every store's,
//                              once the owner confirms it from the review link posted to Discord
//   POST /accounts/list        {name} (app 1.9.102+): post a link to the owner's list to the channel, to see and edit it
// Order alerts (app 1.9.69+): buyers hear about orders placed on the accounts they were given.
//   GET  /alerts/sender        {status}: none | pending | allowed | refused, for this license
//   POST /alerts/sender        {name}: ask to send order alerts; the owner allows it from the review link
//                              posted to DISCORD_WEBHOOK_URL. One license sends at a time.
//   GET  /alerts/accounts      the sender only: {accounts:[{email, store}]}, the accounts given out (orders placed on them)
//   POST /alerts               the sender only: {events:[{account, store, storeName, orderNo, item, qty,
//                              total, sub?, stage, at}]}: each is kept for the buyer that account was given to,
//                              without the account, and posted to their own Discord webhook if they set one
//                              (sub, page 1.9.154+: the order's amount before tax, for billing only, never kept)
//   GET  /alerts?since=MS      {alerts:[{id, oid, store, storeName, profile, orderNo, item, qty, total,
//                              stage, at, createdAt, shipTo?, shipAddr?, tracking?, dates?, account?}]}: this license's, newer than MS;
//                              stage "update" (an order sent with /alerts/share whose details changed) only from 1.9.138
//   GET  /alerts/buyers        the sender only (app 1.9.138+): {buyers:[{id, user, name, last4, at}]}, the buyers it can
//                              send orders to: every license not turned off, and keys made by hand that sent slots
//   POST /alerts/share         the sender only (app 1.9.138+): {to, events:[{store, storeName, orderNo, item, qty, total,
//                              stage, at, account, auto, shipTo, shipAddr, tracking:[{number, carrier}], dates}]}: orders
//                              the owner sends that buyer whatever account they were placed on, with the ship-to, tracking
//                              and each step's date; {ok, sent, already, updated, bad, other, res: [one per event]}. Billed
//                              only with bill (1.9.161: an event with bill:true, sub? puts the order on that buyer's invoice,
//                              a canceled one takes it off any buyer's, as POST /alerts' cancel; then bill: [one per event,
//                              null for those without])
//                              From 1.9.139 the account it was placed on goes to the buyer too (GET /alerts' `account`)
//   POST /alerts/forward/claim the sender only (app 1.9.139+, desktop 15): {to, ids:[24 hex]}: the store's emails about orders
//                              sent to that buyer, by a hash of their Message-ID, claimed before the owner's FAFO forwards
//                              them; {claim, claimed, done (sent before), busy (another run has them)}
//   POST /alerts/forward/done  {to, claim, sent:[ids], released:[ids]}: which of that claim's went, and which can go again
//   GET  /alerts/webhook       {set, lastOk, lastError}: this license's Discord webhook for its alerts
//   PUT  /alerts/webhook       {url}: set it (it gets a test post first), or "" to remove it
// Target drawing wins (page 1.9.167, desktop 16; none go to buyers since 2026-12-08, page 1.9.168):
//   POST /raffles              the sender only, from pages 1.9.167: {wins:[…]}, 1–200: each answered "kept", nothing kept here
//   GET  /raffles?since=MS     for pages 1.9.167: {wins:[], now}, always none
//   GET  /raffles/webhook      {set:false} or {set, setAt, lastOk, lastError, posted, masked}: this license's own, never the link
//   PUT  /raffles/webhook      {url}: set it (a test post first), or "" to turn it off: {set, masked}
//   POST /raffles/webhook/test {url?}: one sample win posted there (or to the saved link), 10 a UTC day: {ok, error?}
//   POST /raffles/mine         {wins, passed?}: this license's own open wins, each posted once (a page 1.9.167's passed ids:
//                              unknown)
// The owner's master list (page 1.9.171, Costco; from 2026-12-14, page 1.9.173, Target's and Pokémon Center's too, a list
// and a post per store; license Bearer; each batch kept sealed for the confirmed collecting key):
//   GET  /master/status        the owner's FAFO only: {on, off, pub, keyId, since, now, changedAt, postedUpTo, postedAt,
//                              postedSlots, postedBuyers (Costco's, for pages 1.9.171–1.9.172), stores:{costco, target,
//                              pokemoncenter: {changedAt, postedUpTo, postedAt, postedSlots, postedBuyers}}, items, buyers,
//                              waiting:[buyers with approved slots from before]}
//   GET  /master/feed?store=   the owner's FAFO only: {on, pub, store, changedAt, items:[{id, kind, bid, label, at, sealed, max,
//                              maxs}], pulls:[{bid, h, b, at}], snap, assigned (Target, Pokémon Center: [{bid, p, e, pw}],
//                              the account each slot on Use Assigned Account has now)}
//   POST /master/post          the owner's FAFO only: {store?, files (by name, MASTER_STORE_FILES), upTo, slots, buyers, force?,
//                              snap?, chg?, pub?}: posted once per change of that store's slots
//   POST /master/on            the owner's FAFO only: {on}; off deletes everything kept for it
//   GET  /master/backfill      any license: {on, pub, keyId, have:[its batches the list has], sig, stores:true}
//   POST /master/backfill      any license: {pub, sig, sealed, slots, v, stores?:{costco, target, pokemoncenter}}: its approved
//                              slots from before, sealed, replaced as they change (without stores: Costco's only, a page before 1.9.173)
// Payments (Stripe; off until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are set; page 1.9.130+, license Bearer):
//   GET  /billing              {on:false}, or {on, mode, exempt, family, plan, nextPlan, block, plans, prices, sub, lines,
//                              owed, overdue, paid30, payments, report}: this license's plan and invoice (prices.checkout is
//                              this buyer's price per checkout when an order's amount isn't known: the owner's on the
//                              Billing page, $10 to start (also prices.unknown), or for Friends and Family their $5
//                              (prices.family, fixed); from 2026-11-16 a checkout with a known amount takes its tier,
//                              prices.tiers [{below, price}] by the order's amount before tax (below null: the last), and
//                              each line has basis (cents or null), basisFrom (sub | total | owner | family | null) and
//                              basisTotal ("$64.18", for total), what it was priced on (family: Friends and Family's $5,
//                              whatever the amount, kept in basis); Friends and Family always pay $5; plans is
//                              ["checkout"], with "monthly" only while BILLING_MONTHLY is "on", never for Friends and
//                              Family; each line's dueAt is the end of
//                              the Sunday after it, US Eastern: prices.dueRule "sunday", dueTz; exempt is "owner" or null,
//                              never "family" from 2026-11-13, when Friends and Family all pay $5)
//   POST /billing/plan         {plan:"checkout"}: pay per checkout (a monthly plan ends first)
//   POST /billing/checkouts    {orders:[{account, store, orderNo, at, stage, sub?, total?}]}: checkouts their FAFO found on
//                              their own accounts, billed when that account was out as one of their slots then (sub: the
//                              order's amount before tax, total: with tax, page 1.9.154+, which price it by its tier)
//   POST /billing/checkout     {kind: pay | monthly | extras | cancel | resume | invoice, ...}: {url} of a Stripe page to
//                              open, or GET /billing's answer (monthly, extras and resume: 409 while the plan isn't offered;
//                              monthly and extras: 409 for Friends and Family)
//   POST /billing/dispute      {id, note}: "not my seller's checkout", for the owner to waive or keep
//   GET  /billing/done         where Stripe sends the buyer back
//   POST /stripe/webhook       Stripe's events (signed with STRIPE_WEBHOOK_SECRET)
//   POST /submissions refuses a buyer who isn't paid up (402 {error, billing:{reason, ...}}); /slots/limit gives a monthly
//                              plan's 10 or 25.
//   The owner's Billing page (/billing/list/:id) sets the price when an order's amount isn't known (billing_config
//                              price:checkout, $10 to start; the price per checkout until 2026-11-16, when the tiers came);
//                              Friends and Family always pay $5 (PRICE_FAMILY), which nothing sets.
// Web version and sync (app 1.9.65+). The app seals its vault (AES-GCM, with a key from the vault's
// password) before it leaves the device, so what's kept here can't be read here. Every call takes the
// license key (Bearer); reading or saving also takes the vault's access token (x-vault-auth), which
// the app derives from the same password, and of which only a hash is kept:
//   GET  /vault/info           {exists, rev, created, salt, iter, size, device, updatedAt}: a new device
//                              needs the salt and iterations to derive the token and key from the password
//   GET  /vault?have=REV       {rev, created, record, device, updatedAt}, or {rev, created, same:true} when
//                              REV is current. `created` tells a vault apart from one deleted and made again.
//   PUT  /vault?base=REV&vid=CREATED&device=NAME   the sealed record as the body; x-vault-salt and
//                              x-vault-iter say what it's sealed with, and x-vault-new-auth carries the
//                              token of a new password. {rev, created}, or 409 {rev, created} if another
//                              device saved after REV, or the vault isn't the one `vid` names (merge, then
//                              try again). base=0 creates it.
//   DELETE /vault              removes it (the license key alone does, for a forgotten password; the
//                              devices keep their own copies)
// A wrong token gets 403 and counts toward a 15-minute lockout after 10; the token of the password
// before the last change gets 403 {error:"password changed"} and doesn't count.
// Owner:
//   GET/POST /review/DISCORD_ID?t=TOKEN   approve or deny one request (link posted to the webhook)
//   GET/POST /slots/review/ID?t=TOKEN     approve more slots (a number per store, n_target, n_pokemoncenter and n_costco,
//                              starting at what was asked) or deny them
//   GET/POST /submit/review/ID?t=TOKEN    confirm or refuse a collecting key
//   GET/POST /submissions/review/ID?t=TOKEN  approve or decline a batch of slots (link on its message)
//   GET/POST /accounts/review/ID?t=TOKEN  add or refuse accounts sent for Use Assigned Account
//   GET/POST /accounts/removal/ID?t=TOKEN remove accounts from the list, or keep them
//   GET/POST /accounts/list/ID?t=TOKEN    the list: each store's accounts, free or given (never a password in the page), to
//                              edit (password, email while free, give back), reassign (a buyer's slots get another
//                              account; asks first), remove (asks first) or add to, and to tick several to copy,
//                              reassign or remove; POST action=copy answers the ticked ones' email:password as
//                              JSON, the only place a password leaves the worker; 24 hours
//   GET/POST /alerts/review/ID?t=TOKEN    allow or refuse a license sending order alerts to buyers
//   GET  /premium              {premium}: whether this license gets Generate (license Bearer; pages 1.9.127+): the owner
//                              made it premium, or it's the license allowed to send order alerts (the owner's own FAFO)
//   POST /premium/list         {name}: posts a link to the Premium buyers page to the owner's channel (license Bearer)
//   GET/POST /premium/list/ID?t=TOKEN     every buyer, premium or not, with Make premium / Remove premium, and a key made
//                              by hand made premium by its key; 24 hours
//   POST /billing/list         {name}: the owner's own FAFO posts a link to the Billing page to the channel
//   GET/POST /billing/list/ID?t=TOKEN     every buyer's plan and invoice: Friends and Family or Charge, Tester (test mode), waive,
//                              mark paid, charge again, disputes, add checkouts (one, or pasted from the bot's log); 24 hours
//   GET  /admin/licenses       every key issued, with the Terms of Service it accepted (terms: {version, at} or null)
//                              (Authorization: Bearer ADMIN_TOKEN)
//   GET  /admin/premium        the premium licenses (last 4, when, Discord name) and the license that sends order alerts
//   GET  /admin/applications   every request and decision, with the Terms of Service it accepted (terms: {version, at} or null)
//   GET  /admin/submissions    collecting keys (with review links), submissions sent (whether approved or declined,
//                              with their review links) and slots pulled
//   POST /admin/revoke         {discord_id} or {key}: the app locks on its next check
//   POST /admin/restore        {discord_id} or {key}
//   GET  /admin/accounts       the account list: free and given out per store, who got which, offers
//   GET  /admin/vaults         synced vaults: whose, how big, from which device, when (never their contents)
//   GET  /admin/alerts         order alerts: who asked to send them and the decisions, and how many each buyer got
//   GET  /admin/raffles        Target drawing wins: the webhooks for them (none are kept for buyers since 2026-12-08)
//   GET  /admin/billing       payments: on or off, the mode, since when, plans, what's owed, prices (the checkout's as
//                              set now, and Stripe's monthly price ids), whether the monthly plan is offered, the last
//                              order alerts
//   GET  /admin/pictures?q=NAME what a name's picture search reads: its words, the groups searched, every product that
//                              fits and the answer (nothing kept or fetched for the picture)
//   POST /admin/accounts/free  {email, store?}: give an account back to the list
//   POST /admin/accounts/remove {email, store?}: take it off the list

import { INTEREST_SEED, INTEREST_ADDS } from "./interest-seed.js";
import { TERMS } from "./terms.js";
// FAFO ACO's logo, the front page's own (2026-11-17, the owner: "use the FAFO ACO logo too"), heading every page here.
import { logoSVG } from "../../web-worker/src/brand.js";
import { imapSignIn } from "./imap.js";

const DISCORD_AUTHORIZE = "https://discord.com/oauth2/authorize";
const REQUEST_TTL_MS = 15 * 60 * 1000;          // matches how long the app waits for a sign-in
const REVIEW_TTL_MS = 7 * 24 * 3600 * 1000;     // how long an app can wait for the owner's decision
const STARTS_PER_IP_PER_HOUR = 20;
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 symbols, no 0/O or 1/I
const DISCORD_EPOCH = 1420070400000;
const SUPPRESS_EMBEDS = 1 << 2;

// Shown by the app while a request waits. Orbit 1.9.41 shows it as the final message and stops
// waiting; later versions keep waiting and activate once it's approved.
const REVIEW_MSG = "Request sent. You can use FAFO once the seller approves it. Then click Continue with Discord again.";
const DECLINED_MSG = "Your request for a key was declined. Contact the seller if you think this is a mistake.";
const REVOKED_MSG = "The license for this Discord account was turned off. Contact the seller for help.";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, x-vault-auth, x-vault-new-auth, x-vault-salt, x-vault-iter",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      if (request.method === "GET") {
        if (path === "/discord/ready") return json({ ready: isReady(env) });
        if (path === "/discord/start") return await start(request, env, ctx, url);
        if (path === "/discord/callback") return await callback(env, ctx, url);
        if (path.startsWith("/discord/status/")) return await status(env, path.slice("/discord/status/".length));
        if (path === "/terms") return termsRead();
        if (path === "/licenses") {
          if (!isConfigured(env)) return json({ error: "not configured" }, 503);
          return json(await signedList(env), 200, { "cache-control": "no-store" });
        }
        if (path.startsWith("/mirror/")) return await mirror(env, path.slice("/mirror/".length));
        if (path === "/pictures/find") return await pictureFind(request, env, ctx, url);
        if (path === "/interests") return await interestsGet(request, env, url);
        if (path.startsWith("/interests/pic/")) return await interestPic(env, path.slice("/interests/pic/".length));
      }
      if (path === "/discord/terms") return request.method === "POST" ? await termsPost(request, env, ctx, url) : notAllowed("POST", "This address only takes the terms form, so there's nothing to show here. Go back to FAFO.");
      if (path === "/interests" && request.method === "PUT") return await interestsPut(request, env);
      if (path === "/interests/pic" && request.method === "POST") return await interestPicPost(request, env);
      if (path === "/interests/send" && request.method === "POST") return await interestsSend(request, env);
      if (path.startsWith("/review/")) return await review(request, env, ctx, url, path.slice("/review/".length));
      if (path === "/slots/limit" && request.method === "GET") return await slotLimit(request, env);
      if (path === "/slots/request" && request.method === "POST") return await slotRequest(request, env, ctx, url);
      if (path.startsWith("/slots/review/")) return await slotReview(request, env, ctx, url, path.slice("/slots/review/".length));
      if (path === "/submit/key" && request.method === "GET") return await submitKeyGet(env, url);
      if (path === "/submit/key" && request.method === "POST") return await submitKeyPost(request, env, ctx, url);
      if (path.startsWith("/submit/review/")) return await submitKeyReview(request, env, ctx, url, path.slice("/submit/review/".length));
      if (path === "/submissions" && request.method === "POST") return await submission(request, env, url, ctx);
      if (path === "/submissions/status" && request.method === "GET") return await submissionStatus(request, env, url);
      if (path === "/submissions/batches" && request.method === "GET") return await submissionBatches(request, env, url);
      if (path.startsWith("/submissions/review/")) return await submissionReview(request, env, ctx, url, path.slice("/submissions/review/".length));
      if (path === "/pull" && request.method === "POST") return await pull(request, env, ctx);
      if (path === "/master/status" && request.method === "GET") return await masterStatusGet(request, env);
      if (path === "/master/feed" && request.method === "GET") return await masterFeedGet(request, env);
      if (path === "/master/post" && request.method === "POST") return await masterPost(request, env);
      if (path === "/master/on" && request.method === "POST") return await masterOnPost(request, env);
      if (path === "/master/backfill" && request.method === "GET") return await masterBackfillGet(request, env);
      if (path === "/master/backfill" && request.method === "POST") return await masterBackfillPost(request, env);
      if (path === "/accounts/offer" && request.method === "POST") return await accountOffer(request, env, ctx, url);
      if (path.startsWith("/accounts/review/")) return await accountReview(request, env, ctx, url, path.slice("/accounts/review/".length));
      if (path === "/accounts/remove" && request.method === "POST") return await accountRemove(request, env, ctx, url);
      if (path.startsWith("/accounts/removal/")) return await accountRemovalReview(request, env, ctx, url, path.slice("/accounts/removal/".length));
      if (path === "/accounts/list" && request.method === "POST") return await accountListAsk(request, env, ctx, url);
      if (path.startsWith("/accounts/list/")) return await accountListPage(request, env, url, path.slice("/accounts/list/".length));
      if (path === "/premium" && request.method === "GET") return await premiumGet(request, env);
      if (path === "/premium/list" && request.method === "POST") return await premiumListAsk(request, env, ctx, url);
      if (path.startsWith("/premium/list/")) return await premiumListPage(request, env, url, path.slice("/premium/list/".length));
      if (path === "/alerts/sender" && request.method === "GET") return await alertSenderGet(request, env);
      if (path === "/alerts/sender" && request.method === "POST") return await alertSenderPost(request, env, ctx, url);
      if (path.startsWith("/alerts/review/")) return await alertSenderReview(request, env, ctx, url, path.slice("/alerts/review/".length));
      if (path === "/alerts/accounts" && request.method === "GET") return await alertAccounts(request, env, ctx);
      if (path === "/alerts/buyers" && request.method === "GET") return await alertBuyers(request, env);
      if (path === "/alerts/share" && request.method === "POST") return await alertsShare(request, env, ctx);
      if (path === "/alerts/forward/claim" && request.method === "POST") return await alertsForwardClaim(request, env, ctx);
      if (path === "/alerts/forward/done" && request.method === "POST") return await alertsForwardDone(request, env);
      if (path === "/alerts/webhook" && request.method === "GET") return await alertWebhookGet(request, env);
      if (path === "/alerts/webhook" && request.method === "PUT") return await alertWebhookPut(request, env);
      if (path === "/alerts" && request.method === "GET") return await alertsGet(request, env, url);
      if (path === "/alerts" && request.method === "POST") return await alertsPost(request, env, ctx);
      if (path === "/raffles" && request.method === "POST") return await rafflesPost(request, env, ctx);
      if (path === "/raffles" && request.method === "GET") return await rafflesGet(request, env, ctx);
      if (path === "/raffles/webhook" && request.method === "GET") return await raffleHookGet(request, env);
      if (path === "/raffles/webhook" && request.method === "PUT") return await raffleHookPut(request, env);
      if (path === "/raffles/webhook/test" && request.method === "POST") return await raffleHookTest(request, env, ctx);
      if (path === "/raffles/mine" && request.method === "POST") return await rafflesMine(request, env, ctx);
      if (path === "/billing" && request.method === "GET") return await billingGet(request, env);
      if (path === "/billing/plan" && request.method === "POST") return await billingPlan(request, env);
      if (path === "/billing/checkouts" && request.method === "POST") return await billingCheckouts(request, env, ctx);
      if (path === "/billing/checkout" && request.method === "POST") return await billingCheckout(request, env, ctx, url);
      if (path === "/billing/dispute" && request.method === "POST") return await billingDispute(request, env, ctx, url);
      if (path === "/billing/done" && request.method === "GET") return await billingDone(env, url);
      if (path === "/billing/list" && request.method === "POST") return await billingListAsk(request, env, ctx, url);
      if (path.startsWith("/billing/list/")) return await billingListPage(request, env, ctx, url, path.slice("/billing/list/".length));
      if (path === "/stripe/webhook" && request.method === "POST") return await stripeWebhook(request, env);
      if (path === "/inbox/test" && request.method === "POST") return await inboxTestPost(request, env, ctx);
      if (path === "/oauth/device/start" && request.method === "POST") return await oauthDeviceStart(request, env);
      if (path === "/oauth/device/poll" && request.method === "POST") return await oauthDevicePoll(request, env);
      if (path === "/vault/info" && request.method === "GET") return await vaultInfo(request, env);
      if (path === "/vault" && request.method === "GET") return await vaultGet(request, env, url);
      if (path === "/vault" && request.method === "PUT") return await vaultPut(request, env, url);
      if (path === "/vault" && request.method === "DELETE") return await vaultDelete(request, env);
      if (path.startsWith("/admin/")) return await admin(request, env, path);
      return json({ error: "not found" }, 404);
    } catch (e) {
      console.error(e && e.stack || e);
      return json({ error: "server error" }, 500);
    }
  },
};

function isConfigured(env) {
  return !!(env.DB && env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.LICENSE_SIGNING_KEY);
}
const approvalOn = (env) => String(env.REQUIRE_APPROVAL || "").trim().toLowerCase() === "true";
// With approval on, requests have to reach the owner, so the webhook is required too.
const isReady = (env) => isConfigured(env) && (!approvalOn(env) || !!env.DISCORD_WEBHOOK_URL);

const discordApi = (env) => (env.DISCORD_API_BASE || "https://discord.com/api/v10").replace(/\/+$/, "");
const validId = (r) => /^[A-Za-z0-9_-]{16,64}$/.test(r || "");
const accountCreated = (discordId) => Number(BigInt(discordId) >> 22n) + DISCORD_EPOCH;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

// ---- sign-in -------------------------------------------------------------------

// The web version's addresses. From page 1.9.111 it sends its own as `web` with /discord/start, and the sign-in carries
// which one in its state (`<id>.w<n>`, nothing new stored), so the page Discord sends the buyer back to can take them
// straight back to FAFO there (`backToWeb`) instead of telling them to find the tab it opened from.
const WEB_APPS = ["https://app.fafoaco.com", "https://app.orbit-app.workers.dev"];
const webAppOf = (state) => { const m = /\.w(\d)$/.exec(state || ""); return m ? WEB_APPS[+m[1]] || "" : ""; };
// Closes this tab, which goes back to the FAFO tab that opened it; where the browser won't, opens FAFO here (it
// picks the sign-in up by itself). Only the tab FAFO opened is closed: it went through discord.com first, so it has
// more than one page in its history. One with a single page was opened by something else (the Discord app handing
// the sign-in back to the browser, say), and closing it would leave the buyer back in Discord, so it opens FAFO.
const backToWeb = (app) => `<p class="go"><button class="go" id="back" type="button">Back to FAFO</button></p>
<p class="hint">Signed in from the Discord app or another browser? Go back to FAFO there.</p>
<script>document.getElementById("back").addEventListener("click", function(){ var go = function(){ location.replace(${JSON.stringify(app + "/")}); };
  if (history.length < 2) return go();
  try { window.close(); } catch(e){} setTimeout(go, 400); });</script>`;

async function start(request, env, ctx, url) {
  const r = url.searchParams.get("r") || "";
  if (!validId(r)) return page(400, "This link isn't valid", "Go back to FAFO and click Continue with Discord again.");
  if (!isReady(env)) return page(503, "Not available yet", "Getting a key with Discord isn't set up yet. Contact the seller for a key.");

  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") || "";
  ctx.waitUntil(env.DB.batch([
    env.DB.prepare("DELETE FROM requests WHERE created_at < ?").bind(now - REVIEW_TTL_MS - 86400000),
    env.DB.prepare("DELETE FROM terms_asks WHERE created_at < ?").bind(now - REVIEW_TTL_MS - 86400000),
  ]));
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE ip = ? AND created_at > ?")
    .bind(ip, now - 3600 * 1000).first();
  if (recent && recent.n >= STARTS_PER_IP_PER_HOUR) return page(429, "Too many tries", "Wait an hour, then try again.");

  const web = WEB_APPS.indexOf(url.searchParams.get("web") || "");
  const state = randomId(24) + (web >= 0 ? ".w" + web : "");
  const res = await env.DB.prepare(
    `INSERT INTO requests (r, state, ip, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (r) DO UPDATE SET state = excluded.state, created_at = excluded.created_at
     WHERE requests.status = 'pending'`
  ).bind(r, state, ip, now).run();
  if (!res.meta || !res.meta.changes) return page(200, "Already done", "Go back to FAFO.", web >= 0 ? backToWeb(WEB_APPS[web]) : "");

  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: url.origin + "/discord/callback",
    response_type: "code",
    scope: env.REQUIRED_GUILD_ID ? "identify guilds" : "identify",
    state,
  });
  return Response.redirect(DISCORD_AUTHORIZE + "?" + params, 302);
}

async function callback(env, ctx, url) {
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const req = state ? await signInRequest(env, state) : null;
  const webApp = webAppOf(state);
  // Past Discord's step (waiting for the seller, done, failed, at the terms, expired): its page, never the code again. At the
  // terms, the form only for the browser Discord sent back here (the same code in the address).
  const known = await signInPage(env, req, webApp, { code });
  if (known) return known;

  const fail = (title, msg, statusCode = 403, extra = "") => signInFail(env, req.r, "pending", webApp, title, msg, statusCode, extra);
  if (url.searchParams.get("error") || !code) return fail("Sign-in cancelled", "Discord sign-in was cancelled. Click Continue with Discord in FAFO to try again.", 400);

  const token = await exchangeCode(env, code, url.origin + "/discord/callback");
  if (!token) return fail("Sign-in failed", "Discord didn't accept the sign-in. Click Continue with Discord in FAFO to try again.", 502);
  const user = await discordGet(env, "/users/@me", token);
  if (!user || !user.id) return fail("Sign-in failed", "Couldn't read your Discord account. Try again.", 502);
  const username = String(user.username || user.global_name || user.id);

  if (user.bot) return fail("Not allowed", "Bot accounts can't get a license key.");
  const minDays = Number(env.MIN_ACCOUNT_AGE_DAYS || 0);
  if (minDays > 0 && Date.now() - accountCreated(user.id) < minDays * 86400000) {
    return fail("Account too new", `Your Discord account must be at least ${minDays} days old to get a key.`);
  }
  // A new user (no key, no request from before, whatever its decision, and never accepted the terms) reads FAFO's Terms of
  // Service first (2026-11-17, the owner: "Before a key is issue, I want users to read the terms and conditions, accepts it
  // then a key will be generated for them to use"; "only new users accept"). The sign-in waits at 'terms' with who signed
  // in (terms_asks), so the page can be shown again without Discord, until Accept and continue (POST /discord/terms).
  // The state alone doesn't answer them: whoever called /discord/start knows it (it's in the address Discord was opened
  // at), so a link to Discord's sign-in with someone else's state would let them accept the terms for, or read the name
  // of, whoever signed in with it. The ask keeps a nonce the form carries and a hash of Discord's code, which only the
  // browser Discord sent back here has: the page loaded again shows the form only with that code.
  const [existing, prior, accepted] = await Promise.all([
    env.DB.prepare("SELECT discord_id FROM licenses WHERE discord_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT status FROM applications WHERE discord_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT discord_id FROM terms_accepts WHERE discord_id = ?").bind(user.id).first(),
  ]);
  // New users must be in FAFO's Discord server (REQUIRED_GUILD_ID; 2026-11-17, the owner: "require new users to be in my
  // discord server"): an account without a key, unless it was declined (that answer stands, and joining wouldn't change it).
  // Someone with a key gets it back wherever they are. A list Discord didn't give is a failed sign-in, not "join first".
  if (env.REQUIRED_GUILD_ID && !existing && !(prior && prior.status === "denied")) {
    const guilds = await discordGet(env, "/users/@me/guilds", token);
    if (!Array.isArray(guilds)) return fail("Sign-in failed", "Couldn't check your Discord servers. Click Continue with Discord in FAFO to try again.", 502);
    if (!guilds.some((g) => g && g.id === env.REQUIRED_GUILD_ID)) return fail("Join the server first", JOIN_MSG, 403, joinButton(env));
  }
  if (!existing && !prior && !accepted) {
    const nonce = randomId(24);
    const [, moved] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO terms_asks (r, discord_id, username, nonce, code_hash, created_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM requests WHERE r = ?1 AND status = 'pending')
        ON CONFLICT (r) DO UPDATE SET discord_id = excluded.discord_id, username = excluded.username, nonce = excluded.nonce,
          code_hash = excluded.code_hash, created_at = excluded.created_at`)
        .bind(req.r, user.id, username, nonce, await termsCodeHash(code), Date.now()),
      env.DB.prepare("UPDATE requests SET status = 'terms', discord_id = ? WHERE r = ? AND status = 'pending'").bind(user.id, req.r),
    ]);
    if (moved.meta && moved.meta.changes) return termsAskPage(200, state, username, nonce);
    // Another load of this page got there first (the code read twice): as that one left it.
    return (await signInPage(env, await signInRequest(env, state), webApp, { code })) || page(400, "Something went wrong", "Go back to FAFO and try again.", webApp ? backToWeb(webApp) : "");
  }
  return finishSignIn(env, ctx, url.origin, req.r, "pending", user.id, username, webApp, { existing, prior });
}

const signInRequest = (env, state) => env.DB.prepare("SELECT * FROM requests WHERE state = ?").bind(state).first();

// A sign-in that failed: the request says so (if it's still at `from`), and the page shows it.
async function signInFail(env, r, from, webApp, title, msg, statusCode = 403, extra = "") {
  await env.DB.prepare("UPDATE requests SET status = 'error', error = ? WHERE r = ? AND status = ?").bind(msg, r, from).run();
  return page(statusCode, title, msg, extra + (webApp ? backToWeb(webApp) : ""));
}

// "Join the server first" (REQUIRED_GUILD_ID): what the app shows too (the request's error), and the page's Join FAFO's ACO
// button to REQUIRED_GUILD_INVITE, only an https Discord invite (discord.gg/… or discord.com/invite/…), else no button.
const JOIN_MSG = "You need to be a member of FAFO's ACO server on Discord to get a key. Join it, then click Continue with Discord in FAFO again.";
const inviteUrl = (env) => {
  const u = String(env.REQUIRED_GUILD_INVITE || "").trim();
  return /^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]{2,32}$/.test(u) ? u : "";
};
const joinButton = (env) => {
  const u = inviteUrl(env);
  return (u ? `<p class="go"><a class="join" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Join FAFO's ACO</a></p>` : "") +
    `<p class="small">Already joined? Go back to FAFO and click Continue with Discord again.</p>`;
};

// The page for a sign-in past Discord's step, as its status has it (the callback loaded again, or the terms form sent for a
// sign-in that isn't at the terms any more), or null for one still waiting for Discord ('pending'). One at the terms whose
// form was just sent (a double click: Accept and continue and Decline take its ask first) waits for that press's outcome.
// One at the terms shows the form, and who signed in, only to the browser Discord sent back (`proof`: the callback's code,
// or the form's nonce; termsOwned), and anyone else a page that says to finish there (termsElsewhere).
async function signInPage(env, req, webApp, proof = null) {
  const back = webApp ? backToWeb(webApp) : "";
  for (let tries = 0; ; tries++) {
    // A request waiting for the seller lasts as long as the app waits for it (reloading its page later isn't "expired").
    if (req && req.status === "review" && Date.now() - req.created_at <= REVIEW_TTL_MS) return page(200, "Request sent", "The seller will review your request.", back);
    if (!req || Date.now() - req.created_at > REQUEST_TTL_MS) {
      return page(400, "This sign-in expired", "Go back to FAFO and click Continue with Discord again.", back);
    }
    if (req.status === "issued") return webApp
      ? page(200, "You're all set", "FAFO has your key. Go back to it: your master password opens your vault there, or you choose one if you're new.", back)
      : page(200, "You're all set", "Go back to FAFO. It has your key.");
    if (req.status === "terms") {
      const ask = await env.DB.prepare("SELECT username, nonce, code_hash FROM terms_asks WHERE r = ?").bind(req.r).first();
      if (ask) return (await termsOwned(ask, proof)) ? termsAskPage(200, req.state, ask.username, ask.nonce) : termsElsewhere(back);
      if (tries >= TERMS_SETTLE_TRIES) return page(400, "Something went wrong", "Go back to FAFO and click Continue with Discord again.", back);
      await new Promise((ok) => setTimeout(ok, 250));
      req = await signInRequest(env, req.state);
      continue;
    }
    // "Join the server first" loaded again (someone back from joining): the same page, with its Join button.
    if (req.status === "error" && req.error === JOIN_MSG) return page(403, "Join the server first", JOIN_MSG, joinButton(env) + back);
    if (req.status !== "pending") return page(400, "Something went wrong", req.error || "Go back to FAFO and try again.", back);
    return null;
  }
}
const TERMS_SETTLE_TRIES = 20;   // 5 seconds

// What a sign-in comes to once the user may have a key: their key back, a request for the seller (approval on), a new key
// (approval off), or why not. The callback for anyone but a new user, and Accept and continue for a new user (the same
// pages and statuses, from a request at `from`: 'pending' or 'terms'). `known` is what the callback already read.
async function finishSignIn(env, ctx, origin, r, from, discordId, username, webApp, known = null) {
  const fail = (title, msg, statusCode = 403) => signInFail(env, r, from, webApp, title, msg, statusCode);
  // Accounts that already have a key always get it straight back. A denial stands even
  // if approval is turned off later.
  const existing = known ? known.existing : await env.DB.prepare("SELECT discord_id FROM licenses WHERE discord_id = ?").bind(discordId).first();
  if (!existing) {
    const prior = known ? known.prior : await env.DB.prepare("SELECT status FROM applications WHERE discord_id = ?").bind(discordId).first();
    if (prior && prior.status === "denied") return fail("Request declined", DECLINED_MSG);
  }
  if (approvalOn(env) && !existing) {
    const app = await ensureApplication(env, ctx, origin, discordId, username);
    if (app.status === "denied") return fail("Request declined", DECLINED_MSG);
    if (app.status === "pending") {
      await env.DB.prepare("UPDATE requests SET status = 'review', discord_id = ? WHERE r = ? AND status = ?").bind(discordId, r, from).run();
      if (webApp) return page(200, "Request sent", "The seller approves new accounts by hand. Once you're approved, FAFO goes on by itself, even if you close it and come back later.", backToWeb(webApp));
      return page(200, "Request sent", "The seller will review your request. Once it's approved, FAFO activates by itself if it's waiting, or click Continue with Discord in FAFO again.");
    }
  }

  const lic = await issueLicense(env, ctx, discordId, username, !approvalOn(env));
  if (lic.revoked_at) {
    const app = await env.DB.prepare("SELECT status FROM applications WHERE discord_id = ?").bind(discordId).first();
    return app && app.status === "denied" ? fail("Request declined", DECLINED_MSG) : fail("License turned off", REVOKED_MSG);
  }
  await env.DB.prepare("UPDATE requests SET status = 'issued', discord_id = ? WHERE r = ? AND status = ?").bind(discordId, r, from).run();
  const keyHtml = `<p class="small">Your license key, in case you need it later:</p><p class="key">${esc(lic.license_key)}</p>`;
  if (webApp) return page(200, "You're all set", "Go back to FAFO: your master password opens your vault there, or you choose one if you're new. It keeps your profiles and cards private.", backToWeb(webApp) + keyHtml);
  return page(200, "You're all set", "Go back to FAFO. It activates by itself in a few seconds.", keyHtml);
}

// ---- Terms of Service (2026-11-17) -----------------------------------------------------
// FAFO's terms (src/terms.js, word for word as the owner posted them in FAFO's Discord), which a new user accepts after
// Continue with Discord and before their request reaches the seller (or, with approval off, before their key). Each
// acceptance is kept once per Discord account, the first one, with its version (terms_accepts), and the seller sees it on
// the request (reviewMessage, the review page, /admin/applications), or with approval off on the new key's notice
// (issueLicense) and /admin/licenses.
const TERMS_FORM_MAX = 2048;
const TERMS_DECLINED_MSG = "You need to accept FAFO's Terms of Service to get a key. Click Continue with Discord in FAFO to start again.";
const TERMS_CSS = `  main.terms{max-width:640px}
  .tos-short{margin:18px 0 4px;padding:12px 14px;border-left:3px solid #4a9dff;border-radius:8px;background:#07102b;color:#e6ecff;font-size:15px}
  .tos-short strong{color:#9cc7ff}
  .tos h3{margin:22px 0 6px;color:#e6ecff} .tos h3 .n{color:#4a9dff;font-variant-numeric:tabular-nums}
  .tos p,.tos li{font-size:15px} .tos ul{margin:0 0 12px;padding-left:22px;color:#b9c6ea} .tos li{margin:0 0 6px}
  .tos-end{margin-top:20px;color:#e6ecff}
  form.tos-form{margin-top:22px;padding-top:18px;border-top:1px solid #2a3f7a}
  label.tos-agree{display:flex;align-items:flex-start;gap:10px;font-size:15px;color:#e6ecff;cursor:pointer}
  label.tos-agree input{flex:none;width:18px;height:18px;margin:2px 0 0}
  form.tos-form .row button{flex:1} button:disabled{opacity:.45;cursor:not-allowed}
  form.tos-form button.no{background:transparent;border:1px solid #c4372f;color:#ff8a80}
  @media (max-width:420px){form.tos-form .row{flex-direction:column}}
`;
// "2026-11-13" as "November 13, 2026": the version a stored acceptance was for.
const termsVersionText = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "")
  ? new Date(v + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" }) : String(v || "");
// The line the seller sees on a request whose user accepted the terms; "" for one from before them.
const termsLine = (t) => t ? `Accepted the Terms of Service (${termsVersionText(t.version)} version) on ${etWhen(t.accepted_at)}` : "";
const termsOf = (env, discordId) => env.DB.prepare("SELECT version, accepted_at FROM terms_accepts WHERE discord_id = ?").bind(discordId).first();

// The terms themselves: "In short", each section ("01 — The service") with its paragraphs or list, and the last line.
function termsHTML() {
  const sec = (s) => `<h3><span class="n">${esc(s.n)}</span> — ${esc(s.title)}</h3>`
    + (s.list ? `<ul>${s.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : [].concat(s.text || []).map((x) => `<p>${esc(x)}</p>`).join(""));
  return `<p class="tos-short"><strong>In short:</strong> ${esc(TERMS.short)}</p>
<div class="tos">${TERMS.sections.map(sec).join("\n")}</div>
<p class="tos-end">${esc(TERMS.end)}</p>`;
}
const termsPage = (statusCode, extra = "") => page(statusCode, TERMS.title, "Effective " + TERMS.effective, termsHTML() + extra, "terms", TERMS_CSS);

// The terms with the form a new user's sign-in waits on: tick the box, then Accept and continue (off until ticked; the
// server checks the box anyway), or Decline (an outline, so the one bright button under the box isn't the one that ends
// the sign-in). `err` is shown above the box, which then takes the focus, so the page opens scrolled to it (the terms are
// long). `nonce` goes with the form, as only this page has it (signInPage). The form goes once: a browser shows the page
// of the last request it sent, so a second press (a double click or tap) would show the outcome as a sign-in loaded again
// tells it, without the key (approval off) or the fuller text. Not by turning the button off when it's pressed, which
// would leave `action` out of what's sent (so a Decline with the box ticked would read as an accept). Free again when the
// page is shown again from the browser's cache, and after 10 seconds (a stopped or failed send).
function termsAskPage(statusCode, state, username, nonce, err = "") {
  return termsPage(statusCode, `
<p class="small">Signed in as @${esc(username)}</p>
<form class="tos-form" method="post" action="/discord/terms">
<input type="hidden" name="state" value="${esc(state)}">
<input type="hidden" name="nonce" value="${esc(nonce)}">
${err ? `<p class="err" id="tos-err" role="alert">${esc(err)}</p>\n` : ""}<label class="tos-agree"><input type="checkbox" name="agree" value="1" id="tos-agree"${err ? ' aria-invalid="true" aria-describedby="tos-err" autofocus' : ""}><span>I've read and agree to FAFO's Terms of Service</span></label>
<div class="row"><button class="ok" type="submit" name="action" value="accept" id="tos-accept">Accept and continue</button><button class="no" type="submit" name="action" value="decline">Decline</button></div>
<p class="hint">This sign-in lasts ${REQUEST_TTL_MS / 60000} minutes from when you clicked Continue with Discord in FAFO. Without accepting the terms you can't get a key.</p>
</form>
<script>(function(){var c=document.getElementById("tos-agree"),a=document.getElementById("tos-accept"),s=false;function f(){a.disabled=!c.checked;}c.addEventListener("change",f);c.form.addEventListener("submit",function(e){if(s){e.preventDefault();return;}s=true;setTimeout(function(){s=false;},10000);});window.addEventListener("pageshow",function(){s=false;f();});f();})();</script>`);
}

// Discord's code as the terms step keeps it: hashed, only to know the page loaded again is the browser that came back.
const termsCodeHash = (code) => sha256Hex("terms-code:" + code);
// Whether the request comes from the browser Discord sent back with this ask: the callback's code, or the form's nonce.
async function termsOwned(ask, proof) {
  if (!proof) return false;
  if (proof.nonce && ask.nonce && await sameText(String(proof.nonce), ask.nonce)) return true;
  return !!(proof.code && ask.code_hash && await sameText(await termsCodeHash(proof.code), ask.code_hash));
}
// For anyone else at a sign-in waiting on the terms: no name, no form, nothing changed.
const termsElsewhere = (back) => page(403, "Finish where you signed in", "Accept the terms on the page Discord opened, in the browser where you signed in with Discord. Or go back to FAFO and click Continue with Discord again.", back);

// GET /terms: the terms for anyone to read, with no form.
function termsRead() {
  const res = termsPage(200);
  res.headers.set("cache-control", "public, max-age=300");
  return res;
}

// GET /discord/terms (the address a page after the terms form shows, entered again or opened from history): no state, so
// nothing about the sign-in.
const notAllowed = (allow, msg = "") => { const res = page(405, "Not allowed", msg); res.headers.set("allow", allow); return res; };

// POST /discord/terms {state, nonce, agree, action}: the terms page's form. Accept and continue with the box ticked keeps
// the acceptance (the first one stays) and goes on as the callback does for a new user (finishSignIn); without the box, the
// terms again (400). Decline ends the sign-in. Only with the ask's nonce, which only the page Discord sent the user back
// to has: the state alone (whoever started the sign-in knows it) gets termsElsewhere, with no name, and changes nothing.
// Each takes the sign-in's ask first, in the same D1 batch as the acceptance, so a double click finishes it once (the
// second press waits for the first's outcome). A sign-in no longer at the terms (done, waiting for the seller, failed,
// expired) gets its page as the callback would show it. The state and the nonce are never logged.
async function termsPost(request, env, ctx, url) {
  const text = await cappedBody(request, TERMS_FORM_MAX).catch(() => null);
  if (text === null) return page(413, "Something went wrong", "Go back to FAFO and click Continue with Discord again.");
  const form = new URLSearchParams(text);
  const state = form.get("state") || "", nonce = form.get("nonce") || "", decline = form.get("action") === "decline", agree = !!form.get("agree");
  const webApp = webAppOf(state), back = webApp ? backToWeb(webApp) : "", proof = { nonce };
  const req = state ? await signInRequest(env, state) : null;
  const expired = () => page(400, "This sign-in expired", "Go back to FAFO and click Continue with Discord again.", back);
  const outcome = async () => (await signInPage(env, await signInRequest(env, state), webApp, proof)) || expired();
  if (!req || req.status !== "terms" || Date.now() - req.created_at > REQUEST_TTL_MS) return (await signInPage(env, req, webApp, proof)) || expired();
  const ask = await env.DB.prepare("SELECT username, nonce FROM terms_asks WHERE r = ?").bind(req.r).first();
  if (!ask) return outcome();   // another press took it: its outcome
  if (!(await termsOwned(ask, proof))) return termsElsewhere(back);
  const now = Date.now();
  if (decline) {
    const taken = await env.DB.prepare("DELETE FROM terms_asks WHERE r = ? AND nonce = ? RETURNING r").bind(req.r, ask.nonce).first();
    if (!taken) return outcome();
    await env.DB.prepare("UPDATE requests SET status = 'error', error = ? WHERE r = ? AND status = 'terms'").bind(TERMS_DECLINED_MSG, req.r).run();
    return page(200, "Terms not accepted", TERMS_DECLINED_MSG, back);
  }
  if (!agree) return termsAskPage(400, state, ask.username, ask.nonce, "Tick the box to accept the terms.");
  const [, taken] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO terms_accepts (discord_id, username, version, accepted_at)
      SELECT discord_id, username, ?2, ?3 FROM terms_asks WHERE r = ?1 AND nonce = ?4
      ON CONFLICT (discord_id) DO NOTHING`).bind(req.r, TERMS.version, now, ask.nonce),
    env.DB.prepare("DELETE FROM terms_asks WHERE r = ? AND nonce = ? RETURNING discord_id, username").bind(req.r, ask.nonce),
  ]);
  const took = taken.results[0];
  if (!took) return outcome();
  return finishSignIn(env, ctx, url.origin, req.r, "terms", took.discord_id, took.username, webApp);
}

async function exchangeCode(env, code, redirectUri) {
  const r = await fetch(discordApi(env) + "/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!r.ok) { console.error("token exchange", r.status, await r.text()); return null; }
  const t = await r.json();
  return t && t.access_token || null;
}

async function discordGet(env, path, token) {
  const r = await fetch(discordApi(env) + path, { headers: { authorization: "Bearer " + token } });
  if (!r.ok) { console.error("discord", path, r.status); return null; }
  return r.json();
}

// The same Discord account always gets the same key.
async function issueLicense(env, ctx, discordId, username, notify) {
  const existing = await env.DB.prepare("SELECT * FROM licenses WHERE discord_id = ?").bind(discordId).first();
  if (existing) {
    if (existing.username !== username) {
      await env.DB.prepare("UPDATE licenses SET username = ? WHERE discord_id = ?").bind(username, discordId).run();
    }
    return existing;
  }
  const key = newKey();
  const [ins] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO licenses (discord_id, username, license_key, key_hash, issued_at) VALUES (?, ?, ?, ?, ?)")
      .bind(discordId, username, key, await keyHash(key), Date.now()),
    env.DB.prepare("UPDATE list_state SET version = version + 1 WHERE id = 1"),
  ]);
  // With approval off there's no request for the seller to see the Terms of Service on: the notice says when they accepted
  // them (written before this, by Accept and continue's batch), as a request would; nothing new for anyone else.
  if (notify && ins.meta && ins.meta.changes) {
    ctx.waitUntil((async () => {
      const terms = await termsOf(env, discordId);
      await webhookPost(env, { content: `🔑 New FAFO license issued to **@${md(username)}** (Discord ID ${discordId}).` + (terms ? "\n" + termsLine(terms) : "") });
    })().catch(() => {}));
  }
  return env.DB.prepare("SELECT * FROM licenses WHERE discord_id = ?").bind(discordId).first();
}

async function status(env, r) {
  if (!validId(r)) return json({ status: "unknown" }, 404);
  const row = await env.DB.prepare(
    `SELECT q.status, q.error, q.created_at, l.username, l.license_key, l.revoked_at, a.status AS app_status
     FROM requests q
     LEFT JOIN licenses l ON l.discord_id = q.discord_id
     LEFT JOIN applications a ON a.discord_id = q.discord_id
     WHERE q.r = ?`
  ).bind(r).first();
  const ttl = row && row.status === "review" ? REVIEW_TTL_MS : REQUEST_TTL_MS;
  if (!row || Date.now() - row.created_at > ttl) return json({ status: "unknown" }, 404);
  // At the terms (2026-11-17), it's still the sign-in the app waits for: every app version keeps waiting on pending.
  if (row.status === "pending" || row.status === "terms") return json({ status: "pending" });
  if ((row.status === "issued" || row.status === "review") && row.license_key && !row.revoked_at) {
    return json({ status: "issued", username: row.username, key: row.license_key, list: await signedList(env) }, 200, { "cache-control": "no-store" });
  }
  if (row.status === "review") {
    if (row.app_status === "denied") return json({ status: "error", error: DECLINED_MSG });
    if (row.license_key) return json({ status: "error", error: REVOKED_MSG });
    return json({ status: "review", error: REVIEW_MSG });
  }
  return json({ status: "error", error: row.error || REVOKED_MSG });
}

// ---- approval ------------------------------------------------------------------------

// One request per Discord account, posted to the owner's channel once. If that post never
// made it (Discord rate limit or outage), the next sign-in by the same account posts it again.
async function ensureApplication(env, ctx, origin, discordId, username) {
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO applications (discord_id, username, review_token, created_at) VALUES (?, ?, ?, ?)"
  ).bind(discordId, username, randomId(24), Date.now()).run();
  const app = await env.DB.prepare("SELECT * FROM applications WHERE discord_id = ?").bind(discordId).first();
  if ((res.meta && res.meta.changes) || (app.status === "pending" && !app.webhook_message_id)) {
    ctx.waitUntil((async () => {
      const id = await webhookPost(env, { content: reviewMessage(origin, app, await termsOf(env, discordId)) });
      if (id) await env.DB.prepare("UPDATE applications SET webhook_message_id = ? WHERE discord_id = ?").bind(id, discordId).run();
    })().catch((e) => console.error("webhook", e)));
  }
  return app;
}

// `terms`: the user's acceptance of the Terms of Service (terms_accepts), a line of its own; none on requests from before them.
function reviewMessage(origin, app, terms = null) {
  const who = `**@${md(app.username)}** · Discord ID ${app.discord_id} · account created ${day(accountCreated(app.discord_id))}`
    + (terms ? "\n" + termsLine(terms) : "");
  const link = `${origin}/review/${app.discord_id}?t=${app.review_token}`;
  if (app.status === "approved") return `✅ **Approved** · ${who}\n[Change decision](${link})`;
  if (app.status === "denied") return `⛔ **Denied** · ${who}\n[Change decision](${link})`;
  return `📝 **New FAFO key request** from ${who}\n[Review: approve or deny](${link})`;
}

async function review(request, env, ctx, url, discordId) {
  const app = /^\d{5,25}$/.test(discordId)
    ? await env.DB.prepare("SELECT * FROM applications WHERE discord_id = ?").bind(discordId).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!app || !(await sameText(t, app.review_token))) return page(404, "Request not found", "This review link isn't valid.");

  let done = "";
  if (action === "approve" || action === "deny") {
    await decide(env, ctx, app, action, url.origin);
    done = action === "approve" ? "Approved. The key is issued." : "Denied.";
  }
  const [cur, terms] = await Promise.all([env.DB.prepare("SELECT * FROM applications WHERE discord_id = ?").bind(discordId).first(), termsOf(env, discordId)]);
  const label = { pending: "Waiting for your decision", approved: "Approved", denied: "Denied" }[cur.status] || cur.status;
  const lic = cur.status === "approved"
    ? await env.DB.prepare("SELECT license_key FROM licenses WHERE discord_id = ? AND revoked_at IS NULL").bind(discordId).first() : null;
  const keyBlock = lic ? `<p class="small">License key:</p><p class="key" id="key">${esc(lic.license_key)}</p>
     <button class="copy" type="button" onclick="navigator.clipboard.writeText(document.getElementById('key').textContent).then(()=>{this.textContent='Copied'})">Copy key</button>` : "";
  const btn = (a, text, cls) => `<form method="post"><input type="hidden" name="t" value="${esc(t)}"><input type="hidden" name="action" value="${a}"><button class="${cls}" type="submit">${text}</button></form>`;
  return page(200, "Key request", done || label,
    `<p class="who">@${esc(cur.username)}</p>
     <p class="small">Discord ID ${esc(cur.discord_id)}<br>Account created ${day(accountCreated(cur.discord_id))}<br>Requested ${esc(etWhen(cur.created_at))}${terms ? "<br>" + esc(termsLine(terms)) : ""}</p>
     ${done ? `<p class="small">Status: ${esc(label)}</p>` : ""}
     ${keyBlock}
     <div class="row">${cur.status !== "approved" ? btn("approve", "Approve", "ok") : ""}${cur.status !== "denied" ? btn("deny", "Deny", "no") : ""}</div>`);
}

// Approving issues the key (or turns a denied one back on); denying turns off any key it had.
async function decide(env, ctx, app, action, origin) {
  const now = Date.now(), id = app.discord_id;
  const lic = await env.DB.prepare("SELECT revoked_at FROM licenses WHERE discord_id = ?").bind(id).first();
  const bump = env.DB.prepare("UPDATE list_state SET version = version + 1 WHERE id = 1");
  if (action === "approve") {
    await env.DB.prepare("UPDATE applications SET status = 'approved', decided_at = ? WHERE discord_id = ?").bind(now, id).run();
    if (!lic) await issueLicense(env, ctx, id, app.username, false);
    else if (lic.revoked_at) await env.DB.batch([env.DB.prepare("UPDATE licenses SET revoked_at = NULL WHERE discord_id = ?").bind(id), bump]);
  } else {
    await env.DB.prepare("UPDATE applications SET status = 'denied', decided_at = ? WHERE discord_id = ?").bind(now, id).run();
    if (lic && !lic.revoked_at) await env.DB.batch([env.DB.prepare("UPDATE licenses SET revoked_at = ? WHERE discord_id = ?").bind(now, id), bump]);
  }
  if (app.webhook_message_id) {
    const [cur, terms] = await Promise.all([env.DB.prepare("SELECT * FROM applications WHERE discord_id = ?").bind(id).first(), termsOf(env, id)]);
    ctx.waitUntil(webhookEdit(env, app.webhook_message_id, { content: reviewMessage(origin, cur, terms) }).catch(() => {}));
  }
}

// ---- owner's Discord channel ---------------------------------------------------------

// The owner's Discord user IDs from NOTIFY_USER_ID, the only people a post ever pings.
const notifyIds = (env) => [...new Set(String(env.NOTIFY_USER_ID || "").split(/[\s,]+/).filter((id) => /^\d{15,22}$/.test(id)))];

// `file` ({name, text, type}) is sent as an attachment on the message (type defaults to text/plain).
// `file` is one attachment or a list of them (Discord takes up to 10 per message).
// Each new post starts by @mentioning NOTIFY_USER_ID, if set. Edits (webhookEdit) mention no one, so a
// decision doesn't ping again, and a message already at Discord's 2000 characters goes without it.
async function webhookPost(env, payload, file) {
  if (!env.DISCORD_WEBHOOK_URL) return null;
  const u = new URL(env.DISCORD_WEBHOOK_URL);
  u.searchParams.set("wait", "true");
  const ids = notifyIds(env), content = String(payload.content || "");
  const ping = ids.map((id) => `<@${id}>`).join(" ") + " ";
  const notify = ids.length > 0 && ping.length + content.length <= 2000;
  const body = JSON.stringify({ ...payload, ...(notify && { content: ping + content }), flags: SUPPRESS_EMBEDS,
    allowed_mentions: notify ? { parse: [], users: ids } : { parse: [] } });
  const files = !file ? [] : Array.isArray(file) ? file : [file];
  const send = () => {
    if (!files.length) return fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body });
    const form = new FormData();
    form.append("payload_json", body);
    files.forEach((f, i) => form.append(`files[${i}]`, new Blob([f.text], { type: f.type || "text/plain" }), f.name));
    return fetch(u, { method: "POST", body: form });
  };
  let r = await send();
  if (r.status === 429) {
    // Discord limits how often a webhook can post; wait as long as it asks (briefly) and try once more.
    const wait = Number((await r.json().catch(() => ({}))).retry_after) || 1;
    if (wait <= 10) { await new Promise((ok) => setTimeout(ok, wait * 1000)); r = await send(); }
  }
  if (!r.ok) { console.error("webhook post", r.status, await r.text()); return null; }
  const m = await r.json().catch(() => null);
  return m && m.id || null;
}

async function webhookEdit(env, messageId, payload) {
  const u = new URL(env.DISCORD_WEBHOOK_URL);
  u.pathname = u.pathname.replace(/\/+$/, "") + "/messages/" + messageId;
  const r = await fetch(u, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...payload, flags: SUPPRESS_EMBEDS, allowed_mentions: { parse: [] } }),
  });
  if (!r.ok) console.error("webhook edit", r.status, await r.text());
}

const md = (s) => String(s).replace(/([\\*_~`|>\[\]()])/g, "\\$1");

// Files posted to the channel are named after the buyer and the store (the owner's request, 2026-10-09): Kim-target-aycd.json.
// The buyer's part is the name they sent with, else their Discord name, accents taken off, as letters, digits and hyphens,
// else license-XXXX; the store's is its name the same way, in lower case (pokemon-center). Batches (POST /submissions) and
// Interests sent on their own (POST /interests/send) name them alike.
const asciiOf = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const slugOf = (t) => asciiOf(t).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
const buyerSlug = (name, username, last4) => slugOf(name) || slugOf(username) || `license-${last4}`;
// Who sent it, by their Discord name (the owner, 2026-12-12: "with any submission, the name should be the same as the discord
// name"; shown mockups, "yes build the discord name change"): batches, Interests sent on their own and pulls go by the
// license's Discord username, whatever was typed in FAFO, and only a key made by hand (no Discord name) by the name typed.
// `bold` is the message's name (@username, or the typed name), `slug` the files' (a Discord name as written, its underscores
// and dots kept: sam_sample-costco-…; a typed one as buyerSlug writes it). The typed name is still kept in D1 as before
// (older FAFOs match their sends to batches by it).
const discordSlug = (u) => asciiOf(u).replace(/[^A-Za-z0-9._]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 32);
const sentBy = (username, name, last4) => username && discordSlug(username)
  ? { bold: "@" + username, slug: discordSlug(username), typed: false }
  : { bold: name || "", slug: buyerSlug(name, "", last4), typed: true };
const storeSlug = (store) => asciiOf(store).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "store";
// A store's ticked SKUs (Interests) go as two files, one after the other, the same SKUs in the same order (the owner,
// 2026-11-20, with a screenshot of Sirrendrr-target-skus.txt: "add another sku list labeled Valor. Must have a comma after
// each sku. Like this 88897899,89444931,…,1012363468", then "Label the original sku list Shikari Sku"): Shikari's, one SKU
// a line with CRLF between, as the one list was before (Kim-target-shikari-skus.txt, named Kim-target-skus.txt until then),
// and Valor's, all on one line with a comma between each and none after the last, as the owner's example
// (Kim-target-valor-skus.txt). `stem` is the buyer and the store, as the store's other files have them.
const skuFiles = (stem, skus) => [
  { name: `${stem}-shikari-skus.txt`, text: skus.join("\r\n"), type: "text/plain" },
  { name: `${stem}-valor-skus.txt`, text: skus.join(","), type: "text/plain" },
];

// ---- signed key list -------------------------------------------------------------

// Same format as licenses.json on GitHub. Re-signed only after a change, and each new
// list gets a later `issued` time than the last, so the app never mistakes it for a
// stale copy.
async function signedList(env) {
  for (let tries = 0; tries < 4; tries++) {
    const s = await env.DB.prepare("SELECT * FROM list_state WHERE id = 1").first();
    if (s.body && s.built_version >= s.version) return { body: s.body, sig: s.sig };
    const [v, rows] = await env.DB.batch([
      env.DB.prepare("SELECT version, issued_ms FROM list_state WHERE id = 1"),
      env.DB.prepare("SELECT key_hash FROM licenses WHERE revoked_at IS NULL ORDER BY issued_at"),
    ]);
    const version = v.results[0].version;
    const issuedMs = Math.max(Date.now(), v.results[0].issued_ms + 1);
    const body = JSON.stringify({ v: 1, issued: new Date(issuedMs).toISOString(), keys: rows.results.map((x) => ({ h: x.key_hash })) });
    const sig = await sign(env, body);
    await env.DB.prepare(
      "UPDATE list_state SET body = ?, sig = ?, built_version = ?, issued_ms = ? WHERE id = 1 AND built_version < ? AND issued_ms < ?"
    ).bind(body, sig, version, issuedMs, version, issuedMs).run();
  }
  const s = await env.DB.prepare("SELECT body, sig FROM list_state WHERE id = 1").first();
  return { body: s.body, sig: s.sig };
}

let signingKey = null;
async function sign(env, text) {
  signingKey = signingKey || await crypto.subtle.importKey(
    "jwk", JSON.parse(env.LICENSE_SIGNING_KEY), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

// ---- slots ---------------------------------------------------------------------------
//
// Each store has its own slot limit (2026-11-18, the owner: "Each retailer should have their own slot request. Example:
// Costco --- 10, Pokemon Center --- 15, Target --- 30", then "the 20 slots cap should be per store"): how many slots a
// license can have switched on at once at Target, at Pokémon Center and at Costco (SLOT_STORES), DEFAULT_SLOT_LIMIT (20)
// at each until the owner approves more. A store's number is its row in slot_store_limits, else the license's one number
// from before (slot_limits: the owner chose that buyers they'd raised keep it at each store), else the default. A request
// asks for a number per store, or one total from a FAFO before 1.9.158, and the owner approves a number per store.

const SLOT_MAX = 500;
const SLOT_REQUESTS_PER_DAY = 3;
const SLOT_STORES = ["target", "pokemoncenter", "costco"];
const slotDefault = (env) => Math.max(1, Math.floor(Number(env.DEFAULT_SLOT_LIMIT || 20)) || 20);
// Keys made by hand are on the signed list on GitHub, not in this database.
const GH_LICENSE_URL = "https://raw.githubusercontent.com/dolamv-coder/profile-vault-updates/main/licenses.json";
const GH_LICENSE_PUB = { kty: "EC", crv: "P-256", x: "GjzaSqmKaFThaxR29wozcPQcaifNz3hZKgzGK9fWNec", y: "v1TXigdCJwtUiUgGUvt9BR6p_mTC3Bk-gy9u6u_bEmk" };
let ghList = null;   // {at, keys: Map(hash -> exp)}

async function ghListHas(env, hash) {
  if (!ghList || Date.now() - ghList.at > 10 * 60 * 1000) {
    try {
      const list = await (await fetch(env.GH_LICENSE_URL || GH_LICENSE_URL)).json();
      const pub = env.GH_LICENSE_PUB ? JSON.parse(env.GH_LICENSE_PUB) : GH_LICENSE_PUB;
      const k = await crypto.subtle.importKey("jwk", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      const sig = Uint8Array.from(atob(list.sig), (c) => c.charCodeAt(0));
      if (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, sig, new TextEncoder().encode(list.body))) {
        ghList = { at: Date.now(), keys: new Map((JSON.parse(list.body).keys || []).map((e) => [e.h, e.exp || ""])) };
      }
    } catch (e) { console.error("github license list", e); }
  }
  if (!ghList) return null;   // couldn't be read, and no copy yet: unknown (falsy, so a key is refused as before)
  if (!ghList.keys.has(hash)) return false;
  const exp = ghList.keys.get(hash);
  return !exp || new Date(exp) > new Date();
}

// The license key the app sent, if it's a valid one from either list; "unknown" for one that isn't in this database while
// the list of keys made by hand can't be read (GET /premium and /interests answer 503 for it, so the app keeps its last
// answer rather than taking it for no license).
async function readLicense(request, env) {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") || "");
  const norm = m ? m[1].toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (!/^PVLT[A-Z0-9]{16}$/.test(norm)) return null;
  const hash = await keyHash(norm);
  const row = await env.DB.prepare("SELECT discord_id, username, revoked_at FROM licenses WHERE key_hash = ?").bind(hash).first();
  if (row) return row.revoked_at ? null : { hash, last4: norm.slice(-4), discordId: row.discord_id, username: row.username };
  const on = await ghListHas(env, hash);
  return on === null ? "unknown" : on ? { hash, last4: norm.slice(-4), discordId: null, username: null } : null;
}
const GH_LIST_DOWN = "the list of keys made by hand can't be read just now";

// The license key the app sent, if it's a valid one from either list (an unknown one is refused).
async function slotLicense(request, env) {
  const lic = await readLicense(request, env);
  return lic === "unknown" ? null : lic;
}

// A license's slot limits: `base` (its one number from before 2026-11-18, else the default), each store's (its own row,
// else base), their sum (`total`) and the smallest of them (`limit`), which is what FAFO before 1.9.158 is given. That FAFO
// reads one limit across every store and lets the buyer set each store's cap, so given the sum it would let them switch on
// that many at one store and submit them (nothing here counts a batch's slots per store): 40 at Target where the owner
// allows 20, 150 for a buyer raised to 50 before (the review of 1.9.158). The smallest keeps every store within its own
// limit until that FAFO updates, and is never below what it had before unless the owner approved a store lower.
async function storeLimits(env, hash) {
  const [one, own] = await env.DB.batch([
    env.DB.prepare("SELECT slot_limit FROM slot_limits WHERE key_hash = ?").bind(hash),
    env.DB.prepare("SELECT store, slot_limit FROM slot_store_limits WHERE key_hash = ?").bind(hash),
  ]);
  const base = one.results.length ? one.results[0].slot_limit : slotDefault(env);
  const stores = Object.fromEntries(SLOT_STORES.map((k) => [k, base]));
  for (const r of own.results) if (SLOT_STORES.includes(r.store)) stores[r.store] = r.slot_limit;
  const vals = SLOT_STORES.map((k) => stores[k]);
  return { base, stores, limit: Math.min(...vals), total: vals.reduce((n, v) => n + v, 0) };
}
// A request's numbers per store (slot_request_stores), in SLOT_STORES' order; none for a request from before 2026-11-18
// whose review page wasn't opened since.
const slotRowsOrder = (rows) => [...rows].sort((a, b) => SLOT_STORES.indexOf(a.store) - SLOT_STORES.indexOf(b.store));
const requestStores = async (env, id) =>
  slotRowsOrder((await env.DB.prepare("SELECT store, current_limit, requested, granted FROM slot_request_stores WHERE request_id = ?").bind(id).all()).results);
const slotRequestOut = (q, rows) => q ? { id: q.id, status: q.status, requested: q.requested, granted: q.granted, created_at: q.created_at, decided_at: q.decided_at,
  ...(rows && rows.length ? { stores: Object.fromEntries(rows.map((r) => [r.store, { current: r.current_limit, requested: r.requested, granted: r.granted ?? null }])) } : {}) } : null;
// "Target 30 · Pokémon Center 25 · Costco 20", from each row's `pick`.
const slotNumbers = (rows, pick) => rows.map((r) => `${accountStoreName(r.store)} ${pick(r)}`).join(" · ");
// A request that raises no store asked for one total: a FAFO before 1.9.158 does, as did every request before 2026-11-18.
const slotTotalAsk = (rows) => !rows.some((r) => r.requested > r.current_limit);
// What a request that asked for one total asked, in words (the channel's **bold**, or the review page's <strong>): a request
// from before 2026-11-18, when a license had one limit, or one from an older FAFO since. The first's rows were made later
// (slotRequestRows), so their limits don't add up to the one it was asked from (slot_requests.current_limit), as a request
// made since does (it keeps their sum there). An older FAFO's request says the one limit that FAFO showed: the smallest
// store's (storeLimits).
const slotTotalWords = (q, rows, b) => rows.reduce((n, r) => n + r.current_limit, 0) !== q.current_limit
  ? `asked for ${b(q.requested)} slots, from ${q.current_limit}, before each store had its own limit`
  : `asked for ${b(q.requested)} slots in total, from ${Math.min(...rows.map((r) => r.current_limit))} (an older FAFO asks for one number for every store)`;
// A number of slots as the app sends it (a whole number, or its digits as text); NaN for anything else.
const slotNumber = (v) => typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,6}\s*$/.test(v) ? Number(v) : NaN;

async function slotLimit(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const [last, lastRows] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM slot_requests WHERE key_hash = ? ORDER BY created_at DESC LIMIT 1").bind(lic.hash),
    env.DB.prepare(`SELECT store, current_limit, requested, granted FROM slot_request_stores
      WHERE request_id = (SELECT id FROM slot_requests WHERE key_hash = ? ORDER BY created_at DESC LIMIT 1)`).bind(lic.hash),
  ]);
  const out = slotRequestOut(last.results[0], slotRowsOrder(lastRows.results));
  // A monthly plan's slots (payments): 10, or 25 with the extra 15, which the buyer adds in Invoice rather than asking (while
  // the plan is offered; without it, only a subscription still going has them: planSlots). One number, as before 1.9.158.
  const plan = await planSlots(env, lic.hash).catch((e) => { console.error("billing", e); return null; });
  // `discord`: the name batches go by (sentBy), which page 1.9.170's Submit window shows in place of its Your name box; null
  // for a key made by hand.
  const discord = sentBy(lic.username, "", lic.last4).typed ? null : lic.username;
  if (plan) return json({ limit: plan, request: out, canRequest: false, plan: "monthly", discord }, 200, { "cache-control": "no-store" });
  const { limit, stores, base } = await storeLimits(env, lic.hash);
  return json({ limit, stores, base, request: out, canRequest: !!env.DISCORD_WEBHOOK_URL, discord }, 200, { "cache-control": "no-store" });
}

async function slotRequest(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  // A monthly plan's slots: its extra 15 are added in Invoice, or, with the plan no longer offered (2026-11-12), they're
  // what that plan has until it ends.
  const plan = await planSlots(env, lic.hash).catch(() => null);
  if (plan) return json({ error: monthlyOffered(env) ? "Add 15 slots in Invoice" : `Your monthly plan has ${plan} slots` }, 409);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "requests aren't set up" }, 503);
  const b = await request.json().catch(() => ({}));
  const cur = await storeLimits(env, lic.hash);
  let rows;
  if (b && b.stores && typeof b.stores === "object" && !Array.isArray(b.stores)) {
    // Page 1.9.158+: the number wanted at each store, from its limit now up to SLOT_MAX; one left out keeps its limit.
    rows = [];
    for (const k of SLOT_STORES) {
      const has = cur.stores[k], name = accountStoreName(k), v = b.stores[k];
      const n = v == null ? has : slotNumber(v);
      if (!Number.isInteger(n)) return json({ error: `Put a whole number of slots for ${name}.` }, 400);
      if (n < has) return json({ error: `${name}'s limit is ${has} now: ask for ${has} or more there.` }, 400);
      if (n > has && n > SLOT_MAX) return json({ error: `Ask for at most ${SLOT_MAX} slots at ${name}.` }, 400);
      rows.push({ store: k, current_limit: has, requested: n, granted: null });
    }
    if (slotTotalAsk(rows)) return json({ error: `Ask for more than its limit at one store at least (now ${slotNumbers(rows, (r) => r.current_limit)}).` }, 400);
  } else {
    // A FAFO before 1.9.158 asks for one total: more than the one limit it shows (`limit`, the smallest store's), and at most
    // SLOT_MAX, the most a store can have and so the most that FAFO can be given. Kept with each store asking for its limit
    // now, so the owner chooses each store's number on the review page.
    const n = Math.floor(Number(b && b.requested));
    if (!(n > cur.limit && n <= SLOT_MAX)) return json({ error: `Ask for more than ${cur.limit} slots, and at most ${SLOT_MAX}.` }, 400);
    rows = SLOT_STORES.map((k) => ({ store: k, current_limit: cur.stores[k], requested: cur.stores[k], granted: null, total: n }));
  }
  const pending = await env.DB.prepare("SELECT * FROM slot_requests WHERE key_hash = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1").bind(lic.hash).first();
  if (pending) return json({ status: "pending", request: slotRequestOut(pending, await requestStores(env, pending.id)) });
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM slot_requests WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= SLOT_REQUESTS_PER_DAY) return json({ error: "too many requests today" }, 429);
  const q = {
    id: randomId(12), key_hash: lic.hash, key_last4: lic.last4,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60),
    discord_id: lic.discordId, username: lic.username,
    // The sums over the stores, for older FAFOs and /admin (slotTotalWords tells a request made since by them); a total
    // asked for by an older FAFO is that total.
    current_limit: cur.total, requested: rows[0].total || rows.reduce((n, r) => n + r.requested, 0),
    note: String(b.note || "").replace(/\s+/g, " ").trim().slice(0, 300),
    status: "pending", review_token: randomId(24), created_at: now,
  };
  rows = rows.map(({ total, ...r }) => r);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO slot_requests (id, key_hash, key_last4, name, discord_id, username, current_limit, requested, note, status, review_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(q.id, q.key_hash, q.key_last4, q.name, q.discord_id, q.username, q.current_limit, q.requested, q.note, q.review_token, q.created_at),
    ...rows.map((r) => env.DB.prepare("INSERT INTO slot_request_stores (request_id, store, current_limit, requested) VALUES (?, ?, ?, ?)").bind(q.id, r.store, r.current_limit, r.requested)),
  ]);
  ctx.waitUntil((async () => {
    const id = await webhookPost(env, { content: slotMessage(url.origin, q, rows) });
    if (id) await env.DB.prepare("UPDATE slot_requests SET webhook_message_id = ? WHERE id = ?").bind(id, q.id).run();
  })().catch((e) => console.error("webhook", e)));
  return json({ status: "pending", request: slotRequestOut(q, rows) });
}

// The channel's message: who, then each store's number asked for ("Target 20 → **30** · Pokémon Center 20 → **25** · Costco
// stays 20"), or the total an older FAFO asked for, the note, and the review link. Edited when the owner decides.
function slotMessage(origin, q, rows) {
  const who = [q.name ? `**${md(q.name)}**` : "", q.username ? `@${md(q.username)}` : "", `license …${q.key_last4}`].filter(Boolean).join(" · ");
  const link = `${origin}/slots/review/${q.id}?t=${q.review_token}`;
  const per = rows && rows.length > 0;
  const head = q.status === "approved" ? `✅ **Approved: ${per && rows.every((r) => r.granted != null) ? slotNumbers(rows, (r) => r.granted) : `${q.granted} slots`}**`
    : q.status === "denied" ? "⛔ **Slot request denied**" : "🎟️ **More slots requested**";
  const asked = !per ? `${q.current_limit} → ${q.requested} slots`
    : slotTotalAsk(rows) ? `A${slotTotalWords(q, rows, (n) => `**${n}**`).slice(1)}${q.status === "pending" ? ": you choose each store's when you approve" : ""}`
    : rows.map((r) => r.requested > r.current_limit ? `${accountStoreName(r.store)} ${r.current_limit} → **${r.requested}**` : `${accountStoreName(r.store)} stays ${r.current_limit}`).join(" · ");
  return `${head} · ${who}\n${asked}${q.note ? `\n> ${md(q.note)}` : ""}\n[${q.status === "pending" ? "Review: approve or deny" : "Change decision"}](${link})`;
}

// A request's rows per store, made the first time a request from before 2026-11-18 (one number across every store) is
// opened: each store's limit now as its current one and what it asks for while it waits; once decided, the one limit it
// was asked from (what denying it puts back), and an approved one's number at each store (what that approval gave every
// store).
async function slotRequestRows(env, q) {
  const rows = await requestStores(env, q.id);
  if (rows.length) return rows;
  const lim = q.status === "pending" ? await storeLimits(env, q.key_hash) : null;
  await env.DB.batch(SLOT_STORES.map((k) => {
    const cur = lim ? lim.stores[k] : q.current_limit;
    return env.DB.prepare("INSERT OR IGNORE INTO slot_request_stores (request_id, store, current_limit, requested, granted) VALUES (?, ?, ?, ?, ?)")
      .bind(q.id, k, cur, cur, q.status === "approved" ? q.granted : null);
  }));
  return requestStores(env, q.id);
}

async function slotReview(request, env, ctx, url, id) {
  const q = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM slot_requests WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  const typed = {};
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
    for (const k of SLOT_STORES) { const v = form && form.get("n_" + k); if (v != null) typed[k] = String(v).trim().slice(0, 12); }
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!q || !(await sameText(t, q.review_token))) return page(404, "Request not found", "This review link isn't valid.");

  let rows = await slotRequestRows(env, q);
  let done = "", err = "";
  if (action === "approve") {
    // A number per store, each from 1 to SLOT_MAX; anything else changes nothing (a page opened before 2026-11-18 sends one
    // `amount`, which isn't enough to go on).
    const n = Object.fromEntries(SLOT_STORES.map((k) => [k, /^\d{1,6}$/.test(typed[k] || "") ? Number(typed[k]) : NaN]));
    if (!SLOT_STORES.every((k) => n[k] >= 1 && n[k] <= SLOT_MAX)) err = `Choose between 1 and ${SLOT_MAX} slots at each store.`;
    else {
      const now = Date.now();
      await env.DB.batch([
        ...SLOT_STORES.map((k) => env.DB.prepare(`INSERT INTO slot_store_limits (key_hash, store, slot_limit, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (key_hash, store) DO UPDATE SET slot_limit = excluded.slot_limit, updated_at = excluded.updated_at`).bind(q.key_hash, k, n[k], now)),
        env.DB.prepare("UPDATE slot_requests SET status = 'approved', granted = ?, decided_at = ? WHERE id = ?").bind(SLOT_STORES.reduce((s, k) => s + n[k], 0), now, q.id),
        ...SLOT_STORES.map((k) => env.DB.prepare("UPDATE slot_request_stores SET granted = ? WHERE request_id = ? AND store = ?").bind(n[k], q.id, k)),
      ]);
      done = `Approved. Their limits are now ${slotNumbers(SLOT_STORES.map((k) => ({ store: k })), (r) => n[r.store])}.`;
    }
  } else if (action === "deny") {
    const now = Date.now();
    // Taking back an approval puts each store's limit back where it was before this request. Whether it was approved is
    // read inside the batch (a transaction), not from q: an Approve pressed at the same moment in another tab or on another
    // device can commit after q was read, and its numbers would stay on a request that says Denied (the review of 1.9.158).
    const res = await env.DB.batch([
      env.DB.prepare(`INSERT INTO slot_store_limits (key_hash, store, slot_limit, updated_at)
        SELECT ?, store, current_limit, ? FROM slot_request_stores
        WHERE request_id = ? AND EXISTS (SELECT 1 FROM slot_requests WHERE id = ? AND status = 'approved')
        ON CONFLICT (key_hash, store) DO UPDATE SET slot_limit = excluded.slot_limit, updated_at = excluded.updated_at`).bind(q.key_hash, now, q.id, q.id),
      env.DB.prepare("UPDATE slot_requests SET status = 'denied', granted = NULL, decided_at = ? WHERE id = ?").bind(now, q.id),
      env.DB.prepare("UPDATE slot_request_stores SET granted = NULL WHERE request_id = ?").bind(q.id),
    ]);
    done = res[0].meta.changes > 0 ? `Denied. Their limits are back to ${slotNumbers(rows, (r) => r.current_limit)}.` : "Denied.";
  }
  const cur = await env.DB.prepare("SELECT * FROM slot_requests WHERE id = ?").bind(q.id).first();
  if (done) rows = await requestStores(env, q.id);
  if (done && cur.webhook_message_id) ctx.waitUntil(webhookEdit(env, cur.webhook_message_id, { content: slotMessage(url.origin, cur, rows) }).catch(() => {}));
  const approved = cur.status === "approved", total = slotTotalAsk(rows);
  const label = { pending: "Waiting for your decision", approved: `Approved: ${slotNumbers(rows, (r) => r.granted ?? r.requested)}`, denied: "Denied" }[cur.status] || cur.status;
  const who = [cur.name, cur.username ? "@" + cur.username : ""].filter(Boolean).join(" · ") || "No name given";
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  // Each store: its limit (now, while it waits; before the request, once decided), what was asked there, and a box for the
  // number to allow, starting at what was asked (what was approved, once approved), or what was typed when it was refused.
  const line = (r) => {
    const name = accountStoreName(r.store), up = !total && r.requested > r.current_limit;
    const value = err && typed[r.store] != null ? typed[r.store] : approved && r.granted != null ? r.granted : r.requested;
    return `<tr><th scope="row">${esc(name)}</th><td>${r.current_limit}</td><td${up ? ' class="up"' : ""}>${total ? "–" : r.requested}</td>`
      + `<td><input type="number" id="n_${r.store}" name="n_${r.store}" min="1" max="${SLOT_MAX}" step="1" value="${esc(value)}" required aria-label="${esc(name)}: slots to allow"></td></tr>`;
  };
  const css = `table.lim{margin:18px 0 4px;font-size:15px}
  table.lim thead{display:table-header-group} table.lim tr{display:table-row;border:0}
  table.lim th,table.lim td{display:table-cell;padding:8px 6px;border-bottom:1px solid #1c2c5c;vertical-align:middle}
  table.lim thead th{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#8090b8;border-bottom-color:#2a3f7a;text-align:right}
  table.lim thead th:first-child,table.lim tbody th{text-align:left} table.lim tbody th{font-weight:600;color:#e6ecff;overflow-wrap:anywhere}
  table.lim th:first-child{padding-left:0} table.lim td:last-child,table.lim th:last-child{padding-right:0}
  table.lim td{color:#b9c6ea;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums} table.lim td.up{color:#5fd39a;font-weight:600}
  table.lim input[type=number]{width:5.5em;margin:0;padding:8px 10px;font-size:16px;text-align:right}`;
  return page(200, "Slot request", err || done || label,
    `<p class="who">${esc(who)}</p>
     <p class="small">License …${esc(cur.key_last4)}<br>Requested ${esc(etWhen(cur.created_at))}</p>
     ${cur.note ? `<p class="small">“${esc(cur.note)}”</p>` : ""}
     ${total ? `<p class="small">They ${slotTotalWords(cur, rows, (n) => `<strong>${n}</strong>`)}. Choose each store's below.</p>` : ""}
     <form method="post" class="stack">${hidden}
       <table class="lim"><thead><tr><th scope="col">Store</th><th scope="col">${cur.status === "pending" ? "Now" : "Before"}</th><th scope="col">Asked</th><th scope="col">Allow</th></tr></thead>
       <tbody>${rows.map(line).join("")}</tbody></table>
       <div class="row"><button class="ok" type="submit" name="action" value="approve">${approved ? "Change amounts" : "Approve"}</button>${cur.status !== "denied" ? `<button class="no" type="submit" name="action" value="deny" formnovalidate>Deny</button>` : ""}</div>
     </form>`, false, css);
}

// ---- submissions -----------------------------------------------------------------------
//
// From app 1.9.52 the Submit page sends each batch in plain text, posted to the owner's channel as
// files they open directly: from 1.9.53 one profiles .csv per store (the owner's columns) and that
// store's logins as email:password lines in a .txt; 1.9.52 sends one .csv in Orbit's Export → CSV
// columns. Since 2026-10-06 each store's profiles go out as AYCD JSON (the owner's choice), and since 2026-10-09
// also as a Shikari CSV made from its .csv once accounts are assigned (shikariCsv); the .csv itself, read here to
// give out accounts and make the AYCD list for apps before 1.9.87, isn't posted. Since 2026-11-13 (page 1.9.147, the
// owner's request: buyers on their own accounts no longer send their inbox access on Discord themselves) each store's
// slots on the buyer's own accounts also bring their inboxes' access, one email:app password line per inbox (kind
// "imap"), posted as <buyer>-<store>-imap.txt; Costco's go in its logins file instead, email:::password:::imap
// email:::app password a line (2026-11-19, costcoLogins). Full card numbers, CVVs, and store and email passwords pass
// through here and sit in the channel. The owner chose this. Nothing is kept here but who sent how many slots.
//
// Older apps seal each batch with the owner's collecting key from Orbit (Settings → Password and
// sharing), so for them the worker and Discord only see ciphertext. The owner downloads that .txt
// and opens it with Import in Orbit.

const SUBMISSIONS_PER_HOUR = 30;
const SUBMISSION_MAX_CHARS = 4_000_000;     // well under Discord's attachment limit
const SUBMISSION_MAX_FILES = 80;            // four per store: profiles, AYCD, logins and inbox access (1.9.147)
// A store's inbox access (page 1.9.147): one email:app password line per inbox, an address and a password as the
// owner's accounts take them (an address at most 254 characters, a password at most 200, on one line). The address is
// what comes before the first colon: no spaces or colons, one @, and after it a dot with something on either side; the
// password has something but spaces in it. Line breaks at the end are fine. All checked in steps that each read the text
// once, never with a regex that backtracks: a request can carry megabytes, and the first version's
// /(\r?\n)+$/ took 13 seconds over 160 KB of line breaks followed by a letter (the review of 1.9.147). The text's length
// is checked before it's split, and each line's before it's read.
const IMAP_EMAIL_MAX = 254, IMAP_PW_MAX = 200;
const IMAP_EMAIL = /^[^\s@:]+@[^\s@:]+$/;
// An inbox's address, as a mail server takes it to sign in: no spaces or colons, one @, and after it a dot with something
// on either side, 254 characters at most (POST /inbox/test checks it too, 1.9.149). Its length is checked first, by the
// caller here and by itself there.
const imapAddrOk = (email) => {
  if (email.length < 3 || email.length > IMAP_EMAIL_MAX) return false;
  const dot = email.indexOf(".", email.indexOf("@") + 2);
  return IMAP_EMAIL.test(email) && dot > 0 && dot < email.length - 1;
};
const imapLineOk = (x) => {
  const c = x.indexOf(":");
  if (c < 1 || c > IMAP_EMAIL_MAX || x.length - c - 1 > IMAP_PW_MAX) return false;
  const email = x.slice(0, c), pw = x.slice(c + 1);
  return imapAddrOk(email) && /\S/.test(pw) && !/[\r\n\u2028\u2029]/.test(pw);
};
const imapOk = (text, slots) => {
  let end = text.length;
  while (end > 0 && text[end - 1] === "\n") { end--; if (end > 0 && text[end - 1] === "\r") end--; }
  // At most a line per slot, each at most an address, a colon and a password, with a CRLF between.
  if (end > slots * (IMAP_EMAIL_MAX + IMAP_PW_MAX + 3)) return false;
  const lines = text.slice(0, end).split(/\r?\n/);
  return lines.length <= slots && lines.every(imapLineOk);
};
const SUBMIT_KEY_OFFERS_PER_DAY = 3;

const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const toB64u = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// A P-256 public key as the app writes it (raw point, base64url), and its key ID as the app
// shows it: the first 4 bytes of its SHA-256, as XXXX-XXXX.
async function collectKey(pub) {
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(pub || "")) return null;
  let raw;
  try { raw = fromB64u(pub); } catch { return null; }
  if (raw.length !== 65 || raw[0] !== 4 || toB64u(raw) !== pub) return null;
  try { await crypto.subtle.importKey("raw", raw, { name: "ECDH", namedCurve: "P-256" }, true, []); } catch { return null; }
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  const hex = Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  // The key ID is short enough to read aloud; the fingerprint is long enough that no one can make
  // a different key that matches it.
  return { pub, keyId: hex.slice(0, 4) + "-" + hex.slice(4, 8), fingerprint: hex.slice(0, 32).match(/.{4}/g).join(" ") };
}

const activeSubmitKey = (env) => env.DB.prepare("SELECT * FROM submit_keys WHERE status = 'active' ORDER BY decided_at DESC LIMIT 1").first();

async function submitKeyGet(env, url) {
  const active = env.DISCORD_WEBHOOK_URL ? await activeSubmitKey(env) : null;
  const out = { pub: active ? active.pub : null, keyId: active ? active.key_id : null };
  if (active) out.fingerprint = (await collectKey(active.pub)).fingerprint;
  // Lets the owner's Orbit say whether its own key is waiting for them in Discord.
  const mine = url.searchParams.get("pub");
  if (mine) {
    const row = await env.DB.prepare("SELECT status FROM submit_keys WHERE pub = ? ORDER BY created_at DESC LIMIT 1").bind(mine).first();
    out.mine = row ? row.status : null;
  }
  return json(out, 200, { "cache-control": "no-store" });
}

async function submitKeyPost(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const b = await request.json().catch(() => ({}));
  const k = await collectKey(String(b.pub || ""));
  if (!k) return json({ error: "that isn't a collecting key" }, 400);
  const latest = await env.DB.prepare("SELECT * FROM submit_keys WHERE pub = ? ORDER BY created_at DESC LIMIT 1").bind(k.pub).first();
  if (latest && latest.status === "active") return json({ status: "active", keyId: k.keyId });
  if (latest && latest.status === "pending") {
    if (!latest.webhook_message_id) ctx.waitUntil(postSubmitKey(env, url.origin, latest));
    return json({ status: "pending", keyId: k.keyId });
  }
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submit_keys WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= SUBMIT_KEY_OFFERS_PER_DAY) return json({ error: "too many tries today" }, 429);
  const row = {
    id: randomId(12), pub: k.pub, key_id: k.keyId, key_hash: lic.hash, key_last4: lic.last4,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), username: lic.username,
    status: "pending", review_token: randomId(24), created_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO submit_keys (id, pub, key_id, key_hash, key_last4, name, username, status, review_token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).bind(row.id, row.pub, row.key_id, row.key_hash, row.key_last4, row.name, row.username, row.review_token, row.created_at).run();
  ctx.waitUntil(postSubmitKey(env, url.origin, row));
  return json({ status: "pending", keyId: k.keyId });
}

async function postSubmitKey(env, origin, row) {
  try {
    const id = await webhookPost(env, { content: submitKeyMessage(origin, row) });
    if (id) await env.DB.prepare("UPDATE submit_keys SET webhook_message_id = ? WHERE id = ?").bind(id, row.id).run();
  } catch (e) { console.error("webhook", e); }
}

function submitKeyMessage(origin, k) {
  const who = [k.name ? `**${md(k.name)}**` : "", k.username ? `@${md(k.username)}` : "", `license …${k.key_last4}`].filter(Boolean).join(" · ");
  const link = `${origin}/submit/review/${k.id}?t=${k.review_token}`;
  const head = {
    active: `✅ **Submissions now arrive here, encrypted for key ${k.key_id}**`,
    denied: `⛔ **Key ${k.key_id} refused**`,
    replaced: `↩️ **Key ${k.key_id} replaced by a newer one**`,
  }[k.status] || `🔑 **Receive submissions here with key ${k.key_id}?**`;
  const note = k.status === "pending" ? "\nOnly confirm if the key ID and fingerprint on the review page match your own FAFO (Settings → Password and sharing)." : "";
  return `${head}\nOffered by ${who}${note}\n[${k.status === "pending" ? "Review: confirm or refuse" : "Change decision"}](${link})`;
}

async function submitKeyReview(request, env, ctx, url, id) {
  const k = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM submit_keys WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!k || !(await sameText(t, k.review_token))) return page(404, "Key not found", "This review link isn't valid.");

  let done = "";
  const now = Date.now();
  const touched = [];
  if (action === "confirm" && k.status !== "active") {
    const { results: old } = await env.DB.prepare("SELECT * FROM submit_keys WHERE status = 'active'").all();
    await env.DB.batch([
      env.DB.prepare("UPDATE submit_keys SET status = 'replaced', decided_at = ? WHERE status = 'active'").bind(now),
      env.DB.prepare("UPDATE submit_keys SET status = 'active', decided_at = ? WHERE id = ?").bind(now, k.id),
    ]);
    touched.push(...old.map((o) => o.id), k.id);
    done = "Confirmed. Submissions now come to your channel, and only the FAFO with this key can open them.";
  } else if (action === "deny" && k.status !== "denied") {
    await env.DB.prepare("UPDATE submit_keys SET status = 'denied', decided_at = ? WHERE id = ?").bind(now, k.id).run();
    touched.push(k.id);
    done = k.status === "active" ? "Stopped. FAFO won't send submissions to your channel until you confirm a key again." : "Refused.";
  }
  for (const tid of touched) {
    const row = await env.DB.prepare("SELECT * FROM submit_keys WHERE id = ?").bind(tid).first();
    if (row.webhook_message_id) ctx.waitUntil(webhookEdit(env, row.webhook_message_id, { content: submitKeyMessage(url.origin, row) }).catch(() => {}));
  }
  const cur = await env.DB.prepare("SELECT * FROM submit_keys WHERE id = ?").bind(k.id).first();
  const label = { pending: "Waiting for you", active: "In use: submissions are encrypted for this key", denied: "Refused", replaced: "Replaced by a newer key" }[cur.status] || cur.status;
  const who = [cur.name, cur.username ? "@" + cur.username : "", "license …" + cur.key_last4].filter(Boolean).join(" · ");
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (action, text, cls) => `<form method="post">${hidden}<button class="${cls}" type="submit" name="action" value="${action}">${esc(text)}</button></form>`;
  return page(200, "Collecting key", done || label,
    `<p class="small" style="margin-top:8px">Key ID</p><p class="key">${esc(cur.key_id)}</p>
     <p class="small" style="margin-top:8px">Fingerprint</p><p class="key" style="font-size:15px">${esc((await collectKey(cur.pub)).fingerprint)}</p>
     <p class="small">Only confirm if the key ID and fingerprint match the ones in your own FAFO, under Settings → Password and sharing. Submissions are encrypted for it, and only the FAFO that has this key can open them.</p>
     <p class="small">Offered by ${esc(who)}<br>${esc(new Date(cur.created_at).toISOString().replace("T", " ").slice(0, 16))} UTC${done ? `<br>Status: ${esc(label)}` : ""}</p>
     <div class="row">${cur.status !== "active" ? btn("confirm", cur.status === "pending" ? "Confirm" : "Use this key", "ok") : ""}${cur.status !== "denied" ? btn("deny", cur.status === "active" ? "Stop using it" : "Refuse", "no") : ""}</div>`);
}

// Pokémon Center checks out with just an email, which each of its slots' AYCD profiles carries, so its logins file isn't
// posted (the owner's request, 2026-10-07: "a login:password is not required"). It's still made here: assignAccounts
// counts its lines to find where the assigned rows start. A file is the store's by the key its profiles file came with
// (app 1.9.58+), or by the store's name.
const isPokemonCenterFile = (f, files) => {
  const key = f.storeKey || (files.find((x) => x.kind === "profiles" && x.store === f.store) || {}).storeKey || "";
  const plain = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return [key.replace(/^other:/, ""), f.store].some((x) => /^pokemon ?cent(er|re)$/.test(plain(x)));
};
// Costco's slots go out as a HayhaAIO 2.0 file in place of the Shikari CSV (2026-11-18, the owner's request: hayhaFromCsv),
// and as a Stellar AIO profile list in place of their AYCD list (2026-12-12: stellarFromCsv), beside its logins, which carry
// its inbox access since 2026-11-19 (costcoLogins). A file is Costco's by its profiles file's key (page 1.9.148+ sends
// "costco"), or by the store's name.
const isCostcoFile = (f, files) => {
  const key = f.storeKey || (files.find((x) => x.kind === "profiles" && x.store === f.store) || {}).storeKey || "";
  return [key.replace(/^other:/, ""), f.store].some((x) => String(x).trim().toLowerCase() === "costco");
};
// A Costco profiles file's .Hayha text, with the app's own AYCD list for its rows when it sent one.
const costcoHayha = (f, files) => {
  const a = files.find((x) => x.kind === "aycd" && x.store === f.store && x.storeKey === f.storeKey);
  return hayhaFromCsv(f.text, a && a.app ? a.list : null);
};
// What goes to the channel in a Costco AYCD list's place: the Stellar text of its store's slots CSV, with that list's own
// values when the app sent it. The CSV is the profiles file right after the list (the request puts each store's list just
// before its CSV, as assignAccounts relies on), so two groups with one store name and key (an app before 1.9.58 with
// Costco and a store typed "Costco", which send no list) each get their own.
const costcoStellar = (a, files) => {
  const next = files[files.indexOf(a) + 1];
  const p = next && next.kind === "profiles" ? next : files.find((x) => x.kind === "profiles" && x.store === a.store && x.storeKey === a.storeKey);
  return stellarFromCsv(p ? p.text : "", a.app ? a.list : null);
};
// Beside the Stellar file, a Valor profile group of the same Costco slots CSV (2026-12-29, the owner: "Add these to Valor
// bot Orbit Request"), as <buyer>-costco-profile-valor.json: the same store's slots CSV (the profiles file by the Stellar
// file's AYCD entry) with that list's own values when the app sent it, through valorFromCsv (Export profiles → Valor's toValor).
const costcoValor = (a, files) => {
  const next = files[files.indexOf(a) + 1];
  const p = next && next.kind === "profiles" ? next : files.find((x) => x.kind === "profiles" && x.store === a.store && x.storeKey === a.storeKey);
  return valorFromCsv(p ? p.text : "", a.app ? a.list : null);
};
// A mailbox, as the page's mailboxKey reads one: lower case, its +tag off, and at Gmail its dots off, googlemail.com being
// gmail.com, so a login made with a dot or +tag version of an inbox's address finds that inbox. indexOf and split only.
const mailboxKey = (email) => {
  const e = String(email).trim().toLowerCase(), at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at), dom = e.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus >= 0) local = local.slice(0, plus);
  if (dom === "googlemail.com") dom = "gmail.com";
  if (dom === "gmail.com") local = local.split(".").join("");
  return local + "@" + dom;
};
// Costco's logins file as the owner's bot takes it (2026-11-19, the owner, with a screenshot of a batch's costco-logins.txt:
// "change costco-logins to email:::password:::imapemail:::apppassword format"; they chose to drop Costco's imap file): a line
// per slot with a login, in the same order, `<login email>:::<password>:::<inbox email>:::<app password>`, the inbox's two
// fields empty when the slot has none. Page 1.9.159+ writes it so (`fmt: "imap4"`), and it goes as sent, but for a line
// without ":::" (one assignAccounts added, email:password). From an older page each email:password line (the email before
// the first colon, the password the rest) takes the first line of its store's imap file (1.9.147–1.9.158) whose email is
// the login's mailbox (mailboxKey), else none. Its own line breaks stay (CRLF from pages). A request can carry megabytes,
// so it's read once with indexOf, never a regex that backtracks, and only the first SLOT_MAX lines with something on them
// (a store's slots at most) are rewritten: the rest stay as they came, so a text of many short lines can't make one many
// times its size.
const costcoLogins = (f, files) => {
  // Its store's group: the profiles file before it (logins follow their store's profiles), else the first by name.
  let i = files.indexOf(f), p = null;
  while (--i >= 0 && !p) if (files[i].kind === "profiles" && files[i].store === f.store) p = files[i];
  p = p || files.find((x) => x.kind === "profiles" && x.store === f.store);
  const imap = p ? files.find((x) => x.kind === "imap" && x.store === p.store && x.storeKey === p.storeKey) : null;
  // The imap file passed imapOk: each line email:app password, at most a line per slot.
  const inbox = new Map();
  if (imap) for (const line of imap.text.split("\n")) {
    const x = line.endsWith("\r") ? line.slice(0, -1) : line, c = x.indexOf(":");
    if (c < 1) continue;
    const k = mailboxKey(x.slice(0, c));
    if (!inbox.has(k)) inbox.set(k, `${x.slice(0, c)}:::${x.slice(c + 1)}`);
  }
  const t = f.text, four = f.fmt === "imap4";
  let out = "", pos = 0, n = 0;
  while (pos <= t.length) {
    let nl = t.indexOf("\n", pos);
    if (nl < 0) nl = t.length;
    const end = nl > pos && t[nl - 1] === "\r" ? nl - 1 : nl, x = t.slice(pos, end);
    if (n < SLOT_MAX && x.trim() && !(four && x.includes(":::"))) {
      n++;
      const c = x.indexOf(":"), email = c < 0 ? x : x.slice(0, c);
      out += `${email}:::${c < 0 ? "" : x.slice(c + 1)}:::${inbox.get(mailboxKey(email)) || ":::"}`;
    } else {
      if (x.trim()) n++;
      out += x;
    }
    out += t.slice(end, nl + 1);
    pos = nl + 1;
  }
  return out;
};
// The files that go to the channel: Pokémon Center's logins file and Costco's imap file stay here (its inbox access is in its
// logins file).
const postedFile = (f, files) => !(f.kind === "logins" && isPokemonCenterFile(f, files)) && !(f.kind === "imap" && isCostcoFile(f, files));

async function submission(request, env, url, ctx) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  if (Number(request.headers.get("content-length") || 0) > SUBMISSION_MAX_CHARS + 20000) return json({ error: "too large" }, 413);
  const text = await request.text();
  if (text.length > SUBMISSION_MAX_CHARS + 20000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  // App 1.9.53 and later send `files`: each store's profiles as CSV in the owner's columns, and its
  // logins (email:password lines); page 1.9.147+ also its inbox access (`imap`, email:app password lines), and 1.9.159+
  // Costco's inbox access in its logins file instead (`fmt: "imap4"`, costcoLogins). 1.9.52 sends one `csv`; older apps
  // send a sealed code. The first two need no key.
  const given = Array.isArray(b.files) ? b.files : null;
  const csv = given === null && typeof b.csv === "string" ? b.csv : null;
  let code = "", keyId, files = null;
  if (given !== null) {
    if (!given.length || given.length > SUBMISSION_MAX_FILES) return json({ error: "files" }, 400);
    files = [];
    for (const f of given) {
      const store = String(f && f.store || "").replace(/\s+/g, " ").trim().slice(0, 40);
      const kind = f && f.kind, t = f && typeof f.text === "string" ? f.text : "";
      if (!store || !t.trim() || (kind !== "profiles" && kind !== "logins" && kind !== "aycd" && kind !== "imap")) return json({ error: "files" }, 400);
      if (kind === "profiles" && !/^\uFEFF?profile_name,/.test(t)) return json({ error: "that isn't a slots CSV" }, 400);
      // App 1.9.58+: the store's key, and how many of its slots (the rows right after the ones with a
      // login) are on Use Assigned Account, to get accounts from the owner's list.
      const storeKey = typeof f.storeKey === "string" && /^([a-z0-9]{2,24}|other:[^\r\n]{1,40})$/.test(f.storeKey) ? f.storeKey : "";
      const assigned = kind === "profiles" && storeKey ? Math.min(SLOT_MAX, Math.max(0, Math.floor(Number(f.assigned)) || 0)) : 0;
      // Page 1.9.159+: a Costco logins file already in email:::password:::imap email:::app password lines (costcoLogins).
      files.push({ store, kind, text: t, storeKey, assigned, ...(kind === "logins" && f.fmt === "imap4" ? { fmt: "imap4" } : {}) });
    }
    if (!files.some((f) => f.kind === "profiles")) return json({ error: "files" }, 400);
    if (files.reduce((n, f) => n + f.text.length, 0) > SUBMISSION_MAX_CHARS) return json({ error: "too large" }, 413);
    // Each store's AYCD list goes just before its CSV: the app's (1.9.87+), when it has an entry for every
    // row, or one made from the CSV.
    const out = [], imap = [], same = (x, f) => x.store === f.store && x.storeKey === f.storeKey;
    for (const f of files) {
      const twins = (kind) => files.filter((x) => x.kind === kind && same(x, f)).length;
      if (f.kind === "aycd") {
        if (twins("aycd") > 1 || twins("profiles") !== 1) return json({ error: "files" }, 400);
        continue;
      }
      // A store's inbox access (page 1.9.147): one at most, for a store the batch has profiles for, every line
      // email:app password, no more lines than that store's slots (one per inbox, however many slots share it).
      if (f.kind === "imap") {
        if (twins("imap") > 1 || twins("profiles") !== 1) return json({ error: "files" }, 400);
        const p = files.find((x) => x.kind === "profiles" && same(x, f));
        if (!imapOk(f.text, parseCsv(p.text).length - 1)) return json({ error: "files" }, 400);
        imap.push(f);
        continue;
      }
      if (f.kind === "profiles") {
        const rows = parseCsv(f.text).length - 1, sent = files.find((x) => x.kind === "aycd" && same(x, f));
        if (rows > SLOT_MAX) return json({ error: "files" }, 400);
        const list = sent ? aycdList(sent.text, rows) : aycdFromCsv(f.text);
        if (!list) return json({ error: "that isn't an AYCD list for those slots" }, 400);
        // `app`: the list is the app's own (1.9.87+), whose name on card and Only one checkout Costco's Hayha and Stellar files
        // take (Stellar's its card type too).
        out.push({ store: f.store, kind: "aycd", list, storeKey: f.storeKey, assigned: 0, app: !!sent });
      }
      out.push(f);
    }
    // Each inbox access file goes right after its store's profiles CSV and the logins file that follows it, so the store's
    // files stay together (and a logins file assignAccounts adds goes before it, right after the CSV).
    for (const f of imap) {
      let at = out.findIndex((x) => x.kind === "profiles" && same(x, f)) + 1;
      if (out[at] && out[at].kind === "logins" && out[at].store === f.store) at++;
      out.splice(at, 0, f);
    }
    files = out;
    keyId = "CSV";
  } else if (csv !== null) {
    if (!/^\uFEFF?profile_name,/.test(csv) || csv.length > SUBMISSION_MAX_CHARS) return json({ error: "that isn't a slots CSV" }, 400);
    keyId = "CSV";
  } else {
    code = String(b.code || "");
    if (!/^PVSUB1\.[A-Za-z0-9_-]{80,100}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$/.test(code) || code.length > SUBMISSION_MAX_CHARS) return json({ error: "that isn't a sealed submission" }, 400);
    const active = await activeSubmitKey(env);
    if (!active) return json({ error: "no collecting key" }, 409);
    // Sealed for an older key: the owner couldn't open it with the key they use now.
    if (b.keyId !== active.key_id) return json({ error: "key changed", pub: active.pub, keyId: active.key_id }, 409);
    keyId = active.key_id;
  }
  const slots = Math.floor(Number(b.slots));
  if (!(slots >= 1 && slots <= SLOT_MAX)) return json({ error: "slots" }, 400);
  // `seller` (app 1.9.53+): how many of the store's slots ask the owner to assign an account.
  const stores = (Array.isArray(b.stores) ? b.stores : []).slice(0, 40)
    .map((x) => {
      const n = Math.floor(Number(x && x.n)) || 0;
      return { name: String(x && x.name || "").replace(/\s+/g, " ").trim().slice(0, 40), n, seller: Math.min(n, Math.max(0, Math.floor(Number(x && x.seller)) || 0)) };
    })
    .filter((x) => x.name && x.n > 0);
  // The app sends the same batch id when it retries, so a batch whose answer got lost isn't posted twice.
  const batch = /^[A-Za-z0-9_-]{16,40}$/.test(b.batch || "") ? b.batch : randomId(12);
  const seen = await env.DB.prepare(`SELECT s.key_hash, s.webhook_message_id, r.status AS review FROM submissions s
    LEFT JOIN submission_reviews r ON r.id = s.id WHERE s.id = ?`).bind(batch).first();
  if (seen) {
    if (seen.key_hash !== lic.hash) return json({ error: "batch id taken" }, 409);
    return seen.webhook_message_id ? json({ ok: true, id: batch, duplicate: true, ...(seen.review ? { review: seen.review } : {}) }) : json({ error: "still sending" }, 425);
  }
  // Payments: a buyer who isn't paid up can't send (402, before anything is recorded or posted).
  // A billing error (D1) never stops a batch.
  const refused = await billingGate(env, ctx, lic, b, files).catch((e) => { console.error("billing", e); return null; });
  if (refused) return refused;
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 3600 * 1000).first();
  if (recent && recent.n >= SUBMISSIONS_PER_HOUR) return json({ error: "too many submissions this hour" }, 429);

  const s = {
    id: batch, key_hash: lic.hash, key_last4: lic.last4, username: lic.username,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), slots, key_id: keyId,
  };
  // Recorded before any account is picked or anything is posted, so a retry that arrives meanwhile
  // isn't handled twice.
  // (A store's slots CSV stands for its Shikari CSV, made from it; Costco's Stellar, Valor, .Hayha and logins files are
  // counted as they're posted, and files that aren't posted, Pokémon Center's logins and Costco's imap, not at all.)
  const bytes = files !== null ? files.reduce((n, f) => n + (!postedFile(f, files) ? "" : f.kind === "aycd" ? (isCostcoFile(f, files) ? costcoStellar(f, files) + costcoValor(f, files) : aycdText(f.list))
    : f.kind === "profiles" && isCostcoFile(f, files) ? costcoHayha(f, files) : f.kind === "logins" && isCostcoFile(f, files) ? costcoLogins(f, files)
    : f.text).length, 0) : (csv !== null ? csv : code).length;
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO submissions (id, key_hash, key_last4, name, username, slots, bytes, key_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(s.id, s.key_hash, s.key_last4, s.name, s.username, slots, bytes, s.key_id, now).run();
  if (!ins.meta || !ins.meta.changes) return json({ error: "still sending" }, 425);
  // The buyer's own accounts on these slots, read before assigned accounts are filled in, and kept (as hashes) once the
  // batch reaches the channel, so the checkouts their FAFO reports on them can be checked (payments). Never fails the batch.
  const owns = files !== null ? await slotAccounts(files).catch((e) => { console.error("billing", e); return []; }) : [];
  // Slots on Use Assigned Account get accounts from the owner's list: {store name: {asked, got}}.
  const moves = [];
  let picks;
  // Which of the app's slots on each store are still out (app 1.9.99+): a profile sent again that has none out there gets
  // back the account it had (assignAccounts). Older apps don't say, and their profiles get new accounts as before.
  const active = b.active && typeof b.active === "object" && !Array.isArray(b.active) ? new Map(Object.entries(b.active).slice(0, 40)
    .filter(([k, v]) => /^([a-z0-9]{2,24}|other:[^\r\n]{1,40})$/.test(k) && Array.isArray(v))
    .map(([k, v]) => [k, new Set(v.slice(0, SLOT_MAX * 4).map((x) => String(x == null ? "" : x).slice(0, 80)))])) : null;
  try { picks = files !== null ? await assignAccounts(env, lic, batch, files, now, moves, active) : new Map(); }
  catch (e) {
    // Nothing was posted: the accounts taken go back, and the batch can be sent again.
    await undoMoves(env, lic, batch, moves).catch((x) => console.error("accounts", x));
    await settleAccounts(env, lic, batch, false, Date.now()).catch((x) => console.error("accounts", x));
    await env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(batch).run().catch((x) => console.error("record", x));
    throw e;
  }
  // What goes to the channel: each store's AYCD list (Costco's a Stellar AIO profile list instead, 2026-12-12), its Shikari
  // CSV (made from its slots CSV; Costco's a .Hayha file instead, 2026-11-18) and its logins file, with no logins file for
  // Pokémon Center, then its inbox access (page 1.9.147), Pokémon Center's too; Costco's is in its logins file (2026-11-19),
  // so its imap file isn't posted.
  const posted = files !== null ? files.filter((f) => postedFile(f, files)) : [];
  // Costco's files go Hayha first, then its logins, then Stellar in #orbit-requests (the owner, 2026-12-15, to match the
  // master list): its profiles (the Hayha file) and logins before its AYCD entry (the Stellar file). The worker sets the
  // order, so every buyer's Costco submission matches whatever app version they're on. Only within each contiguous Costco
  // run; every other store keeps AYCD (.json), Shikari (.csv), logins.
  if (files !== null) for (let i = 0; i < posted.length; ) {
    if (!isCostcoFile(posted[i], files)) { i++; continue; }
    let j = i; while (j < posted.length && isCostcoFile(posted[j], files)) j++;
    const rank = (f) => f.kind === "profiles" ? 0 : f.kind === "logins" ? 1 : 2;   // aycd (Stellar) last
    posted.splice(i, j - i, ...posted.slice(i, j).sort((a, b) => rank(a) - rank(b)));
    i = j;
  }
  const pokemonCenter = files !== null && files.some((f) => f.kind === "profiles" && isPokemonCenterFile(f, files));
  const costco = files !== null && files.some((f) => f.kind === "profiles" && isCostcoFile(f, files));
  const shikari = files !== null && files.some((f) => f.kind === "profiles" && !isCostcoFile(f, files));
  // Whose logins go out: Costco's are email:::password:::imap email:::app password (costcoLogins), every other store's
  // email:password.
  const coLogins = posted.some((f) => f.kind === "logins" && isCostcoFile(f, files)), otherLogins = posted.some((f) => f.kind === "logins" && !isCostcoFile(f, files));
  const CO_FMT = "email:::password:::imap email:::app password";
  const loginsLine = !coLogins && !otherLogins ? ""
    : `, with its logins (${otherLogins ? `email:password, .txt${coLogins ? `; Costco's as ${CO_FMT}` : ""}` : `${CO_FMT}, .txt`}) in the same order${pokemonCenter ? " (none for Pokémon Center)" : ""}`;
  const stamp = new Date(now).toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  const by = sentBy(s.username, s.name, s.key_last4);
  const slug = by.typed ? s.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) : by.slug;
  const who = [by.bold ? `**${md(by.bold)}**` : "", `license …${s.key_last4}`].filter(Boolean).join(" · ");
  // `seller` slots that got an account from the list, and ones still waiting for the owner to assign one.
  const short = (x) => Math.max(0, x.seller - ((picks.get(x.name) || {}).got || 0));
  const limit = await accountLimit(env, lic.hash);
  const accts = (x) => {
    const p = picks.get(x.name) || {}, got = p.got || 0, need = short(x);
    // Slots given the account their profile's slot at the other store has (reuseAccount, listAccount) say so, as do slots
    // given back the account they had, and why the rest got none (2026-10-07: the owner couldn't tell).
    const parts = [got ? `${got} assigned account${got === 1 ? "" : "s"}${p.reused ? `, ${p.reused} reused from ${p.from && p.from.length ? p.from.join(" and ") : "the other store"}` : ""}${p.back ? `, ${p.back} they had before` : ""}` : "",
      need ? `${need} need${need === 1 ? "s" : ""} an account${p.why === "limit" ? `: this license is at its limit of ${limit}` : p.why === "empty" ? ": your list has none"
        : p.why === "mine" ? ": your list has none for buyers, only in your Only mine inboxes" : ""}` : ""].filter(Boolean);
    return parts.length ? ` (${parts.join(", ")})` : "";
  };
  const storeLine = stores.map((x) => `${md(x.name)} ${x.n}${accts(x)}`).join(" · ").slice(0, 1200);
  const plainStores = stores.map((x) => `${x.name} ${x.n}${accts(x)}`).join(" · ").slice(0, 1200);
  // Costco's profiles go as Hayha (.Hayha), Stellar (.json) and Valor (.json) files, Hayha first (the owner, 2026-12-15, to
  // match the master list; Valor added 2026-12-29), every other store's as AYCD (.json) and Shikari (.csv).
  const forBots = shikari ? `AYCD (.json) and Shikari (.csv)${costco ? ", Costco's for Hayha (.Hayha), Stellar (.json) and Valor (.json)" : ""}` : "Hayha (.Hayha), Stellar (.json) and Valor (.json)";
  const tail = files !== null
    ? `-# Per store: its profiles for ${forBots}${loginsLine}${posted.some((f) => f.kind === "imap") ? ", and the inbox access for its slots on the buyer's own accounts (email:app password, .txt)" : ""}.${stores.some((x) => short(x)) ? " Profiles that need an account come last." : ""}`
    : csv !== null ? "-# CSV attached." : `-# Encrypted for key ${keyId}. To open: download the file, then in FAFO choose **Import** and drop it in.`;
  const content = `📦 **${slots} slot${slots === 1 ? "" : "s"}** from ${who}${storeLine ? `\n${storeLine}` : ""}\n${tail}`;
  const base = `orbit-slots-${stamp}${slug ? "-" + slug : ""}`;
  // Interests (page 1.9.142, the owner's request, 2026-11-12: "During submission, a new list of skus will be generated and
  // send to my discord for review"): the products the buyer has ticked now, per store, as a file beside that store's
  // others. The owner chose "A file only", so the message stays as it was; they approve or decline it with the batch.
  const skus = files !== null ? await batchSkus(env, files, b.interests).catch((e) => { console.error("interests", e); return new Map(); }) : new Map();
  let attach;
  if (files !== null) {
    // Each file is labeled with the buyer and the store (the owner's request, 2026-10-09): Kim-target-aycd.json,
    // Kim-target-shikari.csv and Kim-target-logins.txt; the name they sent with, or their Discord name. No logins
    // for Pokémon Center (2026-10-07). The slots CSV itself goes out only as Shikari's, or for Costco as Hayha's
    // (Kim-costco-profile-hayha.Hayha in the Shikari CSV's place, 2026-11-18; named -costco-hayha until the owner's
    // "label these submission as costco-profile-hayha", 2026-11-19), and Costco's AYCD list as Stellar's
    // (Kim-costco-profile-stellar.json in its place, 2026-12-12). Then Kim-target-imap.txt, the inbox access for the
    // store's slots on the buyer's own accounts (page 1.9.147), Pokémon Center's too, but not Costco's: Kim-costco-logins.txt
    // has it, email:::password:::imap email:::app password a line (2026-11-19, costcoLogins).
    const buyer = by.slug;
    const used = new Map();
    const label = (store) => {
      const x = storeSlug(store);
      if (!used.has(store)) { let y = x, i = 2; while ([...used.values()].includes(y)) y = `${x}-${i++}`; used.set(store, y); }
      return used.get(store);
    };
    // A store's ticked SKUs go right after its last file (Kim-target-shikari-skus.txt, then Kim-target-valor-skus.txt:
    // skuFiles), so its files stay together however many messages the batch takes. A file's store is its group's key, as batchSkus has them, not its name, which
    // two groups can share (a store typed as "Target" before 1.9.94, beside Target); a logins file carries no key, and is
    // the group of the profiles file before it, as an inbox access file is (it comes after them).
    const skusSent = new Set();
    let cur = "";
    const keys = posted.map((f) => (f.kind === "logins" || f.kind === "imap" ? cur : (cur = f.storeKey)));
    attach = posted.flatMap((f, i) => {
      const one = f.kind === "aycd" && isCostcoFile(f, files) ? { name: `${buyer}-${label(f.store)}-profile-stellar.json`, text: costcoStellar(f, files), type: "application/json" }
        : f.kind === "aycd" ? { name: `${buyer}-${label(f.store)}-aycd.json`, text: aycdText(f.list), type: "application/json" }
        : f.kind === "profiles" && isCostcoFile(f, files) ? { name: `${buyer}-${label(f.store)}-profile-hayha.Hayha`, text: costcoHayha(f, files), type: "application/octet-stream" }
        : f.kind === "profiles" ? { name: `${buyer}-${label(f.store)}-shikari.csv`, text: shikariCsv(f.text), type: "text/csv" }
        : f.kind === "imap" ? { name: `${buyer}-${label(f.store)}-imap.txt`, text: f.text, type: "text/plain" }
        : { name: `${buyer}-${label(f.store)}-logins.txt`, text: isCostcoFile(f, files) ? costcoLogins(f, files) : f.text };
      // Costco's Stellar entry (the AYCD list's place) also posts a Valor file right after it (2026-12-29): Hayha, logins,
      // Stellar, Valor. Built from the same slots CSV (costcoValor), as the Stellar file is.
      const extra = f.kind === "aycd" && isCostcoFile(f, files)
        ? [{ name: `${buyer}-${label(f.store)}-profile-valor.json`, text: costcoValor(f, files), type: "application/json" }] : [];
      const key = !keys.slice(i + 1).includes(keys[i]) && keys[i];
      if (!key || !skus.has(key) || skusSent.has(key)) return [one, ...extra];
      skusSent.add(key);
      return [one, ...extra, ...skuFiles(`${buyer}-${label(f.store)}`, skus.get(key))];
    });
  } else attach = [csv !== null ? { name: base + ".csv", text: excelSafe(csv), type: "text/csv" } : { name: base + ".txt", text: code }];
  // The owner approves the batch from its message (submissionReview), and the app shows the buyer whether they have.
  // If that can't be recorded, the batch still goes out, without an Approve link.
  const review = { id: s.id, status: "pending", review_token: randomId(24), content };
  const reviewed = await env.DB.batch([
    env.DB.prepare("DELETE FROM submission_reviews WHERE created_at < ?").bind(now - SUBMISSION_REVIEW_KEEP_MS),
    env.DB.prepare("INSERT OR REPLACE INTO submission_reviews (id, key_hash, status, review_token, content, stores, created_at) VALUES (?, ?, 'pending', ?, ?, ?, ?)")
      .bind(s.id, lic.hash, review.review_token, content, plainStores, now),
  ]).then(() => true, (e) => { console.error("review", e); return false; });
  // Discord takes 10 attachments a message, so more go in follow-up messages. If one of those fails,
  // the batch counts as not sent and the app sends it again (the owner may then see the first part twice).
  let msgId = null, postedAny = false;
  try {
    for (let i = 0; i < attach.length; i += 10) {
      const part = attach.slice(i, i + 10);
      const id = await webhookPost(env, { content: i ? `-# More files for the batch from ${who} (${i + 1}–${i + part.length} of ${attach.length}).` : reviewed ? submissionMessage(url.origin, review) : content }, part);
      if (!id) { msgId = null; break; }
      postedAny = true;
      if (!i) msgId = id;
    }
  } catch (e) { msgId = null; console.error("webhook", e); }
  if (!msgId) {
    // Accounts that can't have reached the channel go back to the list (or to the batch they came from); if part of the
    // batch went out, they're kept for this batch, and sending it again posts the same ones. Done before the batch's record
    // goes, as above: while it's there, the batch counts as being sent, so a reassign (swapAccount) waits for this.
    if (!postedAny) await undoMoves(env, lic, batch, moves).catch((e) => console.error("accounts", e));
    if (picks.size) await settleAccounts(env, lic, batch, postedAny, Date.now()).catch((e) => console.error("accounts", e));
    await env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(s.id).run();
    if (reviewed) await env.DB.prepare("DELETE FROM submission_reviews WHERE id = ?").bind(s.id).run().catch((e) => console.error("review", e));
    return json({ error: "couldn't post to the channel" }, 502);
  }
  const recorded = await env.DB.prepare("UPDATE submissions SET webhook_message_id = ? WHERE id = ?").bind(msgId, s.id).run().then(() => true, (e) => { console.error("record", e); return false; });
  if (recorded && owns.length) await recordAccounts(env, lic.hash, batch, owns, Date.now()).catch((e) => console.error("billing", e));
  // The owner's master list (2026-12-12): its Costco slots, sealed for the owner's key, counted once it's approved.
  if (recorded && reviewed) await masterKeepBatch(env, s, lic, files, masterLabel(lic, s.name)).catch((e) => console.error("master", e));
  if (picks.size) await settleAccounts(env, lic, batch, true, Date.now()).catch((e) => console.error("accounts", e));
  // Each list the batch's slots took accounts from: the one list (Target and Pokémon Center), or a store's own.
  const lists = new Map((files || []).filter((f) => f.assigned > 0).map((f) => [listStoreOf(f.storeKey), f.store]));
  for (const [st, name] of lists) await stockCheck(env, st, name, true).catch((e) => console.error("stock", e));
  // How many slots got an account per store; buyers never see which. `review`: the batch waits for the owner's approval.
  return json({ ok: true, id: s.id, ...(reviewed ? { review: "pending" } : {}),
    ...(picks.size ? { accounts: Object.fromEntries([...picks].map(([k, p]) => [k, { asked: p.asked, got: p.got, ...(p.reused ? { reused: p.reused } : {}) }])) } : {}),
    ...(skus.size ? { skus: Object.fromEntries([...skus].map(([k, v]) => [k, v.length])) } : {}) });
}

// The owner approves or declines each batch from its message (the owner's requests, 2026-10-06): app 1.9.91+ shows the
// buyer Pending approval until then, and Success after (1.9.92+ also Declined); it asks GET /submissions/status.
// Either decision is final. Declining asks once more first, and puts the accounts given to the batch's slots back on the
// owner's list. Kept 90 days.
const SUBMISSION_REVIEW_KEEP_MS = 90 * 86400000;
// A batch's message as posted, with a last line saying whether the owner has approved or declined it.
function submissionMessage(origin, r) {
  const at = () => `<t:${Math.floor(r.decided_at / 1000)}:f>`;
  return r.status === "approved" ? `${r.content}\n✅ **Approved** ${at()}`
    : r.status === "declined" ? `${r.content}\n⛔ **Declined** ${at()}`
    : `${r.content}\n⏳ **Pending your approval** · [Approve or decline](${origin}/submissions/review/${r.id}?t=${r.review_token})`;
}

async function submissionReview(request, env, ctx, url, id) {
  const r = /^[A-Za-z0-9_-]{16,40}$/.test(id) ? await env.DB.prepare(`SELECT r.*, s.name, s.username, s.key_last4, s.slots, s.webhook_message_id
    FROM submission_reviews r JOIN submissions s ON s.id = r.id WHERE r.id = ?`).bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!r || !(await sameText(t, r.review_token))) return page(404, "Slots not found", "This review link isn't valid.");
  // Accounts from the owner's stores' own lists given to this batch's slots (Use Assigned Account), which declining puts
  // back; the one list's go by declineEffect (listBack, listKept).
  const given = async () => (await env.DB.prepare(`SELECT store FROM accounts WHERE key_hash = ? AND batch = ? AND ${OWN_ACCOUNT} AND store <> '${MASTER}'`).bind(r.key_hash, r.id).all()).results;
  const none = { kept: 0, released: 0, listKept: 0, listBack: 0 };
  let done = "", asking = false;
  if (r.status === "pending" && (action === "approve" || action === "decline")) {
    const now = Date.now(), status = action === "approve" ? "approved" : "declined";
    const back = status === "declined" ? await given() : [];
    // Worked out before the batch is marked: accounts that stay for a Pokémon Center slot elsewhere, and parked ones
    // whose last slot is in this batch.
    const eff = status === "declined" ? await declineEffect(env, r.key_hash, r.id) : none;
    // Its message is no longer needed once it's marked.
    const res = await env.DB.prepare("UPDATE submission_reviews SET status = ?, decided_at = ?, content = '' WHERE id = ? AND status = 'pending'").bind(status, now, r.id).run();
    if (res.meta && res.meta.changes) {
      if (r.webhook_message_id) ctx.waitUntil(webhookEdit(env, r.webhook_message_id, { content: submissionMessage(url.origin, { ...r, status, decided_at: now }) }).catch(() => {}));
      await masterDecided(env, r, status, now).catch((e) => console.error("master", e));
      // Every decline, so a batch whose only accounts are reuses drops them too.
      if (status === "declined") {
        await freeBatch(env, r.key_hash, r.id);
        // The buyer's own accounts in it never went out (payments): orders on them aren't billed, also those their FAFO
        // already reported while the batch waited, unless another batch had that account out then.
        await declineLines(env, r.key_hash, r.id).catch((e) => console.error("billing", e));
        await env.DB.prepare("DELETE FROM billing_accounts WHERE key_hash = ? AND batch = ?").bind(r.key_hash, r.id).run().catch((e) => console.error("billing", e));
        for (const st of new Set([...back.map((a) => a.store), ...Object.values(REUSE_FROM), MASTER])) await stockCheck(env, st, accountStoreName(st), false);
      }
      const kept = eff.kept, freed = back.length - eff.kept + eff.released + eff.listBack;
      done = status === "approved" ? "Approved. Their FAFO now shows these slots as Success."
        : `Declined. Their FAFO now shows these slots as Declined.${freed ? ` ${freed} account${freed === 1 ? "" : "s"} given to them ${freed === 1 ? "is" : "are"} back on your list.` : ""}${keptNote(kept)}${listKeptNote(eff.listKept)}`;
    }
    Object.assign(r, await env.DB.prepare("SELECT status, decided_at FROM submission_reviews WHERE id = ?").bind(r.id).first());
  } else if (r.status === "pending" && action === "decline-ask") asking = true;
  const when = (ms) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const label = r.status === "approved" ? `Approved ${when(r.decided_at)}. Their FAFO shows these slots as Success.`
    : r.status === "declined" ? `Declined ${when(r.decided_at)}. Their FAFO shows these slots as Declined.` : "Waiting for you.";
  const who = [r.name, r.username ? "@" + r.username : "", "license …" + r.key_last4].filter(Boolean).join(" · ");
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (a, text, cls) => `<form method="post">${hidden}<button class="${cls}" type="submit" name="action" value="${a}">${esc(text)}</button></form>`;
  const eff = asking ? await declineEffect(env, r.key_hash, r.id) : none, kept = eff.kept;
  const n = r.status === "pending" ? (await given()).length - eff.kept + eff.released + eff.listBack : 0;
  const head = `<p class="who">${r.slots} slot${r.slots === 1 ? "" : "s"}${r.name ? ` from ${esc(r.name)}` : ""}</p>
     ${r.stores ? `<p class="small" style="margin-top:8px">${esc(r.stores)}</p>` : ""}`;
  const sent = `<p class="small">Sent by ${esc(who)}, ${esc(when(r.created_at))}</p>`;
  if (asking) return page(200, "Decline these slots?", "",
    `${head}
     <p class="small">Their FAFO will show these slots as Declined, and they can send them again.${n ? ` The ${n} account${n === 1 ? "" : "s"} given to them go${n === 1 ? "es" : ""} back on your list.` : ""}${keptNote(kept)}${listKeptNote(eff.listKept)} This can't be undone.</p>
     ${sent}
     <div class="row">${btn("decline", "Decline", "no")}<form method="get"><input type="hidden" name="t" value="${esc(t)}"><button class="copy" style="width:100%;padding:12px;font-size:16px" type="submit">Keep it waiting</button></form></div>`);
  return page(200, "Submitted slots", done || label,
    `${head}
     ${r.status === "pending" ? `<p class="small">Approve once you have their files in your channel. Until then their FAFO shows these slots as Pending approval, and after, as Success. If you decline, it shows them as Declined.</p>` : ""}
     ${sent}
     ${r.status === "pending" ? `<div class="row">${btn("approve", "Approve", "ok")}${btn("decline-ask", "Decline", "no")}</div>` : ""}`);
}

// The owner's decision on batches this license sent: {batches: {id: {status: "pending" | "approved" | "declined", at}}},
// leaving out ids it didn't send or sent before approvals began. `at` is when it was decided.
async function submissionStatus(request, env, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const ids = [...new Set(String(url.searchParams.get("ids") || "").split(",").filter((x) => /^[A-Za-z0-9_-]{16,40}$/.test(x)))].slice(0, 100);
  const batches = {};
  if (ids.length) {
    const { results } = await env.DB.prepare("SELECT id, status, decided_at FROM submission_reviews WHERE key_hash = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(lic.hash, JSON.stringify(ids)).all();
    for (const x of results) batches[x.id] = x.status === "pending" ? { status: "pending" } : { status: x.status, at: x.decided_at };
  }
  return json({ batches }, 200, { "cache-control": "no-store" });
}

// This license's batches that have an approval, oldest first: {now, batches:[{id, at, slots, name, status, decided}]},
// `at` when each arrived, `name` the sender's, `decided` when the owner approved or declined it. Apps before 1.9.91 kept
// no batch id for what they sent (the owner's report, 2026-10-07: those slots showed Submitted while their batch waited
// for approval), so app 1.9.98+ matches each of those sends to its batch by name, size and time (`now` sets the
// computer's clock against this one's), then asks /submissions/status like any other.
async function submissionBatches(request, env, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const since = Math.max(0, Math.floor(Number(url.searchParams.get("since"))) || 0);
  const until = Math.floor(Number(url.searchParams.get("until"))) || Date.now() + 86400000;
  const { results } = await env.DB.prepare(`SELECT r.id, r.status, r.created_at, r.decided_at, s.slots, s.name FROM submission_reviews r
    JOIN submissions s ON s.id = r.id WHERE r.key_hash = ? AND r.created_at >= ? AND r.created_at <= ? ORDER BY r.created_at LIMIT 2000`)
    .bind(lic.hash, since, until).all();
  const batches = results.map((x) => ({ id: x.id, at: x.created_at, slots: x.slots, name: x.name || "", status: x.status, ...(x.decided_at ? { decided: x.decided_at } : {}) }));
  return json({ now: Date.now(), batches }, 200, { "cache-control": "no-store" });
}

// ---- assigned accounts -------------------------------------------------------------------
//
// The owner's own store accounts, for slots set to Use Assigned Account (app 1.9.58+). The owner sends
// them from Orbit and adds them from the review link posted to their channel. When a batch comes in,
// each such slot gets a random free account for its store: its email goes in the slot's row (the
// `email` column, and on its AYCD profile) and email:password is added to that store's logins file (posted for every
// store but Pokémon Center), so line N still goes with
// row N. An account goes to one slot only; the buyer never sees it. A license gets as many in all as its Target and Pokémon
// Center slot limits together (accountLimit), and an account picked for a batch that never reached the channel goes back to
// the list.

const ACCOUNT_OFFERS_PER_DAY = 5;
const ACCOUNT_OFFER_MAX = 1000;
// An offer nobody decided on expires, and the accounts it holds (with their passwords) are dropped
// (ACCOUNT_OFFER_TTL_MS overrides it for tests).
const offerTtlMs = (env) => Number(env.ACCOUNT_OFFER_TTL_MS) > 0 ? Number(env.ACCOUNT_OFFER_TTL_MS) : 7 * 86400000;
const expireOffers = (env, now) => env.DB.prepare("UPDATE account_offers SET status = 'expired', accounts = '[]', decided_at = ? WHERE status = 'pending' AND created_at < ?")
  .bind(now, now - offerTtlMs(env)).run();
// How many of the owner's accounts a license can be given in all: as many as the slots it can have on at once at the stores
// that get them (2026-10-12, the owner's request: they approved a buyer 50 slots, but that buyer's accounts stopped at the
// fixed 20 of ASSIGNED_LIMIT). Since each store has its own limit (2026-11-18), that's Target's plus Pokémon Center's (the
// owner's choice; Costco never checks out on Use Assigned Account). A license with both on the default (none approved, an
// approval taken back, or only Costco's raised) gets the default: ASSIGNED_LIMIT if it's set (the tests set it), else
// DEFAULT_SLOT_LIMIT at each of the two stores.
const assignLimit = (env) => { const n = Math.floor(Number(env.ASSIGNED_LIMIT)); return String(env.ASSIGNED_LIMIT ?? "").trim() !== "" && n >= 0 ? n : 2 * slotDefault(env); };
async function accountLimit(env, hash) {
  const { stores } = await storeLimits(env, hash), def = slotDefault(env);
  const n = stores.target !== def || stores.pokemoncenter !== def ? stores.target + stores.pokemoncenter : assignLimit(env);
  // On a monthly plan (payments), at least the plan's slots.
  const plan = await planSlots(env, hash).catch((e) => { console.error("billing", e); return null; });
  return plan ? Math.max(n, plan) : n;
}
// A pick whose batch never reached the channel is freed after this (ASSIGN_STALE_MS overrides it for tests).
const assignStaleMs = (env) => Number(env.ASSIGN_STALE_MS) > 0 ? Number(env.ASSIGN_STALE_MS) : 60 * 60 * 1000;
const FREE_ACCOUNT = "key_hash = NULL, key_last4 = NULL, batch = NULL, store_name = NULL, profile = NULL, assigned_at = NULL, sent_at = NULL";
// A Pokémon Center slot can get its profile's Target account again (reuseAccount). That account is kept as a
// Pokémon Center row marked offer_id "reuse:target", which isn't on the owner's list: it's deleted where others are
// freed, and doesn't count in a store's stock or toward a license's limit (OWN_ACCOUNT).
const OWN_ACCOUNT = "COALESCE(offer_id, '') NOT LIKE 'reuse:%'";
// One list for Target and Pokémon Center (2026-10-13, the owner's request: "make this a master list for both target and
// pokemon center"; they chose one buyer per account). Its accounts are rows with store MASTER. One goes to a buyer's profile
// (key_hash, profile and the batch it was first given in, on that row) when a slot of theirs on Use Assigned Account at
// either store needs one, and each of that profile's slots that uses it has a row of its own at its store (offer_id USE: a
// reuse of the list's row, so it's dropped where that one is freed and never counts toward a limit or a list's stock),
// which pulls, order alerts, declines and slots sent again go by, as before. The profile's slot at the other store gets
// the same account (listAccount). It goes back on the list once no slot of theirs uses it any more (sweepParked), or when
// the owner gives it back. Accounts the owner sends or adds for Target or Pokémon Center go on it; other stores keep lists
// of their own. Rows from the stores' own lists from before (none on the owner's, which was empty) still work as they did.
const MASTER = "*", USE = "reuse:" + MASTER;
const MASTER_STORES = new Set(["target", "pokemoncenter"]);
const listStoreOf = (store) => MASTER_STORES.has(store) ? MASTER : store;
// Where accounts of a list are, in what the owner reads: "your list" for the one list, "your Kohl's list" for a store's own.
const listName = (store) => store === MASTER ? "your list" : `your ${accountStoreName(store)} list`;
// Inboxes on the one list (2026-10-23, the owner's request: "Make 3 Inboxes for Pokemon and Target for accounts list… When
// buyer submit their slots, it will only be pull from <the first> inbox only… Only I will have access to that accounts in
// that inbox"). An inbox is the mailbox an account's email goes to, a label the owner gives it (D1 account_inboxes; which
// account is in which, by email_norm: account_inbox_of). For buyers (mine 0): buyers' slots get its accounts. Only mine
// (mine 1): only slots sent from the owner's own FAFO (the one allowed to send order alerts, currentAlertSender) get them,
// before any For buyers one ("My inboxes first, then <the first>"). An account in no inbox (or one that's gone) is For
// buyers, so nothing changes until the owner makes inboxes. Other stores' own lists have none.
// `col` names an email_norm column: whether that account is in an Only mine inbox (aliases ibx_i and ibx_b stay out of the
// way of the queries it goes in).
const IN_MINE = (col) => `EXISTS (SELECT 1 FROM account_inbox_of ibx_i JOIN account_inboxes ibx_b ON ibx_b.id = ibx_i.inbox_id WHERE ibx_i.email_norm = ${col} AND ibx_b.mine = 1)`;
// The owner's license (its key_hash), or null while no FAFO is allowed to send order alerts: then every slot is a buyer's.
const ownerHash = async (env) => { const s = await currentAlertSender(env); return s ? s.key_hash : null; };
const INBOX_NAME_MAX = 120, INBOX_MAX = 50;
const inboxNameOf = (x) => String(x || "").replace(/\s+/g, " ").trim();
const inboxNorm = (x) => inboxNameOf(x).toLowerCase();
const inboxKind = (mine) => mine ? "Only mine" : "For buyers";
const INBOX_KINDS_HINT = "For buyers: buyers' slots get these. Only mine: only slots sent from your own FAFO, the one that sends order alerts, get these; they're used before the For buyers ones.";
// A select's options: the inboxes (each after what it's for, which a narrow select then never cuts off), after a placeholder when nothing is picked yet, and No inbox
// at the end when `none`.
const inboxOptions = (inboxes, sel, placeholder, none = false) => (placeholder ? `<option value=""${sel ? "" : " selected"} disabled>${esc(placeholder)}</option>` : "")
  + inboxes.map((b) => `<option value="${esc(b.id)}"${b.id === sel ? " selected" : ""}>${inboxKind(b.mine)} · ${esc(b.name)}</option>`).join("")
  + (none ? `<option value="none"${sel === "none" ? " selected" : ""}>For buyers · No inbox</option>` : "");
// Every inbox, in the order they were made, with how many of the list's accounts are in each (and how many are free).
async function listInboxes(env) {
  const { results } = await env.DB.prepare(`SELECT b.id, b.name, b.mine, b.created_at, COUNT(a.email_norm) AS n, COALESCE(SUM(CASE WHEN a.email_norm IS NOT NULL AND a.key_hash IS NULL THEN 1 ELSE 0 END), 0) AS free
    FROM account_inboxes b LEFT JOIN account_inbox_of i ON i.inbox_id = b.id LEFT JOIN accounts a ON a.store = '${MASTER}' AND a.email_norm = i.email_norm
    GROUP BY b.id ORDER BY b.created_at, b.name_norm`).all();
  return results;
}
// Moves the list's accounts (email_norms) to inbox `id`, or out of every inbox (null): Move to inbox, and an account's Edit
// page. Who has an account doesn't change. How many moved.
async function moveToInbox(env, id, norms, now) {
  let moved = 0;
  for (let i = 0; i < norms.length; i += 500) {
    const list = JSON.stringify(norms.slice(i, i + 500));
    const r = await (id ? env.DB.prepare(`INSERT INTO account_inbox_of (email_norm, inbox_id, set_at) SELECT j.value, ?2, ?3 FROM json_each(?1) j
        WHERE EXISTS (SELECT 1 FROM accounts a WHERE a.store = '${MASTER}' AND a.email_norm = j.value) AND EXISTS (SELECT 1 FROM account_inboxes WHERE id = ?2)
        ON CONFLICT (email_norm) DO UPDATE SET inbox_id = excluded.inbox_id, set_at = excluded.set_at WHERE account_inbox_of.inbox_id <> excluded.inbox_id`).bind(list, id, now)
      : env.DB.prepare("DELETE FROM account_inbox_of WHERE email_norm IN (SELECT value FROM json_each(?))").bind(list)).run();
    moved += r.meta && r.meta.changes || 0;
  }
  return moved;
}
// Drops the rows of accounts no longer on the list, and of inboxes that are gone, so an email put on the list again starts in
// no inbox. Run where accounts come off the list.
const sweepInboxes = (env) => env.DB.prepare(`DELETE FROM account_inbox_of WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.store = '${MASTER}' AND a.email_norm = account_inbox_of.email_norm)
  OR NOT EXISTS (SELECT 1 FROM account_inboxes b WHERE b.id = account_inbox_of.inbox_id)`).run();
// Accounts that don't work (2026-10-23, the owner's request: "For accounts that doesn't work, make 2 lists. One for Account
// disabled and another list for need to generate"): set aside off the one list (D1 accounts_aside), so no slot gets them,
// as a Reassign's old account or, on See my list, a free one. Back on my list puts one on the list again, in the inbox it
// was in, and so does adding its email again (addToList), with the password typed (one generated again, say).
const ASIDE = { disabled: "Account disabled", generate: "Need to generate" };
const isAside = (k) => Object.hasOwn(ASIDE, k);   // never an inherited key (toString…), which no section shows
const ASIDE_PICK = "aside:";   // a tick's store for one set aside: aside:disabled, aside:generate
const asideList = (k) => `your ${ASIDE[k]} list`;
// Sets aside the one list's free accounts (email_norms) on list `list`, each in a transaction with taking it off the list
// (and its inbox row: the inbox goes with it, to come back to). One given to a slot meanwhile stays. How many.
async function setAside(env, norms, list, now) {
  let moved = 0;
  for (let i = 0; i < norms.length; i += 50) {
    const res = await env.DB.batch(norms.slice(i, i + 50).flatMap((e) => [
      env.DB.prepare(`INSERT INTO accounts_aside (email_norm, email, password, list, inbox_id, from_last4, from_profile, set_at)
        SELECT o.email_norm, o.email, o.password, ?2, (SELECT inbox_id FROM account_inbox_of WHERE email_norm = ?1), NULL, NULL, ?3
        FROM accounts o WHERE o.store = '${MASTER}' AND o.email_norm = ?1 AND o.key_hash IS NULL AND ${OWN_ACCOUNT}
        ON CONFLICT (email_norm) DO UPDATE SET email = excluded.email, password = excluded.password, list = excluded.list, inbox_id = excluded.inbox_id,
          from_last4 = NULL, from_profile = NULL, set_at = excluded.set_at`).bind(e, list, now),
      env.DB.prepare(`DELETE FROM accounts WHERE store = '${MASTER}' AND email_norm = ?1 AND key_hash IS NULL AND ${OWN_ACCOUNT}
        AND EXISTS (SELECT 1 FROM accounts_aside WHERE email_norm = ?1 AND set_at = ?2)`).bind(e, now),
      env.DB.prepare(`DELETE FROM account_inbox_of WHERE email_norm = ?1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE store = '${MASTER}' AND email_norm = ?1)`).bind(e),
    ]));
    moved += res.reduce((n, r, k) => n + (k % 3 === 1 && r.meta && r.meta.changes || 0), 0);
  }
  return moved;
}
// A reuse goes with the account it reuses: one whose Target account is freed (by /admin/accounts/free, say) is deleted
// too, so the Pokémon Center slot doesn't keep an email the list may give another buyer. (`where` names the freed
// accounts' own columns, which inside the subquery are s's.) Then a parked account whose last slot this freed goes back.
async function freeAccounts(env, where, ...binds) {
  const [, , r] = await env.DB.batch([
    env.DB.prepare(`DELETE FROM accounts WHERE NOT (${OWN_ACCOUNT}) AND EXISTS (SELECT 1 FROM accounts s WHERE s.store = substr(accounts.offer_id, 7)
      AND s.key_hash = accounts.key_hash AND s.email_norm = accounts.email_norm AND (${where}))`).bind(...binds),
    env.DB.prepare(`DELETE FROM accounts WHERE NOT (${OWN_ACCOUNT}) AND (${where})`).bind(...binds),
    env.DB.prepare(`UPDATE accounts SET ${FREE_ACCOUNT} WHERE ${where}`).bind(...binds)]);
  await sweepParked(env);
  return r;
}
// Declining a batch puts back the accounts given to its slots, except a Target account that the same buyer's Pokémon
// Center slot (same profile) in another batch still checks out with: a reuse, or the same email from the Pokémon Center
// list. That one stays with the buyer, parked (its batch becomes "parked:" + the declined batch), until no such slot is
// left (sweepParked); otherwise the list could give the email to a second buyer (2026-10-07, the owner's request).
// Declining a Pokémon Center batch always frees or drops its rows, so a held Pokémon Center row is in a batch that
// isn't declined. A slot sent again takes its account to the new batch before the batch is posted, and back if nothing
// was posted (takeAccount, undoMoves), so a decline meanwhile never frees an account a posted slot uses; a declined
// Target slot sent again gets its parked account back (assignAccounts).
const PARKED = "parked:";
// A row r at the reusing store (the first bind) with the same buyer, profile and email as `accounts`; `batchCond`
// narrows r.batch. A Pokémon Center row is only ever held in a batch that isn't declined, except reuses the worker
// before 2026-10-07 left in declined batches: some of those are still used by the slot sent again (that worker didn't
// move them), so they count as in use too, and stay until the owner frees them by hand.
const usedBy = (batchCond) => `EXISTS (SELECT 1 FROM accounts r WHERE r.store = ? AND r.key_hash = accounts.key_hash AND r.email_norm = accounts.email_norm
  AND r.profile = accounts.profile AND r.batch IS NOT NULL AND r.batch NOT LIKE '${PARKED}%' AND ${batchCond})`;
const PAIRS = () => Object.entries(REUSE_FROM);   // [[reusing store, store it reuses from]]
// How many of a batch's accounts declining it would leave with the buyer, and how many parked ones it would put back
// (their only slot left is in this batch).
async function declineEffect(env, keyHash, batch) {
  let kept = 0, released = 0;
  for (const [to, from] of PAIRS()) {
    const k = await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE key_hash = ? AND batch = ? AND store = ? AND ${OWN_ACCOUNT} AND ${usedBy("r.batch <> accounts.batch")}`)
      .bind(keyHash, batch, from, to).first();
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE key_hash = ? AND store = ? AND batch LIKE '${PARKED}%'
      AND ${usedBy("r.batch = ?")} AND NOT ${usedBy("r.batch <> ?")}`).bind(keyHash, from, to, batch, to, batch).first();
    kept += k ? k.n : 0; released += r ? r.n : 0;
  }
  // Accounts from the list on this batch's slots: one the buyer's slot at the other store, in another batch, still uses
  // stays with them (listKept); the rest go back (listBack).
  const { results: uses } = await env.DB.prepare(`SELECT u.email_norm, MAX(EXISTS (SELECT 1 FROM accounts v WHERE v.offer_id = '${USE}' AND v.key_hash = u.key_hash
    AND v.email_norm = u.email_norm AND v.batch <> u.batch)) AS other FROM accounts u WHERE u.key_hash = ? AND u.batch = ? AND u.offer_id = '${USE}' GROUP BY u.email_norm`)
    .bind(keyHash, batch).all();
  const listKept = uses.filter((x) => x.other).length;
  return { kept, released, listKept, listBack: uses.length - listKept };
}
// What the decline page says about the ones that stay (one pair of stores so far: REUSE_FROM), and about the list's.
const keptNote = (k) => {
  if (!k) return "";
  const [[to, from]] = PAIRS(), one = k === 1;
  return ` ${k} ${accountStoreName(from)} account${one ? " stays" : "s stay"} with them: their ${accountStoreName(to)} slot${one ? " in another batch uses it" : "s in other batches use them"} too.`;
};
const listKeptNote = (k) => !k ? "" : ` ${k} account${k === 1 ? " stays" : "s stay"} with them: their slot${k === 1 ? "" : "s"} at the other store in another batch use${k === 1 ? "s it" : " them"} too.`;
// Run once the batch is marked declined (and again by undoMoves for a batch declined while a move was out). An account
// from the list isn't freed with the batch it was first given in: its slots' rows in the batch go, and it goes back once
// none is left (sweepParked).
async function freeBatch(env, keyHash, batch) {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM accounts WHERE key_hash = ? AND batch = ? AND NOT (${OWN_ACCOUNT})`).bind(keyHash, batch),
    ...PAIRS().map(([to, from]) => env.DB.prepare(`UPDATE accounts SET batch = '${PARKED}' || batch WHERE key_hash = ? AND batch = ? AND store = ?
      AND ${OWN_ACCOUNT} AND ${usedBy("r.batch <> accounts.batch")}`).bind(keyHash, batch, from, to)),
    env.DB.prepare(`UPDATE accounts SET ${FREE_ACCOUNT} WHERE key_hash = ? AND batch = ? AND store <> '${MASTER}'`).bind(keyHash, batch),
  ]);
  await sweepParked(env);
}
// A parked account no slot uses any more goes back on the list, and so does an account from the list (MASTER) none of its
// buyer's slots uses any more. One not yet sent (its batch still being sent) is left to that batch: freed if it never
// reaches the channel (settleAccounts, or as a stale pick).
async function sweepParked(env) {
  await env.DB.batch([...PAIRS().map(([to, from]) => env.DB.prepare(`UPDATE accounts SET ${FREE_ACCOUNT} WHERE store = ? AND batch LIKE '${PARKED}%' AND NOT ${usedBy("1")}`)
    .bind(from, to)),
    env.DB.prepare(`UPDATE accounts SET ${FREE_ACCOUNT} WHERE store = '${MASTER}' AND key_hash IS NOT NULL AND sent_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM accounts u WHERE u.offer_id = '${USE}' AND u.email_norm = accounts.email_norm AND u.key_hash = accounts.key_hash)`)]);
}
// Moves an account this buyer holds from batch `from` to the batch being sent, if it's still there; the move is noted
// so undoMoves can put it back. False if it moved meanwhile (a decline, say).
async function takeAccount(env, lic, batch, store, emailNorm, from, storeName, moves) {
  const r = await env.DB.prepare("UPDATE accounts SET batch = ?, store_name = ? WHERE store = ? AND email_norm = ? AND key_hash = ? AND batch = ?")
    .bind(batch, storeName, store, emailNorm, lic.hash, from).run();
  if (!(r.meta && r.meta.changes)) return false;
  moves.push({ store, emailNorm, from, storeName: storeName });
  return true;
}
// Nothing of the batch reached the channel: the accounts go back to the batches they came from, and one whose batch was
// declined meanwhile gets what that decline would have done.
async function undoMoves(env, lic, batch, moves) {
  if (!moves.length) return;
  await env.DB.batch(moves.map((m) => env.DB.prepare("UPDATE accounts SET batch = ? WHERE store = ? AND email_norm = ? AND key_hash = ? AND batch = ?")
    .bind(m.from, m.store, m.emailNorm, lic.hash, batch)));
  const froms = [...new Set(moves.map((m) => m.from).filter((b) => !b.startsWith(PARKED)))];
  const { results } = froms.length ? await env.DB.prepare(`SELECT id FROM submission_reviews WHERE status = 'declined' AND id IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(froms)).all() : { results: [] };
  for (const x of results) await freeBatch(env, lic.hash, x.id);
  await sweepParked(env);
}

// The slots CSV as the app writes it: comma-separated, quoted when a cell has a comma, quote or line break.
function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\r" && text[i + 1] === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; i++; }
    else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const csvCell = (v) => { const t = String(v == null ? "" : v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

// The owner opens CSVs in Excel (since 2026-10-06 only app 1.9.52's single CSV is posted this way; per-store slots go
// out as AYCD JSON, and from 2026-10-09 as Shikari CSVs in plain values, for the bot), which reads a run of digits as a
// number: a card number shows
// as 5.55556E+15 and keeps only 15 digits (saving the file turns the 16th into 0), and CVVs, months
// and zip codes lose a leading 0. So those cells go to the channel as ="…", which Excel and Google
// Sheets show as the text itself, and Excel saves as the plain value. Any other cell that starts with
// = + - or @ (buyers type these) would run as a formula, so it goes out the same way. Orbit's CSV
// import (1.9.68+) reads ="…" as the text inside.
const EXCEL_TEXT_COLS = new Set([
  "phone_num", "cc_number", "cc_exp_month", "cc_cvv", "shipping_zip_code", "billing_zip_code",   // app 1.9.53+
  "phone", "card_number", "card_exp_month", "card_cvv", "ship_zip", "bill_zip",                   // app 1.9.52
]);
// A string in an Excel formula holds 255 characters at most, so a longer one is joined from parts.
const excelText = (v) => "=" + v.match(/[\s\S]{1,250}/g).map((p) => `"${p.replace(/"/g, '""')}"`).join("&");
function excelSafe(text) {
  const eol = /\r\n/.test(text) ? "\r\n" : "\n";
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  for (let r = 1; r < rows.length; r++) rows[r] = rows[r].map((v, i) => v && (EXCEL_TEXT_COLS.has(head[i]) || /^[=+\-@\t\r]/.test(v)) ? excelText(v) : v);
  return rows.map((r) => r.map(csvCell).join(",")).join(eol) + (/\r?\n$/.test(text) ? eol : "");
}

// AYCD JSON (the owner's choice, 2026-10-06): each store's slots also go to the channel as an AYCD profile list,
// laid out as AYCD exports it, in the same order as the CSV's rows. App 1.9.87+ sends it (kind "aycd") with the
// card's own name and Only one checkout; for older apps it's made here from the CSV, with the billing name as the
// name on card (the CSV has no column for it). States and countries are written out, as AYCD does (FAFO's lists).
const COUNTRIES = [["US","United States"],["CA","Canada"],["GB","United Kingdom"],["IE","Ireland"],["AU","Australia"],["NZ","New Zealand"],["DE","Germany"],["FR","France"],["IT","Italy"],["ES","Spain"],["PT","Portugal"],["NL","Netherlands"],["BE","Belgium"],["LU","Luxembourg"],["AT","Austria"],["CH","Switzerland"],["SE","Sweden"],["NO","Norway"],["DK","Denmark"],["FI","Finland"],["PL","Poland"],["CZ","Czechia"],["SK","Slovakia"],["HU","Hungary"],["RO","Romania"],["BG","Bulgaria"],["GR","Greece"],["HR","Croatia"],["SI","Slovenia"],["EE","Estonia"],["LV","Latvia"],["LT","Lithuania"],["JP","Japan"],["KR","South Korea"],["CN","China"],["HK","Hong Kong"],["TW","Taiwan"],["SG","Singapore"],["MY","Malaysia"],["TH","Thailand"],["PH","Philippines"],["ID","Indonesia"],["VN","Vietnam"],["IN","India"],["AE","United Arab Emirates"],["SA","Saudi Arabia"],["IL","Israel"],["TR","Türkiye"],["ZA","South Africa"],["MX","Mexico"],["BR","Brazil"],["AR","Argentina"],["CL","Chile"],["CO","Colombia"]];
const US_STATES = [["AL","Alabama"],["AK","Alaska"],["AZ","Arizona"],["AR","Arkansas"],["CA","California"],["CO","Colorado"],["CT","Connecticut"],["DE","Delaware"],["DC","District of Columbia"],["FL","Florida"],["GA","Georgia"],["HI","Hawaii"],["ID","Idaho"],["IL","Illinois"],["IN","Indiana"],["IA","Iowa"],["KS","Kansas"],["KY","Kentucky"],["LA","Louisiana"],["ME","Maine"],["MD","Maryland"],["MA","Massachusetts"],["MI","Michigan"],["MN","Minnesota"],["MS","Mississippi"],["MO","Missouri"],["MT","Montana"],["NE","Nebraska"],["NV","Nevada"],["NH","New Hampshire"],["NJ","New Jersey"],["NM","New Mexico"],["NY","New York"],["NC","North Carolina"],["ND","North Dakota"],["OH","Ohio"],["OK","Oklahoma"],["OR","Oregon"],["PA","Pennsylvania"],["RI","Rhode Island"],["SC","South Carolina"],["SD","South Dakota"],["TN","Tennessee"],["TX","Texas"],["UT","Utah"],["VT","Vermont"],["VA","Virginia"],["WA","Washington"],["WV","West Virginia"],["WI","Wisconsin"],["WY","Wyoming"],["PR","Puerto Rico"],["GU","Guam"],["VI","U.S. Virgin Islands"],["AS","American Samoa"],["MP","Northern Mariana Islands"],["AA","Armed Forces Americas"],["AE","Armed Forces Europe"],["AP","Armed Forces Pacific"]];
const CA_PROVINCES = [["AB","Alberta"],["BC","British Columbia"],["MB","Manitoba"],["NB","New Brunswick"],["NL","Newfoundland and Labrador"],["NS","Nova Scotia"],["NT","Northwest Territories"],["NU","Nunavut"],["ON","Ontario"],["PE","Prince Edward Island"],["QC","Quebec"],["SK","Saskatchewan"],["YT","Yukon"]];
const placeName = (list, code) => (list.find((x) => x[0] === code) || [code, code])[1];
const aycdState = (state, country) => country === "US" ? placeName(US_STATES, state) : country === "CA" ? placeName(CA_PROVINCES, state) : state;
const AYCD_CARD = (n) => /^4/.test(n) ? "Visa" : /^3[47]/.test(n) ? "Amex" : /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(n) ? "MasterCard"
  : /^(6011|65|64[4-9]|622)/.test(n) ? "Discover" : /^35(2[89]|[3-8])/.test(n) ? "JCB" : /^3(0[0-5]|[68])/.test(n) ? "Diners Club" : /^62/.test(n) ? "UnionPay" : "";
function aycdFromCsv(text) {
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim());
  return rows.slice(1).map((r) => {
    const v = (k) => { const i = head.indexOf(k); return i < 0 ? "" : String(r[i] == null ? "" : r[i]).trim(); };
    const place = (pre, first, last) => ({ name: [v(first), v(last)].filter(Boolean).join(" "), email: v("email"), phone: v("phone_num"),
      line1: v(pre + "street"), line2: v(pre + "street_2"), line3: "", postCode: v(pre + "zip_code"), city: v(pre + "city"),
      country: placeName(COUNTRIES, v(pre + "country")), state: aycdState(v(pre + "state"), v(pre + "country")) });
    const ship = place("shipping_", "first_name", "last_name"), bill = place("billing_", "billing_first_name", "billing_last_name");
    const num = v("cc_number").replace(/\D/g, "");
    const same = ["name", "line1", "line2", "postCode", "city", "country", "state"].every((k) => ship[k] === bill[k]);
    return { name: v("profile_name"), notes: "", billingAddress: bill, shippingAddress: ship,
      paymentDetails: { nameOnCard: bill.name, cardType: AYCD_CARD(num), cardNumber: num, cardExpMonth: v("cc_exp_month"), cardExpYear: v("cc_exp_year"), cardCvv: v("cc_cvv") },
      sameBillingAndShippingAddress: same, onlyCheckoutOnce: false, matchNameOnCardAndAddress: true };
  });
}
// The app's list, if it's one AYCD could take for those rows: an object per row, nothing else.
function aycdList(text, rows) {
  let a; try { a = JSON.parse(text); } catch { return null; }
  return Array.isArray(a) && a.length === rows && a.every((x) => x && typeof x === "object" && !Array.isArray(x)) ? a : null;
}
// An assigned account's email goes on both of a profile's addresses, as AYCD keeps it.
function aycdEmails(list, from, emails) {
  emails.forEach((e, i) => { const x = list[from + i]; if (x) for (const k of ["billingAddress", "shippingAddress"]) if (x[k] && typeof x[k] === "object") x[k].email = e; });
}
const aycdText = (list) => JSON.stringify(list, null, 2);

// Shikari's profile CSV (the owner's request, 2026-10-09, from a file Shikari made): each store's slots go to the
// channel this way too, made here from the slots CSV every app since 1.9.53 sends, after the accounts are filled in,
// so in the same order as the AYCD list. Its columns are the slots CSV's, but the values as Shikari writes them: the
// month without a leading 0 (9, not 09), a 4-digit year, the phone's 10 digits, state and country codes, CRLF lines.
// It's for loading into the bot, so no ="…" Excel text; a cell that would start with = + - or @ loses those instead.
const SHIKARI_COLS = ["profile_name", "first_name", "last_name", "email", "phone_num", "cc_number", "cc_exp_month", "cc_exp_year", "cc_cvv",
  "shipping_street", "shipping_street_2", "shipping_city", "shipping_state", "shipping_zip_code", "shipping_country",
  "billing_first_name", "billing_last_name", "billing_street", "billing_street_2", "billing_city", "billing_state", "billing_zip_code", "billing_country"];
const placeCode = (list, v) => { const t = v.toLowerCase(); return (list.find((x) => x[1].toLowerCase() === t) || [])[0] || ""; };
const COUNTRY_ALIASES = { usa: "US", "u.s.": "US", "u.s.a.": "US", "united states of america": "US", uk: "GB", "great britain": "GB" };
function shikariCsv(text) {
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().replace(/^[=+\-@\s]+/, "");
  const digits = (v) => String(v || "").replace(/\D/g, "");
  const country = (v) => { v = clean(v); return !v ? "US" : /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : COUNTRY_ALIASES[v.toLowerCase()] || placeCode(COUNTRIES, v) || v; };
  const state = (v, c) => { v = clean(v); return /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : (c === "US" ? placeCode(US_STATES, v) : c === "CA" ? placeCode(CA_PROVINCES, v) : "") || v; };
  const out = rows.slice(1).filter((r) => r.some((x) => String(x).trim())).map((r) => {
    const raw = (k) => { const i = head.indexOf(k); return i < 0 ? "" : r[i]; };
    const v = Object.fromEntries(SHIKARI_COLS.map((k) => [k, clean(raw(k))]));
    let phone = digits(v.phone_num);
    if (phone.length === 11 && phone[0] === "1") phone = phone.slice(1);
    const m = digits(v.cc_exp_month), y = digits(v.cc_exp_year);
    const shipC = country(v.shipping_country), billC = country(v.billing_country);
    return { ...v, phone_num: phone, cc_number: digits(v.cc_number), cc_exp_month: m ? String(Number(m)) : "", cc_exp_year: y.length === 2 ? "20" + y : y,
      cc_cvv: digits(v.cc_cvv), shipping_country: shipC, billing_country: billC,
      shipping_state: state(v.shipping_state, shipC), billing_state: state(v.billing_state, billC) };
  });
  return [SHIKARI_COLS.join(","), ...out.map((o) => SHIKARI_COLS.map((k) => csvCell(o[k])).join(","))].join("\r\n") + "\r\n";
}

// HayhaAIO 2.0's profile list, a .Hayha file (2026-11-18, the owner: "whenever someone submit costco, can you have it sent to
// my discord as hayha format?", then "keep aycd but you can remove shikari format for costco submission"): Costco's slots go
// to the channel this way in place of the Shikari CSV, exactly as the page's Export profiles → HayhaAIO 2.0 writes a profile
// (toHayha, page 1.9.150, which matched the owner's own Hayha export byte for byte; export-formats.test.mjs runs this on a
// slots CSV of the same profiles and compares). Made here from the store's slots CSV, after the accounts are filled in (the
// same rows, order and email column as its AYCD list): JSON, 2-space indent, no line break at the end, a list of {name,
// shipping, cardInfo, oneCheckout, sameAsBilling, billing, groupId, id}; each address with the country written out, the
// state as {shortCode, name}, the phone's digits (a US or Canadian one's 10) and the row's email; billing written out even
// when it's the shipping address; cardInfo with the card number's digits, expMonth "07" and expYear 2031 (a number, null
// with none). The values are the CSV's as they are, as the page's are its own (no trimming). `sent` is the page's own AYCD
// list for those rows (kind "aycd", app 1.9.87+), whose name on card, Only one checkout and billing-is-shipping it takes;
// without one (an older app), the billing name, false, and whether billing is the shipping address. `id` makes the v4
// UUIDs: one groupId for the batch's profiles (one Hayha group), then one id each.
const HAYHA_NORM = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
// The page's stateCode: a US state's or Canadian province's code, from its code in any case or its name; anything else as is.
function hayhaStateCode(s, country) {
  const t = String(s || "").trim(), list = country === "US" ? US_STATES : country === "CA" ? CA_PROVINCES : null;
  const hit = list && list.find((x) => x[0] === t.toUpperCase() || HAYHA_NORM(x[1]) === HAYHA_NORM(t));
  return hit ? hit[0] : t;
}
// The page's plainPhone: a US or Canadian number's 10 digits (from 555-010-1234, +1 555 010 1234…), else its digits.
function hayhaPhone(s, country) {
  const raw = String(s || "").trim(), d = raw.replace(/\D/g, "");
  if (!((country && country !== "US" && country !== "CA") || (raw[0] === "+" && d[0] !== "1"))) {
    const t = d.length === 11 && d[0] === "1" ? d.slice(1) : d;
    if (t.length === 10) return t;
  }
  return d;
}
function hayhaFromCsv(text, sent, id = () => crypto.randomUUID()) {
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const groupId = id();
  return JSON.stringify(rows.slice(1).map((r, i) => [r, Array.isArray(sent) ? sent[i] : null]).filter(([r]) => r.some((x) => String(x).trim())).map(([r, a]) => {
    const v = (k) => { const i = head.indexOf(k); return i < 0 || r[i] == null ? "" : String(r[i]); };
    const name = (first, last) => [v(first), v(last)].filter(Boolean).join(" ");
    const shipOf = ["first_name", "last_name", "shipping_street", "shipping_street_2", "shipping_city", "shipping_state", "shipping_zip_code", "shipping_country"];
    // The phone goes by the shipping address's country, or the billing address's when there's no shipping address.
    const phone = hayhaPhone(v("phone_num"), shipOf.some((k) => v(k)) ? v("shipping_country") : v("billing_country"));
    const place = (pre, first, last) => {
      const country = v(pre + "country"), state = v(pre + "state");
      return { firstName: v(first), lastName: v(last), email: v("email"), phone, address: v(pre + "street"), address2: v(pre + "street_2"),
        country: placeName(COUNTRIES, country) || "", state: { shortCode: hayhaStateCode(state, country), name: aycdState(state, country) || "" },
        city: v(pre + "city"), zipCode: v(pre + "zip_code") };
    };
    const ship = place("shipping_", "first_name", "last_name"), bill = place("billing_", "billing_first_name", "billing_last_name");
    const app = a && typeof a === "object" && !Array.isArray(a) ? a : null, pay = app && app.paymentDetails && typeof app.paymentDetails === "object" ? app.paymentDetails : {};
    const same = ["firstName", "lastName", "address", "address2", "city", "zipCode", "country"].every((k) => ship[k] === bill[k]) && ship.state.shortCode === bill.state.shortCode;
    const mm = v("cc_exp_month").replace(/\D/g, ""), yy = v("cc_exp_year").replace(/\D/g, ""), year = yy.length === 2 ? "20" + yy : yy;
    return { name: v("profile_name"), shipping: ship,
      cardInfo: { cardNumber: v("cc_number").replace(/\D/g, ""), holder: app && typeof pay.nameOnCard === "string" ? pay.nameOnCard : name("billing_first_name", "billing_last_name"),
        expMonth: +mm ? mm.padStart(2, "0").slice(-2) : "", expYear: year ? Number(year) : null, cvv: v("cc_cvv") },
      oneCheckout: app ? app.onlyCheckoutOnce === true : false,
      sameAsBilling: app && typeof app.sameBillingAndShippingAddress === "boolean" ? app.sameBillingAndShippingAddress : same,
      billing: bill, groupId, id: id() };
  }), null, 2);
}

// Stellar AIO's profile list (2026-12-12, the owner, with a Stellar export and a screenshot of a Costco batch: "replace the
// json format with a format for stellar, like the one I uploaded above. it needs to be in that similar format for the bot to
// read the file"): Costco's slots go to the channel this way in place of their AYCD list (costcoStellar), as
// <buyer>-costco-profile-stellar.json, exactly as the page's Export profiles → StellarAIO writes a profile (toStellar, page
// 1.9.132, which matched the owner's own Stellar exports; export-formats.test.mjs runs this on a slots CSV of the same
// profiles and compares). Made here from the store's slots CSV, after the accounts are filled in (the same rows, order and
// email column as its Hayha file): JSON, 2-space indent, no line break at the end, a list of {profileName, email, phone,
// shipping, billingAsShipping, oneCheckoutPerProfile, billing, payment}; each address {firstName, lastName, country,
// address, address2, state, city, zipcode}, the country as the row has it (FAFO keeps its code) and the state as its code
// (a US state's or Canadian province's, from its name too); billing written out even when it's the shipping address; the
// phone's digits (a US or Canadian one's 10); payment {cardName, cardType, cardNumber, cardMonth "07", cardYear "31",
// cardCvv}, the card type one of the four Stellar's guide names (a Target RedCard as Visa, its PIN as the CVV), else "".
// The values are the CSV's as they are, as the page's are its own (no trimming). `sent` is the page's own AYCD list for
// those rows (kind "aycd", app 1.9.87+), whose name on card, card type, Only one checkout and billing-is-shipping it takes;
// without one (an older app), the billing name, the type by the card's number, false, and whether billing is the shipping
// address. A Map, so a card type such as "constructor" from a request never reads Object's own.
const STELLAR_TYPES = new Map([["Visa", "Visa"], ["MasterCard", "MasterCard"], ["Amex", "Amex"], ["Discover", "Discover"], ["RedCard", "Visa"]]);
function stellarFromCsv(text, sent) {
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  return JSON.stringify(rows.slice(1).map((r, i) => [r, Array.isArray(sent) ? sent[i] : null]).filter(([r]) => r.some((x) => String(x).trim())).map(([r, a]) => {
    const v = (k) => { const i = head.indexOf(k); return i < 0 || r[i] == null ? "" : String(r[i]); };
    const shipOf = ["first_name", "last_name", "shipping_street", "shipping_street_2", "shipping_city", "shipping_state", "shipping_zip_code", "shipping_country"];
    // The phone goes by the shipping address's country, or the billing address's when there's no shipping address.
    const phone = hayhaPhone(v("phone_num"), shipOf.some((k) => v(k)) ? v("shipping_country") : v("billing_country"));
    const place = (pre, first, last) => {
      const country = v(pre + "country");
      return { firstName: v(first), lastName: v(last), country, address: v(pre + "street"), address2: v(pre + "street_2"),
        state: hayhaStateCode(v(pre + "state"), country), city: v(pre + "city"), zipcode: v(pre + "zip_code") };
    };
    const ship = place("shipping_", "first_name", "last_name"), bill = place("billing_", "billing_first_name", "billing_last_name");
    const app = a && typeof a === "object" && !Array.isArray(a) ? a : null, pay = app && app.paymentDetails && typeof app.paymentDetails === "object" ? app.paymentDetails : {};
    const same = Object.keys(ship).every((k) => ship[k] === bill[k]);
    const num = v("cc_number").replace(/\D/g, ""), mm = v("cc_exp_month").replace(/\D/g, ""), yy = v("cc_exp_year").replace(/\D/g, "");
    const type = !num ? "" : STELLAR_TYPES.get(app && typeof pay.cardType === "string" ? pay.cardType : AYCD_CARD(num)) || "";
    return { profileName: v("profile_name"), email: v("email"), phone, shipping: ship,
      billingAsShipping: app && typeof app.sameBillingAndShippingAddress === "boolean" ? app.sameBillingAndShippingAddress : same,
      oneCheckoutPerProfile: app ? app.onlyCheckoutOnce === true : false, billing: bill,
      payment: { cardName: app && typeof pay.nameOnCard === "string" ? pay.nameOnCard : [bill.firstName, bill.lastName].filter(Boolean).join(" "),
        cardType: type, cardNumber: num, cardMonth: +mm ? mm.padStart(2, "0").slice(-2) : "", cardYear: yy ? yy.slice(-2).padStart(2, "0") : "", cardCvv: v("cc_cvv") } };
  }), null, 2);
}

// A Valor AIO profile group (2026-12-29, the owner, with a Valor file and its accounts: "Add these to Valor bot Orbit
// Request"): Costco's slots go to the channel this way beside the Stellar file, as <buyer>-costco-profile-valor.json,
// exactly as the page's Export profiles → Valor writes a group (toValor, page 1.9.131, which matched the owner's own Valor
// exports; export-formats.test.mjs runs this on a slots CSV of the same profiles and compares, ids swapped in). Made here
// from the store's slots CSV after the accounts are filled in (the same rows, order and email column as its Stellar and
// Hayha files): an object keyed by a v4 UUID per profile, each {name, email, phoneNumber, billingSameAsShipping,
// oneCheckout, quickTask, card {holder, number, expiration, cvv, type}, shipping, billing, id, totalSpent}; each address
// {firstName, lastName, addressLine1, addressLine2, city, countryName (written out), countryCode, state (written out),
// zipCode}. The phone a US or Canadian one's 512-555-0100, else as typed (valorPhone); the number in fours, an Amex 4-6-5
// (valorNumber); the expiry MM/YY (valorExp); the card type by its number alone, one of visa/mastercard/amex/discover, else
// "unknown", "" with no number (toValor reads the type from the number, not the AYCD list). `sent` is the page's own AYCD
// list for those rows (kind "aycd", app 1.9.87+), whose name on card, Only one checkout and billing-is-shipping it takes;
// without one (an older app), the billing name, false, and whether billing is the shipping address. The id maker gives one
// per profile, the object's key and its `id` field, random in production and fixed by the test.
const VALOR_TYPE = { visa: "visa", mastercard: "mastercard", amex: "amex", discover: "discover" };
const valorBrand = (n) => /^4/.test(n) ? "visa" : /^3[47]/.test(n) ? "amex" : /^5[1-5]/.test(n) || (n.length >= 4 && +n.slice(0, 4) >= 2221 && +n.slice(0, 4) <= 2720) ? "mastercard" : /^(6011|65|64[4-9]|622)/.test(n) ? "discover" : "";
const valorNumber = (n) => { const d = String(n).replace(/\D/g, ""); return d.length === 15 && /^3[47]/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 10)} ${d.slice(10)}` : d.replace(/(\d{4})(?=\d)/g, "$1 "); };
const valorExp = (m, y) => { const mm = String(m).replace(/\D/g, ""), yy = String(y).replace(/\D/g, ""); return +mm && yy ? `${mm.padStart(2, "0").slice(-2)}/${yy.slice(-2).padStart(2, "0")}` : ""; };
function valorPhone(s, country) {
  const raw = String(s || "").trim(), d = raw.replace(/\D/g, "");
  if (!((country && country !== "US" && country !== "CA") || (raw[0] === "+" && d[0] !== "1"))) {
    const t = d.length === 11 && d[0] === "1" ? d.slice(1) : d;
    if (t.length === 10) return `${t.slice(0, 3)}-${t.slice(3, 6)}-${t.slice(6)}`;
  }
  return raw;
}
function valorFromCsv(text, sent, id = () => crypto.randomUUID()) {
  const rows = parseCsv(text), head = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const out = {};
  rows.slice(1).map((r, i) => [r, Array.isArray(sent) ? sent[i] : null]).filter(([r]) => r.some((x) => String(x).trim())).forEach(([r, a]) => {
    const v = (k) => { const i = head.indexOf(k); return i < 0 || r[i] == null ? "" : String(r[i]); };
    const shipOf = ["first_name", "last_name", "shipping_street", "shipping_street_2", "shipping_city", "shipping_state", "shipping_zip_code", "shipping_country"];
    // The phone goes by the shipping address's country, or the billing address's when there's no shipping address.
    const phone = valorPhone(v("phone_num"), shipOf.some((k) => v(k)) ? v("shipping_country") : v("billing_country"));
    const place = (pre, first, last) => {
      const country = v(pre + "country");
      return { firstName: v(first), lastName: v(last), addressLine1: v(pre + "street"), addressLine2: v(pre + "street_2"),
        city: v(pre + "city"), countryName: placeName(COUNTRIES, country), countryCode: country, state: aycdState(v(pre + "state"), country), zipCode: v(pre + "zip_code") };
    };
    const ship = place("shipping_", "first_name", "last_name"), bill = place("billing_", "billing_first_name", "billing_last_name");
    const app = a && typeof a === "object" && !Array.isArray(a) ? a : null, pay = app && app.paymentDetails && typeof app.paymentDetails === "object" ? app.paymentDetails : {};
    const same = Object.keys(ship).every((k) => ship[k] === bill[k]);
    const num = v("cc_number").replace(/\D/g, ""), theId = id();
    out[theId] = { name: v("profile_name"), email: v("email"), phoneNumber: phone,
      billingSameAsShipping: app && typeof app.sameBillingAndShippingAddress === "boolean" ? app.sameBillingAndShippingAddress : same,
      oneCheckout: app ? app.onlyCheckoutOnce === true : false, quickTask: false,
      card: { holder: app && typeof pay.nameOnCard === "string" ? pay.nameOnCard : [bill.firstName, bill.lastName].filter(Boolean).join(" "),
        number: valorNumber(num), expiration: valorExp(v("cc_exp_month"), v("cc_exp_year")), cvv: v("cc_cvv"), type: num ? VALOR_TYPE[valorBrand(num)] || "unknown" : "" },
      shipping: ship, billing: bill, id: theId, totalSpent: 0 };
  });
  return JSON.stringify(out, null, 2);
}

// A Pokémon Center slot on Use Assigned Account whose profile already has a Target account (given out in this batch,
// or sent before) gets that account again (the owner's request, 2026-10-06), so the profile checks out with one email
// at both stores: its email in the row and on its AYCD profile. It's kept as a Pokémon Center
// row (pulls and order alerts find it there). If the email is on the owner's Pokémon Center list too, that account is
// used, with its own password, while it's free or already this profile's; if another buyer has it, the slot gets a
// free account as usual. Nothing counts toward the license's limit.
const REUSE_FROM = { pokemoncenter: "target" };
async function reuseAccount(env, lic, batch, f, profile, at, moves) {
  const from = REUSE_FROM[f.storeKey];
  if (!from || !profile) return null;
  // The Target list's own row (a slot's row of an account from the one list goes by listAccount).
  const t = await env.DB.prepare(`SELECT email, email_norm, password FROM accounts WHERE key_hash = ? AND store = ? AND profile = ? AND (sent_at IS NOT NULL OR batch = ?)
    AND ${OWN_ACCOUNT} ORDER BY batch = ? DESC, sent_at DESC, assigned_at DESC LIMIT 1`).bind(lic.hash, from, profile, batch, batch).first();
  if (!t) return null;
  const cur = await env.DB.prepare("SELECT key_hash, profile, email, password, batch FROM accounts WHERE store = ? AND email_norm = ?").bind(f.storeKey, t.email_norm).first();
  if (cur && cur.key_hash) {
    if (cur.key_hash !== lic.hash || cur.profile !== profile) return null;
    // The slot sent again (after a pull) takes it along, so declining the batch it was in before doesn't free it.
    if (cur.batch !== batch && !(await takeAccount(env, lic, batch, f.storeKey, t.email_norm, cur.batch, f.store, moves))) return null;
    return { email: cur.email, password: cur.password };
  }
  // Only while the Target account is still this buyer's for this profile (a decline meanwhile may have freed it).
  const still = "EXISTS (SELECT 1 FROM accounts s WHERE s.store = ? AND s.email_norm = ? AND s.key_hash = ? AND s.profile = ?)", own = [from, t.email_norm, lic.hash, profile];
  if (cur) return env.DB.prepare(`UPDATE accounts SET key_hash = ?, key_last4 = ?, batch = ?, store_name = ?, profile = ?, assigned_at = ?, sent_at = NULL
    WHERE store = ? AND email_norm = ? AND key_hash IS NULL AND ${still} RETURNING email, password`).bind(lic.hash, lic.last4, batch, f.store, profile, at, f.storeKey, t.email_norm, ...own).first();
  return env.DB.prepare(`INSERT OR IGNORE INTO accounts (store, email, email_norm, password, added_at, offer_id, key_hash, key_last4, batch, store_name, profile, assigned_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${still} RETURNING email, password`)
    .bind(f.storeKey, t.email, t.email_norm, t.password, at, "reuse:" + from, lic.hash, lic.last4, batch, f.store, profile, at, ...own).first();
}

// A slot at Target or Pokémon Center whose profile (by its name, same license) already has an account from the list: that
// account, so the profile checks out with one email at both stores. The slot's own row from before (sent again: in this
// batch already, or moved here from the batch it was in, as a Pokémon Center slot took its reused Target account along:
// "they had before"; moved back if this batch never posts), or a new row for it at this store, when the account came for
// the profile's slot at the other store ("reused"). Null when it has none, or when this batch gave it to another row here
// already (`taken`, store|email: two rows with one name): then the slot gets another account.
async function listAccount(env, lic, batch, f, profile, at, moves, taken) {
  if (!MASTER_STORES.has(f.storeKey) || !profile) return null;
  const m = await env.DB.prepare(`SELECT email, email_norm, password FROM accounts WHERE store = '${MASTER}' AND key_hash = ? AND profile = ?
    ORDER BY batch = ? DESC, sent_at IS NULL, assigned_at DESC LIMIT 1`).bind(lic.hash, profile, batch).first();
  if (!m || taken.has(f.storeKey + "|" + m.email_norm)) return null;
  const mine = { email: m.email, password: m.password, emailNorm: m.email_norm };
  const u = await env.DB.prepare("SELECT key_hash, profile, batch, offer_id FROM accounts WHERE store = ? AND email_norm = ?").bind(f.storeKey, m.email_norm).first();
  if (u) {
    if (u.key_hash !== lic.hash || u.profile !== profile || u.offer_id !== USE) return null;   // never another buyer's
    if (u.batch === batch) return { ...mine, how: "had" };
    if (await takeAccount(env, lic, batch, f.storeKey, m.email_norm, u.batch, f.store, moves)) return { ...mine, how: "back" };
    // It moved meanwhile (a decline dropped it, say): a row of its own here, if the account is still theirs.
  }
  // Only while it's still this profile's (a decline meanwhile may have put it back).
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO accounts (store, email, email_norm, password, added_at, offer_id, key_hash, key_last4, batch, store_name, profile, assigned_at)
    SELECT ?, email, email_norm, password, ?, '${USE}', key_hash, key_last4, ?, ?, profile, ? FROM accounts WHERE store = '${MASTER}' AND email_norm = ? AND key_hash = ? AND profile = ?
    RETURNING email, password`).bind(f.storeKey, at, batch, f.store, at, m.email_norm, lic.hash, profile).first();
  if (!r) return null;
  // Which store's slot it came from, for the store line: "reused from Target".
  const o = await env.DB.prepare(`SELECT store FROM accounts WHERE offer_id = '${USE}' AND email_norm = ? AND key_hash = ? AND store <> ? LIMIT 1`).bind(m.email_norm, lic.hash, f.storeKey).first();
  return { ...mine, how: "reused", from: o ? accountStoreName(o.store) : "" };
}
// A free account from the list for a slot at Target or Pokémon Center: it goes to the buyer's profile, and the slot gets a row
// of its own at its store, in one go. Never one that's a buyer's anywhere (an account on a store's own list with the same
// email, from before, say), or that has a row at this store already. `at` tells this slot's pick from the others' in the
// batch. A buyer's slot never gets one in an Only mine inbox; the owner's (`owner`: sent from their own FAFO) gets those
// first, then one buyers could get (2026-10-23).
async function claimListAccount(env, lic, batch, f, profile, at, owner = false) {
  const [c] = await env.DB.batch([
    env.DB.prepare(`UPDATE accounts SET key_hash = ?, key_last4 = ?, batch = ?, store_name = ?, profile = ?, assigned_at = ?, sent_at = NULL
      WHERE rowid = (SELECT rowid FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL
        AND NOT EXISTS (SELECT 1 FROM accounts g WHERE g.email_norm = m.email_norm AND g.key_hash IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.store = ? AND x.email_norm = m.email_norm)
        AND NOT EXISTS (SELECT 1 FROM accounts_aside s WHERE s.email_norm = m.email_norm)
        ${owner ? `ORDER BY ${IN_MINE("m.email_norm")} DESC, random()` : `AND NOT ${IN_MINE("m.email_norm")} ORDER BY random()`} LIMIT 1) RETURNING email, email_norm, password`)
      .bind(lic.hash, lic.last4, batch, f.store, profile, at, f.storeKey),
    env.DB.prepare(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id, key_hash, key_last4, batch, store_name, profile, assigned_at)
      SELECT ?, email, email_norm, password, ?, '${USE}', key_hash, key_last4, batch, store_name, profile, assigned_at FROM accounts
      WHERE store = '${MASTER}' AND key_hash = ? AND batch = ? AND profile = ? AND assigned_at = ? AND sent_at IS NULL`).bind(f.storeKey, at, lic.hash, batch, profile, at)]);
  const a = (c.results || [])[0];
  return a ? { email: a.email, password: a.password, emailNorm: a.email_norm } : null;
}

// The text without the line breaks at its end (CR or LF, any mix), as /[\r\n]+$/ would take them off, in one pass from the
// end: that regex backtracks on a long run of line breaks followed by anything else (160,000 then a letter took 8.7 seconds,
// the review of 1.9.159), and a logins file is whatever the buyer's FAFO sent.
const trimLineBreaks = (s) => {
  let e = s.length;
  while (e > 0 && (s.charCodeAt(e - 1) === 10 || s.charCodeAt(e - 1) === 13)) e--;
  return s.slice(0, e);
};

async function assignAccounts(env, lic, batch, files, now, moves, active) {
  const picks = new Map();
  // Pokémon Center after Target, so it can reuse the Target accounts given out in the same batch.
  const want = files.filter((f) => f.kind === "profiles" && f.assigned > 0).sort((a, b) => (REUSE_FROM[a.storeKey] ? 1 : 0) - (REUSE_FROM[b.storeKey] ? 1 : 0));
  if (!want.length) return picks;
  await freeAccounts(env, "sent_at IS NULL AND key_hash IS NOT NULL AND assigned_at < ?", now - assignStaleMs(env));
  const limit = await accountLimit(env, lic.hash);
  // Sent from the owner's own FAFO: its slots get the accounts in Only mine inboxes first (claimListAccount).
  const owner = want.some((f) => MASTER_STORES.has(f.storeKey)) && (await ownerHash(env)) === lic.hash;
  for (const f of want) {
    const logins = files.find((x) => x.kind === "logins" && x.store === f.store);
    const eol = /\r\n/.test(f.text) ? "\r\n" : "\n";
    const lines = logins ? logins.text.split(/\r?\n/).filter((x) => x.trim()) : [];
    const rows = parseCsv(f.text), col = (rows[0] || []).findIndex((h) => h.replace(/^\uFEFF/, "").trim() === "email");
    // The app puts these slots right after the ones with a login, so they start at row N + 1.
    const start = 1 + lines.length, asked = Math.min(f.assigned, Math.max(0, rows.length - start));
    // For the owner's master list (2026-12-14): these rows, by their place among the slots, are on Use Assigned Account.
    f.masterAsg = [lines.length, asked];
    // Sending the same batch again gets the same accounts, each for the same profile (a slot's row of an account from the
    // list goes by listAccount).
    const { results: had } = await env.DB.prepare(`SELECT email, password, profile FROM accounts WHERE key_hash = ? AND batch = ? AND store = ? AND ${OWN_ACCOUNT} ORDER BY assigned_at, rowid`)
      .bind(lic.hash, batch, f.storeKey).all();
    const res = [], taken = new Set(), from = new Map();
    const out = active && active.get(f.storeKey);
    let reused = 0, back = 0, more = true, why = "";
    const reuse = (name) => { reused++; from.set(name, (from.get(name) || 0) + 1); };
    for (let i = 0; i < asked; i++) {
      const profile = String(rows[start + i][0] || "").slice(0, 80);
      const l = await listAccount(env, lic, batch, f, profile, now + i, moves, taken);
      if (l) {
        res[i] = l; taken.add(f.storeKey + "|" + l.emailNorm);
        if (l.how === "reused") reuse(l.from); else if (l.how === "back") back++;
        continue;
      }
      const r = await reuseAccount(env, lic, batch, f, profile, now + i, moves);
      if (r) { res[i] = r; reuse(accountStoreName(REUSE_FROM[f.storeKey])); continue; }
      const h = had.findIndex((a) => a.profile === profile);
      if (h >= 0) { res[i] = had.splice(h, 1)[0]; continue; }
      // A declined slot sent again gets the account it had back, if it was kept for the profile's Pokémon Center slot.
      if (Object.values(REUSE_FROM).includes(f.storeKey)) {
        const k = await env.DB.prepare(`SELECT email, email_norm, password, batch FROM accounts WHERE key_hash = ? AND store = ? AND profile = ? AND batch LIKE '${PARKED}%'
          ORDER BY assigned_at DESC LIMIT 1`).bind(lic.hash, f.storeKey, profile).first();
        if (k && await takeAccount(env, lic, batch, f.storeKey, k.email_norm, k.batch, f.store, moves)) { res[i] = k; continue; }
      }
      // A profile sent again whose slot here isn't out any more (switched off, or cleared after a decline; the app says
      // which still are, 1.9.99+) gets back the account it had, while that's still this license's, instead of a new one
      // that counts toward its limit (the owner's request, 2026-10-07). Moved back if the batch never posts (undoMoves).
      if (out && profile && !out.has(profile)) {
        const k = await env.DB.prepare(`SELECT email, email_norm, password, batch FROM accounts WHERE key_hash = ? AND store = ? AND profile = ?
          AND sent_at IS NOT NULL AND batch IS NOT NULL AND batch != ? AND batch NOT LIKE '${PARKED}%' AND ${OWN_ACCOUNT}
          ORDER BY sent_at DESC, assigned_at DESC LIMIT 1`).bind(lic.hash, f.storeKey, profile, batch).first();
        if (k && await takeAccount(env, lic, batch, f.storeKey, k.email_norm, k.batch, f.store, moves)) { res[i] = k; back++; continue; }
      }
      if (!more) continue;
      // An account from the list counts once however many of the profile's slots use it (their rows are reuses).
      const held = await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE key_hash = ? AND ${OWN_ACCOUNT}`).bind(lic.hash).first();
      const atLimit = (held ? held.n : 0) >= limit;
      let a = null;
      if (!atLimit && MASTER_STORES.has(f.storeKey)) a = await claimListAccount(env, lic, batch, f, profile, now + i, owner);
      // The store's own list (other stores, and Target's or Pokémon Center's from before the one list): never an email
      // that's a buyer's anywhere, nor, for a buyer's slot, one whose email is in an Only mine inbox on the one list.
      if (!atLimit && !a) a = await env.DB.prepare(
        `UPDATE accounts SET key_hash = ?, key_last4 = ?, batch = ?, store_name = ?, profile = ?, assigned_at = ?, sent_at = NULL
         WHERE rowid = (SELECT rowid FROM accounts c WHERE c.store = ? AND c.key_hash IS NULL
           AND NOT EXISTS (SELECT 1 FROM accounts g WHERE g.email_norm = c.email_norm AND g.key_hash IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM accounts_aside s WHERE s.email_norm = c.email_norm)
           ${owner || !MASTER_STORES.has(f.storeKey) ? "" : `AND NOT ${IN_MINE("c.email_norm")}`} ORDER BY random() LIMIT 1) RETURNING email, password`
      ).bind(lic.hash, lic.last4, batch, f.store, profile, now + i, f.storeKey).first();
      if (a) { res[i] = a; if (a.emailNorm) taken.add(f.storeKey + "|" + a.emailNorm); }
      else {
        more = false; why = atLimit ? "limit" : "empty";   // only reuse from here on
        // A buyer's slot when the only free accounts on the list are in Only mine inboxes: the store line says so.
        if (!atLimit && !owner && MASTER_STORES.has(f.storeKey) && await env.DB.prepare(`SELECT 1 AS x FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL
          AND ${IN_MINE("m.email_norm")} LIMIT 1`).first()) why = "mine";
      }
    }
    // Rows left without an account go last, so line N of the logins file still goes with row N.
    const order = [...Array(asked).keys()].sort((x, y) => (res[x] ? 0 : 1) - (res[y] ? 0 : 1) || x - y);
    const aycd = files[files.indexOf(f) - 1];   // its AYCD list goes just before it
    if (order.some((x, k) => x !== k)) {
      const seg = order.map((x) => rows[start + x]), list = aycd && aycd.kind === "aycd" ? order.map((x) => aycd.list[lines.length + x]) : null;
      seg.forEach((r, k) => { rows[start + k] = r; });
      if (list) list.forEach((x, k) => { aycd.list[lines.length + k] = x; });
    }
    const got = order.map((x) => res[x]).filter(Boolean);
    if (got.length) {
      if (col >= 0) got.forEach((a, i) => { rows[start + i][col] = a.email; });
      f.text = rows.map((r) => r.map(csvCell).join(",")).join(eol);
      if (aycd && aycd.kind === "aycd") aycdEmails(aycd.list, lines.length, got.map((a) => a.email));
      const add = got.map((a) => `${a.email}:${a.password}`);
      if (logins) logins.text = trimLineBreaks(logins.text) + (lines.length ? eol : "") + add.join(eol);
      else files.splice(files.indexOf(f) + 1, 0, { store: f.store, kind: "logins", text: add.join(eol), storeKey: f.storeKey, assigned: 0 });
    }
    picks.set(f.store, { asked: f.assigned, got: got.length, ...(reused ? { reused, from: [...from.keys()].filter(Boolean) } : {}), ...(back ? { back } : {}),
      ...(why && got.length < asked ? { why } : {}) });
  }
  return picks;
}

// The owner's channel is told once when a store's list is down to ACCOUNTS_LOW_AT free accounts (15),
// and once more when it runs out. post=false only clears those again, after accounts are added or freed.
const lowAt = (env) => { const n = Math.floor(Number(env.ACCOUNTS_LOW_AT)); return String(env.ACCOUNTS_LOW_AT ?? "").trim() !== "" && n >= 0 ? n : 15; };
// On the one list, only the accounts buyers can get count: those in Only mine inboxes are the owner's own (2026-10-23).
async function stockCheck(env, store, name, post) {
  const c = await env.DB.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN key_hash IS NULL THEN 1 ELSE 0 END) AS free FROM accounts WHERE store = ? AND ${OWN_ACCOUNT}
    ${store === MASTER ? `AND NOT ${IN_MINE("accounts.email_norm")}` : ""}`).bind(store).first();
  const total = c ? c.n : 0, free = c && c.free || 0, low = lowAt(env);
  if (free > low) await env.DB.prepare("UPDATE account_stock SET low_at = NULL, empty_at = NULL WHERE store = ?").bind(store).run();
  else if (free > 0) await env.DB.prepare("UPDATE account_stock SET empty_at = NULL WHERE store = ?").bind(store).run();
  if (!post || !total || free > low) return;
  // Claimed before posting, so two batches finishing together tell the owner once.
  const empty = free === 0, now = Date.now();
  const r = await env.DB.prepare(empty
    ? `INSERT INTO account_stock (store, low_at, empty_at) VALUES (?, ?, ?) ON CONFLICT (store) DO UPDATE
       SET low_at = COALESCE(account_stock.low_at, excluded.low_at), empty_at = excluded.empty_at WHERE account_stock.empty_at IS NULL`
    : `INSERT INTO account_stock (store, low_at) VALUES (?, ?) ON CONFLICT (store) DO UPDATE
       SET low_at = excluded.low_at WHERE account_stock.low_at IS NULL`).bind(...(empty ? [store, now, now] : [store, now])).run();
  if (!r.meta || !r.meta.changes) return;
  // The one list (Target and Pokémon Center) is "your list"; a store's own is named.
  const what = store === MASTER ? "" : md(name) + " ";
  await webhookPost(env, { content: empty
    ? `🚫 **No ${what}accounts left** on your list for Use Assigned Account. Slots on it wait for you to assign one by hand until you send more from FAFO (Settings → Accounts to assign).`
    : `⚠️ **Only ${free} ${what}account${free === 1 ? "" : "s"} left** on your list for Use Assigned Account. Send more from FAFO (Settings → Accounts to assign).` });
}

// sent: the batch (or part of it) reached the channel, so its accounts are given out for good.
// Otherwise they go back to the list.
// An account from the list counts as sent once any slot's row of it reached the channel, also when it was first given in
// another batch that's still being sent.
async function settleAccounts(env, lic, batch, sent, now) {
  if (sent) await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET sent_at = ? WHERE key_hash = ? AND batch = ? AND sent_at IS NULL").bind(now, lic.hash, batch),
    env.DB.prepare(`UPDATE accounts SET sent_at = ? WHERE store = '${MASTER}' AND key_hash = ? AND sent_at IS NULL
      AND email_norm IN (SELECT email_norm FROM accounts WHERE key_hash = ? AND batch = ? AND offer_id = '${USE}')`).bind(now, lic.hash, lic.hash, batch)]);
  else await freeAccounts(env, "key_hash = ? AND batch = ? AND sent_at IS NULL", lic.hash, batch);
}

const offerStoreName = (x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, 40);
// Puts accounts on a list (`rows`: {email, password}), as the offers' review link, See my list's Add and a reassign's typed
// accounts do: one already there keeps its password, and a reused Target account on Pokémon Center's own list
// (reuseAccount) becomes the list's own, still with its slot. On the one list (MASTER), a free row with the same email left
// on Target's or Pokémon Center's own list from before goes: the one list has it now. And each goes in inbox `inbox` (an
// id), or the one its row names (`inbox` on the row: an id, or null for none), in the same batch (a transaction) as the
// account itself (2026-10-23): one meant for an Only mine inbox is never on the list without it, even for a moment, so a
// buyer's batch can't take it meanwhile, and isn't added at all if that inbox was deleted meanwhile. One in another inbox
// already stays there (`kept` counts those), so adding an account again never moves it out of an Only mine inbox; a row left
// by an account of the list that's gone (its email may come back now) goes first. A store's own row goes only once the one
// list has the email, and so does one set aside (accounts_aside: `back` counts those); a row with `asideAt` (Back on my list)
// goes on only while it's still set aside as it was read then (removed meanwhile, it stays removed). How many were added and kept, and
// whether an inbox was gone (`gone`: nothing meant for it was added).
async function addToList(env, store, rows, offerId, now, inbox = null) {
  let added = 0, kept = 0, gone = false, back = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100), stmts = [], adds = [], counts = [], there = [];
    const ibs = new Map();
    if (store === MASTER) {
      const norms = JSON.stringify(chunk.map((a) => a.email.toLowerCase()));
      for (const a of chunk) { const ib = a.inbox !== undefined ? a.inbox : inbox; if (ib) ibs.set(ib, [...(ibs.get(ib) || []), a.email.toLowerCase()]); }
      for (const ib of ibs.keys()) { there.push(stmts.length); stmts.push(env.DB.prepare("SELECT EXISTS (SELECT 1 FROM account_inboxes WHERE id = ?) AS ok").bind(ib)); }
      for (const [ib, list] of ibs) {
        counts.push(stmts.length);
        stmts.push(env.DB.prepare(`SELECT COUNT(*) AS n FROM account_inbox_of i JOIN account_inboxes b ON b.id = i.inbox_id WHERE i.inbox_id <> ?2
          AND i.email_norm IN (SELECT value FROM json_each(?1)) AND EXISTS (SELECT 1 FROM accounts a WHERE a.store = '${MASTER}' AND a.email_norm = i.email_norm)`).bind(JSON.stringify(list), ib));
      }
      stmts.push(env.DB.prepare(`DELETE FROM account_inbox_of WHERE email_norm IN (SELECT value FROM json_each(?))
        AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.store = '${MASTER}' AND a.email_norm = account_inbox_of.email_norm)`).bind(norms));
    }
    for (const a of chunk) {
      const ib = store === MASTER ? (a.inbox !== undefined ? a.inbox : inbox) : null;
      adds.push(stmts.length);
      stmts.push(env.DB.prepare(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (?7 IS NULL OR EXISTS (SELECT 1 FROM account_inboxes WHERE id = ?7))
         AND (?8 IS NULL OR EXISTS (SELECT 1 FROM accounts_aside WHERE email_norm = ?3 AND set_at = ?8))
       ON CONFLICT (store, email_norm) DO UPDATE SET password = excluded.password, added_at = excluded.added_at, offer_id = excluded.offer_id WHERE NOT (${OWN_ACCOUNT})`
      ).bind(store, a.email, a.email.toLowerCase(), a.password, now, offerId, ib || null, a.asideAt ?? null));
      if (store === MASTER) stmts.push(env.DB.prepare(`DELETE FROM accounts WHERE store IN ('target', 'pokemoncenter') AND email_norm = ?1 AND key_hash IS NULL AND ${OWN_ACCOUNT}
        AND EXISTS (SELECT 1 FROM accounts m WHERE m.store = '${MASTER}' AND m.email_norm = ?1)`).bind(a.email.toLowerCase()));
    }
    let backAt = -1;
    if (store === MASTER) {
      backAt = stmts.length;
      stmts.push(env.DB.prepare(`DELETE FROM accounts_aside WHERE email_norm IN (SELECT value FROM json_each(?))
        AND EXISTS (SELECT 1 FROM accounts m WHERE m.store = '${MASTER}' AND m.email_norm = accounts_aside.email_norm)`).bind(JSON.stringify(chunk.map((a) => a.email.toLowerCase()))));
    }
    for (const [ib, list] of ibs) stmts.push(env.DB.prepare(`INSERT INTO account_inbox_of (email_norm, inbox_id, set_at) SELECT j.value, ?2, ?3 FROM json_each(?1) j
      WHERE EXISTS (SELECT 1 FROM accounts a WHERE a.store = '${MASTER}' AND a.email_norm = j.value) AND EXISTS (SELECT 1 FROM account_inboxes WHERE id = ?2)
      ON CONFLICT (email_norm) DO UPDATE SET inbox_id = excluded.inbox_id, set_at = excluded.set_at
      WHERE NOT EXISTS (SELECT 1 FROM account_inboxes b WHERE b.id = account_inbox_of.inbox_id)`).bind(JSON.stringify(list), ib, now));
    const res = await env.DB.batch(stmts);
    added += adds.reduce((n, k) => n + (res[k].meta && res[k].meta.changes || 0), 0);
    kept += counts.reduce((n, k) => n + ((res[k].results || [])[0] || {}).n || 0, 0);
    if (there.some((k) => !((res[k].results || [])[0] || {}).ok)) gone = true;
    if (backAt >= 0) back += res[backAt].meta && res[backAt].meta.changes || 0;
  }
  return { added, kept, gone, back };
}

async function accountOffer(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const text = await request.text();
  if (text.length > 400_000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const store = String(b.store || "");
  if (!/^([a-z0-9]{2,24}|other:[^\r\n]{1,40})$/.test(store)) return json({ error: "store" }, 400);
  const storeName = offerStoreName(b.storeName) || store;
  const seen = new Set(), accounts = [];
  for (const a of Array.isArray(b.accounts) ? b.accounts : []) {
    const email = String(a && a.email || "").trim(), password = String(a && a.password || "");
    if (!/^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(email) || email.length > 120 || !password || password.length > 200 || /[\r\n]/.test(password)) return json({ error: "accounts", email }, 400);
    if (seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase()); accounts.push({ email, password });
  }
  if (!accounts.length || accounts.length > ACCOUNT_OFFER_MAX) return json({ error: "accounts" }, 400);
  const now = Date.now();
  ctx.waitUntil(expireOffers(env, now).catch((e) => console.error("offers", e)));
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM account_offers WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= ACCOUNT_OFFERS_PER_DAY) return json({ error: "too many tries today" }, 429);
  const o = {
    id: randomId(12), store, store_name: storeName, count: accounts.length, key_hash: lic.hash, key_last4: lic.last4,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), username: lic.username,
    status: "pending", review_token: randomId(24), created_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO account_offers (id, store, store_name, accounts, count, key_hash, key_last4, name, username, status, review_token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).bind(o.id, o.store, o.store_name, JSON.stringify(accounts), o.count, o.key_hash, o.key_last4, o.name, o.username, o.review_token, o.created_at).run();
  ctx.waitUntil((async () => {
    const id = await webhookPost(env, { content: offerMessage(url.origin, o) });
    if (id) await env.DB.prepare("UPDATE account_offers SET webhook_message_id = ? WHERE id = ?").bind(id, o.id).run();
  })().catch((e) => console.error("webhook", e)));
  return json({ status: "pending", count: o.count });
}

// Only the count goes to the channel; the emails are on the review page, the passwords nowhere.
function offerMessage(origin, o) {
  const who = [o.name ? `**${md(o.name)}**` : "", o.username ? `@${md(o.username)}` : "", `license …${o.key_last4}`].filter(Boolean).join(" · ");
  const link = `${origin}/accounts/review/${o.id}?t=${o.review_token}`;
  // Accounts for Target or Pokémon Center go on the one list, so they're just accounts; a store's own are named.
  const n = (k) => `${k} ${listStoreOf(o.store) === MASTER ? "" : md(o.store_name) + " "}account${k === 1 ? "" : "s"}`;
  const head = o.status === "added" ? `✅ **Added ${n(o.added || 0)} to your list** for Use Assigned Account`
    : o.status === "refused" ? `⛔ **${n(o.count)} refused**` : o.status === "expired" ? `⌛ **${n(o.count)} expired** before they were added`
    : `🗂️ **Add ${n(o.count)} to your list for Use Assigned Account?**`;
  return `${head}\nSent by ${who}${o.status === "pending" ? `\n[Review: add or refuse](${link})` : ""}`;
}

async function accountReview(request, env, ctx, url, id) {
  const o = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM account_offers WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "", inboxId = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
    inboxId = form && String(form.get("inbox") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!o || !(await sameText(t, o.review_token))) return page(404, "Accounts not found", "This review link isn't valid.");
  let done = "", err = "";
  const now = Date.now();
  if (o.status === "pending" && o.created_at < now - offerTtlMs(env)) { await expireOffers(env, now); o.status = "expired"; }
  // For the one list, once the owner has inboxes (2026-10-23), adding asks which one they go in.
  const inboxes = listStoreOf(o.store) === MASTER ? await listInboxes(env) : [];
  const inbox = inboxes.find((b) => b.id === inboxId) || null;
  if (o.status === "pending" && action === "add" && inboxes.length && !inbox) err = inboxId ? "That inbox isn't there any more: choose another." : "Choose the inbox they go in.";
  else if (o.status === "pending" && action === "add") {
    const list = JSON.parse(o.accounts || "[]");
    // Sent for Target or Pokémon Center (FAFO asks which): on the one list, for both.
    const { added, kept, gone, back } = await addToList(env, listStoreOf(o.store), list, o.id, now, inbox ? inbox.id : null);
    if (gone) err = "That inbox isn't there any more: choose another.";
    else {
      await env.DB.prepare("UPDATE account_offers SET status = 'added', added = ?, accounts = '[]', decided_at = ? WHERE id = ? AND status = 'pending'").bind(added, now, o.id).run();
      await stockCheck(env, listStoreOf(o.store), o.store_name, false);
      done = `Added ${added} to your list${inbox ? `, in ${inbox.name}` : ""}.${added < list.length ? ` ${list.length - added} ${list.length - added === 1 ? "was" : "were"} already on it.` : ""}`
        + (kept ? ` ${kept} already in another inbox stayed there (Move to inbox on See my list moves ${kept === 1 ? "it" : "them"}).` : "")
        + (back ? ` ${back === 1 ? "1 was" : `${back} were`} set aside (Account disabled or Need to generate), and ${back === 1 ? "is" : "are"} back on your list with the password typed.` : "");
    }
  } else if (o.status === "pending" && action === "refuse") {
    await env.DB.prepare("UPDATE account_offers SET status = 'refused', accounts = '[]', decided_at = ? WHERE id = ? AND status = 'pending'").bind(now, o.id).run();
    done = "Refused. Nothing was added.";
  }
  const cur = await env.DB.prepare("SELECT * FROM account_offers WHERE id = ?").bind(o.id).first();
  if (done && cur.webhook_message_id) ctx.waitUntil(webhookEdit(env, cur.webhook_message_id, { content: offerMessage(url.origin, cur) }).catch(() => {}));
  const st = listStoreOf(cur.store), one = st === MASTER;
  const mineToo = one && inboxes.some((b) => b.mine);
  const stats = await env.DB.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN key_hash IS NULL THEN 1 ELSE 0 END) AS free${mineToo
    ? `, SUM(CASE WHEN key_hash IS NULL AND NOT ${IN_MINE("accounts.email_norm")} THEN 1 ELSE 0 END) AS buyers` : ""} FROM accounts WHERE store = ? AND ${OWN_ACCOUNT}`).bind(st).first();
  const label = { pending: "Waiting for you", added: `Added ${cur.added} to your list`, refused: "Refused", expired: "Expired before it was added. Send the accounts again from FAFO." }[cur.status] || cur.status;
  const who = [cur.name, cur.username ? "@" + cur.username : "", "license …" + cur.key_last4].filter(Boolean).join(" · ");
  const emails = cur.status === "pending" ? JSON.parse(cur.accounts || "[]").map((a) => a.email) : [];
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (a, text, cls) => `<form method="post">${hidden}<button class="${cls}" type="submit" name="action" value="${a}">${esc(text)}</button></form>`;
  return page(200, one ? "Accounts for your list" : `${cur.store_name} accounts`, done || label,
    `<p class="who">${cur.count} account${cur.count === 1 ? "" : "s"} for Use Assigned Account${one ? " at Target and Pokémon Center" : ""}</p>
     <p class="small">${one ? "Your list is for Target and Pokémon Center both. Each slot on Use Assigned Account at either store gets one of your free accounts when its batch reaches your channel, with the email on its AYCD profile and, at Target, email:password in the logins file. A buyer's Target and Pokémon Center slots for one profile get the same account, and no other buyer gets it while they have it. Buyers never see them."
       : `Each slot on Use Assigned Account gets one of your free accounts when its batch reaches your channel, with the email on its AYCD profile and email:password in the logins file. Buyers never see them, and each one goes to one slot only.`}</p>
     ${cur.status === "pending" ? `<p class="small"><strong>Only add these if you sent them</strong> from your own FAFO (Settings → Accounts to assign).</p>` : ""}
     ${emails.length ? `<p class="small">${emails.slice(0, 12).map(esc).join("<br>")}${emails.length > 12 ? `<br>and ${emails.length - 12} more` : ""}</p>` : ""}
     <p class="small">${one ? "Your list" : `Your ${esc(cur.store_name)} list`}: ${stats.n || 0} account${stats.n === 1 ? "" : "s"}, ${stats.free || 0} free${mineToo ? ` (${stats.buyers || 0} for buyers)` : ""}.<br>Sent by ${esc(who)}, ${esc(new Date(cur.created_at).toISOString().replace("T", " ").slice(0, 16))} UTC</p>
     ${cur.status === "pending" && inboxes.length ? `<form method="post" class="edit" id="offer-add">${hidden}
       <label>Inbox<select name="inbox" required>${inboxOptions(inboxes, inbox ? inbox.id : "", "Choose an inbox…")}</select></label>
       <p class="hint">The inbox their emails go to. ${INBOX_KINDS_HINT} One already on your list stays in its inbox.</p></form>` : ""}
     ${err ? `<p class="err">${esc(err)}</p>` : ""}
     ${cur.status === "pending" ? `<div class="row">${inboxes.length ? `<button class="ok" style="flex:1" type="submit" form="offer-add" name="action" value="add">Add to my list</button>` : btn("add", "Add to my list", "ok")}${btn("refuse", "Refuse", "no")}</div>` : ""}`);
}

// Accounts come off the list the same way (app 1.9.90+, the owner's request): FAFO sends the emails, the channel
// gets the count and a review link (never the emails), and the owner removes them there, from every store's list
// they're on. One already given to a buyer's slot goes too, so order alerts on it stop reaching them; the review
// page says where each one is first. Asking is limited like offers, and an ask nobody decided on expires.
const ACCOUNT_REMOVALS_PER_DAY = 5;
const expireRemovals = (env, now) => env.DB.prepare("UPDATE account_removals SET status = 'expired', emails = '[]', decided_at = ? WHERE status = 'pending' AND created_at < ?")
  .bind(now, now - offerTtlMs(env)).run();
const ACCOUNT_STORE_NAMES = { [MASTER]: "Target and Pokémon Center", target: "Target", walmart: "Walmart", bestbuy: "Best Buy", amazon: "Amazon", gamestop: "GameStop", pokemoncenter: "Pokémon Center", costco: "Costco", samsclub: "Sam's Club", nike: "Nike" };
const accountStoreName = (k) => ACCOUNT_STORE_NAMES[k] || String(k).replace(/^other:/, "");

async function accountRemove(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const text = await request.text();
  if (text.length > 200_000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).map((e) => String(e || "").trim().toLowerCase()))];
  if (!emails.length || emails.length > ACCOUNT_OFFER_MAX || emails.some((e) => e.length > 120 || !/^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(e))) return json({ error: "emails" }, 400);
  const now = Date.now();
  ctx.waitUntil(expireRemovals(env, now).catch((e) => console.error("removals", e)));
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM account_removals WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= ACCOUNT_REMOVALS_PER_DAY) return json({ error: "too many tries today" }, 429);
  const o = {
    id: randomId(12), count: emails.length, key_hash: lic.hash, key_last4: lic.last4,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), username: lic.username,
    status: "pending", review_token: randomId(24), created_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO account_removals (id, emails, count, key_hash, key_last4, name, username, status, review_token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).bind(o.id, JSON.stringify(emails), o.count, o.key_hash, o.key_last4, o.name, o.username, o.review_token, o.created_at).run();
  ctx.waitUntil((async () => {
    const id = await webhookPost(env, { content: removalMessage(url.origin, o) });
    if (id) await env.DB.prepare("UPDATE account_removals SET webhook_message_id = ? WHERE id = ?").bind(id, o.id).run();
  })().catch((e) => console.error("webhook", e)));
  return json({ status: "pending", count: o.count });
}

// As with offers, only the count goes to the channel; the emails are on the review page.
function removalMessage(origin, o) {
  const who = [o.name ? `**${md(o.name)}**` : "", o.username ? `@${md(o.username)}` : "", `license …${o.key_last4}`].filter(Boolean).join(" · ");
  const link = `${origin}/accounts/removal/${o.id}?t=${o.review_token}`;
  const n = (k) => `${k} account${k === 1 ? "" : "s"}`;
  const head = o.status === "removed" ? `🗑️ **Took ${n(o.removed || 0)} off your list** for Use Assigned Account`
    : o.status === "kept" ? `↩️ **Kept ${n(o.count)}** on your list` : o.status === "expired" ? `⌛ **Removing ${n(o.count)} expired** before you decided`
    : `🗑️ **Take ${n(o.count)} off your list for Use Assigned Account?**`;
  return `${head}\nAsked by ${who}${o.status === "pending" ? `\n[Review: remove or keep](${link})` : ""}`;
}

async function accountRemovalReview(request, env, ctx, url, id) {
  const o = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM account_removals WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!o || !(await sameText(t, o.review_token))) return page(404, "Not found", "This review link isn't valid.");
  let done = "";
  const now = Date.now();
  if (o.status === "pending" && o.created_at < now - offerTtlMs(env)) { await expireRemovals(env, now); o.status = "expired"; }
  const list = o.status === "pending" ? JSON.parse(o.emails || "[]") : [];
  // Where each email is on the list now (a store's list each), to show before deciding.
  const where = new Map();
  for (let i = 0; i < list.length; i += 100) {
    const res = await env.DB.batch(list.slice(i, i + 100).map((e) => env.DB.prepare("SELECT store, key_hash, key_last4, profile, sent_at, offer_id FROM accounts WHERE email_norm = ? ORDER BY store").bind(e)));
    res.forEach((r, k) => where.set(list[i + k], r.results || []));
  }
  // Ones set aside (Account disabled, Need to generate: 2026-10-23) are on the owner's list too, for this.
  const asideAt = new Map();
  for (let i = 0; i < list.length; i += 500) for (const r of (await env.DB.prepare("SELECT email_norm, list FROM accounts_aside WHERE email_norm IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(list.slice(i, i + 500))).all()).results) asideAt.set(r.email_norm, r.list);
  if (o.status === "pending" && action === "remove") {
    let removed = 0;
    const stores = new Set();
    for (let i = 0; i < list.length; i += 100) {
      const res = await env.DB.batch(list.slice(i, i + 100).flatMap((e) => [env.DB.prepare("DELETE FROM accounts WHERE email_norm = ?").bind(e),
        env.DB.prepare("DELETE FROM accounts_aside WHERE email_norm = ?").bind(e)]));
      for (let k = 0; k < res.length; k += 2) {
        const e = list[i + k / 2];
        if (res[k].meta && res[k].meta.changes || res[k + 1].meta && res[k + 1].meta.changes) { removed++; (where.get(e) || []).forEach((a) => stores.add(a.store)); }
      }
    }
    await env.DB.prepare("UPDATE account_removals SET status = 'removed', removed = ?, emails = '[]', decided_at = ? WHERE id = ? AND status = 'pending'").bind(removed, now, o.id).run();
    if (removed) await sweepInboxes(env);
    for (const st of stores) await stockCheck(env, st, accountStoreName(st), false);
    const left = list.length - removed;
    done = `Took ${removed} off your list.${left ? ` ${left} ${left === 1 ? "wasn't" : "weren't"} on it.` : ""}`;
  } else if (o.status === "pending" && action === "keep") {
    await env.DB.prepare("UPDATE account_removals SET status = 'kept', emails = '[]', decided_at = ? WHERE id = ? AND status = 'pending'").bind(now, o.id).run();
    done = "Kept. Nothing was removed.";
  }
  const cur = await env.DB.prepare("SELECT * FROM account_removals WHERE id = ?").bind(o.id).first();
  if (done && cur.webhook_message_id) ctx.waitUntil(webhookEdit(env, cur.webhook_message_id, { content: removalMessage(url.origin, cur) }).catch(() => {}));
  const label = { pending: "Waiting for you", removed: `Took ${cur.removed} off your list`, kept: "Kept. Nothing was removed.", expired: "Expired before you decided. Ask again from FAFO." }[cur.status] || cur.status;
  const who = [cur.name, cur.username ? "@" + cur.username : "", "license …" + cur.key_last4].filter(Boolean).join(" · ");
  const pending = cur.status === "pending";
  const spot = (a) => `${esc(accountStoreName(a.store))}: ${!a.key_hash ? "free" : `given to license …${esc(a.key_last4 || "")}${a.profile ? ` for ${esc(a.profile)}` : ""}${a.sent_at ? "" : ", in a batch being sent"}`}`;
  // An account from the one list shows once: its slots' own rows at each store (USE) go with it.
  const line = (e) => { const rows = (where.get(e) || []).filter((a) => a.offer_id !== USE), x = asideAt.get(e);
    return `<strong>${esc(e)}</strong>: ${rows.length || x ? [...rows.map(spot), ...(x ? [esc(`on ${asideList(x)}`)] : [])].join("; ") : "not on your list"}`; };
  const given = pending && list.some((e) => (where.get(e) || []).some((a) => a.key_hash));
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (a, text, cls) => `<form method="post">${hidden}<button class="${cls}" type="submit" name="action" value="${a}">${esc(text)}</button></form>`;
  return page(200, "Remove accounts", done || label,
    `<p class="who">${cur.count} account${cur.count === 1 ? "" : "s"} to take off your list for Use Assigned Account</p>
     ${pending ? `<p class="small"><strong>Only remove these if you asked</strong> from your own FAFO (Settings → Accounts to assign). Each comes off every store's list it's on, and no more slots get it.</p>
       <p class="small">${list.slice(0, 50).map(line).join("<br>")}${list.length > 50 ? `<br>and ${list.length - 50} more` : ""}</p>` : ""}
     ${given ? `<p class="small">One given to a buyer's slot stops reporting its orders to them once it's removed.</p>` : ""}
     <p class="small">Asked by ${esc(who)}, ${esc(new Date(cur.created_at).toISOString().replace("T", " ").slice(0, 16))} UTC</p>
     ${pending ? `<div class="row">${btn("remove", "Remove from my list", "no")}${btn("keep", "Keep them", "ok")}</div>` : ""}`);
}

// See my list (app 1.9.102+, the owner's request, 2026-10-09): FAFO asks for a link to the list, which goes to the
// owner's channel like every other review link, so only the owner opens it, whichever licensed FAFO asked. The page reads
// the list as it is each time it's opened: every store's accounts, free or given (to which license, for which profile,
// held for a Pokémon Center slot, or reused there from Target), never a password. Remove asks first, then takes the email
// off every store's list, as Remove accounts does. Edit (the owner's request: "make it to where I can edit the list")
// changes an account's password, or its email while it's free, and gives one that's been given back to the list
// (freeAccounts, as /admin/accounts/free does); Reassign gives a buyer's slots another account in place of theirs
// (swapAccount, 2026-10-14); Add puts accounts on a store's list as the offers' review link does.
// The link works for 24 hours.
const ACCOUNT_LISTS_PER_DAY = 10;
const LIST_PICK_MAX = 5000;   // accounts ticked on the list that one Copy or Remove takes
const LIST_REASSIGN_MAX = 100;   // and that one Reassign takes
// A batch whose channel message isn't recorded yet (submissions.webhook_message_id) is being sent: its accounts were read
// before it posts. One whose worker stopped before posting stops counting after this.
const BATCH_SENDING_MS = 10 * 60 * 1000;
// What the list's search compares: lowercase, accents taken off (so "pokemon" finds Pokémon Center), as LIST_SCRIPT does to
// what's typed.
const searchText = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const ACCOUNT_LIST_TTL_MS = 24 * 3600 * 1000;
async function accountListAsk(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const text = await request.text();
  if (text.length > 2000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const now = Date.now();
  await env.DB.prepare("DELETE FROM account_lists WHERE created_at < ?").bind(now - 7 * 86400000).run();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM account_lists WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= ACCOUNT_LISTS_PER_DAY) return json({ error: "too many tries today" }, 429);
  const o = { id: randomId(12), key_hash: lic.hash, key_last4: lic.last4, username: lic.username,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), view_token: randomId(24), created_at: now };
  await env.DB.prepare("INSERT INTO account_lists (id, key_hash, key_last4, name, username, view_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(o.id, o.key_hash, o.key_last4, o.name, o.username, o.view_token, o.created_at).run();
  const who = [o.name ? `**${md(o.name)}**` : "", o.username ? `@${md(o.username)}` : "", `license …${o.key_last4}`].filter(Boolean).join(" · ");
  const id = await webhookPost(env, { content: `📋 **Your list for Use Assigned Account**\nAsked by ${who}\n[See or edit the list](${url.origin}/accounts/list/${o.id}?t=${o.view_token}) · the link works for 24 hours` });
  if (!id) { await env.DB.prepare("DELETE FROM account_lists WHERE id = ?").bind(o.id).run(); return json({ error: "couldn't post to the channel" }, 502); }
  return json({ status: "sent" });
}

// The Add box reads lines as FAFO's Send accounts does (parseAccountLines): email:password, email,password as CSV
// (quoted cells too, as FAFO writes a password with : , or " in it), email:password:inbox email:inbox password (the
// account's own password is kept), or an email on its own with the box's password for those lines. Like FAFO's Import
// accounts, it skips a first line naming the columns, and it takes a tab between the cells too. A Pokémon Center
// account's password is its inbox's.
const LIST_EMAIL = /^[^\s@:,"]+@[^\s@:,"]+\.[^\s@:,"]+$/;
// A line's cells, split at `sep`: each one either "quoted" (with "" for a quote) or with no quote in it at all. Null for
// any other line, so a stray quote is reported as a line that couldn't be read, never read as some other password.
function listCells(line, sep) {
  const cells = [];
  for (let i = 0; ;) {
    while (line[i] === " ") i++;
    if (line[i] === '"') {
      let v = "";
      for (i++; ; i++) {
        if (i >= line.length) return null;
        if (line[i] === '"') { if (line[i + 1] === '"') { v += '"'; i++; continue; } i++; break; }
        v += line[i];
      }
      while (line[i] === " ") i++;
      cells.push(v);
      if (i >= line.length) return cells;
      if (line[i] !== sep) return null;
      i++;
    } else {
      const j = line.indexOf(sep, i), v = line.slice(i, j < 0 ? line.length : j);
      if (v.includes('"')) return null;
      cells.push(v.trim());
      if (j < 0) return cells;
      i = j + 1;
    }
  }
}
function parseListLines(text, shared) {
  const rows = [], bad = [], bare = [], seen = new Set();
  String(text || "").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), n = i + 1;
    if (!line) return;
    if (line.length > 600) { bad.push(n); return; }
    let a = null;
    const parts = line.split(":");
    if (LIST_EMAIL.test(line)) { if (!shared) { bare.push(n); return; } a = { email: line, password: shared }; }
    if (!a && parts.length >= 4 && LIST_EMAIL.test(parts[0].trim())) {
      for (let k = 2; k < parts.length - 1; k++) {
        if (!LIST_EMAIL.test(parts[k].trim())) continue;
        const pw = parts.slice(1, k).join(":");
        if (pw && parts.slice(k + 1).join(":")) a = { email: parts[0].trim(), password: pw };
        break;
      }
    }
    if (!a) {
      const cells = listCells(line, line.includes("\t") ? "\t" : ",") || [];
      if (i === 0 && /^e-?mail/i.test(cells[0] || "") && !line.includes("@")) return;
      if (LIST_EMAIL.test(cells[0] || "") && cells[1] && ((!cells[2] && !cells[3]) || (LIST_EMAIL.test(cells[2] || "") && cells[3]))) a = { email: cells[0], password: cells[1] };
    }
    if (!a && parts.length === 2 && LIST_EMAIL.test(parts[0].trim()) && parts[1].trim()) a = { email: parts[0].trim(), password: parts[1].trim() };
    if (!a || a.email.length > 120 || a.password.length > 200 || /[\r\n]/.test(a.password)) { bad.push(n); return; }
    const k = a.email.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k); rows.push(a);
  });
  return { rows, bad, bare };
}
const lineList = (ns) => `${ns.length === 1 ? "Line" : "Lines"} ${ns.slice(0, 10).join(", ")}${ns.length > 10 ? ` and ${ns.length - 10} more` : ""}`;

// The list's search and ticks. The search box shows the rows with every word typed in their email, store or status
// (data-q), and hides a store with none; it's kept for the tab (sessionStorage), so it's still there after a change sends
// the page back to the list, and ?q= sets it. Ticks: Shift+click ticks every row shown between it and the last one
// clicked, a store's header box and Tick all (Tick shown, while searching) tick the rows shown, ticks on rows the search
// hides stay (the bar counts them), and the bar shows once one is ticked. Copy emails reads them from the page; Copy email:password asks the worker
// (POST action=copy) and puts the lines on the clipboard, one per line (CRLF), in the order shown, as FAFO copies logins.
// Without the script, the boxes still go with Remove.
const LIST_SCRIPT = `<script>
(() => {
  const bar = document.getElementById("bulk"), msg = document.getElementById("bulk-msg");
  if (!bar) return;
  const T = bar.querySelector('input[name="t"]').value;
  const boxes = () => [...document.querySelectorAll('input[name="pick"]')], ticked = () => boxes().filter((b) => b.checked);
  const shown = (b) => !b.closest("tr").hidden, visible = () => boxes().filter(shown);
  const find = document.getElementById("find"), KEY = "list-find:" + location.pathname;
  const say = (s) => { msg.textContent = s; };
  document.querySelectorAll(".js").forEach((e) => { e.hidden = false; });
  let last = null;
  const searching = () => !!find.value.trim();
  const paint = () => {
    const k = ticked().length, out = ticked().filter((b) => !shown(b)).length;
    bar.querySelector(".n").textContent = k + (k === 1 ? " account ticked" : " accounts ticked") + (out ? " (" + out + " not shown)" : "");
    bar.hidden = !k;
    // A section's box (a store's, or an inbox's on the one list) goes with the rows in its section.
    document.querySelectorAll("input.all").forEach((a) => {
      const s = visible().filter((b) => a.closest("section").contains(b)), on = s.filter((b) => b.checked).length;
      a.checked = !!s.length && on === s.length; a.indeterminate = on > 0 && on < s.length;
    });
    const v = visible(), all = document.querySelector("[data-pickall]"), every = !!v.length && v.every((b) => b.checked);
    all.textContent = (every ? "Untick " : "Tick ") + (searching() ? "shown" : "all");
    all.disabled = !v.length;
  };
  const filter = () => {
    const words = find.value.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").split(/\\s+/).filter(Boolean);
    let n = 0, total = 0;
    document.querySelectorAll("section.store").forEach((sec) => {
      let k = 0;
      // Counted as the page counts accounts: a reuse of a Target account isn't one of the owner's own.
      sec.querySelectorAll("tbody tr").forEach((tr) => {
        const on = words.every((w) => tr.dataset.q.includes(w)), mine = !tr.hasAttribute("data-reuse");
        tr.hidden = !on; k += on; if (mine) { total++; n += on; }
      });
      sec.hidden = !k;
    });
    document.getElementById("shown").textContent = words.length ? n + " of " + total + " shown" : "";
    document.getElementById("none-match").hidden = !words.length || !!n;
    try { sessionStorage.setItem(KEY, find.value); } catch (e) {}
    paint();
  };
  const put = async (text) => {
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((s) => new Blob([s], { type: "text/plain" })) })]); return true; } catch (e) {}
    }
    const s = await text;
    try { await navigator.clipboard.writeText(s); return true; } catch (e) {}
    const ta = document.createElement("textarea");
    ta.value = s; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
    ta.remove();
    return ok;
  };
  const copy = async (kind) => {
    const rows = ticked();
    if (!rows.length) return;
    say("Copying…");
    let info = null;
    const seen = new Set(), emails = rows.map((b) => b.dataset.email).filter((e) => !seen.has(e.toLowerCase()) && seen.add(e.toLowerCase()));
    const text = kind === "emails" ? Promise.resolve(emails.join("\\r\\n"))
      : fetch(location.pathname, { method: "POST", body: new URLSearchParams([["t", T], ["action", "copy"], ...rows.map((b) => ["pick", b.value])]) })
        .then((r) => r.ok ? r.json() : Promise.reject(r.status)).then((d) => { info = d; return d.lines.length ? d.lines.join("\\r\\n") : Promise.reject("none"); });
    let ok;
    try { ok = await put(text); }
    catch (code) {
      say(code === 410 ? "This link has expired. Ask again from FAFO." : code === "none" ? "Nothing copied: " + (rows.length === 1 ? "it isn't" : "those aren't") + " on your list any more."
        : "Couldn't get them from the server. Try again.");
      return;
    }
    if (!ok) { say("Your browser didn't allow copying."); return; }
    const n = info ? info.lines.length : emails.length, miss = info && info.missing, over = info && info.over;
    say("Copied " + n + (info ? (n === 1 ? " email:password" : " email:password lines") : (n === 1 ? " email" : " emails")) + "."
      + (miss ? " " + miss + (miss === 1 ? " isn't" : " aren't") + " on your list any more." : "")
      + (over ? " " + over + " more weren't copied: ${LIST_PICK_MAX} at most at once." : ""));
  };
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.name === "pick") {
      if (e.shiftKey && last && last !== t && shown(last)) {
        const all = visible(), i = all.indexOf(last), j = all.indexOf(t);
        all.slice(Math.min(i, j), Math.max(i, j) + 1).forEach((b) => { b.checked = t.checked; });
        const sel = getSelection(); if (sel) sel.removeAllRanges();
      }
      last = t; say(""); paint();
    } else if (t.classList.contains("all")) {
      visible().filter((b) => t.closest("section").contains(b)).forEach((b) => { b.checked = t.checked; }); say(""); paint();
    } else if (t.hasAttribute("data-pickall")) {
      const v = visible(), on = !v.every((b) => b.checked); v.forEach((b) => { b.checked = on; }); say(""); paint();
    } else if (t.hasAttribute("data-clear")) {
      boxes().forEach((b) => { b.checked = false; }); say(""); paint();
    } else if (t.dataset.copy) copy(t.dataset.copy);
    else if (t.value === "move-inbox" && t.form === bar && !bar.elements.to_inbox.value) { e.preventDefault(); say("Pick the inbox to move them to first."); }
    else if (t.value === "aside" && t.form === bar && !bar.elements.aside_to.value) { e.preventDefault(); say("Pick where they go first."); }
  });
  // Enter on a tick box would send the bar's form, whose only submit button is Remove.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.name === "pick") e.preventDefault();
    if (e.key === "Escape" && e.target === find && find.value) { find.value = ""; filter(); }
  });
  find.addEventListener("input", filter);
  // A ?q= in the link sets the search once; it then leaves the address, so a reload keeps what's typed since.
  const qs = new URLSearchParams(location.search);
  let q0 = qs.get("q");
  if (q0 !== null) { qs.delete("q"); try { history.replaceState(null, "", location.pathname + "?" + qs); } catch (e) {} }
  else { try { q0 = sessionStorage.getItem(KEY); } catch (e) {} }
  if (q0) find.value = q0;
  filter();
  addEventListener("pageshow", filter);   // ticks and a search the browser puts back on Back come after the first paint
})();
</script>`;

// Reassign (2026-10-14, the owner's request: "a way for me to reassign a buyer's assigned account in case there's something
// wrong with the original account"): a buyer's account from the one list is swapped for another, a free one from the list
// (picked at random, or the one the owner names; `want`, its email_norm). The new one takes over what the old one had: the
// license, the profile, the batch it was first given in and when that was sent, and every slot's row of it (USE: its email
// and password, in the same batches, sent when they were), so pulls, declines, slots sent again and order alerts go by the
// new one. `assigned_at` becomes `stamp` (now) on all of them: order alerts drop orders from before the day before that, so
// an order placed on the new account for someone else doesn't reach this buyer. The old one comes off the list ("remove")
// or goes back on it as free ("free"). In one batch (a transaction), and only while the old one is still that buyer's for
// that profile, it and its slots' rows were sent, and no batch of theirs is being sent (`since`): a batch reads its
// accounts before it posts, so swapping meanwhile would post the old email. The new one has no row anywhere else (another
// store's list, or a slot's row at Target or Pokémon Center), so its slots' rows can take its email. Its email and email_norm,
// or null when nothing changed (the old one changed meanwhile, or no account could take its place). `skip` (a JSON list of
// email_norms) is never picked: the old accounts of the same reassign, so one put back free isn't given to the next buyer.
// `oldWay` "disabled" or "generate" sets the old one aside on that list (accounts_aside) as it comes off the list.
// Inboxes (2026-10-23): a buyer's slots never get one in an Only mine inbox; the owner's (`owner`) get those first. An old
// one taken off the list leaves its inbox; one put back free stays in it.
async function swapAccount(env, a, want, oldWay, stamp, since, skip = "[]", owner = false) {
  const binds = [a.email_norm, a.key_hash, a.profile ?? null, stamp];
  // The new one, once taken: given to the same buyer and profile at `stamp`.
  const taken = `EXISTS (SELECT 1 FROM accounts n WHERE n.store = '${MASTER}' AND n.key_hash = ?2 AND n.profile IS ?3 AND n.assigned_at = ?4 AND n.email_norm <> ?1)`;
  const [c] = await env.DB.batch([
    env.DB.prepare(`UPDATE accounts SET (key_hash, key_last4, batch, store_name, profile, sent_at) = (SELECT o.key_hash, o.key_last4, o.batch, o.store_name, o.profile, o.sent_at
        FROM accounts o WHERE o.store = '${MASTER}' AND o.email_norm = ?1), assigned_at = ?4
      WHERE rowid = (SELECT m.rowid FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL AND m.email_norm <> ?1 AND (?6 IS NULL OR m.email_norm = ?6)
          AND m.email_norm NOT IN (SELECT value FROM json_each(?7))
          AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.email_norm = m.email_norm AND x.store <> '${MASTER}')
          AND NOT EXISTS (SELECT 1 FROM accounts_aside s WHERE s.email_norm = m.email_norm)
          ${owner ? `ORDER BY ${IN_MINE("m.email_norm")} DESC, random()` : `AND NOT ${IN_MINE("m.email_norm")} ORDER BY random()`} LIMIT 1)
        AND EXISTS (SELECT 1 FROM accounts o WHERE o.store = '${MASTER}' AND o.email_norm = ?1 AND o.key_hash = ?2 AND o.profile IS ?3 AND o.sent_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM accounts u WHERE u.offer_id = '${USE}' AND u.email_norm = ?1 AND u.key_hash = ?2 AND u.sent_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.key_hash = ?2 AND s.webhook_message_id IS NULL AND s.created_at > ?5)
      RETURNING email, email_norm`).bind(...binds, since, want ?? null, skip),
    env.DB.prepare(`UPDATE accounts SET (email, email_norm, password) = (SELECT n.email, n.email_norm, n.password FROM accounts n WHERE n.store = '${MASTER}' AND n.key_hash = ?2
        AND n.profile IS ?3 AND n.assigned_at = ?4 AND n.email_norm <> ?1), assigned_at = ?4
      WHERE offer_id = '${USE}' AND email_norm = ?1 AND key_hash = ?2 AND ${taken}`).bind(...binds),
    // Set aside (Account disabled, Need to generate: 2026-10-23), with its password, its inbox and whose it was, before it goes.
    ...(isAside(oldWay) ? [env.DB.prepare(`INSERT INTO accounts_aside (email_norm, email, password, list, inbox_id, from_last4, from_profile, set_at)
        SELECT o.email_norm, o.email, o.password, ?5, (SELECT inbox_id FROM account_inbox_of WHERE email_norm = ?1), o.key_last4, o.profile, ?4
        FROM accounts o WHERE o.store = '${MASTER}' AND o.email_norm = ?1 AND o.key_hash = ?2 AND ${taken}
        ON CONFLICT (email_norm) DO UPDATE SET email = excluded.email, password = excluded.password, list = excluded.list, inbox_id = excluded.inbox_id,
          from_last4 = excluded.from_last4, from_profile = excluded.from_profile, set_at = excluded.set_at`).bind(...binds, oldWay)] : []),
    env.DB.prepare(oldWay === "free" ? `UPDATE accounts SET ${FREE_ACCOUNT} WHERE store = '${MASTER}' AND email_norm = ?1 AND key_hash = ?2 AND ${taken}`
      : `DELETE FROM accounts WHERE store = '${MASTER}' AND email_norm = ?1 AND key_hash = ?2 AND ${taken}`).bind(...binds),
    env.DB.prepare(`DELETE FROM account_inbox_of WHERE email_norm = ?1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE store = '${MASTER}' AND email_norm = ?1)`).bind(a.email_norm),
  ]);
  return (c.results || [])[0] || null;
}

// Views (the list, an account to edit, Remove's and Reassign's questions) answer GET or POST; changes, Copy email:password,
// and Remove and Reassign for the ticked (ask-many and reassign, whose ticks come only in a POST) only POST. A change is made on
// the list as it is then, so an account given to a slot meanwhile is never changed as if it were still free.
async function accountListPage(request, env, url, id) {
  const o = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM account_lists WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", form = null;
  if (request.method === "POST") {
    form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!o || !(await sameText(t, o.view_token))) return page(404, "Not found", "This link isn't valid.");
  const now = Date.now();
  const until = o.created_at + ACCOUNT_LIST_TTL_MS;
  if (now > until) return page(410, "Your list", "This link has expired. Ask again from FAFO: Settings → Accounts to assign → See my list.");
  const post = request.method === "POST";
  const get = (k) => String((form ? form.get(k) : url.searchParams.get(k)) ?? "");
  const action = get("action"), store = get("store").slice(0, 64), email = get("email").trim().toLowerCase().slice(0, 200);
  const when = (x) => new Date(x).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const keep = (k, v) => `<input type="hidden" name="${k}" value="${esc(v)}">`;
  const back = `<p><a class="back" href="${esc(url.pathname)}?t=${esc(encodeURIComponent(t))}">← Back to the list</a></p>`;
  const isReuse = (a) => String(a.offer_id || "").startsWith("reuse:");
  const reusedFrom = (a) => accountStoreName(String(a.offer_id).slice("reuse:".length));
  // An account's status as text (statusText, for the search) and as HTML (status). One from the one list says which of the
  // buyer's slots use it (`us`: their rows, USE): "Given to license …1234, Kim: Target, sent …; Pokémon Center, sent …".
  const sentText = (x) => x.sent_at ? `, sent ${when(x.sent_at)}` : ", in a batch being sent";
  const statusText = (a, us) => !a.key_hash ? "Free"
    : a.store === MASTER ? `Given to license …${a.key_last4 || ""}${a.profile ? `, ${a.profile}` : ""}${us && us.length ? `: ${us.map((u) => accountStoreName(u.store) + sentText(u)).join("; ")}` : sentText(a)}`
    : isReuse(a) ? `Reused from ${reusedFrom(a)} for license …${a.key_last4 || ""}${a.profile ? `, ${a.profile}` : ""}`
    : String(a.batch || "").startsWith(PARKED) ? `Held for license …${a.key_last4 || ""}${a.profile ? `, ${a.profile}` : ""}: its Pokémon Center slot still uses it`
    : `Given to license …${a.key_last4 || ""}${a.profile ? `, ${a.profile}` : ""}${sentText(a)}`;
  const status = (a, us) => esc(statusText(a, us));
  // In the list itself, an account from the one list that a buyer has gets a line for each of their slots that uses it.
  const statusCell = (a, us) => a.store === MASTER && a.key_hash && us && us.length
    ? esc(`Given to license …${a.key_last4 || ""}${a.profile ? `, ${a.profile}` : ""}:`) + us.map((u) => "<br>" + esc(accountStoreName(u.store) + sentText(u))).join("")
    : status(a, us);
  // The slots' own rows of an account from the one list, among rows read (usesIn), or read for it (usesOf), Target's first;
  // and the rows to show: those slots' rows only go with their account.
  const usesIn = (rows, a) => a.store === MASTER && a.key_hash ? rows.filter((u) => u.offer_id === USE && u.email_norm === a.email_norm && u.key_hash === a.key_hash)
    .sort((x, y) => (y.store > x.store) - (y.store < x.store)) : [];
  const usesOf = async (a) => a.store === MASTER && a.key_hash ? (await env.DB.prepare(`SELECT store, email_norm, key_hash, sent_at, offer_id FROM accounts WHERE offer_id = '${USE}'
    AND email_norm = ? AND key_hash = ? ORDER BY store DESC`).bind(a.email_norm, a.key_hash).all()).results : [];
  const vis = (rows) => { const v = rows.filter((a) => a.offer_id !== USE); return v.length ? v : rows; };
  const COLS = "store, email, email_norm, key_hash, key_last4, profile, batch, offer_id, sent_at";
  const one = (st, em) => env.DB.prepare(`SELECT ${COLS} FROM accounts WHERE store = ? AND email_norm = ?`).bind(st, em).first();
  // The one list's inboxes (2026-10-23), as they are when the request comes in, and the one an account is in (null: none).
  const inboxes = await listInboxes(env), inboxById = new Map(inboxes.map((b) => [b.id, b]));
  const inboxOf = async (e) => {
    if (!inboxes.length) return null;
    const r = await env.DB.prepare("SELECT inbox_id FROM account_inbox_of WHERE email_norm = ?").bind(e).first();
    return r && inboxById.get(r.inbox_id) || null;
  };
  // Whether a license is the owner's own FAFO (the one allowed to send order alerts), read once.
  let ownerKey;
  const isOwnerKey = async (h) => { ownerKey ??= ownerHash(env); return !!h && h === await ownerKey; };
  // The accounts ticked on the list, each "store email" (split at the last space: an email has none, a typed store's key
  // can have spaces or a |), from a POST only; at most LIST_PICK_MAX at once, and `over` counts any past that.
  const tickedAll = [...new Set((form ? form.getAll("pick") : []).map(String))]
    .map((p) => { const i = p.lastIndexOf(" "); return i > 0 ? { store: p.slice(0, i), email: p.slice(i + 1).trim().toLowerCase() } : null; }).filter(Boolean);
  const picks = () => tickedAll.slice(0, LIST_PICK_MAX), over = Math.max(0, tickedAll.length - LIST_PICK_MAX);
  const emailsSent = () => [...new Set((form ? form.getAll("email") : [email]).map((e) => String(e).trim().toLowerCase().slice(0, 200)).filter(Boolean))].slice(0, LIST_PICK_MAX);
  // Each email's row on the Account disabled or Need to generate list (accounts_aside), if it's there.
  const asideOf = async (emails) => {
    const out = new Map();
    for (let i = 0; i < emails.length; i += 500) for (const r of (await env.DB.prepare(`SELECT email, email_norm, password, list, inbox_id, from_last4, from_profile, set_at
      FROM accounts_aside WHERE email_norm IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(emails.slice(i, i + 500))).all()).results) out.set(r.email_norm, r);
    return out;
  };
  // Each email's rows on every store's list (a batch of reads at a time).
  const rowsOf = async (emails) => {
    const out = new Map();
    for (let i = 0; i < emails.length; i += 100) {
      const res = await env.DB.batch(emails.slice(i, i + 100).map((e) => env.DB.prepare(`SELECT ${COLS} FROM accounts WHERE email_norm = ? ORDER BY store`).bind(e)));
      res.forEach((r, k) => out.set(emails[i + k], r.results || []));
    }
    return out;
  };

  // Reassign: each email's account on the one list, its slots' rows, and why it can't be reassigned now ("" when it can):
  // not on the list, on a store's own list, free, or sent only in part (a batch of the buyer's is being sent).
  const since = now - BATCH_SENDING_MS, sendingKeys = new Map();
  const sending = async (keyHash) => {
    if (!sendingKeys.has(keyHash)) sendingKeys.set(keyHash, !!(await env.DB.prepare("SELECT 1 AS x FROM submissions WHERE key_hash = ? AND webhook_message_id IS NULL AND created_at > ? LIMIT 1")
      .bind(keyHash, since).first()));
    return sendingKeys.get(keyHash);
  };
  const reassignState = async (emails) => {
    const rows = await rowsOf(emails), out = [];
    for (const e of emails) {
      const rs = rows.get(e), a = rs.find((x) => x.store === MASTER) || null, us = a ? usesIn(rs, a) : [];
      const why = !a ? (rs.length ? "own" : "gone") : !a.key_hash ? "free" : !a.sent_at || us.some((u) => !u.sent_at) || await sending(a.key_hash) ? "sending" : "";
      out.push({ e, a, us, why, email: (a || rs[0] || { email: e }).email });
    }
    return out;
  };
  // Why some weren't reassigned, a sentence a reason: by its email when it's the only one, else by how many.
  const REASSIGN_WHY = {
    gone: ["isn't on your list any more", "aren't on your list any more"],
    own: ["is on a store's own list: Reassign is for your list (Target and Pokémon Center)", "are on a store's own list: Reassign is for your list (Target and Pokémon Center)"],
    free: ["is free, not given to a buyer", "are free, not given to a buyer"],
    aside: ["is set aside (Account disabled or Need to generate), not given to a buyer", "are set aside (Account disabled or Need to generate), not given to a buyer"],
    sending: ["is in a batch being sent: try again in a minute", "are in a batch being sent: try again in a minute"],
    changed: ["changed meanwhile (given back, removed or reassigned): look again", "changed meanwhile (given back, removed or reassigned): look again"],
    none: ["got no new account: your list has no free one left", "got no new account: your list has no free ones left"],
    // With the old ones put back free: those are free, but never go to another of the same reassign's buyers.
    noneOld: ["got no new account: the only free ones left are the old ones this put back", "got no new account: the only free ones left are the old ones this put back"],
    taken: ["got no new account: the one you typed was given to a slot meanwhile", "got no new accounts: the ones you typed were given to slots meanwhile"],
    // A buyer's, when the only free ones left are in Only mine inboxes (2026-10-23).
    noneMine: ["got no new account: the only free ones left are in your Only mine inboxes, which buyers never get", "got no new account: the only free ones left are in your Only mine inboxes, which buyers never get"],
    over: [`isn't included: ${LIST_REASSIGN_MAX} at most at once. Reassign it next`, `aren't included: ${LIST_REASSIGN_MAX} at most at once. Reassign them next`],
  };
  const whyText = (xs) => {
    const by = new Map();
    for (const x of xs) by.set(x.why, [...(by.get(x.why) || []), x]);
    return [...by].map(([w, l]) => xs.length === 1 && l[0].email ? `${l[0].email} ${REASSIGN_WHY[w][0]}.` : `${l.length} ${REASSIGN_WHY[w][l.length === 1 ? 0 : 1]}.`).join(" ");
  };
  // Free accounts a reassign can take: on the one list, and with no row anywhere else; for a buyer's (`buyers`), none in an
  // Only mine inbox.
  const freeForReassign = async (buyers) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL
    AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.email_norm = m.email_norm AND x.store <> '${MASTER}')${buyers ? ` AND NOT ${IN_MINE("m.email_norm")}` : ""}`).first()).n;
  // The accounts typed to give instead, a line each: the email of one on the list, or email:password (as Add reads it).
  const reassignLines = (text) => {
    const list = [], bad = [];
    String(text || "").split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      if (LIST_EMAIL.test(line) && line.length <= 120) { list.push({ email: line }); return; }
      const { rows } = parseListLines(line, "");
      if (rows.length === 1) list.push(rows[0]); else bad.push(i + 1);
    });
    return { list, bad };
  };
  const whom = (x) => `license …${x.a.key_last4 || ""}${x.a.profile ? `, ${x.a.profile}` : ""}`;
  // A few emails by name, then how many more, so a message fits where it goes.
  const few = (es) => es.slice(0, 3).join(", ") + (es.length > 3 ? ` and ${es.length - 3} more` : "");
  const slotsOf = (x) => { const st = [...new Set(x.us.map((u) => accountStoreName(u.store)))]; return st.length ? `their ${st.join(" and ")} slot${x.us.length === 1 ? "" : "s"}` : "their slots"; };
  // The question: which account each one's slots get instead (a free one from the list, picked at random, or the ones typed),
  // and what happens to the old ones. `vals` keeps what was sent when it's asked again with an error.
  const reassignView = async (items, notes, err, vals = {}) => {
    const owners = await Promise.all(items.map((x) => isOwnerKey(x.a.key_hash))), buyers = owners.some((x) => !x);
    const n = items.length, one = n === 1, free = await freeForReassign(buyers), it = one ? "it" : "them";
    // With inboxes: where the free one comes from, and where a new one typed goes.
    // A buyer's typed one never goes in an Only mine inbox: in none, so buyers can get it.
    const buyerInMine = buyers && inboxes.some((b) => b.mine)
      && (await Promise.all(items.map(async (x, i) => !owners[i] && ((await inboxOf(x.e)) || {}).mine))).some(Boolean);
    const ibNote = !inboxes.length ? "" : `<p class="hint">${inboxes.some((b) => b.mine) ? [buyers ? "A buyer's slots never get one from an Only mine inbox." : "",
      owners.some(Boolean) ? "Your own FAFO's slots get one from an Only mine inbox first." : ""].filter(Boolean).join(" ") + " " : ""}A new one you type goes in the inbox of the one it replaces${buyerInMine
      ? ` (in none when that's an Only mine inbox and a buyer has ${one ? "it" : "the one it replaces"}, so buyers can get it)` : ""}.</p>`;
    const how = vals.how === "list" || vals.how === "these" ? vals.how : free >= n ? "list" : "these";
    const target = items.some((x) => x.us.some((u) => u.store === "target"));
    const line = (x) => `${one ? "" : `${esc(x.a.email)} · `}${status(x.a, x.us)}`;
    const box = one ? `<input type="text" name="accounts" value="${esc(vals.accounts || "")}" maxlength="400" autocomplete="off" spellcheck="false" placeholder="email, or email:password" aria-label="The account to give them">`
      : `<textarea name="accounts" rows="${Math.min(10, n + 1)}" spellcheck="false" autocomplete="off" placeholder="One per line: email, or email:password" aria-label="The accounts to give them">${esc(vals.accounts || "")}</textarea>`;
    return page(200, one ? "Reassign an account" : `Reassign ${n} accounts`, "", `${err ? `<p class="err">${esc(err)}</p>` : ""}
      <p class="who">${one ? esc(items[0].a.email) : `${n} accounts`}</p>
      <p class="small">${items.slice(0, 200).map(line).join("<br>")}${n > 200 ? `<br>and ${n - 200} more` : ""}</p>
      ${notes ? `<p class="small">${esc(notes)}</p>` : ""}
      <form method="post" class="edit" id="re">${hidden}${items.map((x) => keep("email", x.e)).join("")}
        <fieldset><legend>${one ? "Their slots get instead" : "Each one's slots get instead"}</legend>
          <label class="opt"><input type="radio" name="how" value="list"${how === "list" ? " checked" : ""}${free ? "" : " disabled"}><span>${one ? "A free account" : "Free accounts"} from my list, picked at random <span class="hint">${free ? `(${free} free)` : "(none free)"}</span></span></label>
          <label class="opt"><input type="radio" name="how" value="these"${how === "these" ? " checked" : ""}><span>${one ? "This account" : "These accounts, one for each, in the order above"}</span></label>
          ${box}
          <p class="hint">The email of a free account on your list, or email:password to put a new one on it${one ? "" : ", one per line"}.</p>${ibNote}
        </fieldset>
        <fieldset><legend>The old account${one ? "" : "s"}</legend>
          ${[["disabled", `Account disabled: put ${it} on my Account disabled list`], ["generate", `Need to generate: put ${it} on my Need to generate list`],
            ["free", `Put ${it} back on my list as free`], ["remove", `Take ${it} off my list for good`]].map(([v, l]) =>
            `<label class="opt"><input type="radio" name="old" value="${v}" required${vals.old === v ? " checked" : ""}><span>${l}</span></label>`).join("\n          ")}
          <p class="hint">Account disabled and Need to generate keep ${it} off your list, so no slot gets ${it}, with ${one ? "its" : "their"} password and inbox: ${one ? "its" : "their"} lists are at the end of your list, where Back on my list puts ${it} back, and so does adding ${one ? "its email" : "their emails"} again with a new password.</p>
        </fieldset>
        <p class="hint">What was posted to your channel stays as it was: change the email in ${one ? "their profile" : "those profiles"} in your bot${target ? ` (and ${one ? "the login" : "the logins"}, for Target)` : ""}. Order alerts follow the account: the buyer gets them for the new one, and no more for the old one.</p>
        <div class="row"><button class="ok" type="submit" name="action" value="do-reassign">Reassign${one ? "" : ` ${n}`}</button></div>
      </form>
      <script>(() => { const f = document.getElementById("re"), box = f.elements.accounts, these = f.querySelector('input[name="how"][value="these"]'); box.addEventListener("input", () => { if (box.value.trim()) these.checked = true; }); })();</script>${back}`, !one);
  };

  // One account: its email (while it's free) and password, and giving it back to the list once it's given.
  const editPage = async (a, err) => {
    const name = accountStoreName(a.store), us = await usesOf(a);
    // An account of the one list, once there are inboxes: the one it's in (null: none), which it can move to another.
    const ib = a.store === MASTER && inboxes.length ? await inboxOf(a.email_norm) : undefined;
    const head = `${err ? `<p class="err">${esc(err)}</p>` : ""}<p class="who">${esc(a.email)}</p><p class="small">${esc(name)}: ${status(a, us)}</p>`
      + (ib !== undefined ? `<p class="small">Inbox: ${ib ? `${esc(ib.name)} · ${inboxKind(ib.mine)}` : "No inbox · For buyers"}</p>` : "");
    if (a.offer_id === USE) return page(200, "Edit an account", "", `${head}
      <p class="small">It's an account from your list, on this buyer's ${esc(name)} slot, so it follows that one: change it on your list.</p>${back}`);
    if (isReuse(a)) return page(200, "Edit an account", "", `${head}
      <p class="small">It's your ${esc(reusedFrom(a))} account, used again for this buyer's ${esc(name)} slot, so it follows that one: change it on your ${esc(reusedFrom(a))} list.</p>${back}`);
    const given = !!a.key_hash;
    let giveBack = "";
    // One from the one list that a buyer has can be reassigned: their slots get another account in its place.
    const reassign = given && a.store === MASTER ? `<h3>Reassign it</h3>
      <p class="small">Something wrong with it? ${us.length === 1 ? "Their slot" : "Their slots"} can get another account in its place, from your list or one you add.</p>
      <form method="get" action="${esc(url.pathname)}">${hidden}${keep("email", a.email_norm)}<button class="ed" type="submit" name="action" value="reassign">Reassign…</button></form>` : "";
    if (given && a.store === MASTER) {
      // From the one list: every slot of the buyer's that uses it loses it.
      const where = us.map((u) => esc(accountStoreName(u.store))).join(" and ");
      giveBack = `<h3>Give it back</h3>
        <p class="small">It goes back on your list as free, so the next slot on Use Assigned Account can get it. License …${esc(a.key_last4 || "")} keeps what was posted to your channel, and stops getting order alerts for it.${us.length ? ` Their ${where} slot${us.length === 1 ? " loses" : "s lose"} it too.` : ""}</p>
        <form method="post">${hidden}${keep("store", a.store)}${keep("email", a.email_norm)}<button class="no" type="submit" name="action" value="giveback">Give it back to my list</button></form>`;
    } else if (given) {
      // The same buyer's rows with this email at other stores: a reuse of it (dropped with it), the owner's own account
      // there on a slot that checks out with this email too, or one held (parked) for this slot, which comes free with it.
      const { results: others } = await env.DB.prepare("SELECT store, offer_id, batch FROM accounts WHERE email_norm = ? AND key_hash = ? AND store <> ?")
        .bind(a.email_norm, a.key_hash, a.store).all();
      const names = (rs) => rs.map((r) => esc(accountStoreName(r.store))).join(" and ");
      const reuses = others.filter((r) => r.offer_id === "reuse:" + a.store), own = others.filter((r) => !isReuse(r));
      const using = own.filter((r) => !String(r.batch || "").startsWith(PARKED)), heldFor = own.filter((r) => String(r.batch || "").startsWith(PARKED));
      const notes = (reuses.length ? ` Their ${names(reuses)} slot that uses it again loses it too.` : "")
        + (using.length ? ` Their ${names(using)} slot checks out with this email too, so another buyer's ${esc(name)} slot could get it while they use it.` : "")
        + (heldFor.length ? ` Their ${names(heldFor)} account with this email, held for this slot, goes back on your ${names(heldFor)} list too.` : "");
      giveBack = `<h3>Give it back</h3>
        <p class="small">It goes back on your ${esc(name)} list as free, so the next slot on Use Assigned Account can get it. License …${esc(a.key_last4 || "")} keeps what was posted to your channel, and stops getting order alerts for it.${notes}</p>
        <form method="post">${hidden}${keep("store", a.store)}${keep("email", a.email_norm)}<button class="no" type="submit" name="action" value="giveback">Give it back to my list</button></form>`;
    }
    const inboxForm = ib === undefined ? "" : `<h3>Inbox</h3>
      <p class="small">${INBOX_KINDS_HINT}${given && !(await isOwnerKey(a.key_hash)) ? " Moving it doesn't take it from the buyer who has it." : ""}</p>
      <form method="post" class="edit">${hidden}${keep("email", a.email_norm)}<label>Move it to<select name="to_inbox">${inboxOptions(inboxes, ib ? ib.id : "none", "", true)}</select></label>
        <div class="row"><button class="ok" type="submit" name="action" value="move-inbox">Move it</button></div></form>`;
    // One that doesn't work (2026-10-23): a free one goes on a list of its own; a buyer's is reassigned, its old one going there.
    const asideForm = a.store !== MASTER ? "" : `<h3>Doesn't work?</h3>
      ${given ? `<p class="small">A buyer has it: Reassign it, and pick Account disabled or Need to generate for the old one there.</p>`
        : `<p class="small">Put it on a list of its own, off your list, so no slot gets it. Its password and inbox stay with it, for Back on my list.</p>
      <div class="row">${Object.entries(ASIDE).map(([k, l]) => `<form method="post">${hidden}${keep("email", a.email_norm)}${keep("aside_to", k)}<button class="no" type="submit" name="action" value="aside">${l}</button></form>`).join("")}</div>`}`;
    return page(200, "Edit an account", "", `${head}
      <form method="post" class="edit">${hidden}${keep("store", a.store)}${keep("email", a.email_norm)}
        <label>Email<input type="text" inputmode="email" name="new_email" value="${esc(a.email)}" maxlength="120" autocomplete="off" spellcheck="false" required${given ? " readonly" : ""}></label>
        ${given ? `<p class="hint">It's on a buyer's slot, so its email stays as it was posted. Give it back to your list first to change it.</p>` : ""}
        <label>New password<input type="text" name="password" maxlength="200" autocomplete="off" spellcheck="false" placeholder="Leave empty to keep it"></label>
        <p class="hint">${a.store === MASTER ? "The store account's password: Target's logins file gets it, and Pokémon Center checks out as a guest with the email." : a.store === "pokemoncenter" ? "The email's inbox password: Pokémon Center checks out as a guest with the email." : "The store account's password."} It's never shown here.${given ? " What was posted already doesn't change; a slot sent again gets the new one." : ""}</p>
        <div class="row"><button class="ok" type="submit" name="action" value="save">Save</button></div>
      </form>${inboxForm}${reassign}${giveBack}${asideForm}${back}`);
  };
  // One inbox (2026-10-23): rename it, switch who gets its accounts, or delete it once it has none. Switching is done here,
  // never straight from the list, after saying what it does: For buyers lets buyers' slots get its free accounts, Only mine
  // stops them (and says how many free ones buyers would have left).
  const inboxPage = async (b, err, vals = {}) => {
    const { results: held } = await env.DB.prepare(`SELECT a.key_hash FROM account_inbox_of i JOIN accounts a ON a.store = '${MASTER}' AND a.email_norm = i.email_norm
      WHERE i.inbox_id = ? AND a.key_hash IS NOT NULL`).bind(b.id).all();
    const given = held.length, withBuyers = (await Promise.all(held.map((r) => isOwnerKey(r.key_hash)))).filter((x) => !x).length;
    const { n: setAsideIn } = await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts_aside WHERE inbox_id = ?").bind(b.id).first();
    // The free accounts buyers' slots can get from the rest of the list (other For buyers inboxes, and No inbox).
    const { n: buyersElse } = b.mine ? { n: 0 } : await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL AND ${OWN_ACCOUNT}
      AND NOT ${IN_MINE("m.email_norm")} AND NOT EXISTS (SELECT 1 FROM account_inbox_of i WHERE i.email_norm = m.email_norm AND i.inbox_id = ?)`).bind(b.id).first();
    return page(200, "An inbox", "", `${err ? `<p class="err">${esc(err)}</p>` : ""}<p class="who">${esc(b.name)}</p>
      <p class="small">${inboxKind(b.mine)} · ${plural(b.n, "account")}, ${b.free} free${given ? `, ${given} given to ${given === 1 ? "a slot" : "slots"}` : ""}</p>
      <form method="post" class="edit">${hidden}${keep("inbox", b.id)}
        <label>Name<input type="text" name="name" value="${esc(vals.name ?? b.name)}" maxlength="${INBOX_NAME_MAX}" autocomplete="off" spellcheck="false" required></label>
        <p class="hint">The email address its accounts' mail goes to, say. Only you see it.</p>
        <div class="row"><button class="ok" type="submit" name="action" value="inbox-rename">Rename</button></div></form>
      <h3>Who gets its accounts</h3>
      <p class="small">${b.mine ? "Only mine: only slots sent from your own FAFO, the one that sends order alerts, get them, before any For buyers one. Buyers' slots never do."
        : "For buyers: buyers' slots get them, and so do your own FAFO's once your Only mine inboxes have no free one left."}</p>
      <p class="small">${b.mine ? (b.free ? `Making it For buyers lets buyers' slots get its ${plural(b.free, "free account")}, starting with the next batch.`
          : "It has no free accounts now: making it For buyers lets buyers' slots get the ones that come free later.")
        : `${b.free ? `Making it Only mine stops buyers' slots getting its ${plural(b.free, "free account")}, starting with the next batch: they'd have ${plural(buyersElse, "free account")} left on your list.`
          : "It has no free accounts now: making it Only mine keeps the ones that come free later for your own FAFO's slots."}${withBuyers === 1 ? " The one given to a buyer stays with them until it's given back." : withBuyers ? ` The ${withBuyers} given to buyers stay with them until they're given back.` : ""}`}</p>
      <form method="post">${hidden}${keep("inbox", b.id)}${keep("mine", b.mine ? "0" : "1")}<div class="row"><button class="${b.mine ? "no" : "ok"}" type="submit" name="action" value="inbox-mine">${b.mine ? "Make it For buyers" : "Make it Only mine"}</button></div></form>
      <h3>Delete it</h3>
      ${b.n ? `<p class="small">Move its ${plural(b.n, "account")} to another inbox first: tick ${b.n === 1 ? "it" : "them"} on the list, then Move to inbox.</p>`
        : setAsideIn ? `<p class="small">${plural(setAsideIn, "account")} set aside (Account disabled or Need to generate) ${setAsideIn === 1 ? "was" : "were"} in it, and would come back in No inbox, for buyers: remove ${setAsideIn === 1 ? "it" : "them"}, or put ${setAsideIn === 1 ? "it" : "them"} back on your list and move ${setAsideIn === 1 ? "it" : "them"}, first.</p>`
        : `<p class="small">It has no accounts. Deleting it changes nothing else.</p><form method="post">${hidden}${keep("inbox", b.id)}<div class="row"><button class="no" type="submit" name="action" value="inbox-delete">Delete ${esc(b.name)}</button></div></form>`}${back}`);
  };

  let done = "", err = "", ticks = [];
  // Copy email:password for the ticked accounts (the page's script asks, and puts them on the clipboard): only here, by
  // POST with the link's token, never in the page itself.
  if (action === "copy" && post) {
    const ps = picks(), found = [];
    for (let i = 0; i < ps.length; i += 100) {
      const res = await env.DB.batch(ps.slice(i, i + 100).map((x) => x.store.startsWith(ASIDE_PICK)
        ? env.DB.prepare("SELECT email, password FROM accounts_aside WHERE list = ? AND email_norm = ?").bind(x.store.slice(ASIDE_PICK.length), x.email)
        : env.DB.prepare("SELECT email, password FROM accounts WHERE store = ? AND email_norm = ?").bind(x.store, x.email)));
      for (const r of res) found.push((r.results || [])[0] || null);
    }
    const lines = [...new Set(found.filter(Boolean).map((a) => `${a.email}:${a.password}`))];
    return new Response(JSON.stringify({ lines, missing: found.filter((a) => !a).length, over }),
      { headers: { "content-type": "application/json", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  // Remove for every account ticked: asks first, naming where each one is, as Remove on one account does.
  if (action === "ask-many") {
    const emails = [...new Set(picks().map((x) => x.email))];
    const rows = await rowsOf(emails), aside = await asideOf(emails), on = emails.filter((e) => rows.get(e).length || aside.has(e)), gone = emails.length - on.length;
    if (!on.length) err = emails.length ? "Those aren't on your list any more." : "Tick the accounts to remove first.";
    else {
      const given = on.some((e) => rows.get(e).some((a) => a.key_hash)), n = on.length;
      const line = (e) => { const rs = rows.get(e), v = vis(rs), x = aside.get(e);
        return `${esc((v[0] || x).email)} · ${[...v.map((a) => `${esc(accountStoreName(a.store))}: ${status(a, usesIn(rs, a))}`), ...(x ? [esc(`On ${asideList(x.list)}`)] : [])].join("; ")}`; };
      return page(200, "Remove accounts", "",
        `<p class="who">${n} account${n === 1 ? "" : "s"}</p>
         <p class="small">${on.slice(0, 200).map(line).join("<br>")}${n > 200 ? `<br>and ${n - 200} more` : ""}</p>
         ${gone ? `<p class="small">${gone} of the ones ticked ${gone === 1 ? "isn't" : "aren't"} on your list any more.</p>` : ""}
         ${over ? `<p class="small err">${over} more ticked ${over === 1 ? "isn't" : "aren't"} included: ${LIST_PICK_MAX} at most at once. Remove ${over === 1 ? "it" : "them"} next.</p>` : ""}
         <p class="small">Each comes off every store's list it's on, so no more slots get ${n === 1 ? "it" : "them"}.${given ? ` A buyer who has one stops getting order alerts for it.` : ""} Their passwords go too, and can't be got back here.</p>
         <div class="row"><form method="post">${hidden}${on.map((e) => keep("email", e)).join("")}<button class="no" type="submit" name="action" value="remove">Remove ${n} from my list</button></form>
         <form method="get" action="${esc(url.pathname)}"><input type="hidden" name="t" value="${esc(t)}"><button class="ok" type="submit">Keep ${n === 1 ? "it" : "them"}</button></form></div>`, true);
    }
  } else if (action === "remove" && post) {
    const emails = emailsSent(), rows = await rowsOf(emails), aside = await asideOf(emails), on = emails.filter((e) => rows.get(e).length || aside.has(e));
    for (let i = 0; i < on.length; i += 100) await env.DB.batch(on.slice(i, i + 100).flatMap((e) => [env.DB.prepare("DELETE FROM accounts WHERE email_norm = ?").bind(e),
      env.DB.prepare("DELETE FROM accounts_aside WHERE email_norm = ?").bind(e)]));
    if (on.length) {
      await sweepParked(env);
      await sweepInboxes(env);
      for (const st of new Set(on.flatMap((e) => rows.get(e).map((a) => a.store)))) await stockCheck(env, st, accountStoreName(st), false);
    }
    const gone = emails.length - on.length;
    if (!emails.length) err = "Tick the accounts to remove first.";
    else done = emails.length === 1 ? (on.length ? `Took ${(rows.get(on[0])[0] || aside.get(on[0])).email} off your list.` : `${emails[0]} isn't on your list any more.`)
      : on.length ? `Took ${on.length} account${on.length === 1 ? "" : "s"} off your list.${gone ? ` ${gone} ${gone === 1 ? "wasn't" : "weren't"} on it any more.` : ""}`
      : `Those ${emails.length} weren't on your list any more.`;
  } else if (email && action === "ask") {
    const { results: rows } = await env.DB.prepare(`SELECT ${COLS} FROM accounts WHERE email_norm = ? ORDER BY store`).bind(email).all();
    const x = (await asideOf([email])).get(email);
    if (!rows.length && !x) done = `${email} isn't on your list any more.`;
    else {
      const given = rows.some((a) => a.key_hash), v = vis(rows);
      return page(200, "Remove an account", "",
        `<p class="who">${esc((v[0] || x).email)}</p>
         <p class="small">${[...v.map((a) => `${esc(accountStoreName(a.store))}: ${status(a, usesIn(rows, a))}`), ...(x ? [esc(`On ${asideList(x.list)}`)] : [])].join("<br>")}</p>
         <p class="small">It comes off every store's list it's on, so no more slots get it.${given ? " A buyer who has it stops getting order alerts for it." : ""} Its password goes too, and can't be got back here.</p>
         <div class="row"><form method="post">${hidden}<input type="hidden" name="email" value="${esc(email)}"><button class="no" type="submit" name="action" value="remove">Remove from my list</button></form>
         <form method="get" action="${esc(url.pathname)}"><input type="hidden" name="t" value="${esc(t)}"><button class="ok" type="submit">Keep it</button></form></div>`);
    }
  } else if (action === "reassign" && (email || post)) {
    // Reassign's question: for one account (its Reassign button, or its Edit page), or for the ones ticked (the bar's, by
    // POST), those on the one list that a buyer has.
    const ps = email ? [{ store: MASTER, email }] : picks();
    const emails = [...new Set(ps.filter((p) => p.store === MASTER).map((p) => p.email))];
    // At most LIST_REASSIGN_MAX of those that can be; the ones that can't don't count toward it.
    const state = await reassignState(emails), ok = state.filter((x) => !x.why), items = ok.slice(0, LIST_REASSIGN_MAX), cut = ok.length - items.length;
    const others = [...new Set(ps.filter((p) => p.store !== MASTER).map((p) => p.email))].map((e) => ({ why: ps.some((p) => p.email === e && p.store.startsWith(ASIDE_PICK)) ? "aside" : "own", email: e }));
    const skipped = [...state.filter((x) => x.why), ...others, ...Array.from({ length: cut }, () => ({ why: "over" }))];
    if (items.length) return reassignView(items, whyText(skipped), "");
    if (email) return page(200, "Reassign an account", "", `<p class="err">${esc(whyText(skipped))}</p>${back}`);
    err = ps.length ? whyText(skipped) : "Tick the accounts to reassign first.";
  } else if (action === "do-reassign" && post) {
    const emails = emailsSent();
    const state = await reassignState(emails), ok = state.filter((x) => !x.why), items = ok.slice(0, LIST_REASSIGN_MAX), cut = ok.length - items.length;
    const skipped = [...state.filter((x) => x.why), ...Array.from({ length: cut }, () => ({ why: "over" }))];
    if (!items.length) err = emails.length ? whyText(skipped) : "Tick the accounts to reassign first.";
    else {
      const how = get("how"), oldWay = ["free", "remove", "disabled", "generate"].includes(get("old")) ? get("old") : "", text = get("accounts").slice(0, 100_000), one = items.length === 1;
      const again = (e) => reassignView(items, whyText(skipped), e, { how, old: oldWay, accounts: text });
      if (how !== "list" && how !== "these") return again("Pick which account they get.");
      if (!oldWay) return again(`Pick what happens to the old account${one ? "" : "s"}.`);
      if (how === "list" && text.trim()) return again(`You typed ${one ? "an account" : "accounts"}, but picked ${one ? "a free account" : "free accounts"} from your list: pick "${one ? "This account" : "These accounts"}" to use what you typed, or empty the box.`);
      let wants = null;
      const notes = [];
      if (how === "these") {
        const { list, bad } = reassignLines(text);
        if (bad.length) return again(`${lineList(bad)} couldn't be read: write the email of a free account on your list, or email:password for a new one.`);
        if (list.length !== items.length) return again(one ? `Type one account: the one to give them${list.length ? `, not ${list.length}` : ""}.` : `Type ${items.length} accounts, one for each: ${list.length ? `you typed ${list.length}` : "the box is empty"}.`);
        const norms = list.map((x) => x.email.toLowerCase());
        const dup = list.find((x, i) => norms.indexOf(norms[i]) !== i);
        if (dup) return again(`${dup.email} is in the box twice: each one gets an account of its own.`);
        const self = list.find((x, i) => items.some((y) => y.e === norms[i]));
        if (self) return again(`${self.email} is one of the accounts you're reassigning: type another.`);
        const rows = await rowsOf(norms);
        for (const [i, x] of list.entries()) {
          const rs = rows.get(norms[i]), g = rs.find((r) => r.key_hash), other = rs.find((r) => r.store !== MASTER && !MASTER_STORES.has(r.store));
          if (g) return again(`${x.email} is given to license …${g.key_last4 || ""}${g.profile ? `, ${g.profile}` : ""}: type a free one.`);
          if (other) return again(`${x.email} is on your ${accountStoreName(other.store)} list too: type another.`);
          if (!rs.some((r) => r.store === MASTER) && !x.password) {
            const sa = (await asideOf([norms[i]])).get(norms[i]);
            return again(sa ? `${x.email} is on ${asideList(sa.list)}: write it as email:password to put it back on your list with that password, or use Back on my list first.`
              : `${x.email} isn't on your list: write it as email:password to put it on.`);
          }
          // One in an Only mine inbox is for the owner's own FAFO's slots only (2026-10-23).
          const ib = rs.some((r) => r.store === MASTER) ? await inboxOf(norms[i]) : null;
          if (ib && ib.mine && !(await isOwnerKey(items[i].a.key_hash)))
            return again(`${x.email} is in ${ib.name}, an Only mine inbox: only your own FAFO's slots get those, and ${whom(items[i])} is a buyer's. Type another, or move it to a For buyers inbox first.`);
        }
        // New ones go on the list first; one there already keeps its password, as Add keeps it (said, so the bot gets the
        // right one). A free row with the email on Target's or Pokémon Center's own list from before goes, so its slots' rows
        // can take the email (addToList does that for the ones it adds).
        const typed = list.filter((x) => x.password);
        const { results: had } = typed.length ? await env.DB.prepare(`SELECT email, email_norm, password FROM accounts WHERE store = '${MASTER}' AND email_norm IN (SELECT value FROM json_each(?))`)
          .bind(JSON.stringify(typed.map((x) => x.email.toLowerCase()))).all() : { results: [] };
        const kept = had.filter((h) => typed.some((x) => x.email.toLowerCase() === h.email_norm && x.password !== h.password)).map((h) => h.email);
        if (kept.length) notes.push(`${few(kept)} ${kept.length === 1 ? "was" : "were"} on your list already, and kept ${kept.length === 1 ? "the password it had" : "the passwords they had"} (Edit changes ${kept.length === 1 ? "it" : "one"}).`);
        // A new one goes in the inbox of the one it replaces (2026-10-23), unless that's an Only mine inbox and a buyer gets it:
        // then in none, so it's one buyers can get. Put in it as it's added (addToList), never after.
        for (const [i, x] of list.entries()) {
          if (!x.password || rows.get(norms[i]).some((r) => r.store === MASTER)) continue;
          const ib = await inboxOf(items[i].e);
          x.inbox = null;
          if (!ib) continue;
          if (ib.mine && !(await isOwnerKey(items[i].a.key_hash))) { notes.push(`${x.email} went in no inbox: the one it replaces is in ${ib.name}, an Only mine inbox, and ${whom(items[i])} is a buyer's.`); continue; }
          x.inbox = ib.id;
          notes.push(`${x.email} went in ${ib.name}, the inbox of the one it replaces.`);
        }
        if (typed.length && (await addToList(env, MASTER, typed, "list:" + o.id, now)).gone) return again("An inbox changed meanwhile: look again, then try again.");
        await env.DB.batch(norms.map((e) => env.DB.prepare(`DELETE FROM accounts WHERE store IN ('target', 'pokemoncenter') AND email_norm = ?1 AND key_hash IS NULL AND ${OWN_ACCOUNT}
          AND EXISTS (SELECT 1 FROM accounts m WHERE m.store = '${MASTER}' AND m.email_norm = ?1)`).bind(e)));
        wants = norms;
      }
      // One at a time, each in a transaction of its own (swapAccount); one that didn't go is read again to say why. None of
      // them gets an old one of this reassign.
      const swapped = [], failed = [], olds = JSON.stringify(items.map((x) => x.e));
      // Once a random pick finds none, the rest of that kind get none either: a buyer's (never one in an Only mine inbox) or
      // the owner's (those first, then a buyer's kind; so none for the owner is none for buyers too).
      const none = { buyer: "", owner: "" };
      // Why one got none: the only free ones are this reassign's old ones put back, which it never gives (for a buyer's,
      // only one that buyers can get counts), or, for a buyer's, ones in Only mine inboxes; else there are none.
      const freeLeft = (oldOnes, mine) => env.DB.prepare(`SELECT 1 AS x FROM accounts m WHERE m.store = '${MASTER}' AND m.key_hash IS NULL
        AND ${oldOnes ? "" : "NOT "}EXISTS (SELECT 1 FROM json_each(?) j WHERE j.value = m.email_norm) AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.email_norm = m.email_norm AND x.store <> '${MASTER}')
        ${mine === undefined ? "" : `AND ${mine ? "" : "NOT "}${IN_MINE("m.email_norm")}`} LIMIT 1`).bind(olds).first().then((r) => !!r);
      const noneWhy = async (own) => oldWay === "free" && swapped.length && await freeLeft(true, own ? undefined : false) ? "noneOld"
        : !own && (await freeLeft(true, true) || await freeLeft(false, true)) ? "noneMine" : "none";
      const stayFree = [];
      for (const [i, x] of items.entries()) {
        const want = wants ? wants[i] : null, own = await isOwnerKey(x.a.key_hash), kind = own ? "owner" : "buyer";
        if (none[kind] && !want) { failed.push({ ...x, why: none[kind] }); continue; }
        const n = await swapAccount(env, x.a, want, oldWay, now + i, since, olds, own);
        if (n) { swapped.push({ ...x, n }); continue; }
        sendingKeys.delete(x.a.key_hash);
        const [s] = await reassignState([x.e]);
        let why = s.why || (s.a.key_hash !== x.a.key_hash || s.a.profile !== x.a.profile ? "changed" : want ? "taken" : await noneWhy(own));
        if (why === "none" || why === "noneOld" || why === "noneMine") { none[kind] = why; if (own && !none.buyer && why === "none") none.buyer = why; }
        failed.push({ ...x, why });
        if (want && why !== "taken") stayFree.push(want);
      }
      if (stayFree.length) notes.push(`${few(stayFree)} ${stayFree.length === 1 ? "stays" : "stay"} on your list, free.`);
      // The owner's master lists for Target and Pokémon Center show each slot's account as it is now: a reassign changes them.
      if (swapped.length) await masterReassigned(env, swapped, now).catch((e) => console.error("master", e));
      if (swapped.length || wants) await stockCheck(env, MASTER, accountStoreName(MASTER), swapped.length > 0);
      const target = swapped.some((x) => x.us.some((u) => u.store === "target"));
      const gone = (k) => oldWay === "free" ? `${k === 1 ? "is" : "are"} free on your list again` : isAside(oldWay) ? `went on ${asideList(oldWay)}` : "came off your list";
      if (swapped.length === 1) {
        const x = swapped[0];
        done = `Reassigned ${whom(x)}: ${slotsOf(x)} now use${x.us.length === 1 ? "s" : ""} ${x.n.email} in place of ${x.a.email}, which ${gone(1)}. Change the email in their profile in your bot${target ? " (and Target's login)" : ""}: the new account is ticked below, so Copy email:password copies it.`;
      } else if (swapped.length) {
        const pairs = [];
        let len = 0;
        for (const x of swapped) { const p = `${x.a.profile || "license …" + x.a.key_last4}: ${x.a.email} → ${x.n.email}`; if (len + p.length > 240) break; pairs.push(p); len += p.length + 2; }
        done = `Reassigned ${swapped.length} accounts (${pairs.join("; ")}${pairs.length < swapped.length ? `; and ${swapped.length - pairs.length} more` : ""}). The old ones ${gone(2)}. Change the emails in those profiles in your bot${target ? " (and Target's logins)" : ""}: the new accounts are ticked below, so Copy email:password copies them.`;
      }
      err = [whyText([...skipped, ...failed]), ...notes].filter(Boolean).join(" ");
      ticks = swapped.map((x) => MASTER + " " + x.n.email_norm);
      // A note in the channel, beside the batches that went out with the old emails (never a password).
      if (swapped.length) {
        // Whole lines while they fit in one message (Discord takes 2000 characters), then how many more.
        const k = swapped.length, head = `🔁 **Reassigned ${k} account${k === 1 ? "" : "s"}** on your list for Use Assigned Account`;
        const foot = `-# The old ${k === 1 ? "one" : "ones"} ${gone(k)}. Batches already posted have the old email: change it in your bot.`;
        const lines = [];
        let len = head.length + foot.length + 40;
        for (const x of swapped) { const l = `${md(whom(x))}: ${md(x.a.email)} → ${md(x.n.email)}`; if (len + l.length + 1 > 1900) break; lines.push(l); len += l.length + 1; }
        await webhookPost(env, { content: [head, ...lines, ...(k > lines.length ? [`and ${k - lines.length} more`] : []), foot].join("\n") }).catch((e) => console.error("webhook", e));
      }
    }
  } else if (action === "aside" && post) {
    // Accounts that don't work (2026-10-23): the bar's Not working… for the ticked, or one account's buttons (its email). Free
    // ones of the one list go on Account disabled or Need to generate, and ones there move between them; a buyer's stays
    // (Reassign is for those). Back on my list puts ones set aside on the list again, free, each in the inbox it was in, only
    // while each is still set aside as read (one removed meanwhile stays removed).
    const to = get("aside_to");
    let ps = picks();
    if (email) {
      const x = (await asideOf([email])).get(email);
      ps = [{ store: x ? ASIDE_PICK + x.list : MASTER, email }];
      // A button for one that's gone since the page was drawn: say so, rather than as if it were on the list.
      if (!x && to === "back") ps = [];
      if (!x && to === "back") err = `${email} isn't set aside any more.`;
    }
    const onList = [...new Set(ps.filter((p) => p.store === MASTER).map((p) => p.email))];
    const set = [...new Set(ps.filter((p) => p.store.startsWith(ASIDE_PICK)).map((p) => p.email))];
    const others = new Set(ps.filter((p) => p.store !== MASTER && !p.store.startsWith(ASIDE_PICK)).map((p) => p.email)).size;
    const many = (n, one, more) => n === 1 ? one : more.replace("N", n);
    const stayOthers = others ? `${others} on a store's own list stayed as ${others === 1 ? "it was" : "they were"}: these lists are for your list's accounts.` : "";
    if (err) { /* said above */ }
    else if (!isAside(to) && to !== "back") err = "Pick where they go.";
    else if (!onList.length && !set.length) err = others ? "Only accounts on your list (Target and Pokémon Center) go on those lists." : "Tick the accounts first.";
    else if (isAside(to)) {
      const { results: rows } = onList.length ? await env.DB.prepare(`SELECT email, email_norm, key_hash FROM accounts WHERE store = '${MASTER}' AND ${OWN_ACCOUNT}
        AND email_norm IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(onList)).all() : { results: [] };
      const given = rows.filter((r) => r.key_hash), free = rows.filter((r) => !r.key_hash);
      const moved = free.length ? await setAside(env, free.map((r) => r.email_norm), to, now) : 0;
      // Ones set aside already: those on the other list move to this one.
      const was = set.length ? [...(await asideOf(set)).values()] : [];
      const sw = was.filter((x) => x.list !== to), already = was.filter((x) => x.list === to);
      const switched = sw.length ? (await env.DB.prepare("UPDATE accounts_aside SET list = ?1 WHERE list <> ?1 AND email_norm IN (SELECT value FROM json_each(?2))")
        .bind(to, JSON.stringify(sw.map((x) => x.email_norm))).run()).meta.changes || 0 : 0;
      if (moved) await stockCheck(env, MASTER, accountStoreName(MASTER), false);
      done = [moved ? `Put ${many(moved, free.length === 1 ? free[0].email : "1 account", "N accounts")} on ${asideList(to)}: no slot gets ${moved === 1 ? "it" : "them"}.` : "",
        switched ? `Moved ${many(switched, sw.length === 1 ? sw[0].email : "1 account", "N accounts")} to ${asideList(to)}.` : "",
        already.length ? `${many(already.length, `${already[0].email} was`, "N were")} on ${asideList(to)} already.` : ""].filter(Boolean).join(" ");
      err = [given.length ? `${many(given.length, `${given[0].email} is`, "N are")} with a buyer: Reassign ${given.length === 1 ? "it" : "them"}, and pick ${ASIDE[to]} for the old ${given.length === 1 ? "one" : "ones"} there.` : "",
        free.length - moved ? `${free.length - moved} changed meanwhile and stayed on your list: look again.` : "",
        onList.length - rows.length ? `${onList.length - rows.length} ${onList.length - rows.length === 1 ? "isn't" : "aren't"} on your list any more.` : "",
        set.length - was.length ? `${set.length - was.length} ${set.length - was.length === 1 ? "isn't" : "aren't"} set aside any more.` : "",
        stayOthers].filter(Boolean).join(" ");
    } else {
      const xs = [...(await asideOf(set)).values()];
      const noInbox = xs.filter((x) => x.inbox_id && !inboxById.has(x.inbox_id)).length;
      const { added, back: n, gone } = xs.length ? await addToList(env, MASTER, xs.map((x) => ({ email: x.email, password: x.password, asideAt: x.set_at,
        inbox: inboxById.has(x.inbox_id) ? x.inbox_id : null })), "list:" + o.id, now) : { added: 0, back: 0, gone: false };
      if (added) await stockCheck(env, MASTER, accountStoreName(MASTER), false);
      done = n ? `Put ${many(n, xs.length === 1 ? xs[0].email : "1 account", "N accounts")} back on your list, free${inboxes.length ? `, in the inbox ${n === 1 ? "it was" : "each was"} in` : ""}.` : "";
      err = [gone ? "An inbox changed meanwhile, so some stayed set aside: look again." : set.length - n ? `${set.length - n} ${set.length - n === 1 ? "isn't" : "aren't"} set aside any more.` : "",
        noInbox && n ? `${noInbox} went in No inbox (For buyers): the inbox ${noInbox === 1 ? "it was" : "they were"} in is gone. Move to inbox moves ${noInbox === 1 ? "it" : "them"}.` : "",
        onList.length ? `${onList.length} ${onList.length === 1 ? "was" : "were"} on your list already.` : "", stayOthers].filter(Boolean).join(" ");
      // Ticked for Copy email:password, while they're few enough for the address (the list's link carries them).
      ticks = n && n <= LIST_REASSIGN_MAX ? xs.map((x) => MASTER + " " + x.email_norm) : [];
    }
  } else if (action === "move-inbox" && post) {
    // Move to inbox (the bar, for the ticked) or an account's Edit page (its email): accounts of the one list go in another
    // inbox, or in none. Who has one doesn't change.
    const to = get("to_inbox"), dest = to === "none" ? null : inboxById.get(to) || undefined;
    const ps = email ? [{ store: MASTER, email }] : picks();
    const norms = [...new Set(ps.filter((p) => p.store === MASTER).map((p) => p.email))];
    const asideN = new Set(ps.filter((p) => p.store.startsWith(ASIDE_PICK)).map((p) => p.email)).size;
    const others = new Set(ps.filter((p) => p.store !== MASTER && !p.store.startsWith(ASIDE_PICK)).map((p) => p.email)).size;
    if (!inboxes.length) err = "Make an inbox first.";
    else if (!norms.length && asideN) err = "Those are set aside (Account disabled or Need to generate): Back on my list puts each in the inbox it was in, then Move to inbox moves it.";
    else if (!to) err = "Pick the inbox to move them to.";
    else if (dest === undefined) err = "That inbox isn't there any more: pick another.";
    else if (!norms.length) err = others ? "Inboxes are for your list (Target and Pokémon Center): those are on a store's own list." : "Tick the accounts to move first.";
    else {
      const on = [];
      for (let i = 0; i < norms.length; i += 500) on.push(...(await env.DB.prepare(`SELECT a.email, a.email_norm, a.key_hash, i.inbox_id FROM accounts a
        LEFT JOIN account_inbox_of i ON i.email_norm = a.email_norm WHERE a.store = '${MASTER}' AND a.email_norm IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(norms.slice(i, i + 500))).all()).results);
      const at = (r) => inboxById.has(r.inbox_id) ? r.inbox_id : null, there = dest ? dest.id : null;
      const stay = on.filter((r) => at(r) === there), go = on.filter((r) => at(r) !== there), gone = norms.length - on.length;
      if (go.length) { await moveToInbox(env, there, go.map((r) => r.email_norm), now); await stockCheck(env, MASTER, accountStoreName(MASTER), false); }
      const given = go.filter((r) => r.key_hash);
      const withBuyers = dest && dest.mine ? (await Promise.all(given.map((r) => isOwnerKey(r.key_hash)))).filter((x) => !x).length : 0;
      const where = dest ? `${dest.name} (${inboxKind(dest.mine)})` : "No inbox (For buyers)";
      done = [go.length ? (go.length === 1 && on.length === 1 ? `Moved ${go[0].email} to ${where}.` : `Moved ${plural(go.length, "account")} to ${where}.`) : "",
        stay.length ? (on.length === 1 ? `${stay[0].email} is in ${dest ? dest.name : "No inbox"} already.` : `${stay.length} ${stay.length === 1 ? "was" : "were"} in it already.`) : "",
        given.length > withBuyers ? (go.length === 1 ? "It's given to a slot, which keeps it: moving it changes only which slots get it next."
          : `${given.length - withBuyers === 1 ? "1 of them is given to a slot, which keeps it" : `${given.length - withBuyers} of them are given to slots, which keep them`}: moving changes only which slots get them next.`) : "",
        withBuyers ? (go.length === 1 ? "It's with a buyer, who keeps it until it's given back; after that only your own FAFO's slots get it."
          : `${withBuyers === 1 ? "One is with a buyer, who keeps it until it's given back" : `${withBuyers} are with buyers, who keep them until they're given back`}; after that only your own FAFO's slots get ${withBuyers === 1 ? "it" : "them"}.`) : "",
      ].filter(Boolean).join(" ");
      err = [gone ? `${gone} ${gone === 1 ? "isn't" : "aren't"} on your list any more.` : "",
        others ? `${others} on a store's own list stayed as ${others === 1 ? "it was" : "they were"}: inboxes are for your list.` : "",
        asideN ? `${asideN} set aside stayed as ${asideN === 1 ? "it was" : "they were"}: Back on my list first.` : "",
        over ? `${over} more ticked ${over === 1 ? "wasn't" : "weren't"} moved: ${LIST_PICK_MAX} at most at once.` : ""].filter(Boolean).join(" ");
    }
  } else if (action === "inbox-new" && post) {
    // A new inbox, and (ticked) every account of the one list that's in none goes in it.
    const name = inboxNameOf(get("name")), mine = get("kind") === "mine" ? 1 : 0, adopt = get("adopt") === "1";
    if (!name) err = "Name the inbox: the email address its accounts' mail goes to, say.";
    else if (name.length > INBOX_NAME_MAX) err = `That name is too long: ${INBOX_NAME_MAX} characters at most.`;
    else if (inboxes.length >= INBOX_MAX) err = `You have ${INBOX_MAX} inboxes: delete one you don't use first.`;
    else {
      const nid = randomId(9);
      const r = await env.DB.prepare("INSERT OR IGNORE INTO account_inboxes (id, name, name_norm, mine, created_at) VALUES (?, ?, ?, ?, ?)").bind(nid, name, inboxNorm(name), mine, now).run();
      if (!r.meta || !r.meta.changes) err = `You have an inbox named ${name} already.`;
      else {
        let n = 0;
        let k = 0;
        if (adopt) {
          const a = await env.DB.prepare(`INSERT INTO account_inbox_of (email_norm, inbox_id, set_at) SELECT a.email_norm, ?1, ?2 FROM accounts a WHERE a.store = '${MASTER}'
            AND NOT EXISTS (SELECT 1 FROM account_inbox_of i JOIN account_inboxes b ON b.id = i.inbox_id WHERE i.email_norm = a.email_norm)
            ON CONFLICT (email_norm) DO UPDATE SET inbox_id = excluded.inbox_id, set_at = excluded.set_at`).bind(nid, now).run();
          n = a.meta && a.meta.changes || 0;
          // Those buyers have stay theirs until given back.
          const { results: held } = n && mine ? await env.DB.prepare(`SELECT a.key_hash FROM account_inbox_of i JOIN accounts a ON a.store = '${MASTER}' AND a.email_norm = i.email_norm
            WHERE i.inbox_id = ? AND a.key_hash IS NOT NULL`).bind(nid).all() : { results: [] };
          k = (await Promise.all(held.map((r) => isOwnerKey(r.key_hash)))).filter((x) => !x).length;
        }
        if (n && mine) await stockCheck(env, MASTER, accountStoreName(MASTER), false);
        done = `Made ${name}, ${mine ? "an Only mine inbox: only your own FAFO's slots get its accounts" : "an inbox For buyers"}.${n ? ` Put the ${plural(n, "account")} that had no inbox in it.` : ""}`
          + (k === 1 ? " One is with a buyer, who keeps it until it's given back." : k ? ` ${k} are with buyers, who keep them until they're given back.` : "");
      }
    }
  } else if (action === "inbox" || (["inbox-rename", "inbox-mine", "inbox-delete"].includes(action) && post)) {
    const b = inboxById.get(get("inbox"));
    if (!b) err = "That inbox isn't there any more.";
    else if (action === "inbox") return inboxPage(b, "");
    else if (action === "inbox-rename") {
      const name = inboxNameOf(get("name"));
      if (!name) return inboxPage(b, "Type its new name.", { name: "" });
      if (name.length > INBOX_NAME_MAX) return inboxPage(b, `That name is too long: ${INBOX_NAME_MAX} characters at most.`, { name });
      if (name === b.name) done = "Nothing changed.";
      else {
        const r = await env.DB.prepare("UPDATE account_inboxes SET name = ?1, name_norm = ?2 WHERE id = ?3 AND NOT EXISTS (SELECT 1 FROM account_inboxes x WHERE x.name_norm = ?2 AND x.id <> ?3)")
          .bind(name, inboxNorm(name), b.id).run().catch(() => null);
        if (!r || !r.meta || !r.meta.changes) return inboxPage(b, `You have an inbox named ${name} already.`, { name });
        done = `Renamed ${b.name} to ${name}.`;
      }
    } else if (action === "inbox-mine") {
      const mine = get("mine") === "1" ? 1 : 0;
      if (mine === b.mine) done = `${b.name} is ${inboxKind(mine)} already.`;
      else {
        await env.DB.prepare("UPDATE account_inboxes SET mine = ? WHERE id = ?").bind(mine, b.id).run();
        await stockCheck(env, MASTER, accountStoreName(MASTER), false);
        // Its accounts that buyers have stay theirs until given back.
        const { results: held } = mine ? await env.DB.prepare(`SELECT a.key_hash FROM account_inbox_of i JOIN accounts a ON a.store = '${MASTER}' AND a.email_norm = i.email_norm
          WHERE i.inbox_id = ? AND a.key_hash IS NOT NULL`).bind(b.id).all() : { results: [] };
        const k = (await Promise.all(held.map((r) => isOwnerKey(r.key_hash)))).filter((x) => !x).length;
        done = mine ? `${b.name} is Only mine now: only your own FAFO's slots get its accounts.${k === 1 ? " One is with a buyer, who keeps it until it's given back." : k ? ` ${k} are with buyers, who keep them until they're given back.` : ""}`
          : `${b.name} is For buyers now: buyers' slots get its free accounts.`;
      }
    } else {
      // Only while none of the list's accounts is in it (checked as it's deleted); rows left by accounts that are gone go too.
      const r = await env.DB.prepare(`DELETE FROM account_inboxes WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM account_inbox_of i JOIN accounts a ON a.store = '${MASTER}'
        AND a.email_norm = i.email_norm WHERE i.inbox_id = ?1) AND NOT EXISTS (SELECT 1 FROM accounts_aside WHERE inbox_id = ?1)`).bind(b.id).run();
      if (r.meta && r.meta.changes) { await sweepInboxes(env); done = `Deleted ${b.name}.`; }
      else {
        const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM account_inbox_of i JOIN accounts a ON a.store = '${MASTER}' AND a.email_norm = i.email_norm WHERE i.inbox_id = ?`).bind(b.id).first();
        const { n: k } = await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts_aside WHERE inbox_id = ?").bind(b.id).first();
        err = n ? `${b.name} has ${plural(n, "account")}: move ${n === 1 ? "it" : "them"} to another inbox first (tick ${n === 1 ? "it" : "them"}, then Move to inbox).`
          : `${plural(k, "account")} set aside (Account disabled or Need to generate) ${k === 1 ? "was" : "were"} in ${b.name}, and would come back in No inbox, for buyers: remove ${k === 1 ? "it" : "them"}, or put ${k === 1 ? "it" : "them"} back on your list and move ${k === 1 ? "it" : "them"}, first.`;
      }
    }
  } else if (email && store && (action === "edit" || ((action === "save" || action === "giveback") && post))) {
    const a = await one(store, email), on = listName(store);
    if (!a) done = `${email} isn't on ${on} any more.`;
    else if (action === "edit" || isReuse(a)) return editPage(a, action === "edit" ? "" : a.offer_id === USE ? "It's an account from your list: change it there." : `It follows your ${reusedFrom(a)} account: change that one.`);
    else if (action === "giveback") {
      if (!a.key_hash) done = `${a.email} is already free on ${on}.`;
      else {
        const held = `SELECT store FROM accounts WHERE email_norm = ? AND store <> ? AND batch LIKE '${PARKED}%' AND key_hash = ?`;
        const { results: before } = await env.DB.prepare(held).bind(a.email_norm, a.store, a.key_hash).all();
        await freeAccounts(env, "store = ? AND email_norm = ?", a.store, a.email_norm);
        // Every store, as /admin/accounts/free does: freeing it can also free a Target account parked for it (sweepParked).
        const { results: stores } = await env.DB.prepare("SELECT DISTINCT store FROM accounts").all();
        for (const x of stores) await stockCheck(env, x.store, accountStoreName(x.store), false);
        const { results: still } = await env.DB.prepare(held).bind(a.email_norm, a.store, a.key_hash).all();
        const freed = before.filter((r) => !still.some((x) => x.store === r.store)).map((r) => accountStoreName(r.store));
        done = `Gave ${a.email} back to ${on}. It's free for the next slot.${freed.length ? ` Your ${freed.join(" and ")} account with this email came free too.` : ""}`;
      }
    } else {
      const newEmail = get("new_email").trim(), pw = get("password").trim();
      // Checked only when it changes: one on the list from before may not pass today's check, and still takes a password.
      if (newEmail !== a.email && (!LIST_EMAIL.test(newEmail) || newEmail.length > 120)) return editPage(a, "That isn't an email address.");
      if (pw.length > 200) return editPage(a, "That password is too long: 200 characters at most.");
      if (/[\r\n]/.test(pw)) return editPage(a, "That password can't have a line break.");
      const norm = newEmail.toLowerCase();
      if (newEmail !== a.email) {
        if (a.key_hash) return editPage(a, "It's on a buyer's slot, so its email can't change. Give it back to your list first.");
        if (norm !== a.email_norm && await one(a.store, norm)) return editPage(a, `${newEmail} is already on ${on}.`);
        // One set aside (Account disabled, Need to generate) comes back by Back on my list, or Add with its password: never
        // as another account's new email, which would put it on the list while it's still set aside.
        const sa = norm !== a.email_norm ? (await asideOf([norm])).get(norm) : null;
        if (sa) return editPage(a, `${newEmail} is on ${asideList(sa.list)}: use Back on my list there, or Add it with its password.`);
        // Only while it's still free: one given to a slot meanwhile keeps the email that slot got. On the one list, in one batch
        // (a transaction) with it: a free row with that email left on Target's or Pokémon Center's own list from before goes
        // (addToList), and its inbox goes with it (2026-10-23), so it's never in no inbox for a moment, open to buyers. The
        // inbox rows change only once the email has (it's on the list under the new one, and not under the old one).
        const master = a.store === MASTER && norm !== a.email_norm, onNew = `EXISTS (SELECT 1 FROM accounts WHERE store = '${MASTER}' AND email_norm = ?1)`;
        const res = await env.DB.batch([
          ...(master ? [env.DB.prepare(`DELETE FROM account_inbox_of WHERE email_norm = ?1 AND NOT ${onNew}`).bind(norm)] : []),
          env.DB.prepare(`UPDATE accounts SET email = ?, email_norm = ?${pw ? ", password = ?" : ""} WHERE store = ? AND email_norm = ? AND key_hash IS NULL AND ${OWN_ACCOUNT}
            AND NOT EXISTS (SELECT 1 FROM accounts_aside s WHERE s.email_norm = ? AND s.email_norm <> ?)`)
            .bind(newEmail, norm, ...(pw ? [pw] : []), a.store, a.email_norm, norm, a.email_norm),
          ...(a.store === MASTER ? [env.DB.prepare(`DELETE FROM accounts WHERE store IN ('target', 'pokemoncenter') AND email_norm = ?1 AND key_hash IS NULL AND ${OWN_ACCOUNT}
            AND ${onNew}`).bind(norm)] : []),
          ...(master ? [env.DB.prepare(`UPDATE account_inbox_of SET email_norm = ?1 WHERE email_norm = ?2 AND ${onNew}
            AND NOT EXISTS (SELECT 1 FROM accounts WHERE store = '${MASTER}' AND email_norm = ?2)`).bind(norm, a.email_norm)] : []),
        ]).catch(() => null);
        const r = res && res[master ? 1 : 0];
        if (!r || !r.meta || !r.meta.changes) return editPage((await one(a.store, a.email_norm)) || a, "It changed meanwhile (given to a slot, or edited). Look again, then try again.");
        done = `Changed ${a.email} to ${newEmail}${pw ? ", with its new password," : ""} on ${on}.`;
      } else if (pw) {
        // A reuse of it at another store (same buyer), or a slot's row of it from the one list, checks out with it too, so it
        // gets the new password with it.
        await env.DB.batch([
          env.DB.prepare(`UPDATE accounts SET password = ? WHERE store = ? AND email_norm = ? AND ${OWN_ACCOUNT}`).bind(pw, a.store, a.email_norm),
          env.DB.prepare("UPDATE accounts SET password = ? WHERE email_norm = ? AND offer_id = ? AND key_hash IS ?").bind(pw, a.email_norm, "reuse:" + a.store, a.key_hash),
        ]);
        done = `Changed the password of ${a.email} on ${on}.`;
      } else done = "Nothing changed.";
    }
  }

  // Where Add puts accounts: the one list (Target and Pokémon Center: what FAFO's store pickers offer), or a store's own list
  // that's on the page already. No store picked (no other list to pick from) means the one list.
  const { results: listed } = await env.DB.prepare("SELECT DISTINCT store FROM accounts").all();
  const ownLists = listed.map((r) => r.store).filter((x) => x !== MASTER && !MASTER_STORES.has(x));
  const addStores = [MASTER, ...ownLists], addTo = (x) => x === "" ? MASTER : addStores.includes(listStoreOf(x)) ? listStoreOf(x) : "";
  // With inboxes (2026-10-23), accounts added to the one list go in the inbox picked, which has to be picked; the page comes
  // back with what was typed when it isn't (keepAdd).
  let keepAdd = null;
  if (action === "add" && post) {
    const st = addTo(store), name = accountStoreName(st);
    const text = get("accounts");
    const { rows, bad, bare } = text.length > 400_000 ? { rows: [], bad: [], bare: [] } : parseListLines(text, get("password").trim());
    const ib = st === MASTER && inboxes.length ? inboxById.get(get("inbox")) : null;
    if (!st) err = "Pick a store to add them to.";
    else if (text.length > 400_000 || rows.length > ACCOUNT_OFFER_MAX) err = `That's too many at once: ${ACCOUNT_OFFER_MAX} at most.`;
    else if (st === MASTER && inboxes.length && !ib && rows.length) {
      err = get("inbox") ? "That inbox isn't there any more: choose another." : "Choose the inbox they go in.";
      keepAdd = { accounts: text, password: get("password") };
    } else {
      const { added: n, kept, gone, back } = await addToList(env, st, rows, "list:" + o.id, now, ib ? ib.id : null);
      if (gone) { err = "That inbox isn't there any more: choose another."; keepAdd = { accounts: text, password: get("password") }; }
      else {
        if (n || ib) await stockCheck(env, st, name, false);
        const already = rows.length - n;
        done = rows.length ? `Added ${n} to ${listName(st)}${ib ? `, in ${ib.name}` : ""}.${already ? ` ${already} ${already === 1 ? "was" : "were"} already on it, and kept ${already === 1 ? "its" : "their"} password (Edit changes one).` : ""}`
          + (kept ? ` ${kept} already in another inbox stayed there (Move to inbox moves ${kept === 1 ? "it" : "them"}).` : "")
          + (back ? ` ${back === 1 ? "1 was" : `${back} were`} set aside (Account disabled or Need to generate), and ${back === 1 ? "is" : "are"} back on your list with the password typed.` : "") : "";
        err = [bad.length ? `${lineList(bad)} couldn't be read: write each account as email:password.` : "",
          bare.length ? `${lineList(bare)} ${bare.length === 1 ? "has" : "have"} only an email: add ${bare.length === 1 ? "it" : "them"} again with the password box filled in.` : "",
          !rows.length && !bad.length && !bare.length ? "Paste the accounts to add, one per line." : ""].filter(Boolean).join(" ");
      }
    }
  }
  // After a change, back to the list by its link (303), with what happened, so reloading the page doesn't send it again.
  if (post && !keepAdd && (["remove", "giveback", "save", "add", "do-reassign", "move-inbox", "aside", "inbox-new", "inbox-rename", "inbox-mine", "inbox-delete"].includes(action)
    || (["ask-many", "reassign", "inbox"].includes(action) && err))) {
    const q = new URLSearchParams({ t });
    if (done) q.set("done", done);
    if (err) q.set("err", err);
    // Accounts a reassign gave out come ticked, for Copy email:password.
    for (const k of ticks) q.append("tick", k);
    if (action === "add" && addTo(store) && addTo(store) !== MASTER) q.set("store", addTo(store));
    return new Response(null, { status: 303, headers: { location: `${url.pathname}?${q}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  if (!action) { done = get("done").slice(0, 600); err = get("err").slice(0, 600); }
  // The one list first (its store, "*", sorts first); its accounts' slots' rows (USE) show in their accounts' status.
  const { results: rowsAll } = await env.DB.prepare(`SELECT ${COLS} FROM accounts ORDER BY store, key_hash IS NOT NULL, email_norm`).all();
  const all = rowsAll.filter((a) => a.offer_id !== USE), usesBy = new Map();
  for (const u of rowsAll) if (u.offer_id === USE) { const k = u.email_norm + "|" + u.key_hash; if (!usesBy.has(k)) usesBy.set(k, []); usesBy.get(k).push(u); }
  const usOf = (a) => usesIn(usesBy.get(a.email_norm + "|" + a.key_hash) || [], a);
  const byStore = new Map();
  for (const a of all) { if (!byStore.has(a.store)) byStore.set(a.store, []); byStore.get(a.store).push(a); }
  const tickNow = new Set(action ? [] : url.searchParams.getAll("tick"));
  const own = (a) => !isReuse(a);
  // With inboxes (2026-10-23), the one list's accounts show in a section per inbox (in the order they were made), then No
  // inbox; each section's box ticks its own rows. Which inbox each account is in, by email_norm.
  const inboxAt = new Map(inboxes.length ? (await env.DB.prepare("SELECT i.email_norm, i.inbox_id FROM account_inbox_of i JOIN account_inboxes b ON b.id = i.inbox_id").all())
    .results.map((r) => [r.email_norm, r.inbox_id]) : []);
  // `ib`: undefined for a store's section, else the inbox (null: No inbox) of a section of the one list.
  const section = (st, rows, ib) => {
    const mine = rows.filter(own), free = mine.filter((a) => !a.key_hash).length, byInbox = ib !== undefined;
    const label = byInbox ? (ib ? ib.name : "No inbox") : accountStoreName(st), kind = byInbox ? inboxKind(ib && ib.mine) : "";
    // Each row carries what the search box looks in: its email, its store (and inbox) and its status, in lowercase without
    // accents.
    return `<section class="store" data-store="${esc(st)}"${byInbox ? ` data-inbox="${esc(ib ? ib.id : "none")}"` : ""}><h3><input type="checkbox" class="all js" hidden data-store="${esc(st)}" aria-label="Tick every ${byInbox ? `account in ${esc(label)}` : `${esc(label)} account`}"> ${esc(label)}${byInbox ? ` <span class="tag${ib && ib.mine ? " mine" : ""}">${kind}</span>` : ""} <span class="count">${free} free of ${mine.length}</span></h3>
      <table><thead><tr><th class="pick"></th><th>Account</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((a) => `<tr${a.key_hash ? "" : ' class="free"'}${own(a) ? "" : " data-reuse"} data-q="${esc(searchText(`${a.email} ${accountStoreName(st)}${byInbox ? ` ${label} ${kind}` : ""} ${statusText(a, usOf(a))}`))}">
        <td class="pick"><input type="checkbox" name="pick" form="bulk" value="${esc(a.store + " " + a.email_norm)}" data-store="${esc(a.store)}" data-email="${esc(a.email)}" aria-label="Tick ${esc(a.email)}"${tickNow.has(a.store + " " + a.email_norm) ? " checked" : ""}></td>
        <td class="em">${esc(a.email)}</td><td>${statusCell(a, usOf(a))}</td>
        <td class="act"><form method="get" action="${esc(url.pathname)}">${hidden}${keep("store", a.store)}${keep("email", a.email_norm)}<button class="ed" type="submit" name="action" value="edit">Edit</button></form>${a.store === MASTER && a.key_hash ? `<form method="get" action="${esc(url.pathname)}">${hidden}${keep("email", a.email_norm)}<button class="ed" type="submit" name="action" value="reassign">Reassign</button></form>` : ""}<form method="get" action="${esc(url.pathname)}">${hidden}${keep("email", a.email_norm)}<button class="rm" type="submit" name="action" value="ask">Remove</button></form></td></tr>`).join("")}</tbody></table></section>`;
  };
  // Accounts that don't work (2026-10-23): a section for each list they're set aside on, after the rest. Their ticks' store is
  // aside:<list>: Copy, Remove and the bar's Not working… take them; Reassign and Move to inbox leave them.
  const { results: asideAll } = await env.DB.prepare("SELECT email, email_norm, list, inbox_id, from_last4, from_profile, set_at FROM accounts_aside ORDER BY set_at DESC, email_norm").all();
  const asideText = (x) => [`Set aside ${when(x.set_at)}`, x.from_last4 ? `was with license …${x.from_last4}${x.from_profile ? `, ${x.from_profile}` : ""}` : "",
    x.inbox_id ? (inboxById.has(x.inbox_id) ? `inbox ${inboxById.get(x.inbox_id).name}` : "its inbox is gone") : ""].filter(Boolean).join(" · ");
  const asideSection = (k) => {
    const rows = asideAll.filter((x) => x.list === k), st = ASIDE_PICK + k;
    if (!rows.length) return "";
    return `<section class="store" data-store="${st}"><h3><input type="checkbox" class="all js" hidden data-store="${st}" aria-label="Tick every account on ${esc(ASIDE[k])}"> ${esc(ASIDE[k])} <span class="tag off">Not given out</span> <span class="count">${rows.length}</span></h3>
      <table><thead><tr><th class="pick"></th><th>Account</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr data-q="${esc(searchText(`${x.email} ${ASIDE[k]} not working ${asideText(x)}`))}">
        <td class="pick"><input type="checkbox" name="pick" form="bulk" value="${esc(st + " " + x.email_norm)}" data-store="${st}" data-email="${esc(x.email)}" aria-label="Tick ${esc(x.email)}"${tickNow.has(st + " " + x.email_norm) ? " checked" : ""}></td>
        <td class="em">${esc(x.email)}</td><td>${esc(asideText(x))}</td>
        <td class="act"><form method="post" action="${esc(url.pathname)}">${hidden}${keep("email", x.email_norm)}${keep("aside_to", "back")}<button class="ed" type="submit" name="action" value="aside">Back on my list</button></form><form method="get" action="${esc(url.pathname)}">${hidden}${keep("email", x.email_norm)}<button class="rm" type="submit" name="action" value="ask">Remove</button></form></td></tr>`).join("")}</tbody></table></section>`;
  };
  const asideSections = Object.keys(ASIDE).map(asideSection).join("");
  const noInbox = (byStore.get(MASTER) || []).filter((a) => !inboxAt.has(a.email_norm));
  const sections = [...byStore].flatMap(([st, rows]) => st !== MASTER || !inboxes.length ? [section(st, rows)]
    : [...inboxes.map((b) => [b, rows.filter((a) => inboxAt.get(a.email_norm) === b.id)]).filter(([, rs]) => rs.length).map(([b, rs]) => section(st, rs, b)),
      ...(noInbox.length ? [section(st, noInbox, null)] : [])]).join("");
  // The Inboxes panel: each inbox, what it's for, its counts, and Edit… (its page, inboxPage: Rename, the switch, which it
  // explains first either way, and Delete); then New inbox.
  const ownerSet = inboxes.some((b) => b.mine) ? !!(await ownerHash(env)) : true;
  const btnForm = (act, fields, label, cls, method = "post", aria = "") => `<form method="${method}" action="${esc(url.pathname)}">${hidden}${fields}<button class="${cls}" type="submit" name="action" value="${act}"${aria ? ` aria-label="${esc(aria)}"` : ""}>${label}</button></form>`;
  const freeOf = (rs) => rs.filter((a) => !a.key_hash).length;
  const firstInbox = !inboxes.length;
  const panel = `<section class="inboxes" id="inboxes"><h3>Inboxes</h3>
     <p class="small">${firstInbox ? "Put each account of your list under the inbox its emails go to. " : ""}${INBOX_KINDS_HINT}${firstInbox ? " Until you make one, every account is for buyers." : ""}</p>
     ${ownerSet ? "" : `<p class="small err">No FAFO sends order alerts yet, so no slot gets the accounts in your Only mine inboxes: let your own FAFO send them (Settings → Order alerts for buyers).</p>`}
     ${inboxes.map((b) => `<div class="ibx"><div><strong>${esc(b.name)}</strong> <span class="tag${b.mine ? " mine" : ""}">${inboxKind(b.mine)}</span><br><span class="count">${plural(b.n, "account")}, ${b.free} free</span></div>
       <div class="ibx-a">${btnForm("inbox", keep("inbox", b.id), "Edit…", "ed", "get", `Edit ${b.name}: rename it, change who gets its accounts, or delete it`)}</div></div>`).join("")}
     ${inboxes.length && noInbox.length ? `<div class="ibx"><div><strong>No inbox</strong> <span class="tag">For buyers</span><br><span class="count">${plural(noInbox.length, "account")}, ${freeOf(noInbox)} free</span></div></div>` : ""}
     <details${firstInbox ? " open" : ""}><summary>New inbox</summary>
       <form method="post" class="edit" id="ibx-new">${hidden}
         <label>Name<input type="text" name="name" maxlength="${INBOX_NAME_MAX}" autocomplete="off" spellcheck="false" placeholder="The email address its accounts' mail goes to"></label>
         <label>Who gets its accounts<select name="kind"><option value="buyers">For buyers</option><option value="mine">Only mine</option></select></label>
         ${noInbox.length ? `<label class="opt"><input type="checkbox"${firstInbox ? " checked" : ""} name="adopt" value="1"><span>Put the ${plural(noInbox.length, "account")} that ${noInbox.length === 1 ? "has" : "have"} no inbox in it</span></label>` : ""}
         <div class="row"><button class="ok" type="submit" name="action" value="inbox-new">Make the inbox</button></div>
       </form></details>
     ${noInbox.length ? `<script>(() => { const f = document.getElementById("ibx-new"), k = f.elements.kind, a = f.elements.adopt; let touched = false;
       a.addEventListener("change", () => { touched = true; }); k.addEventListener("change", () => { if (!touched) a.checked = ${firstInbox} && k.value === "buyers"; }); })();</script>` : ""}
   </section>`;
  const total = all.filter(own).length;
  const pick = addTo(store) || MASTER;
  const who = [o.name, o.username ? "@" + o.username : "", "license …" + o.key_last4].filter(Boolean).join(" · ");
  return page(200, "Your list for Use Assigned Account", done,
    `${err ? `<p class="err">${esc(err)}</p>` : ""}
     <p class="who">${total ? `${total} account${total === 1 ? "" : "s"}, ${all.filter((a) => own(a) && !a.key_hash).length} free${inboxes.some((b) => b.mine)
       ? ` (${all.filter((a) => own(a) && !a.key_hash && !(a.store === MASTER && (inboxById.get(inboxAt.get(a.email_norm)) || {}).mine)).length} for buyers)` : ""}` : "Your list is empty"}</p>
     <p class="small">One list for Target and Pokémon Center: a buyer's slots at both stores for one profile get the same account, and no other buyer gets it while they have it. Edit sets a new password, or a new email while the account is free. One given to a buyer can be given back to your list from there, or reassigned: Reassign gives their slots another account in its place, if something's wrong with it. Tick accounts (Shift+click ticks a run of them) to copy, reassign or remove them together. Search matches emails, stores and what each says (Free, a buyer's license, a profile name). <a href="#add">Add accounts</a> is at the end. Changes count at once.</p>
     ${panel}
     ${all.length || asideAll.length ? `<div class="find js" hidden><input type="search" id="find" placeholder="Search your list" aria-label="Search your list" autocomplete="off" spellcheck="false"><button type="button" class="ed" data-pickall>Tick all</button><span class="shown" id="shown" role="status"></span></div>
     <p class="small" id="none-match" hidden>No accounts match your search.</p>` : ""}
     ${sections}${asideSections}
     ${all.length || asideAll.length ? `<form id="bulk" method="post" class="bulk" action="${esc(url.pathname)}">${hidden}
       <span class="n">Ticked accounts</span><span class="msg" id="bulk-msg" role="status"></span>
       <button type="button" class="ed js" hidden data-copy="emails">Copy emails</button>
       <button type="button" class="ed js" hidden data-copy="logins">Copy email:password</button>
       <button type="submit" class="ed" name="action" value="reassign">Reassign</button>
       ${inboxes.length ? `<select name="to_inbox" aria-label="The inbox to move the ticked accounts to">${inboxOptions(inboxes, "", "Move to inbox…", true)}</select><button type="submit" class="ed" name="action" value="move-inbox">Move</button>` : ""}
       <select name="aside_to" aria-label="Where the ticked accounts that don't work go"><option value="" selected disabled>Not working…</option>${Object.entries(ASIDE).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}<option value="back">Back on my list</option></select><button type="submit" class="ed" name="action" value="aside">Apply</button>
       <button type="submit" class="rm" name="action" value="ask-many">Remove</button>
       <button type="button" class="ed js" hidden data-clear>Clear</button>
     </form>${LIST_SCRIPT}` : ""}
     <h3 id="add">Add accounts</h3>
     <form method="post" class="edit">${hidden}
       ${ownLists.length ? `<label>Add to<select name="store">${addStores.map((st) => `<option value="${esc(st)}"${st === pick ? " selected" : ""}>${esc(st === MASTER ? "Your list (Target and Pokémon Center)" : accountStoreName(st) + "'s own list")}</option>`).join("")}</select></label>`
         : `<p class="small">They go on your list, for Target and Pokémon Center both.</p>`}
       ${inboxes.length ? `<label>Inbox<select name="inbox"${ownLists.length ? "" : " required"}${keepAdd ? " autofocus" : ""}>${inboxOptions(inboxes, "", "Choose an inbox…")}</select></label>
         <p class="hint">The inbox their emails go to${ownLists.length ? " (for your list: a store's own list has no inboxes)" : ""}. One already on your list stays in its inbox, or goes in this one if it has none.</p>` : ""}
       <label>Accounts<textarea name="accounts" rows="5" spellcheck="false" autocomplete="off" placeholder="One per line: email:password">${keepAdd ? esc(keepAdd.accounts) : ""}</textarea></label>
       <label>Password for lines with only an email<input type="text" name="password" maxlength="200" autocomplete="off" spellcheck="false"${keepAdd && keepAdd.password ? ` value="${esc(keepAdd.password)}"` : ""}></label>
       <p class="hint">The store account's password: Target's logins file gets email:password, and Pokémon Center checks out as a guest with the email. One already on the list keeps its password: Edit changes it.</p>
       <div class="row"><button class="ok" type="submit" name="action" value="add">Add to my list</button></div>
     </form>
     <p class="small">Passwords are never shown here (Copy email:password puts them on your clipboard only). Asked by ${esc(who)}; this link works until ${esc(when(until))}.</p>`, true);
}

// ---- order alerts ----------------------------------------------------------------------
//
// Buyers hear about orders placed on the accounts they were given (app 1.9.69+). The owner's Orbit
// reads those accounts' order emails; once the owner allows that license from the review link posted
// to their channel, it sends each order's store, number, item, total and step (placed, shipped, …)
// with the account it went to. This finds the buyer the account was given to and keeps the alert for
// their Orbit, without the account, and posts it to the buyer's own Discord webhook if they set one.

const ALERT_STAGES = ["placed", "shipped", "arriving", "delivered", "canceled"];
const ALERT_STAGE_TEXT = { placed: ["✅", "Order placed"], shipped: ["📦", "Shipped"], arriving: ["🚚", "Out for delivery"], delivered: ["🏠", "Delivered"], canceled: ["❌", "Canceled"] };
const ALERT_SENDER_ASKS_PER_DAY = 5;
const ALERTS_PER_POST = 200;
const ALERT_KEEP_MS = 60 * 86400000;
// Buyers' webhooks: Discord's only. Tests point them at a stand-in (ALERT_WEBHOOK_TEST_PREFIX).
const DISCORD_HOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,120}$/;
const okHookUrl = (env, u) => DISCORD_HOOK_RE.test(u) || (!!env.ALERT_WEBHOOK_TEST_PREFIX && u.startsWith(env.ALERT_WEBHOOK_TEST_PREFIX) && /^[\x21-\x7e]+$/.test(u));

const currentAlertSender = (env) => env.DB.prepare("SELECT * FROM alert_senders WHERE status = 'allowed' ORDER BY decided_at DESC LIMIT 1").first();

async function alertSenderGet(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const cur = await currentAlertSender(env);
  const last = await env.DB.prepare("SELECT status, created_at FROM alert_senders WHERE key_hash = ? ORDER BY created_at DESC LIMIT 1").bind(lic.hash).first();
  const status = cur && cur.key_hash === lic.hash ? "allowed"
    : last && last.status === "pending" && last.created_at > Date.now() - REVIEW_TTL_MS ? "pending"
    : last && last.status === "refused" ? "refused" : "none";
  return json({ status, canAsk: !!env.DISCORD_WEBHOOK_URL }, 200, { "cache-control": "no-store" });
}

function alertSenderMessage(origin, s) {
  const who = [s.name ? `**${md(s.name)}**` : "", s.username ? `@${md(s.username)}` : "", `license …${s.key_last4}`].filter(Boolean).join(" · ");
  const head = { allowed: "🔔 **Sends order alerts to buyers**", refused: "⛔ **Not allowed to send order alerts**",
    replaced: "🔕 **No longer sends order alerts** (another FAFO does now)", expired: "⌛ **Order alerts request expired**" }[s.status]
    || "🔔 **Let this FAFO send order alerts to buyers?**";
  return `${head}\n${who}${s.status === "pending" ? `\n[Review: allow or refuse](${origin}/alerts/review/${s.id}?t=${s.review_token})` : ""}`;
}

async function alertSenderPost(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  let b; try { b = JSON.parse(await request.text()) || {}; } catch { b = {}; }
  const cur = await currentAlertSender(env);
  if (cur && cur.key_hash === lic.hash) return json({ status: "allowed" });
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM alert_senders WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= ALERT_SENDER_ASKS_PER_DAY) return json({ error: "too many tries today" }, 429);
  // Asking again replaces this license's request that's still waiting.
  await env.DB.prepare("UPDATE alert_senders SET status = 'expired', decided_at = ? WHERE key_hash = ? AND status = 'pending'").bind(now, lic.hash).run();
  const s = { id: randomId(12), key_hash: lic.hash, key_last4: lic.last4, name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60),
    username: lic.username, review_token: randomId(24), status: "pending", created_at: now };
  await env.DB.prepare("INSERT INTO alert_senders (id, key_hash, key_last4, name, username, review_token, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)")
    .bind(s.id, s.key_hash, s.key_last4, s.name, s.username, s.review_token, now).run();
  ctx.waitUntil((async () => {
    const id = await webhookPost(env, { content: alertSenderMessage(url.origin, s) });
    if (id) await env.DB.prepare("UPDATE alert_senders SET webhook_message_id = ? WHERE id = ?").bind(id, s.id).run();
  })().catch((e) => console.error("webhook", e)));
  return json({ status: "pending" });
}

async function alertSenderReview(request, env, ctx, url, id) {
  const s = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM alert_senders WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", action = "";
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
    action = form && String(form.get("action") || "");
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!s || !(await sameText(t, s.review_token))) return page(404, "Request not found", "This review link isn't valid.");
  const now = Date.now();
  let done = "", before = [];
  if (s.status === "pending" && s.created_at < now - REVIEW_TTL_MS) {
    await env.DB.prepare("UPDATE alert_senders SET status = 'expired', decided_at = ? WHERE id = ? AND status = 'pending'").bind(now, s.id).run();
  } else if (s.status === "pending" && action === "allow") {
    before = (await env.DB.prepare("SELECT * FROM alert_senders WHERE status = 'allowed'").all()).results || [];
    await env.DB.batch([
      env.DB.prepare("UPDATE alert_senders SET status = 'replaced', decided_at = ? WHERE status = 'allowed'").bind(now),
      env.DB.prepare("UPDATE alert_senders SET status = 'allowed', decided_at = ? WHERE id = ? AND status = 'pending'").bind(now, s.id),
    ]);
    done = "Allowed. Orders on the accounts you assign now reach the buyers who have them.";
  } else if (s.status === "pending" && action === "refuse") {
    await env.DB.prepare("UPDATE alert_senders SET status = 'refused', decided_at = ? WHERE id = ? AND status = 'pending'").bind(now, s.id).run();
    done = "Refused. This FAFO won't send order alerts.";
  }
  const cur = await env.DB.prepare("SELECT * FROM alert_senders WHERE id = ?").bind(s.id).first();
  if (done && cur.webhook_message_id) ctx.waitUntil(webhookEdit(env, cur.webhook_message_id, { content: alertSenderMessage(url.origin, cur) }).catch(() => {}));
  for (const o of before) if (o.id !== cur.id && o.webhook_message_id) ctx.waitUntil(webhookEdit(env, o.webhook_message_id, { content: alertSenderMessage(url.origin, { ...o, status: "replaced" }) }).catch(() => {}));
  const label = { pending: "Waiting for you", allowed: "Sends order alerts to buyers", refused: "Refused",
    replaced: "Replaced: another FAFO sends order alerts now", expired: "Expired. Turn order alerts on again from FAFO." }[cur.status] || cur.status;
  const who = [cur.name, cur.username ? "@" + cur.username : "", "license …" + cur.key_last4].filter(Boolean).join(" · ");
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (a, text, cls) => `<form method="post">${hidden}<button class="${cls}" type="submit" name="action" value="${a}">${esc(text)}</button></form>`;
  return page(200, "Order alerts for buyers", done || label,
    `<p class="who">${esc(who)}</p>
     <p class="small">Allowing it lets this FAFO tell buyers about orders placed on the accounts you assigned them: the store, their profile, the item, the total, the status and its tracking numbers. Never the account's email or password. One FAFO sends them at a time.</p>
     ${cur.status === "pending" ? `<p class="small"><strong>Only allow it if you turned it on</strong> in your own FAFO (Settings → Order alerts for buyers).</p>
     <div class="row">${btn("allow", "Allow", "ok")}${btn("refuse", "Refuse", "no")}</div>` : ""}`);
}

async function alertSender(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return { error: json({ error: "license not recognized" }, 401) };
  const cur = await currentAlertSender(env);
  if (!cur || cur.key_hash !== lic.hash) return { error: json({ error: "not the alert sender" }, 403) };
  return { lic };
}

// The accounts given out, so the sender only sends orders placed on them.
async function alertAccounts(request, env, ctx) {
  const { error, lic } = await alertSender(request, env);
  if (error) return error;
  ctx.waitUntil(alertsSeen(env, lic, Date.now()).catch((e) => console.error("billing", e)));
  // A slot's row at its store: the one list's account row itself (store "*") is at no store.
  const { results } = await env.DB.prepare(`SELECT email, store FROM accounts WHERE key_hash IS NOT NULL AND sent_at IS NOT NULL AND store <> '${MASTER}'`).all();
  return json({ accounts: results.map((a) => ({ email: a.email, store: a.store })) }, 200, { "cache-control": "no-store" });
}

async function alertsPost(request, env, ctx) {
  const { error, lic } = await alertSender(request, env);
  if (error) return error;
  const text = await request.text();
  if (text.length > 300_000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const list = Array.isArray(b.events) ? b.events : null;
  if (!list || !list.length || list.length > ALERTS_PER_POST) return json({ error: "events" }, 400);
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const now = Date.now(), fresh = [];
  let unknown = 0, already = 0, upd = 0;
  // Payments: each order on a given-out account goes on that buyer's invoice, and a canceled one comes off whoever's it is.
  // Written together after the loop; a billing error never stops the alerts.
  const bill = billingOn(env) ? billCtx(env, now) : null, billing = [];
  for (const ev of list) {
    const account = clip(ev && ev.account, 120).toLowerCase(), store = clip(ev && ev.store, 64), stage = clip(ev && ev.stage, 12);
    const orderNo = clip(ev && ev.orderNo, 40).toUpperCase(), at = /^\d{4}-\d{2}-\d{2}$/.test(String(ev && ev.at || "")) ? ev.at : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account) || !store || !ALERT_STAGES.includes(stage) || !orderNo) { unknown++; continue; }
    // Only its tracking changed (page 1.9.164): no step is written, sent to Discord or billed, so a step whose row was cleared
    // after ALERT_KEEP_MS is never posted again.
    const trackOnly = ev.trackOnly === true;
    if (bill && stage === "canceled" && !trackOnly) try { billing.push(cancelStmt(env, bill, store, orderNo)); } catch (e) { console.error("billing", e); }
    const a = await env.DB.prepare("SELECT key_hash, profile, store_name, assigned_at, batch FROM accounts WHERE email_norm = ? AND store = ? AND key_hash IS NOT NULL AND sent_at IS NOT NULL")
      .bind(account, store).first();
    // Only orders from the day before it was given out on: an older one was placed for someone else.
    if (!a || (at && at < new Date((a.assigned_at || 0) - 86400000).toISOString().slice(0, 10))) { unknown++; continue; }
    const oid = (await sha256Hex(`${a.key_hash}|${store}|${orderNo}`)).slice(0, 20);
    const row = { id: randomId(12), key_hash: a.key_hash, oid, store, store_name: clip(ev.storeName, 40) || a.store_name || store, profile: a.profile || "",
      order_no: orderNo, item: clip(ev.item, 120), qty: clip(ev.qty, 6) || "1", total: clip(ev.total, 20), stage, at, created_at: now + fresh.length };
    // The order's update row, after every step this request writes: a buyer who has the order reads it again.
    const updateRow = (profile) => env.DB.prepare(`INSERT INTO alerts (id, key_hash, oid, store, store_name, profile, order_no, item, qty, total, stage, at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'update', ?, ?) ON CONFLICT (key_hash, store, order_no, stage) DO UPDATE SET id = excluded.id, created_at = excluded.created_at, profile = excluded.profile`)
      .bind(randomId(12), a.key_hash, oid, store, row.store_name, profile, orderNo, row.item, row.qty, row.total, at, now + list.length + upd++);
    // Its tracking numbers (page 1.9.164; the owner, 2026-12-07: "Add feature to where all Buyer's can see tracking number if they
    // got a checkout or if I send it to them"), as Send to buyer keeps them (alert_details, cleaned by shareTracking), which GET
    // /alerts gives with every row of the order. Only the tracking: the ship-to name and address and the dates stay as Send to
    // buyer wrote them, or empty. Written with the step in one batch, so the step never reaches the buyer without it; when they
    // changed, the update row moves on too, so a buyer who has the step reads them.
    const trk = Array.isArray(ev.tracking) ? JSON.stringify(shareTracking(ev.tracking)) : null;
    const had = trk === null ? null : await env.DB.prepare("SELECT tracking FROM alert_details WHERE key_hash = ? AND store = ? AND order_no = ?").bind(a.key_hash, store, orderNo).first();
    const trkChanged = trk !== null && (had ? had.tracking !== trk : trk !== "[]");
    const stmts = [];
    if (trk !== null && (had || trk !== "[]")) stmts.push(env.DB.prepare(`INSERT INTO alert_details (key_hash, store, order_no, ship_to, ship_addr, tracking, dates, updated_at)
      VALUES (?, ?, ?, '', '', ?, '{}', ?) ON CONFLICT (key_hash, store, order_no) DO UPDATE SET tracking = excluded.tracking, updated_at = excluded.updated_at`)
      .bind(a.key_hash, store, orderNo, trk, now));
    const stepAt = trackOnly ? -1 : stmts.length;
    if (!trackOnly) stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO alerts (id, key_hash, oid, store, store_name, profile, order_no, item, qty, total, stage, at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(row.id, row.key_hash, oid, store, row.store_name, row.profile, orderNo, row.item, row.qty, row.total, stage, at, row.created_at));
    if (trkChanged) stmts.push(updateRow(row.profile));
    const out = stmts.length ? await env.DB.batch(stmts) : [];
    if (stepAt >= 0 && out[stepAt].meta && out[stepAt].meta.changes) fresh.push(row);
    else {
      already++;   // that step was already sent
      // ...without the slot's profile, by Send to buyer (1.9.138): it gets it, and the order's update row moves on.
      if (row.profile) {
        const u = await env.DB.prepare("UPDATE alerts SET profile = ? WHERE key_hash = ? AND store = ? AND order_no = ? AND profile = ''").bind(row.profile, a.key_hash, store, orderNo).run();
        if (u.meta && u.meta.changes) await updateRow(row.profile).run();
      }
    }
    if (bill && stage !== "canceled" && !trackOnly) {
      // The order's amount before tax (`sub`, page 1.9.154+) and its total price it (lineBasis); `sub` is billing's only, never kept here.
      try { const l = await alertLine(env, bill, a, store, orderNo, { account, at, storeName: clip(ev.storeName, 40), item: row.item, qty: row.qty, sub: clip(ev.sub, 20), total: row.total }); if (l) billing.push(...l); }
      catch (e) { console.error("billing", e); }
    }
  }
  if (billing.length) {
    try {
      const gone = (await env.DB.batch(billing)).flatMap((r) => (r.results || []).map((x) => x.id)).filter(Boolean);
      if (gone.length) ctx.waitUntil(expireFor(env, bill, gone));
    } catch (e) { console.error("billing", e); }
  }
  ctx.waitUntil(alertsSeen(env, lic, now).catch((e) => console.error("billing", e)));
  if (fresh.length) ctx.waitUntil(alertWebhooks(env, fresh).catch((e) => console.error("alert webhooks", e)));
  // alert_details too, which this writes from 1.9.164 (until then only Send to buyer did, and purged it).
  ctx.waitUntil(env.DB.batch([env.DB.prepare("DELETE FROM alerts WHERE created_at < ?").bind(now - ALERT_KEEP_MS),
    env.DB.prepare("DELETE FROM alert_details WHERE updated_at < ?").bind(now - ALERT_KEEP_MS)]).catch(() => {}));
  return json({ ok: true, sent: fresh.length, already, unknown });
}

async function alertsGet(request, env, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const since = Math.max(0, Math.floor(Number(url.searchParams.get("since"))) || 0);
  // trk=1 (page 1.9.164+): the tracking POST /alerts keeps for an order, which has no ship-to, address or dates of its own
  // (a row Send to buyer never wrote: it always has a placed date), goes with its rows, without those fields. A page before
  // 1.9.164 gets none of it: it reads an empty ship-to as one the seller cleared, so a row POST /alerts made after Send to
  // buyer's was purged would clear what that page showed (the review of 1.9.164).
  const trk = url.searchParams.get("trk") === "1";
  // With the details the owner sent with an order they sent this buyer themselves (POST /alerts/share), if any.
  // And the account it was placed on (1.9.139), when the owner sent it.
  const { results } = await env.DB.prepare(`SELECT a.*, d.ship_to, d.ship_addr, d.tracking, d.dates, c.account AS placed_with FROM alerts a
    LEFT JOIN alert_details d ON d.key_hash = a.key_hash AND d.store = a.store AND d.order_no = a.order_no
    LEFT JOIN alert_accounts c ON c.key_hash = a.key_hash AND c.store = a.store AND c.order_no = a.order_no
    WHERE a.key_hash = ? AND a.created_at > ? ORDER BY a.created_at LIMIT 200`).bind(lic.hash, since).all();
  return json({ alerts: results.map((a) => Object.assign({ id: a.id, oid: a.oid, store: a.store, storeName: a.store_name, profile: a.profile, orderNo: a.order_no,
    item: a.item, qty: a.qty, total: a.total, stage: a.stage, at: a.at, createdAt: a.created_at },
    a.tracking == null ? {} : a.ship_to === "" && a.ship_addr === "" && a.dates === "{}" ? (trk ? { tracking: shareTracking(a.tracking) } : {})
      : { shipTo: a.ship_to, shipAddr: a.ship_addr, tracking: shareTracking(a.tracking), dates: shareDates(a.dates) },
    a.placed_with ? { account: a.placed_with } : {})), now: Date.now() }, 200, { "cache-control": "no-store" });
}

// Orders the owner sends a buyer themselves (app 1.9.138, the owner's request, 2026-11-06, with a screenshot of two Target
// orders shipping to a buyer: "a function to share this with a specific buyer that has FAFO… I want to send this to his Order
// page"). The owner's FAFO picks the buyer from GET /alerts/buyers and sends each order's steps with POST /alerts/share, kept
// as that buyer's alerts whatever account the order was placed on (the same oid and row as an alert for an account given to
// them, so the two are one order there), with the ship-to name and address and the tracking numbers (alert_details), and
// never billed (the owner's choice) until 1.9.161: an event sent with `bill` (Send to buyer's Add to their invoice, ticked to
// start; the owner, 2026-11-19: "Is there a way to invoice him automatically anytime I use the function send to buyer") puts
// the order on that buyer's invoice as the Billing page's Add a checkout does (shareBill). Details that change with no new step move the order's "update" row on, which only
// 1.9.138+ reads: older pages skip a step they don't know, and get the orders without the details. An order on an account given
// to another buyer never goes to this one by a remembered address (auto): the alert for that account reaches its own buyer. Each
// event's details and step are written together (one batch), so one that fails is written again whole.
const SHARE_ID_RE = /^[0-9a-f]{16}$/;
const SHARE_CARRIERS = ["ups", "fedex", "usps", "dhl", "ontrac", "amazon", "other"];
const shareBuyerId = (hash) => String(hash).slice(0, 16);
function shareTracking(v) {
  let list; try { list = typeof v === "string" ? JSON.parse(v) : v; } catch { list = []; }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list.slice(0, 20)) {
    const number = String(t && t.number || "").replace(/\s+/g, "").slice(0, 40), carrier = String(t && t.carrier || "").toLowerCase();
    if (/^[A-Za-z0-9-]{4,40}$/.test(number) && !out.some((x) => x.number === number)) out.push({ number, carrier: SHARE_CARRIERS.includes(carrier) ? carrier : "other" });
    if (out.length === 5) break;
  }
  return out;
}

// When each step happened, as the owner's FAFO has it: an ISO time or a day, not later than a day from now. JSON in, {step: when} out.
function shareDates(v, now = Date.now()) {
  let o; try { o = typeof v === "string" ? JSON.parse(v) : v; } catch { o = null; }
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const k of ["placed", ...ALERT_STAGES]) {
    const t = String(o[k] == null ? "" : o[k]).trim();
    if (!t || t.length > 30 || !/^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(t)) continue;
    const ms = Date.parse(t);
    if (Number.isFinite(ms) && ms <= now + 86400000 && ms > Date.UTC(2020, 0, 1)) out[k] = t;
  }
  return out;
}

// Who the owner can send orders to: every license not turned off (with its Discord name), and keys made by hand that have
// sent slots and are still on the list, each with the name it last sent slots under. Never a whole key: the id is the start of
// its hash, as the Billing page's links use.
async function alertBuyers(request, env) {
  const { error, lic } = await alertSender(request, env);
  if (error) return error;
  const [ls, named, seen] = await env.DB.batch([
    env.DB.prepare("SELECT username, license_key, key_hash, issued_at, revoked_at FROM licenses"),
    env.DB.prepare("SELECT key_hash, name, MAX(created_at) AS at FROM submissions WHERE name <> '' GROUP BY key_hash"),
    env.DB.prepare("SELECT key_hash, key_last4, MAX(created_at) AS at FROM submissions GROUP BY key_hash"),
  ]);
  const names = new Map((named.results || []).map((r) => [r.key_hash, r.name])), last = new Map((seen.results || []).map((r) => [r.key_hash, r]));
  const lics = new Map((ls.results || []).map((r) => [r.key_hash, r])), out = [];
  for (const r of lics.values()) {
    if (r.revoked_at || r.key_hash === lic.hash) continue;
    out.push({ id: shareBuyerId(r.key_hash), user: r.username || "", name: names.get(r.key_hash) || "", last4: last4Of(r.license_key),
      at: Math.max(+r.issued_at || 0, +(last.get(r.key_hash) || {}).at || 0) });
  }
  for (const [h, r] of last) {
    if (lics.has(h) || h === lic.hash) continue;
    if ((await ghListHas(env, h)) === false) continue;   // a key made by hand that's off the list (or expired)
    out.push({ id: shareBuyerId(h), user: "", name: names.get(h) || "", last4: String(r.key_last4 || ""), at: +r.at || 0 });
  }
  out.sort((a, b) => b.at - a.at);
  return json({ buyers: out.slice(0, 2000) }, 200, { "cache-control": "no-store" });
}

async function shareBuyer(env, id) {
  const l = await env.DB.prepare("SELECT key_hash, revoked_at FROM licenses WHERE substr(key_hash, 1, 16) = ?").bind(id).first();
  if (l) return l.revoked_at ? { status: 410, error: "This buyer's license is turned off." } : { hash: l.key_hash };
  const s = await env.DB.prepare("SELECT key_hash FROM submissions WHERE substr(key_hash, 1, 16) = ? LIMIT 1").bind(id).first();
  if (!s) return { status: 404, error: "There's no buyer with that id." };
  const has = await ghListHas(env, s.key_hash);
  if (has === null) return { status: 503, error: "Couldn't check that buyer's key just now. Try again in a minute." };
  if (!has) return { status: 410, error: "This buyer's key isn't on the list of keys any more." };
  return { hash: s.key_hash };
}

// The store's emails about an order the owner sent a buyer go to that buyer's inbox too (app 1.9.139, desktop 15): the owner's
// FAFO finds them in the mailbox and forwards them by SMTP, claiming each email here first (POST /alerts/forward/claim {to,
// dest, ids}: the hashes of their Message-IDs), then saying which went (POST /alerts/forward/done {to, dest, claim, sent,
// released}), so two of the owner's computers syncing one mailbox send each email once. dest is a hash of the address they go
// to, so one corrected after a typo gets them all again. A claim not marked sent can be taken again after FWD_STALE_MS (a FAFO
// closed mid-send). Sender only, like /alerts/share; nothing about the emails or the address but those hashes is kept.
const FWD_ID_RE = /^[0-9a-f]{24}$/, FWD_DEST_RE = /^[0-9a-z]{1,16}$/;
const FWD_STALE_MS = 15 * 60000, FWD_KEEP_MS = 180 * 86400000, FWD_PER_ASK = 100;
async function fwdAsk(request, env) {
  const { error, lic } = await alertSender(request, env);
  if (error) return { error };
  let b; try { b = JSON.parse(await request.text()) || {}; } catch { b = {}; }
  const to = String(b.to || "");
  if (!SHARE_ID_RE.test(to)) return { error: json({ error: "to" }, 400) };
  const buyer = await shareBuyer(env, to);
  if (buyer.error) return { error: json({ error: buyer.error }, buyer.status) };
  if (buyer.hash === lic.hash) return { error: json({ error: "That's your own FAFO." }, 400) };
  const dest = String(b.dest || "");
  if (!FWD_DEST_RE.test(dest)) return { error: json({ error: "dest" }, 400) };
  return { b, buyer, dest };
}
const fwdIds = (v) => Array.isArray(v) ? Array.from(new Set(v.map(String))) : null;
async function alertsForwardClaim(request, env, ctx) {
  const { error, b, buyer, dest } = await fwdAsk(request, env);
  if (error) return error;
  const ids = fwdIds(b.ids);
  if (!ids || !ids.length || ids.length > FWD_PER_ASK || !ids.every(x => FWD_ID_RE.test(x))) return json({ error: "ids" }, 400);
  const now = Date.now(), claim = randomId(16);
  await env.DB.batch(ids.map(id => env.DB.prepare(`INSERT INTO forward_claims (key_hash, dest, msg_id, claim, claimed_at, sent_at) VALUES (?, ?, ?, ?, ?, NULL)
    ON CONFLICT (key_hash, dest, msg_id) DO UPDATE SET claim = excluded.claim, claimed_at = excluded.claimed_at
    WHERE forward_claims.sent_at IS NULL AND forward_claims.claimed_at < ?`).bind(buyer.hash, dest, id, claim, now, now - FWD_STALE_MS)));
  // json_each: D1 binds at most 100 values a query.
  const { results } = await env.DB.prepare("SELECT msg_id, claim, sent_at FROM forward_claims WHERE key_hash = ? AND dest = ? AND msg_id IN (SELECT value FROM json_each(?))")
    .bind(buyer.hash, dest, JSON.stringify(ids)).all();
  const claimed = [], done = [], busy = [];
  for (const r of results) (r.sent_at ? done : r.claim === claim ? claimed : busy).push(r.msg_id);
  ctx.waitUntil(env.DB.prepare("DELETE FROM forward_claims WHERE claimed_at < ?").bind(now - FWD_KEEP_MS).run().catch(() => {}));
  return json({ ok: true, claim, claimed, done, busy }, 200, { "cache-control": "no-store" });
}
async function alertsForwardDone(request, env) {
  const { error, b, buyer, dest } = await fwdAsk(request, env);
  if (error) return error;
  const claim = String(b.claim || ""), sent = fwdIds(b.sent || []), released = fwdIds(b.released || []);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(claim) || !sent || !released || sent.length + released.length > FWD_PER_ASK * 2 ||
    ![...sent, ...released].every(x => FWD_ID_RE.test(x))) return json({ error: "ids" }, 400);
  const now = Date.now(), stmts = [];
  // Only this run's claims: one another run took over after FWD_STALE_MS stays its.
  for (const id of sent) stmts.push(env.DB.prepare("UPDATE forward_claims SET sent_at = ? WHERE key_hash = ? AND dest = ? AND msg_id = ? AND claim = ?").bind(now, buyer.hash, dest, id, claim));
  for (const id of released) if (!sent.includes(id)) stmts.push(env.DB.prepare("DELETE FROM forward_claims WHERE key_hash = ? AND dest = ? AND msg_id = ? AND claim = ? AND sent_at IS NULL").bind(buyer.hash, dest, id, claim));
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
}

async function alertsShare(request, env, ctx) {
  const { error, lic } = await alertSender(request, env);
  if (error) return error;
  const text = await request.text();
  if (text.length > 300_000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const to = String(b.to || ""), list = Array.isArray(b.events) ? b.events : null;
  if (!SHARE_ID_RE.test(to)) return json({ error: "to" }, 400);
  if (!list || !list.length || list.length > ALERTS_PER_POST) return json({ error: "events" }, 400);
  const buyer = await shareBuyer(env, to);
  if (buyer.error) return json({ error: buyer.error }, buyer.status);
  if (buyer.hash === lic.hash) return json({ error: "That's your own FAFO." }, 400);
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const now = Date.now(), fresh = [], res = [], bills = [], gone = [];
  // Add to their invoice (1.9.161): billing's context, only when payments are on and an event asks for it.
  const billC = billingOn(env) && list.some((ev) => ev && ev.bill === true) ? billCtx(env, now) : null;
  let n = 0, already = 0, updated = 0, bad = 0, other = 0;
  try {
    for (const ev of list) {
      const store = clip(ev && ev.store, 64), stage = clip(ev && ev.stage, 12), orderNo = clip(ev && ev.orderNo, 40).toUpperCase();
      const at = /^\d{4}-\d{2}-\d{2}$/.test(String(ev && ev.at || "")) ? ev.at : "";
      if (!store || !ALERT_STAGES.includes(stage) || !orderNo) { bad++; res.push("bad"); bills.push(null); continue; }
      // The account it was placed on: given to this buyer, its slot's profile goes with it; given to another, a remembered
      // address doesn't send it here (that account's own alert reaches its buyer). An account of the owner's own (their own
      // slots) doesn't stop it, nor one given out after the order (the rule POST /alerts goes by).
      const account = clip(ev.account, 120).toLowerCase();
      let a = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account) ? await env.DB.prepare("SELECT key_hash, profile, assigned_at, batch FROM accounts WHERE email_norm = ? AND store = ? AND key_hash IS NOT NULL AND sent_at IS NOT NULL")
        .bind(account, store).first() : null;
      // Add to their invoice (1.9.161) goes by the account given to this buyer whatever the order's date, so one from before it
      // was given out isn't billed as an account of the owner's (the fifth review).
      const givenRow = a && a.key_hash === buyer.hash && a.key_hash !== lic.hash ? a : null;
      if (a && (a.key_hash === lic.hash || (at && at < new Date((a.assigned_at || 0) - 86400000).toISOString().slice(0, 10)))) a = null;
      if (a && a.key_hash !== buyer.hash && ev.auto === true) { other++; res.push("other"); bills.push(null); continue; }
      const profile = a && a.key_hash === buyer.hash ? String(a.profile || "") : "";
      const oid = (await sha256Hex(`${buyer.hash}|${store}|${orderNo}`)).slice(0, 20);
      const row = { id: randomId(12), key_hash: buyer.hash, oid, store, store_name: clip(ev.storeName, 40) || store, profile,
        order_no: orderNo, item: clip(ev.item, 120), qty: clip(ev.qty, 6) || "1", total: clip(ev.total, 20), stage, at, created_at: now + n++ };
      const had = await env.DB.prepare("SELECT ship_to, ship_addr, tracking, dates FROM alert_details WHERE key_hash = ? AND store = ? AND order_no = ?")
        .bind(buyer.hash, store, orderNo).first();
      // The account it was placed on, which the buyer sees (1.9.139; the owner lets the buyers they send orders to see the
      // accounts' emails, one given to that buyer too: the store's emails forwarded to them name it anyway).
      const acct = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account) ? account : "";
      const hadAcct = acct ? await env.DB.prepare("SELECT account FROM alert_accounts WHERE key_hash = ? AND store = ? AND order_no = ?").bind(buyer.hash, store, orderNo).first() : null;
      const acctChanged = !!acct && (!hadAcct || hadAcct.account !== acct);
      // Each step's date is kept as it was first sent, so the buyer's devices never disagree.
      const dates = JSON.stringify(Object.assign(shareDates(ev.dates, now), had ? shareDates(had.dates, now) : {}));
      const det = { ship_to: clip(ev.shipTo, 80), ship_addr: clip(ev.shipAddr, 160), tracking: JSON.stringify(shareTracking(ev.tracking)), dates };
      const blank = !det.ship_to && !det.ship_addr && det.tracking === "[]" && dates === "{}";
      const changed = (had ? had.ship_to !== det.ship_to || had.ship_addr !== det.ship_addr || had.tracking !== det.tracking || had.dates !== dates : !blank) || acctChanged;
      const stmts = [];
      // Written on every send of the order (kept 60 days after it was last sent, as alert_details).
      if (acct) stmts.push(env.DB.prepare(`INSERT INTO alert_accounts (key_hash, store, order_no, account, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (key_hash, store, order_no) DO UPDATE SET account = excluded.account, updated_at = excluded.updated_at`).bind(buyer.hash, store, orderNo, acct, now));
      if (had || !blank) stmts.push(env.DB.prepare(`INSERT INTO alert_details (key_hash, store, order_no, ship_to, ship_addr, tracking, dates, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (key_hash, store, order_no) DO UPDATE SET ship_to = excluded.ship_to, ship_addr = excluded.ship_addr, tracking = excluded.tracking, dates = excluded.dates, updated_at = excluded.updated_at`)
        .bind(buyer.hash, store, orderNo, det.ship_to, det.ship_addr, det.tracking, dates, now));
      const stepAt = stmts.length;
      stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO alerts (id, key_hash, oid, store, store_name, profile, order_no, item, qty, total, stage, at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(row.id, row.key_hash, oid, store, row.store_name, profile, orderNo, row.item, row.qty, row.total, stage, at, row.created_at));
      // The slot's profile on a step an earlier send wrote without it.
      if (profile) stmts.push(env.DB.prepare("UPDATE alerts SET profile = ? WHERE key_hash = ? AND store = ? AND order_no = ? AND profile = ''").bind(profile, buyer.hash, store, orderNo));
      // When the details changed, the order's update row moves on, so a buyer who has the step reads them again.
      if (changed) stmts.push(env.DB.prepare(`INSERT INTO alerts (id, key_hash, oid, store, store_name, profile, order_no, item, qty, total, stage, at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'update', ?, ?) ON CONFLICT (key_hash, store, order_no, stage) DO UPDATE SET id = excluded.id, created_at = excluded.created_at, profile = excluded.profile`)
        .bind(randomId(12), buyer.hash, oid, store, row.store_name, profile, orderNo, row.item, row.qty, row.total, at, now + n++));
      const out = await env.DB.batch(stmts);   // one transaction: all of it, or none of it and the next send writes it whole
      if (out[stepAt].meta && out[stepAt].meta.changes) { fresh.push(row); res.push("sent"); }
      else if (changed) { already++; updated++; res.push("updated"); }
      else { already++; res.push("already"); }
      bills.push(ev.bill === true ? await shareBill(env, billC, buyer.hash, { store, storeName: row.store_name, orderNo, item: row.item, qty: row.qty, at,
        account: acct, profile, stage, sub: clip(ev.sub, 20), total: row.total, auto: ev.auto === true,
        given: givenRow }, gone) : null);
    }
  } finally {
    if (gone.length) ctx.waitUntil(expireFor(env, billC, gone));
    // Steps already written get their Discord post even when a later one failed.
    if (fresh.length) ctx.waitUntil(alertWebhooks(env, fresh).catch((e) => console.error("alert webhooks", e)));
  }
  ctx.waitUntil(env.DB.batch([env.DB.prepare("DELETE FROM alerts WHERE created_at < ?").bind(now - ALERT_KEEP_MS),
    env.DB.prepare("DELETE FROM alert_details WHERE updated_at < ?").bind(now - ALERT_KEEP_MS),
    env.DB.prepare("DELETE FROM alert_accounts WHERE updated_at < ?").bind(now - ALERT_KEEP_MS)]).catch(() => {}));
  return json(Object.assign({ ok: true, sent: fresh.length, already, updated, bad, other, res }, bills.some((x) => x !== null) || list.some((ev) => ev && ev.bill === true) ? { bill: bills } : {}));
}

// Add to their invoice (1.9.161): an order the owner sent a buyer with `bill` goes on that buyer's invoice as the Billing page's
// Add a checkout puts one there (ownerOutcome: their exemption, Friends and Family's $5 and from when, a monthly plan's days, an
// order on another buyer's invoice or already on theirs; lineStmt: priced by its amount before tax, due by the Sunday after),
// as the owner's (source 'owner': "Added by your seller" on their Invoice), on the account it was placed on. A canceled step takes
// it off, free, as POST /alerts' cancel does (cancelStmt): every buyer's unpaid, unwaived line for it that the owner or an alert
// put there, so one the owner moved to another buyer comes off the first's invoice too (the review of 1.9.161); never a buyer's
// own report, nor one paid or waived. The owner's FAFO sends a cancel with bill until it's answered once, so one the owner charges
// again stays. `gone` gets those lines, for the pay sessions holding them. The answer, per event: "added", "had" (already on
// their invoice), "not" (not billed: why is the Billing page's), "off" (payments off), "canceled", "none" (nothing to take off),
// or null (it failed: the owner's FAFO sends it again). One a remembered address sent by itself (`auto`) that isn't on their
// invoice already is billed by the rules that would bill it anyway, and "not" otherwise: on one of the buyer's own accounts
// (billing_accounts: one they sent as a slot), only on a day it was out as their slot (billingCheckouts' rule; the third
// review of 1.9.161); on an account given to them (`given`), as alertLine bills it (from the Eastern day given out, never
// after they pulled that slot; the fourth review). One the owner sent by hand is billed whatever its account.
async function shareBill(env, c, hash, x, gone) {
  if (!c) return "off";
  try {
    if (x.stage === "canceled") {
      const { results } = await cancelStmt(env, c, x.store, x.orderNo).all();
      gone.push(...results.map((r) => r.id));
      return results.length ? "canceled" : "none";
    }
    const d = realDay(x.at) ? x.at : day(c.now);
    const ah = x.account ? await acctHash(x.account) : "";
    // On their invoice already answers "had" first, so its cancel can still take it off (the fourth review).
    const out = await ownerOutcome(env, c, hash, { store: x.store, orderNo: x.orderNo, date: d });
    if (!out.ok) return out.why === "Already on the invoice" ? "had" : "not";
    if (x.auto && x.given) {
      const g = x.given;
      if (g.assigned_at && g.assigned_at >= etDayEnd(d)) return "not";
      if ((await c.pulled(hash)).some((p) => p.store === x.store && p.profile === (g.profile || "") && p.batch === g.batch && p.pulled_at + TZ_SLACK_MS < dayStart(d))) return "not";
    } else if (x.auto && ah) {
      // A store typed as Costco is "other:costco" in a slot's row, and costco.com's orders "costco" (the fourth review).
      const sk = (k) => k === "other:costco" ? "costco" : k;
      const { results: wins } = await env.DB.prepare("SELECT store, acct_hash, sent_at, pulled_at FROM billing_accounts WHERE key_hash = ? AND acct_hash = ?").bind(hash, ah).all();
      if (wins.length && !inWindow(wins.map((w) => Object.assign({}, w, { store: sk(w.store) })), sk(x.store), ah, d)) return "not";
    }
    const [r] = await env.DB.batch(lineStmt(env, c, { hash, store: x.store, storeName: x.storeName, orderNo: x.orderNo, item: x.item, qty: x.qty, orderAt: d,
      acctHash: ah, profile: x.profile, source: "owner", held: out.held, price: out.price, basis: lineBasis(x) }));
    return r.meta && r.meta.changes ? "added" : "had";
  } catch (e) { console.error("billing", e); return null; }
}

function alertText(a) {
  const [icon, what] = ALERT_STAGE_TEXT[a.stage] || ["🔔", a.stage];
  const total = a.total ? (/^[$€£]/.test(a.total) ? a.total : "$" + a.total) : "";
  const line = [a.profile, a.item ? a.item + (Number(a.qty) > 1 ? ` ×${a.qty}` : "") : "", total].filter(Boolean).map(md).join(" · ");
  return `${icon} **${what}** · ${md(a.store_name)}${line ? "\n" + line : ""}\n-# Order #${md(a.order_no)}${a.at ? " · " + a.at : ""}`;
}

async function hookPost(url, content) {
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ content, flags: SUPPRESS_EMBEDS, allowed_mentions: { parse: [] } }) });
  try {
    let r = await send();
    if (r.status === 429) {
      const wait = Number((await r.json().catch(() => ({}))).retry_after) || 1;
      if (wait <= 10) { await new Promise((ok) => setTimeout(ok, wait * 1000)); r = await send(); }
    }
    return r.ok ? { ok: true } : { ok: false, error: `Discord answered ${r.status}` };
  } catch { return { ok: false, error: "Discord couldn't be reached" }; }
}

async function alertWebhooks(env, rows) {
  for (const k of new Set(rows.map((r) => r.key_hash))) {
    const h = await env.DB.prepare("SELECT url FROM alert_webhooks WHERE key_hash = ?").bind(k).first();
    if (!h) continue;
    for (const r of rows.filter((x) => x.key_hash === k)) {
      const res = await hookPost(h.url, alertText(r));
      await (res.ok ? env.DB.prepare("UPDATE alert_webhooks SET last_ok = ?, last_error = NULL WHERE key_hash = ?").bind(Date.now(), k)
        : env.DB.prepare("UPDATE alert_webhooks SET last_error = ? WHERE key_hash = ?").bind(res.error, k)).run();
    }
  }
}

async function alertWebhookGet(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const h = await env.DB.prepare("SELECT set_at, last_ok, last_error FROM alert_webhooks WHERE key_hash = ?").bind(lic.hash).first();
  return json(h ? { set: true, setAt: h.set_at, lastOk: h.last_ok, lastError: h.last_error } : { set: false }, 200, { "cache-control": "no-store" });
}

async function alertWebhookPut(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  let b; try { b = JSON.parse(await request.text()) || {}; } catch { b = {}; }
  const u = String(b.url || "").trim();
  if (!u) {
    await env.DB.prepare("DELETE FROM alert_webhooks WHERE key_hash = ?").bind(lic.hash).run();
    return json({ set: false });
  }
  if (u.length > 300 || !okHookUrl(env, u)) return json({ error: "That isn't a Discord webhook link." }, 400);
  const now = Date.now();
  const had = await env.DB.prepare("SELECT set_at FROM alert_webhooks WHERE key_hash = ?").bind(lic.hash).first();
  if (had && had.set_at > now - 5000) return json({ error: "Wait a moment, then try again." }, 429);
  // A test post first, so a wrong or deleted webhook is caught now.
  const res = await hookPost(u, "✅ FAFO will post your order alerts here.");
  if (!res.ok) return json({ error: `${res.error}. Check the webhook link.` }, 400);
  await env.DB.prepare(`INSERT INTO alert_webhooks (key_hash, url, set_at, last_ok) VALUES (?, ?, ?, ?)
    ON CONFLICT (key_hash) DO UPDATE SET url = excluded.url, set_at = excluded.set_at, last_ok = excluded.last_ok, last_error = NULL`).bind(lic.hash, u, now, now).run();
  return json({ set: true });
}

// ---- Target drawing wins (page 1.9.167, desktop 16; kept apart from buyers, 1.9.168) ------------
//
// The owner, 2026-12-07: a Target Raffle tab with the drawings each inbox won ("make a new tab before 'settings' labeled Target
// Raffle… check what emails in each inbox won the raffle from Target") and a Discord webhook of each license's own for its wins
// ("Everyone sets their own", "Product, deadline, email"). The page decides what a win is and reads it (desktop 16 finds the
// emails); this only posts what it's sent:
// - Each license's own webhook (raffle_webhooks) gets its own wins (POST /raffles/mine, with the account its inboxes found),
//   each once whichever computer sends it (raffle_posts: hashes only). Nothing is billed or posted to the owner's channel.
// - Until 2026-12-08 the owner's FAFO also sent the wins on accounts it gave out (POST /raffles), each kept here for the buyer
//   whose Target slot had that address (raffle_wins), whose FAFO asked for them (GET /raffles). The owner then: "Keep Target
//   Raffle separate from buyer's link accounts", and the wins already passed on were taken back. So POST /raffles answers every
//   win "kept" (a page 1.9.167 notes that and never sends it again) and keeps nothing, GET /raffles answers none, a passed id
//   POST /raffles/mine gets is unknown, and the purge deletes every row raffle_wins still has.
const RAFFLES_PER_POST = 200, RAFFLE_BODY_MAX = 300_000, RAFFLE_MINE_MAX = 100_000, RAFFLE_MINE_EACH = 50;
const RAFFLE_KEEP_MS = 60 * 86400000, RAFFLE_DUE_SPAN_MS = 30 * 86400000, RAFFLE_OPEN_NODUE_MS = 2 * 86400000;
const RAFFLE_TZ = ["CT", "ET", "MT", "PT"];
const RAFFLE_ZONE = { CT: "America/Chicago", ET: "America/New_York", MT: "America/Denver", PT: "America/Los_Angeles" };
const RAFFLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RAFFLE_POSTS_PER_DAY = 200, RAFFLE_TESTS_PER_DAY = 10, RAFFLE_HOOK_EVERY_MS = 5000;
// A claim in raffle_posts that Discord never took (its request stopped between the claim and the post) is taken over after
// this long, as forward claims are after FWD_STALE_MS.
const RAFFLE_CLAIM_STALE_MS = 15 * 60000;
const RAFFLE_WID_RE = /^[0-9a-f]{20}$/;
// The purges run at most once an hour per isolate (RAFFLE_PURGE_MS overrides it for tests).
const rafflePurgeMs = (env) => String(env.RAFFLE_PURGE_MS ?? "").trim() !== "" && Number(env.RAFFLE_PURGE_MS) >= 0 ? Number(env.RAFFLE_PURGE_MS) : 3600000;
// The text helpers below are the page's too (its RAFFLE block holds the same source text, and its test reads these four from
// here by their first lines and compares them): keep each a single const or function at the start of a line. Character
// classes are built from code points, so no invisible or space character sits in the source.
const raffleClass = (list) => new RegExp("[" + list.map((x) => Array.isArray(x) ? "\\u{" + x[0].toString(16) + "}-\\u{" + x[1].toString(16) + "}" : "\\u{" + x.toString(16) + "}").join("") + "]", "gu");
// Removed: soft hyphen, combining grapheme joiner, Arabic letter mark, Hangul fillers, Khmer vowel inherents, Mongolian vowel
// separator, zero width space and non-joiner, LRM/RLM, bidi embeddings and isolates, word joiner and invisible operators,
// BOM, halfwidth Hangul filler. The zero width joiner (0x200d) is kept, for emoji.
const RAFFLE_INVIS = raffleClass([0xad, 0x34f, 0x61c, [0x115f, 0x1160], [0x17b4, 0x17b5], 0x180e, [0x200b, 0x200c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2060, 0x206f], 0x3164, 0xfeff, 0xffa0]);
// Turned into a space: control characters but line feed (0xa) and carriage return (0xd), C1 controls, no-break and other spaces,
// line and paragraph separators.
const RAFFLE_SPACE = raffleClass([[0x0, 0x9], [0xb, 0xc], [0xe, 0x1f], [0x7f, 0x9f], 0xa0, 0x1680, [0x2000, 0x200a], [0x2028, 0x2029], 0x202f, 0x205f, 0x3000]);
// One line, at most n code points (never half a surrogate pair).
const raffleText = (v, n) => Array.from(String(v == null ? "" : v).replace(RAFFLE_INVIS, "").replace(RAFFLE_SPACE, " ").replace(/\s+/g, " ").trim()).slice(0, n).join("").trim();
// The account, as kept here: a hash (raffle_posts).
const raffleAcct = async (account) => (await sha256Hex("raffle:" + account)).slice(0, 24);
// Open: its deadline is still to come, or it has none and was won in the last 2 days (a link saved today never posts last
// month's wins).
const raffleOpen = (w, now) => w.due ? w.due > now : w.wonAt >= now - RAFFLE_OPEN_NODUE_MS;
// A webhook link as GET /raffles/webhook shows it: its token (after the last "/") as 8 dots and its last 4 characters.
const raffleMasked = (url) => url.replace(/[^/]+$/, (t) => "•".repeat(8) + t.slice(-4));
// Every answer here is never cached, alertSender's refusals and a failure too. A failure's log never names an account or a
// product (D1's errors and the code's own name neither).
const raffleNoStore = (r) => { r.headers.set("cache-control", "no-store"); return r; };
const raffleFail = (e) => { console.error("raffles", e); return json({ error: "server error" }, 500, NO_STORE); };

// One of a license's own wins as sent (POST /raffles/mine), field by field: the win cleaned, else "bad" (not a win) or "closed"
// (won over 60 days ago). A deadline or zone that can't be read is kept as none.
function raffleCheck(w, now) {
  if (!w || typeof w !== "object" || Array.isArray(w)) return "bad";
  if (typeof w.mail !== "string" || !FWD_ID_RE.test(w.mail) || typeof w.account !== "string") return "bad";
  const account = w.account.trim().toLowerCase();
  if (account.length > 254 || !RAFFLE_EMAIL.test(account)) return "bad";
  if (typeof w.product !== "string") return "bad";
  const product = raffleText(w.product, 200);
  const wonAt = w.wonAt;
  if (!Number.isSafeInteger(wonAt) || wonAt <= 0 || wonAt > now + 86400000) return "bad";
  const due = Number.isSafeInteger(w.due) && w.due > 0 && Math.abs(w.due - wonAt) <= RAFFLE_DUE_SPAN_MS ? w.due : null;
  const tz = due !== null && RAFFLE_TZ.includes(w.tz) ? w.tz : "";
  if (wonAt < now - RAFFLE_KEEP_MS) return "closed";
  return { mail: w.mail, account, product, cut: w.cut === true ? 1 : 0, wonAt, due, tz };
}

// "Mon, Dec 7, 10 AM CT": the deadline in the zone the email wrote it in, with its minutes only when they aren't 0 (the four
// zones are whole hours from UTC). Intl may put U+202F before AM or PM: written as a space.
function raffleWhen(due, tz) {
  const z = RAFFLE_TZ.includes(tz) ? tz : "CT", d = new Date(due);
  const o = { timeZone: RAFFLE_ZONE[z], weekday: "short", month: "short", day: "numeric", hour: "numeric" };
  if (d.getUTCMinutes()) o.minute = "2-digit";
  try { return d.toLocaleString("en-US", o).replace(/\u202f/g, " ") + " " + z; }
  catch { return d.toISOString().slice(0, 16).replace("T", " ") + " UTC"; }
}
// The message for these wins: one embed each (Discord renders <t:…:R> as "in 5 hours" in the reader's own time), each with the
// account that won.
const raffleEmbeds = (wins) => ({ username: "FAFO Raffle", avatar_url: "https://fafoaco.com/apple-touch-icon.png", allowed_mentions: { parse: [] },
  embeds: wins.map((w) => ({ title: "🎉 Target drawing won", color: 0xcc0000, fields: [
    { name: "Product", value: md(w.product ? w.product + (w.cut ? "…" : "") : "A Target drawing") },
    { name: "Won by", value: md(w.account) },
    { name: "Buy by", value: w.due ? raffleWhen(w.due, w.tz) + " · <t:" + Math.floor(w.due / 1000) + ":R>" : "No deadline found in the email" }],
    footer: { text: "FAFO · Target Raffle" } })) });
// hookPost's, without flags: it sends SUPPRESS_EMBEDS, which hides embeds.
async function raffleHookSend(url, payload) {
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  try {
    let r = await send();
    if (r.status === 429) {
      const wait = Number((await r.json().catch(() => ({}))).retry_after) || 1;
      if (wait <= 10) { await new Promise((ok) => setTimeout(ok, wait * 1000)); r = await send(); }
    }
    await r.arrayBuffer().catch(() => {});
    return r.ok ? { ok: true } : { ok: false, error: `Discord answered ${r.status}` };
  } catch { return { ok: false, error: "Discord couldn't be reached" }; }
}
// Embeds in messages of 10 at most and under Discord's 6,000 characters across a message's embeds: positions in `embeds`.
function raffleChunks(embeds) {
  const out = [];
  let cur = [], size = 0;
  embeds.forEach((e, i) => {
    const n = e.title.length + e.footer.text.length + e.fields.reduce((s, f) => s + f.name.length + f.value.length, 0);
    if (cur.length && (cur.length === 10 || size + n > 5500)) { out.push(cur); cur = []; size = 0; }
    cur.push(i); size += n;
  });
  if (cur.length) out.push(cur);
  return out;
}

// The license (any), or the answer to send instead: 401, or 503 for a key made by hand while GitHub's list can't be read.
async function raffleLicense(request, env) {
  const lic = await readLicense(request, env);
  if (lic === "unknown") return { error: json({ error: GH_LIST_DOWN }, 503, NO_STORE) };
  if (!lic) return { error: json({ error: "license not recognized" }, 401, NO_STORE) };
  return { lic };
}
// The body as a plain object ({} for anything else), or a 413 past `max` characters, read with a cap (UTF-8 takes at most 3
// bytes for each of them). Parsed in a try that never logs: a parse error quotes the input.
async function raffleBody(request, max) {
  const len = request.headers.get("content-length");
  const text = len !== null && Number(len) > 3 * max ? null : await cappedBody(request, 3 * max);
  if (text === null || text.length > max) return { error: json({ error: "too large" }, 413, NO_STORE) };
  let b;
  try { b = JSON.parse(text); } catch { b = null; }
  return { b: b && typeof b === "object" && !Array.isArray(b) ? b : {} };
}

// Posts' claims past 60 days and Send test's counts past 2 days go, at most once an hour, and so does every win raffle_wins still
// has (kept for buyers until 2026-12-08, and taken back: nothing writes it any more).
let rafflePurgedAt = 0;
function rafflePurge(env, ctx, now) {
  if (now - rafflePurgedAt < rafflePurgeMs(env)) return;
  rafflePurgedAt = now;
  ctx.waitUntil(env.DB.batch([
    env.DB.prepare("DELETE FROM raffle_wins"),
    env.DB.prepare("DELETE FROM raffle_posts WHERE posted_at < ?").bind(now - RAFFLE_KEEP_MS),
    env.DB.prepare("DELETE FROM raffle_tests WHERE day < ?").bind(day(now - 2 * 86400000)),
  ]).catch((e) => console.error("raffles purge", e)));
}

// Posts open wins ({mail, acct, product, cut, due, tz, account}) to that license's webhook, each once, 200 a day ("limit"
// past it, nothing claimed). Each is claimed in raffle_posts first: a lease (sent NULL) until Discord takes its message (then
// sent 1, in one batch with the webhook's count). One sent before is "already"; one another request claimed and hasn't posted
// is "failed", for the next run to try (it may yet be refused). A request that stops between its claim and its post (a D1
// error, its client gone, waitUntil's 30 seconds) leaves its claims unsent, and a call after RAFFLE_CLAIM_STALE_MS takes them
// over and posts them: a second post if Discord took one just before the stop. A message Discord refuses gives its claims
// back, and the rest's, for the next run to try ("failed"). The same win twice in one call answers as the first does
// ("already" once that one posted). `hook`: its row, when the caller read it.
// RAFFLE_POST_ROWS: the rows of some of them by the primary key, ?1 the license and ?2 their [mail, acct] pairs as JSON
// (rafflePostPairs: json_each, as D1 binds at most 100 values a query).
const RAFFLE_POST_ROWS = "key_hash = ?1 AND (mail, acct) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2))";
const rafflePostPairs = (items, at) => JSON.stringify(at.map((i) => [items[i].mail, items[i].acct]));
async function rafflePostWins(env, keyHash, items, now, hook) {
  if (hook === undefined) hook = await env.DB.prepare("SELECT url FROM raffle_webhooks WHERE key_hash = ?").bind(keyHash).first();
  if (!hook) return items.map(() => "off");
  const key = (i) => items[i].mail + "|" + items[i].acct, first = new Map(), uniq = [];
  items.forEach((_, i) => { if (!first.has(key(i))) { first.set(key(i), i); uniq.push(i); } });
  // The day's room is for the rows a call adds: a win whose row the day's count already has (one sent: already; a claim never
  // sent: taken over once stale, which only moves it on) takes none, so a cut-off request's claims are taken over at the cap too.
  const [used, had] = await env.DB.batch([
    env.DB.prepare("SELECT count(*) AS n FROM raffle_posts WHERE key_hash = ?1 AND posted_at > ?2").bind(keyHash, now - 86400000),
    env.DB.prepare(`SELECT mail, acct FROM raffle_posts WHERE ${RAFFLE_POST_ROWS} AND (sent IS NOT NULL OR posted_at > ?3)`).bind(keyHash, rafflePostPairs(items, uniq), now - 86400000)]);
  const has = new Set(had.results.map((r) => r.mail + "|" + r.acct)), out = items.map(() => "");
  let room = Math.max(0, RAFFLE_POSTS_PER_DAY - used.results[0].n);
  const take = uniq.filter((i) => has.has(key(i)) || room-- > 0);
  uniq.forEach((i) => { if (!take.includes(i)) out[i] = "limit"; });
  if (take.length) {
    // A claim takes a new row, or one never sent whose claim is stale, and RETURNING says which (not meta.changes, which local
    // D1 counts a trigger's writes in). The read after them, in the same transaction, tells the others apart.
    // The day's 200 are checked again in each claim, in the batch's one transaction, so calls at once can't pass them together: a
    // row the day already has (sent, or a lease in the last day) takes none; a new row, or a lease older than a day, only while
    // the day has room.
    const claims = await env.DB.batch([...take.map((i) => env.DB.prepare(`INSERT INTO raffle_posts (key_hash, mail, acct, posted_at)
      SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM raffle_posts WHERE key_hash = ?1 AND mail = ?2 AND acct = ?3 AND (sent IS NOT NULL OR posted_at > ?6))
        OR (SELECT count(*) FROM raffle_posts WHERE key_hash = ?1 AND posted_at > ?6) < ?7
      ON CONFLICT (key_hash, mail, acct) DO UPDATE SET posted_at = excluded.posted_at WHERE raffle_posts.sent IS NULL AND raffle_posts.posted_at < ?5
      RETURNING posted_at`).bind(keyHash, items[i].mail, items[i].acct, now, now - RAFFLE_CLAIM_STALE_MS, now - 86400000, RAFFLE_POSTS_PER_DAY)),
      env.DB.prepare(`SELECT mail, acct, sent, posted_at FROM raffle_posts WHERE ${RAFFLE_POST_ROWS}`).bind(keyHash, rafflePostPairs(items, take))]);
    const row = new Map(claims[take.length].results.map((r) => [r.mail + "|" + r.acct, r]));
    const mine = take.filter((i, t) => claims[t].results.length > 0);
    take.forEach((i, t) => { if (claims[t].results.length) return; const r = row.get(key(i)); out[i] = r && r.sent ? "already" : r && r.posted_at > now - 86400000 ? "failed" : "limit"; });
    const all = raffleEmbeds(mine.map((i) => items[i])), groups = raffleChunks(all.embeds);
    for (let g = 0; g < groups.length; g++) {
      const at = groups[g].map((j) => mine[j]);
      const res = await raffleHookSend(hook.url, { ...all, embeds: groups[g].map((j) => all.embeds[j]) });
      if (res.ok) {
        at.forEach((i) => { out[i] = "posted"; });
        await env.DB.batch([env.DB.prepare(`UPDATE raffle_posts SET sent = 1 WHERE ${RAFFLE_POST_ROWS}`).bind(keyHash, rafflePostPairs(items, at)),
          env.DB.prepare("UPDATE raffle_webhooks SET posted = posted + ?, last_ok = ?, last_error = NULL WHERE key_hash = ?").bind(at.length, Date.now(), keyHash)]);
        continue;
      }
      // Refused: this message's claims and the rest's go back, so the next run tries them (Discord would likely refuse those
      // too). Only this call's, still unsent (posted_at is its now): one another request took over meanwhile stays its.
      const rest = groups.slice(g).flat().map((j) => mine[j]);
      rest.forEach((i) => { out[i] = "failed"; });
      await env.DB.batch([env.DB.prepare(`DELETE FROM raffle_posts WHERE ${RAFFLE_POST_ROWS} AND sent IS NULL AND posted_at = ?3`).bind(keyHash, rafflePostPairs(items, rest), now),
        env.DB.prepare("UPDATE raffle_webhooks SET last_error = ? WHERE key_hash = ?").bind(res.error, keyHash)]);
      break;
    }
  }
  items.forEach((_, i) => { const f = first.get(key(i)); if (f !== i) out[i] = out[f] === "posted" ? "already" : out[f]; });
  return out;
}

// POST /raffles (the sender only), from pages 1.9.167: {wins:[…]}, 1–200. A win stays in the FAFO whose inboxes found it (the
// owner, 2026-12-08: "Keep Target Raffle separate from buyer's link accounts"): each is answered "kept", which such a page notes
// and never sends again (nor shows as passed on), and nothing is written or posted.
async function rafflesPost(request, env, ctx) {
  try {
    const { error } = await alertSender(request, env);
    if (error) return raffleNoStore(error);
    const body = await raffleBody(request, RAFFLE_BODY_MAX);
    if (body.error) return body.error;
    const list = body.b.wins;
    if (!Array.isArray(list) || !list.length || list.length > RAFFLES_PER_POST) return json({ error: "wins" }, 400, NO_STORE);
    rafflePurge(env, ctx, Date.now());
    return json({ ok: true, kept: list.length, res: list.map(() => "kept"), to: list.map(() => null) }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// GET /raffles?since=MS (any license), from pages 1.9.167, whose buyers' FAFOs asked for the wins passed on to them: none since
// 2026-12-08 (the purge deletes the ones kept before).
async function rafflesGet(request, env, ctx) {
  try {
    const w = await raffleLicense(request, env);
    if (w.error) return w.error;
    const now = Date.now();
    rafflePurge(env, ctx, now);
    return json({ wins: [], now }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// GET /raffles/webhook (any license): its own Discord webhook for its wins, never the link (masked).
async function raffleHookGet(request, env) {
  try {
    const w = await raffleLicense(request, env);
    if (w.error) return w.error;
    const h = await env.DB.prepare("SELECT url, set_at, last_ok, last_error, posted FROM raffle_webhooks WHERE key_hash = ?").bind(w.lic.hash).first();
    return json(h ? { set: true, setAt: h.set_at, lastOk: h.last_ok, lastError: h.last_error, posted: h.posted, masked: raffleMasked(h.url) } : { set: false }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// PUT /raffles/webhook {url} (any license): Discord's links only (the tests' stand-in too), one change every 5 seconds, a test
// post first; "" turns it off. The same link again keeps its count of wins posted.
async function raffleHookPut(request, env) {
  try {
    const w = await raffleLicense(request, env);
    if (w.error) return w.error;
    const body = await raffleBody(request, 2000);
    if (body.error) return body.error;
    const hash = w.lic.hash, u = String(body.b.url == null ? "" : body.b.url).trim();
    if (!u) {
      await env.DB.prepare("DELETE FROM raffle_webhooks WHERE key_hash = ?").bind(hash).run();
      return json({ set: false }, 200, NO_STORE);
    }
    if (u.length > 300 || !okHookUrl(env, u)) return json({ error: "That isn't a Discord webhook link." }, 400, NO_STORE);
    const now = Date.now();
    const had = await env.DB.prepare("SELECT set_at FROM raffle_webhooks WHERE key_hash = ?").bind(hash).first();
    if (had && had.set_at > now - RAFFLE_HOOK_EVERY_MS) return json({ error: "Wait a moment, then try again." }, 429, NO_STORE);
    // A test post first, so a wrong or deleted webhook is caught now.
    const res = await hookPost(u, "✅ FAFO will post your Target drawing wins here.");
    if (!res.ok) return json({ error: `${res.error}. Check the webhook link.` }, 400, NO_STORE);
    await env.DB.prepare(`INSERT INTO raffle_webhooks (key_hash, url, set_at, last_ok, last_error, posted) VALUES (?1, ?2, ?3, ?3, NULL, 0)
      ON CONFLICT (key_hash) DO UPDATE SET url = excluded.url, set_at = excluded.set_at, last_ok = excluded.last_ok, last_error = NULL,
        posted = CASE WHEN raffle_webhooks.url = excluded.url THEN raffle_webhooks.posted ELSE 0 END`).bind(hash, u, now).run();
    return json({ set: true, masked: raffleMasked(u) }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// POST /raffles/webhook/test {url?} (any license): one sample win posted to the link given (checked as PUT checks it) or the
// saved one, 10 a UTC day (raffle_tests). It changes nothing the webhook keeps (last_ok, last_error, posted).
async function raffleHookTest(request, env, ctx) {
  try {
    const w = await raffleLicense(request, env);
    if (w.error) return w.error;
    const body = await raffleBody(request, 2000);
    if (body.error) return body.error;
    const hash = w.lic.hash;
    let u = String(body.b.url == null ? "" : body.b.url).trim();
    if (u) {
      if (u.length > 300 || !okHookUrl(env, u)) return json({ error: "That isn't a Discord webhook link." }, 400, NO_STORE);
    } else {
      const h = await env.DB.prepare("SELECT url FROM raffle_webhooks WHERE key_hash = ?").bind(hash).first();
      if (!h) return json({ error: "Paste your Discord webhook link first." }, 400, NO_STORE);
      u = h.url;
    }
    const now = Date.now();
    const { results } = await env.DB.prepare(`INSERT INTO raffle_tests (key_hash, day, n) VALUES (?1, ?2, 1)
      ON CONFLICT (key_hash, day) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n`).bind(hash, day(now), RAFFLE_TESTS_PER_DAY).all();
    rafflePurge(env, ctx, now);
    if (!results.length) return json({ error: "limit" }, 429, NO_STORE);
    const res = await raffleHookSend(u, raffleEmbeds([{ product: "Sample product (a test from FAFO)", cut: 0, due: now + 5 * 3600000, tz: "CT", account: "sam.sample@example.com" }]));
    return json(res.ok ? { ok: true } : { ok: false, error: res.error }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// POST /raffles/mine {wins, passed} (any license, 50 + 50): posts its own open wins (found in its own inboxes, with the account
// that won) to its own webhook, each once whichever of its computers sends it. Per win: posted, already (Discord took it before),
// closed (the deadline passed, or none and won over 2 days ago), failed (Discord refused it, or another request is posting it:
// the next run tries it), limit (200 a day) or bad. passed, the ids of wins a page 1.9.167 had passed on to it: each unknown
// (none is kept since 2026-12-08) or bad. With no webhook, everything "off" and nothing else happens.
async function rafflesMine(request, env, ctx) {
  try {
    const w = await raffleLicense(request, env);
    if (w.error) return w.error;
    const body = await raffleBody(request, RAFFLE_MINE_MAX);
    if (body.error) return body.error;
    const wins = body.b.wins == null ? [] : body.b.wins, passed = body.b.passed == null ? [] : body.b.passed;
    if (!Array.isArray(wins) || !Array.isArray(passed) || wins.length > RAFFLE_MINE_EACH || passed.length > RAFFLE_MINE_EACH || !(wins.length + passed.length)) {
      return json({ error: "wins" }, 400, NO_STORE);
    }
    const hash = w.lic.hash, now = Date.now();
    const hook = await env.DB.prepare("SELECT url FROM raffle_webhooks WHERE key_hash = ?").bind(hash).first();
    if (!hook) return json({ ok: true, off: true, res: wins.map(() => "off"), passedRes: passed.map(() => "off") }, 200, NO_STORE);
    const res = [], passedRes = [], items = [], back = [];
    for (const x of wins) {
      const c = raffleCheck(x, now);
      if (typeof c === "string") { res.push(c); continue; }
      if (!raffleOpen(c, now)) { res.push("closed"); continue; }
      back.push(res.length); res.push("");
      items.push({ mail: c.mail, acct: await raffleAcct(c.account), product: c.product, cut: c.cut, due: c.due, tz: c.tz, account: c.account });
    }
    // The ids of wins passed on to this license, from a page 1.9.167: none is kept here since 2026-12-08, so each is unknown
    // (such a page then never sends it again).
    for (const x of passed) passedRes.push(typeof x === "string" && RAFFLE_WID_RE.test(x) ? "unknown" : "bad");
    if (items.length) (await rafflePostWins(env, hash, items, now, hook)).forEach((r, j) => { res[back[j]] = r; });
    rafflePurge(env, ctx, now);
    const all = [...res, ...passedRes], n = (x) => all.filter((r) => r === x).length;
    return json({ ok: true, posted: n("posted"), already: n("already"), closed: n("closed"), failed: n("failed"), limit: n("limit"), unknown: n("unknown"),
      bad: n("bad"), res, passedRes }, 200, NO_STORE);
  } catch (e) { return raffleFail(e); }
}

// ---- pulls ---------------------------------------------------------------------------
//
// Pulling slots on the Submit page after they were sent tells the owner, in the same channel, so they
// can take them off their list. Only what it takes to find them goes there, in plain text: store,
// profile name, account email, and card brand and last 4. Never card numbers or passwords.

const PULLS_PER_HOUR = 30;
const PULL_MAX_CHARS = 200_000;
// A pull still unposted after this long was cut off, and a retry takes it over (PULL_STALE_MS overrides it for tests).
const pullStaleMs = (env) => Number(env.PULL_STALE_MS) > 0 ? Number(env.PULL_STALE_MS) : 2 * 60 * 1000;

async function pull(request, env, ctx) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  if (Number(request.headers.get("content-length") || 0) > PULL_MAX_CHARS) return json({ error: "too large" }, 413);
  const text = await request.text();
  if (text.length > PULL_MAX_CHARS) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const keyId = String(b.keyId || "").toUpperCase();
  // A collecting key's ID, or "CSV" for slots that were sent as CSV (app 1.9.52+).
  if (!/^([0-9A-F]{4}-[0-9A-F]{4}|CSV)$/.test(keyId)) return json({ error: "keyId" }, 400);
  if (!Array.isArray(b.slots) || !b.slots.length || b.slots.length > SLOT_MAX) return json({ error: "slots" }, 400);
  const clip = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
  const slots = b.slots.map((x) => {
    const t = Number(x && x.sentAt);
    return {
      store: clip(x && x.store, 40), profile: clip(x && x.profile, 80), email: clip(x && x.email, 120), card: clip(x && x.card, 30),
      // The name it was sent under, when it's been renamed since, and the batch it went out in (page 1.9.171+): for the
      // owner's master list only.
      sent: clip(x && x.sent, 80), batch: /^[A-Za-z0-9_-]{8,48}$/.test(String(x && x.batch || "")) ? String(x.batch) : "",
      // When it was sent, in epoch ms; left off if it isn't a date.
      sentAt: Number.isFinite(t) && t > 0 && t <= 8.64e15 ? t : 0,
      // For payments: the store's key (page 1.9.130+), and the slot's own account (not "Assigned account").
      storeKey: STORE_KEY.test(String(x && x.storeKey || "")) ? String(x.storeKey) : "",
      own: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clip(x && x.email, 120)) ? clip(x && x.email, 120) : "",
    };
  }).filter((x) => x.store || x.profile);
  if (!slots.length) return json({ error: "slots" }, 400);
  // A slot on Use Assigned Account (the app sends "Assigned account", it never knows which): the
  // account it went out with, so the owner knows which one to take back.
  const asks = slots.filter((x) => x.email === "Assigned account" && x.profile);
  if (asks.length) {
    const found = await env.DB.batch(asks.map((x) => env.DB.prepare(
      `SELECT email, store, batch FROM accounts WHERE key_hash = ? AND store_name = ? AND profile = ? AND sent_at IS NOT NULL ORDER BY store = '${MASTER}', sent_at DESC, assigned_at DESC LIMIT 1`
    ).bind(lic.hash, x.store, x.profile)));
    // The slot's own row at its store comes first (an account from the one list has the same email on the list's row).
    asks.forEach((x, i) => { const a = found[i].results[0]; if (a) { x.email = `${a.email} (assigned account)`; if (a.store !== MASTER) x.acct = { store: a.store, batch: a.batch }; } });
  }
  // Only slots this license sent through here reached the owner's list, so a pull of anything else
  // (sent as a code, or to another seller) isn't posted.
  const sent = await env.DB.prepare("SELECT 1 FROM submissions WHERE key_hash = ? AND key_id = ? AND webhook_message_id IS NOT NULL LIMIT 1")
    .bind(lic.hash, keyId).first();
  if (!sent) return json({ ok: true, forwarded: false });
  // The app sends the same batch id when it retries, so a pull whose answer got lost isn't posted twice.
  const batch = /^[A-Za-z0-9_-]{16,40}$/.test(String(b.batch || "")) ? String(b.batch) : randomId(12);
  const now = Date.now();
  const seen = await env.DB.prepare("SELECT key_hash, webhook_message_id FROM pulls WHERE id = ?").bind(batch).first();
  let takeover = false;
  if (seen) {
    if (seen.key_hash !== lic.hash) return json({ error: "batch id taken" }, 409);
    if (seen.webhook_message_id) return json({ ok: true, forwarded: true, duplicate: true, id: batch });
    // The app keeps its batch id for good, so an attempt that never recorded its message would
    // otherwise answer "still sending" forever. Once it's stale, one retry takes it over (the UPDATE
    // only matches once). If that attempt did reach the channel, the owner sees it twice: rare, and harmless.
    const t = await env.DB.prepare("UPDATE pulls SET created_at = ? WHERE id = ? AND webhook_message_id IS NULL AND created_at < ?")
      .bind(now, batch, now - pullStaleMs(env)).run();
    if (!t.meta || !t.meta.changes) return json({ error: "still sending" }, 425);
    takeover = true;
  }
  if (!takeover) {
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM pulls WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 3600 * 1000).first();
    if (recent && recent.n >= PULLS_PER_HOUR) return json({ error: "too many pulls this hour" }, 429);
    // The owner's master list drops these slots. Before anything is recorded, so a failure here is a pull the app sends again.
    try { await masterPulled(env, lic, slots, clip(b.name, 60), now, batch); }
    catch (e) { console.error("master", e); return json({ error: "try again" }, 503); }
  }

  const p = { id: batch, key_hash: lic.hash, key_last4: lic.last4, username: lic.username, name: clip(b.name, 60), slots: slots.length, key_id: keyId };
  const by = sentBy(p.username, p.name, p.key_last4);
  const who = [by.bold ? `**${md(by.bold)}**` : "", `license …${p.key_last4}`].filter(Boolean).join(" · ");
  const head = `🔻 **${p.slots} slot${p.slots === 1 ? "" : "s"} pulled** by ${who}`;
  // One line per slot, leaving out what the app didn't send.
  const line = (x, f, sep) => [f(x.store), f(x.profile), f(x.email), f(x.card), x.sentAt ? `sent ${day(x.sentAt)}` : ""].filter(Boolean).join(sep);
  const sentAs = keyId === "CSV" ? "Sent as CSV." : `Sent for key ${keyId}.`;
  let content = `${head}\n${slots.map((x) => line(x, md, " · ")).join("\n")}\n-# Take ${p.slots === 1 ? "it" : "them"} off their list. ${sentAs}`;
  let file;
  // Discord allows 2000 characters in a message, so a long list is attached as a file instead.
  if (content.length > 1900) {
    const counts = new Map();
    for (const x of slots) if (x.store) counts.set(x.store, (counts.get(x.store) || 0) + 1);
    const storeLine = [...counts].map(([name, n]) => `${md(name)} ${n}`).join(" · ").slice(0, 1200);
    content = `${head}${storeLine ? `\n${storeLine}` : ""}\n-# The full list is attached. Take them off their list. ${sentAs}`;
    const stamp = new Date(now).toISOString().slice(0, 16).replace("T", "-").replace(":", "");
    const slug = by.typed ? p.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) : by.slug;
    file = { name: `orbit-pulled-${stamp}${slug ? "-" + slug : ""}.txt`, text: slots.map((x) => line(x, String, " | ")).join("\n") + "\n" };
  }
  // Recorded before posting, so a retry that arrives while this one is still posting isn't posted too.
  if (!takeover) {
    const ins = await env.DB.prepare(
      `INSERT OR IGNORE INTO pulls (id, key_hash, key_last4, name, username, slots, key_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(p.id, p.key_hash, p.key_last4, p.name, p.username, p.slots, p.key_id, now).run();
    if (!ins.meta || !ins.meta.changes) return json({ error: "still sending" }, 425);
  }
  // Finished even if the app hangs up mid-post (it quit, or lost its connection), so the row is
  // either posted and recorded or removed for a clean retry.
  const work = (async () => {
    let msgId = null;
    try { msgId = await webhookPost(env, { content }, file); }
    catch (e) { console.error("webhook", e); }
    if (!msgId) {
      // Only this attempt's row (by its time): a retry that took it over meanwhile keeps its own.
      await env.DB.prepare("DELETE FROM pulls WHERE id = ? AND created_at = ? AND webhook_message_id IS NULL").bind(p.id, now).run();
      return json({ error: "couldn't post to the channel" }, 502);
    }
    await env.DB.prepare("UPDATE pulls SET webhook_message_id = ? WHERE id = ?").bind(msgId, p.id).run().catch((e) => console.error("record", e));
    // Payments: a pulled slot's own account stops being billed after the pull, and so does an account the owner gave, once
    // the owner has heard of it (so they take it off). Kept whether billing is on or off, and never fails the pull.
    try { await pullAccounts(env, lic.hash, slots, now); } catch (e) { console.error("billing", e); }
    return json({ ok: true, forwarded: true, id: p.id });
  })();
  ctx.waitUntil(work.catch((e) => console.error("pull", e)));
  return await work;
}

// ---- web version and sync ----------------------------------------------------------------

const VAULT_MAX_CHARS = 8_000_000;          // the app's own copy lives in the browser, which holds about 5 MB
const VAULT_CHUNK = 900_000;                // characters per row (D1 rows top out at 2 MB)
const VAULT_FAILS = 10;                     // wrong tokens in a row before the vault stops taking tokens...
const vaultLockMs = (env) => Number(env.VAULT_LOCK_MS) > 0 ? Number(env.VAULT_LOCK_MS) : 15 * 60 * 1000;   // ...for this long
// Saves closer together than this are turned away (the app waits a few seconds after a change anyway).
const vaultGapMs = (env) => String(env.VAULT_MIN_GAP_MS ?? "").trim() !== "" && Number(env.VAULT_MIN_GAP_MS) >= 0 ? Number(env.VAULT_MIN_GAP_MS) : 1000;
const validVaultToken = (t) => /^[A-Za-z0-9_-]{32,128}$/.test(t || "");
const NO_STORE = { "cache-control": "no-store" };

async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// null when the token opens the vault, otherwise the response to send. Wrong tokens count toward
// VAULT_FAILS; a right one clears the count.
async function vaultAuthCheck(env, row, token, now) {
  const lockMs = vaultLockMs(env);
  const locked = row.fails >= VAULT_FAILS && now - row.fail_at < lockMs;
  if (locked) return json({ error: "too many wrong passwords", retryAfter: Math.ceil((lockMs - (now - row.fail_at)) / 1000) }, 429, NO_STORE);
  const hash = validVaultToken(token) ? await sha256Hex(token) : "";
  if (hash && await sameText(hash, row.auth_hash)) {
    if (row.fails) await env.DB.prepare("UPDATE vaults SET fails = 0, fail_at = 0 WHERE key_hash = ?").bind(row.key_hash).run();
    return null;
  }
  // A device still on the previous password: it isn't guessing, so it doesn't count.
  if (hash && row.prev_auth_hash && await sameText(hash, row.prev_auth_hash)) return json({ error: "password changed" }, 403, NO_STORE);
  const fails = (now - row.fail_at < lockMs ? row.fails : 0) + 1;
  await env.DB.prepare("UPDATE vaults SET fails = ?, fail_at = ? WHERE key_hash = ?").bind(fails, now, row.key_hash).run();
  return json({ error: "wrong password" }, 403, NO_STORE);
}

async function vaultInfo(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const row = await env.DB.prepare("SELECT rev, salt, iter, size, device, created_at, updated_at FROM vaults WHERE key_hash = ?").bind(lic.hash).first();
  return json(row ? { exists: true, rev: row.rev, created: row.created_at, salt: row.salt, iter: row.iter, size: row.size, device: row.device, updatedAt: row.updated_at } : { exists: false }, 200, NO_STORE);
}

async function vaultGet(request, env, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const row = await env.DB.prepare("SELECT * FROM vaults WHERE key_hash = ?").bind(lic.hash).first();
  if (!row) return json({ error: "no vault" }, 404, NO_STORE);
  const bad = await vaultAuthCheck(env, row, request.headers.get("x-vault-auth"), Date.now());
  if (bad) return bad;
  if (Number(url.searchParams.get("have")) === row.rev) return json({ rev: row.rev, created: row.created_at, same: true }, 200, NO_STORE);
  const { results } = await env.DB.prepare("SELECT data FROM vault_chunks WHERE key_hash = ? AND rev = ? ORDER BY idx").bind(lic.hash, row.rev).all();
  if (results.length !== row.chunks) return json({ error: "being saved, try again" }, 503, NO_STORE);
  // The record goes out as the app sent it, without parsing it here.
  const head = JSON.stringify({ rev: row.rev, created: row.created_at, device: row.device, updatedAt: row.updated_at });
  return new Response(head.slice(0, -1) + ',"record":' + results.map((r) => r.data).join("") + "}",
    { status: 200, headers: { "content-type": "application/json", ...CORS, ...NO_STORE } });
}

async function vaultPut(request, env, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const now = Date.now();
  const base = Number(url.searchParams.get("base")), vid = Number(url.searchParams.get("vid") || 0);
  const device = String(url.searchParams.get("device") || "").replace(/[^\w .,()-]/g, "").slice(0, 40);
  const token = request.headers.get("x-vault-auth") || "", newToken = request.headers.get("x-vault-new-auth") || "";
  const salt = request.headers.get("x-vault-salt") || "", iter = Number(request.headers.get("x-vault-iter"));
  if (!Number.isInteger(base) || base < 0 || !validVaultToken(token) || (newToken && !validVaultToken(newToken))
    || !/^[A-Za-z0-9+/]{16,88}={0,2}$/.test(salt) || !Number.isInteger(iter) || iter < 1000 || iter > 10_000_000) return json({ error: "bad request" }, 400);
  if (Number(request.headers.get("content-length") || 0) > VAULT_MAX_CHARS * 4) return json({ error: "vault too large" }, 413);
  const text = await request.text();
  if (text.length > VAULT_MAX_CHARS) return json({ error: "vault too large" }, 413);
  // Only a sealed record is taken, and only one sealed with the salt it says.
  if (!/^\{[\s\S]*\}$/.test(text) || !text.includes(`"salt":"${salt}"`) || !/"ct":"[A-Za-z0-9+/=]+"/.test(text)) return json({ error: "not a sealed vault" }, 400);
  const chunks = [];
  for (let i = 0; i < text.length; i += VAULT_CHUNK) chunks.push(text.slice(i, i + VAULT_CHUNK));
  const row = await env.DB.prepare("SELECT * FROM vaults WHERE key_hash = ?").bind(lic.hash).first();
  const current = async () => {
    const r = await env.DB.prepare("SELECT rev, created_at FROM vaults WHERE key_hash = ?").bind(lic.hash).first();
    return r ? { rev: r.rev, created: r.created_at } : { rev: 0, created: 0 };
  };
  if (!row) {
    if (base !== 0) return json({ error: "not saved yet", rev: 0, created: 0 }, 409, NO_STORE);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO vaults (key_hash, rev, auth_hash, salt, iter, size, chunks, device, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(lic.hash, await sha256Hex(newToken || token), salt, iter, text.length, chunks.length, device, now, now),
        ...chunks.map((c, i) => env.DB.prepare("INSERT INTO vault_chunks (key_hash, rev, idx, data) VALUES (?, 1, ?, ?)").bind(lic.hash, i, c)),
      ]);
    } catch (e) { return json({ error: "saved from another device first", ...await current() }, 409, NO_STORE); }
    return json({ rev: 1, created: now }, 200, NO_STORE);
  }
  const bad = await vaultAuthCheck(env, row, token, now);
  if (bad) return bad;
  if (base !== row.rev || (vid && vid !== row.created_at)) return json({ error: "changed on another device", rev: row.rev, created: row.created_at }, 409, NO_STORE);
  // A new password comes with its own token; otherwise the record has to stay on the vault's password.
  if ((salt !== row.salt || iter !== row.iter) && !newToken) return json({ error: "a new password needs its token" }, 400);
  if (now - row.updated_at < vaultGapMs(env)) return json({ error: "too fast", retryAfter: 1 }, 429, NO_STORE);
  const next = row.rev + 1;
  let changed = 0;
  try {
    // Two devices saving at once both write revision `next`: the second one's rows clash, and its
    // whole batch is undone.
    const res = await env.DB.batch([
      ...chunks.map((c, i) => env.DB.prepare("INSERT INTO vault_chunks (key_hash, rev, idx, data) VALUES (?, ?, ?, ?)").bind(lic.hash, next, i, c)),
      env.DB.prepare("UPDATE vaults SET rev = ?, auth_hash = ?, prev_auth_hash = ?, salt = ?, iter = ?, size = ?, chunks = ?, device = ?, updated_at = ? WHERE key_hash = ? AND rev = ? AND created_at = ?")
        .bind(next, newToken ? await sha256Hex(newToken) : row.auth_hash, newToken ? row.auth_hash : (row.prev_auth_hash || ""), salt, iter, text.length, chunks.length, device, now, lic.hash, row.rev, row.created_at),
      env.DB.prepare("DELETE FROM vault_chunks WHERE key_hash = ? AND rev < ?").bind(lic.hash, next - 1),
    ]);
    changed = res[chunks.length].meta ? res[chunks.length].meta.changes : 0;
  } catch (e) { return json({ error: "changed on another device", ...await current() }, 409, NO_STORE); }
  if (!changed) {
    await env.DB.prepare("DELETE FROM vault_chunks WHERE key_hash = ? AND rev = ? AND rev <> (SELECT rev FROM vaults WHERE key_hash = ?)").bind(lic.hash, next, lic.hash).run();
    return json({ error: "changed on another device", ...await current() }, 409, NO_STORE);
  }
  return json({ rev: next, created: row.created_at }, 200, NO_STORE);
}

async function vaultDelete(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const res = await env.DB.batch([
    env.DB.prepare("DELETE FROM vaults WHERE key_hash = ?").bind(lic.hash),
    env.DB.prepare("DELETE FROM vault_chunks WHERE key_hash = ?").bind(lic.hash),
  ]);
  return json({ ok: true, deleted: !!(res[0].meta && res[0].meta.changes) }, 200, NO_STORE);
}

// ---- owner tools ---------------------------------------------------------------------

// ---- premium buyers --------------------------------------------------------------------------
// Generate is for premium buyers (2026-10-17, the owner's request: "only allow premium buyers to use it"; the owner picks
// them by hand). Pages from 1.9.127 ask GET /premium with their license and show Generate only when it says premium. The
// owner picks buyers on a page their FAFO asks for (POST /premium/list posts its link to the channel, for 24 hours, as
// See my list does). The license allowed to send order alerts (the owner's own FAFO) is premium too, so the owner keeps it.
const PREMIUM_LISTS_PER_DAY = 10;
const PREMIUM_LIST_TTL_MS = 24 * 3600 * 1000;
const last4Of = (k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-4);

async function isPremium(env, hash) {
  if (await env.DB.prepare("SELECT 1 AS p FROM premium WHERE key_hash = ?").bind(hash).first()) return true;
  const s = await currentAlertSender(env);
  return !!(s && s.key_hash === hash);
}

async function premiumGet(request, env) {
  // A key that isn't in this database while the list of keys made by hand can't be read is unknown, not refused (503, so
  // the app keeps its last answer; a 401 takes Generate away).
  const lic = await readLicense(request, env);
  if (lic === "unknown") return json({ error: GH_LIST_DOWN }, 503);
  if (!lic) return json({ error: "license not recognized" }, 401);
  // owner: this license sends order alerts, so it's the seller's own FAFO, which offers Settings → Premium buyers.
  const s = await currentAlertSender(env), owner = !!(s && s.key_hash === lic.hash);
  return json({ premium: owner || await isPremium(env, lic.hash), owner }, 200, { "cache-control": "no-store" });
}

async function premiumListAsk(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const text = await request.text();
  if (text.length > 2000) return json({ error: "too large" }, 413);
  let b; try { b = JSON.parse(text) || {}; } catch { b = {}; }
  const now = Date.now();
  await env.DB.prepare("DELETE FROM premium_lists WHERE created_at < ?").bind(now - 7 * 86400000).run();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM premium_lists WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= PREMIUM_LISTS_PER_DAY) return json({ error: "too many tries today" }, 429);
  const o = { id: randomId(12), key_hash: lic.hash, key_last4: lic.last4, username: lic.username,
    name: String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), view_token: randomId(24), created_at: now };
  await env.DB.prepare("INSERT INTO premium_lists (id, key_hash, key_last4, name, username, view_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(o.id, o.key_hash, o.key_last4, o.name, o.username, o.view_token, o.created_at).run();
  const who = [o.name ? `**${md(o.name)}**` : "", o.username ? `@${md(o.username)}` : "", `license …${o.key_last4}`].filter(Boolean).join(" · ");
  const id = await webhookPost(env, { content: `⭐ **Premium buyers**\nAsked by ${who}\n[Choose who's premium](${url.origin}/premium/list/${o.id}?t=${o.view_token}) · the link works for 24 hours` });
  if (!id) { await env.DB.prepare("DELETE FROM premium_lists WHERE id = ?").bind(o.id).run(); return json({ error: "couldn't post to the channel" }, 502); }
  return json({ status: "sent" });
}

// The page: every buyer with a license from Continue with Discord (not turned off), premium or not, with a button to change
// it; premium keys made by hand (licenses.json) too, and a box to make one premium by its key. Changes only by POST.
// The search is kept for the tab (sessionStorage), as on See my list, so it's still there after Make or Remove premium
// sends the page again.
const PREMIUM_SCRIPT = `<script>
(() => {
  const f = document.getElementById("find"), rows = [...document.querySelectorAll("tr[data-q]")], shown = document.getElementById("shown");
  const KEY = "premium-find:" + location.pathname;
  const fold = (x) => x.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
  const filter = () => {
    const w = fold(f.value).split(/\\s+/).filter(Boolean); let n = 0;
    rows.forEach((r) => { r.hidden = !w.every((x) => r.dataset.q.includes(x)); if (!r.hidden) n++; });
    shown.textContent = w.length ? n + " of " + rows.length + " shown" : "";
    try { sessionStorage.setItem(KEY, f.value); } catch (e) {}
  };
  f.addEventListener("input", filter);
  f.addEventListener("keydown", (e) => { if (e.key === "Escape" && f.value) { f.value = ""; filter(); } });
  let q0 = null; try { q0 = sessionStorage.getItem(KEY); } catch (e) {}
  if (q0) f.value = q0;
  filter();
  addEventListener("pageshow", filter);
})();
</script>`;
async function premiumListPage(request, env, url, id) {
  const o = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM premium_lists WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", form = null;
  if (request.method === "POST") {
    form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!o || !(await sameText(t, o.view_token))) return page(404, "Not found", "This link isn't valid.");
  const now = Date.now();
  if (now > o.created_at + PREMIUM_LIST_TTL_MS) return page(410, "Premium buyers", "This link has expired. Ask again from FAFO: Settings → Premium buyers.");
  let msg = "", err = "";
  if (form) {
    const action = String(form.get("action") || ""), key = String(form.get("key") || "");
    const grant = (hash, last4) => env.DB.prepare("INSERT OR IGNORE INTO premium (key_hash, key_last4, granted_at) VALUES (?, ?, ?)").bind(hash, last4, now).run();
    if (action === "grant" && /^[0-9a-f]{64}$/.test(key)) {
      const row = await env.DB.prepare("SELECT username, license_key FROM licenses WHERE key_hash = ? AND revoked_at IS NULL").bind(key).first();
      if (row) { await grant(key, last4Of(row.license_key)); msg = `@${row.username} is premium now.`; }
      else err = "That license isn't on the list any more.";
    } else if (action === "remove" && /^[0-9a-f]{64}$/.test(key)) {
      const row = await env.DB.prepare("SELECT key_last4 FROM premium WHERE key_hash = ?").bind(key).first();
      await env.DB.prepare("DELETE FROM premium WHERE key_hash = ?").bind(key).run();
      msg = row ? `License …${row.key_last4} isn't premium any more.` : "";
    } else if (action === "add") {
      const norm = String(form.get("license") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!/^PVLT[A-Z0-9]{16}$/.test(norm)) err = "That isn't a license key. One looks like PVLT-XXXX-XXXX-XXXX-XXXX.";
      else {
        const hash = await keyHash(norm), row = await env.DB.prepare("SELECT revoked_at FROM licenses WHERE key_hash = ?").bind(hash).first();
        const onList = row ? !row.revoked_at : await ghListHas(env, hash);
        if (onList === null) err = "The list of keys made by hand couldn't be read just now. Try again in a minute.";
        else if (!onList) err = "FAFO doesn't know that license key, or it was turned off.";
        else { await grant(hash, norm.slice(-4)); msg = `License …${norm.slice(-4)} is premium now.`; }
      }
    }
  }
  const [lics, prem, named] = await env.DB.batch([
    env.DB.prepare("SELECT username, license_key, key_hash, issued_at, revoked_at FROM licenses ORDER BY issued_at DESC"),
    env.DB.prepare("SELECT key_hash, key_last4, granted_at FROM premium ORDER BY granted_at DESC"),
    // The name each license last sent slots under (SQLite takes the bare column from the row with the latest time).
    env.DB.prepare("SELECT key_hash, name, MAX(created_at) AS at FROM submissions WHERE name <> '' GROUP BY key_hash"),
  ]);
  const sender = await currentAlertSender(env), sent = new Map(named.results.map((x) => [x.key_hash, x.name]));
  const premSet = new Map(prem.results.map((p) => [p.key_hash, p]));
  const off = new Map(lics.results.filter((l) => l.revoked_at).map((l) => [l.key_hash, l]));
  // Every license that isn't turned off. One that is shows only while it's still premium ("License turned off": its
  // FAFO isn't told premium, and turned back on it would be again), as does a key made by hand gone from the list.
  const rows = lics.results.filter((l) => !l.revoked_at).map((l) => ({ hash: l.key_hash, user: l.username, last4: last4Of(l.license_key), since: l.issued_at }));
  const known = new Set(rows.map((r) => r.hash));
  const extra = prem.results.map((p) => ({ hash: p.key_hash, last4: p.key_last4 }));
  if (sender) extra.push({ hash: sender.key_hash, last4: sender.key_last4, user: sender.username });
  for (const x of extra) {
    if (known.has(x.hash)) continue;
    known.add(x.hash);
    const l = off.get(x.hash);
    if (l) rows.push({ hash: x.hash, user: l.username, last4: last4Of(l.license_key), since: l.issued_at, off: true });
    else {
      const on = await ghListHas(env, x.hash), listed = !!(ghList && ghList.keys.has(x.hash));
      rows.push({ hash: x.hash, user: x.user || "", last4: x.last4, since: 0, hand: true, expired: on === false && listed, gone: on === false && !listed });
    }
  }
  for (const r of rows) { r.name = sent.get(r.hash) || ""; r.sender = !!(sender && sender.key_hash === r.hash); r.premium = premSet.has(r.hash) || r.sender; r.out = !!(r.off || r.gone || r.expired); }
  rows.sort((a, b) => (a.out - b.out) || (b.sender - a.sender) || (b.premium - a.premium) || (b.since - a.since));
  const day = (x) => new Date(x).toISOString().slice(0, 10);
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const btn = (r) => r.sender ? "" : `<form method="post">${hidden}<input type="hidden" name="key" value="${esc(r.hash)}">${r.premium
    ? `<button class="rm" type="submit" name="action" value="remove">Remove premium</button>` : `<button class="ed" type="submit" name="action" value="grant">Make premium</button>`}</form>`;
  const fold = (x) => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const who = (r) => r.user ? "@" + r.user + (r.name ? " · " + r.name : "") : r.name || "Key made by hand";
  // Not premium reads Standard, so the search's "premium" finds only the premium ones.
  const state = (r) => r.off ? "License turned off" : r.expired ? "Key expired" : r.gone ? "Not on the list of keys any more" : r.sender ? "Premium · your FAFO (it sends order alerts)" : r.premium ? "Premium" : "Standard";
  // Three cells, as See my list's rows lay out on a phone: the buyer (with the license under it), premium or not, the button.
  const lic = (r) => `License …${r.last4}${r.since ? `, issued ${day(r.since)}` : r.hand ? ", made by hand" : ""}`;
  const body = rows.map((r) => `<tr data-q="${esc(fold(`${who(r)} ${r.last4} ${state(r)}`))}"><td class="em">${esc(who(r))}<br><span style="font-size:12px;color:#8090b8">${esc(lic(r))}</span></td><td${r.out ? ' style="color:#ff8a80"' : r.premium ? ' style="color:#5fd39a"' : ""}>${esc(state(r))}</td><td class="act">${btn(r)}</td></tr>`).join("");
  // Buyers: not the seller's own FAFO, nor a license that's off or gone.
  const buyers = rows.filter((r) => !r.sender && !r.out), n = buyers.filter((r) => r.premium).length;
  return page(200, "Premium buyers", "",
    `${msg ? `<p class="hint" style="color:#5fd39a;font-weight:600">${esc(msg)}</p>` : ""}${err ? `<p class="hint err">${esc(err)}</p>` : ""}
     <p class="who">${n} of ${buyers.length} ${buyers.length === 1 ? "buyer" : "buyers"} ${n === 1 ? "is" : "are"} premium</p>
     <p class="small">Generate (making profiles in bulk) shows in FAFO only for premium buyers. Their FAFO picks a change up within 10 minutes, or when it's next unlocked. Your own FAFO is premium while it sends order alerts for buyers.</p>
     ${rows.length ? `<div class="find"><input type="search" id="find" placeholder="Search by name, last 4, premium or standard" aria-label="Search buyers by Discord name, the name they send slots under, the license's last 4, premium or standard"><span class="shown" id="shown"></span></div>
     <table><thead><tr><th>Buyer</th><th>Premium</th><th></th></tr></thead><tbody>${body}</tbody></table>` : `<p>No buyers have a license yet.</p>`}
     <h3>A key made by hand</h3>
     <form class="edit" method="post">${hidden}<label>License key<input name="license" autocomplete="off" spellcheck="false" placeholder="PVLT-XXXX-XXXX-XXXX-XXXX"></label>
     <p class="go"><button class="go" type="submit" name="action" value="add">Make premium</button></p></form>
     <p class="hint">The link works until ${esc(new Date(o.created_at + PREMIUM_LIST_TTL_MS).toISOString().replace("T", " ").slice(0, 16))} UTC.</p>
     ${rows.length ? PREMIUM_SCRIPT : ""}`, true);
}

// ---- payments (Stripe) --------------------------------------------------------------------------
// The owner's decisions (2026-10-18): "$10 per checkout or $25 a month plan or 10 slots", paid with Stripe, plus "an
// additional 15 slots for additional $25"; buyers already approved are Friends and Family and never charged (until
// 2026-11-12, below); a buyer who isn't paid up can't submit. On 2026-11-12 the owner made a checkout $5 ("Can I change it
// to $5 a checkout?"), and on 2026-11-13 $10 again: "Friends and family are always 5 dollars but everyone else is 10 or can
// be set for more later". Anyone else not on a paid monthly plan pays $10 (or what the owner sets) for each checkout on
// slots they sent: an order on an account the owner gave them (order alerts), or on their own account while it was out as a
// slot (their FAFO reports those, checked against when it went out and was pulled: billing_accounts), or one the owner
// adds. Each is free if the store cancels it before it's paid, and due by the end of the Sunday after it, US Eastern time
// (2026-11-12, the owner: "Change invoice due date to every Sunday"; it was 3 days after the order until then). The worker
// keeps the invoice lines and plans, and Stripe takes the money: a Checkout session for what's owed, or a subscription for
// the monthly plan. Webhooks only make it quicker: each answer is checked with Stripe again (reconcile), so a lost one
// changes nothing. Off until both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are set; a test key (not _live_) reaches only
// licenses marked Tester (and the owner's own FAFO, which is never charged). Removing the keys turns it off here, while
// Stripe goes on billing subscriptions.
// Also on 2026-11-12: "Is there a way to change the pricing structure in the backend? Maybe I want to change it to $10
// later" (they chose a price box on their Billing page: checkoutPrice), and "Remove $25 plan completely" (monthlyOffered:
// no one can pick or start the monthly plan, or its extra 15 slots; subscriptions that already exist carry on).
// Later that day: "Change friends and family cost to $5". Friends and Family pay a price per checkout of their own, for
// orders from when that began (family_from), with no plan to pick; the owner's own FAFO is never charged. From 2026-11-13
// it's always $5 (PRICE_FAMILY), never set on the Billing page (1.9.144 had a box for it, $0 to $100, that never shipped).
const STRIPE_VERSION = "2026-09-30.endive";
const stripeApi = (env) => String(env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/+$/, "");   // tests set it
// cents, usd. The checkout was 1000 ($10) until 2026-11-12, 500 ($5) to start from then until 2026-11-13 (PRICE_BEFORE, for
// priceTen), and 1000 again since. Each billing_lines row keeps its own amount, so a line already on an invoice keeps what
// it was billed at (lineStmt's upsert changes it only when an alert or the owner takes over a buyer's report that had no
// amount and isn't being paid), and paying groups lines by amount.
const PRICE_CHECKOUT = 1000, PRICE_BEFORE = 500, PRICE_MONTHLY = 2500, PRICE_EXTRA = 2500;
const MONTHLY_SLOTS = 10, EXTRA_SLOTS = 15, EXTRA_MAX = 1;
// The price per checkout, in cents, by the buyer's kind (`key`, "checkout" or "family", never anything typed). Everyone
// charged: what the owner sets on the Billing page (2026-11-12), one for both modes, billing_config price:checkout, else
// `dflt` (PRICE_CHECKOUT, $10). From 2026-11-16 that's the price when an order's amount isn't known (a checkout with a known
// amount takes its tier: PRICE_TIERS, below). As SQL, so a new line takes the price of the moment it's written (lineStmt),
// and checkoutPrice reads the same row the same way. $1 to $100; a row outside that (never written here) counts as none.
// Friends and Family: always PRICE_FAMILY, $5 (the owner, 2026-11-13: "Friends and family are always 5 dollars"), as `dflt`
// (lineStmt binds it), whatever billing_config holds: a price:family row (from 1.9.144's box, which never shipped) is
// never read.
const PRICE_MIN = 100, PRICE_MAX = 10000, PRICE_FAMILY = 500;
const priceSql = (key, dflt) => key === "family" ? String(dflt)
  : `COALESCE((SELECT CAST(v AS INTEGER) FROM billing_config WHERE k = 'price:checkout' AND CAST(v AS INTEGER) BETWEEN ${PRICE_MIN} AND ${PRICE_MAX}), ${dflt})`;
const checkoutPrice = async (env, key = "checkout") => key === "family" ? PRICE_FAMILY
  : (await env.DB.prepare(`SELECT ${priceSql(key, "?")} AS p`).bind(PRICE_CHECKOUT).first()).p;
// ---- the price by the order's amount before tax (2026-11-16, page 1.9.154) ----
// The owner: "Friends and family are always $5. Orders that is before $1-49.99, $5. 50-99.99, $10. $100-149.99, $15.
// 150-199.99, $20. Anything over 200 is $25. All prices are included before tax." The defaults chosen for the owner: an
// order under $1 is $5 too, and exactly $50.00 is $10 (each tier from its first cent). Friends and Family still always pay
// $5 (PRICE_FAMILY), whatever the amount, and the owner's own FAFO is never charged.
// On 2026-11-20 the owner changed the tiers: "Fee per checkout, based on the order total before tax, at every retailer:
// Under $50: $5, $50 to $99.99: $10, $100 and over: $15. let's change the fee for checkouts". So $15 is the most a
// checkout costs now, where $20 (from $150) and $25 (from $200) were. A line already on an invoice keeps the amount it was
// written with, as for every change of price; only checkouts added from then on take the new tiers.
// The amount a line is priced on (its basis, in cents), first that's known: the order's amount before tax the page sent
// (`sub`: the store email's Subtotal when FAFO read one, else qty × unit price); else only its total with tax (`total`), less
// the most US sales tax can be (TAX_MAX, 11.5%), so tax never pushes an order into a higher tier (shipping still counts);
// else an amount the owner typed in Add a checkout or found on a pasted line ("owner", the amount before tax). With none,
// the line is at the price when the amount isn't known: the Billing page's box (billing_config price:checkout, priceSql;
// $10 to start), which was the price per checkout until then. A line keeps the amount it was written with (lineStmt's
// upsert changes it only for a buyer's report with no amount, not being paid, that an alert or the owner takes over with
// one), and its basis goes in billing_line_basis (a new table: db:init can't add columns), written in the batch of the
// line's INSERT, only for the line that INSERT made or re-priced. Friends and Family's always has one, "family" (their $5,
// whatever the amount, which is kept for information, or 0 when none is known).
const PRICE_TIERS = Object.freeze([{ below: 5000, price: 500 }, { below: 10000, price: 1000 }, { below: null, price: 1500 }]
  .map((t) => Object.freeze(t)));
const TAX_MAX = 0.115, MONEY_MAX = 10000000;   // 11.5%; an amount over $100,000 is no amount
const tierPrice = (basis) => PRICE_TIERS.find((t) => t.below == null || basis < t.below).price;
// A dollar amount as the page sends it ("59.98", "$59.98", "1,234.56"; 20 characters at most), in cents: an optional "$",
// digits with optional thousands commas, optional .d or .dd, nothing else (no sign, no exponent, no third decimal). Null for
// anything else, for 0 or less, and over MONEY_MAX.
const MONEY_RE = /^\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;
function moneyCents(v) {
  const s = String(v == null ? "" : v).trim();
  if (!s || s.length > 20) return null;
  const m = MONEY_RE.exec(s);
  if (!m) return null;
  const c = Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] || "").padEnd(2, "0"));
  return Number.isSafeInteger(c) && c > 0 && c <= MONEY_MAX ? c : null;
}
// {basis, from, total} from what a FAFO sent ({sub, total}), or null when neither is an amount. `total` is kept (as written
// here) only for a basis worked out from it, for the Billing page's note.
function lineBasis(x) {
  const sub = moneyCents(x && x.sub);
  if (sub != null) return { basis: sub, from: "sub", total: "" };
  const total = moneyCents(x && x.total);
  if (total != null) return { basis: Math.round(total / (1 + TAX_MAX)), from: "total", total: usd(total) };
  return null;
}
// An order's amount with its cents and thousands commas ("$1,234.50"): money() leaves cents off whole dollars, for prices.
const usd = (c) => "$" + String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + String(c % 100).padStart(2, "0");
// What a line was priced on, in words: "on $59.98 before tax", "on about $57.56 before tax (from the $64.18 total)",
// "Friends and Family price" (their $5 whatever the amount: a line from while they were, after the owner charges them), or
// "amount not known".
const basisNote = (basis, from, total) => basis == null ? "amount not known" : from === "family" ? "Friends and Family price"
  : from === "total" ? `on about ${usd(basis)} before tax${total ? ` (from the ${total} total)` : ""}` : `on ${usd(basis)} before tax`;
// "$5 under $50, $10 from $50, $15 from $100, $20 from $150 and $25 from $200" (tierList), then (tierWords) ", by the order's
// amount before tax"
const tierList = () => PRICE_TIERS.map((t, i) => i === 0 ? `${money(t.price)} under ${money(t.below)}`
  : `${i === PRICE_TIERS.length - 1 ? "and " : ""}${money(t.price)} from ${money(PRICE_TIERS[i - 1].below)}`).join(", ").replace(", and ", " and ");
const tierWords = () => tierList() + ", by the order's amount before tax";
// The price a line takes: Friends and Family's, else its basis's tier, else (null) the price when the amount isn't known.
const linePrice = (kind, b) => kind === "family" ? PRICE_FAMILY : b ? tierPrice(b.basis) : null;
// The monthly plan is offered only with BILLING_MONTHLY = "on" (the tests, or the owner bringing it back): the owner removed
// it on 2026-11-12 ("Remove $25 plan completely"). Off, a buyer can't pick it, add or remove its extra 15 slots or resume
// one set to end; one whose subscription is still going keeps it as it is (its coverage, slots and limit, Cancel, paying a
// failed invoice), and a monthly plan with no subscription left counts as no plan.
const monthlyOffered = (env) => env.BILLING_MONTHLY === "on";
const NO_MONTHLY = "The monthly plan isn't offered any more.";
// An order's date is the day where whoever reported it is: windows and plans stretch this much either side, in the buyer's favour.
const TZ_SLACK_MS = 14 * 3600000;
const LOOKUP_BASE = "fafo_monthly_base", LOOKUP_EXTRA = "fafo_monthly_extra", PRODUCT_BASE = "fafo_monthly", PRODUCT_EXTRA = "fafo_extra_slots";
const SESSION_TTL_S = 31 * 60;
const PAY_METHODS = ["card", "link"];   // no bank debits or other delayed methods, so a paid session is paid
const BILL_LIST_TTL_MS = 24 * 3600 * 1000, BILL_LISTS_PER_DAY = 10, REFUSE_NOTE_MS = 6 * 3600 * 1000;
const REPORTS_PER_HOUR = 30, STRIPE_CALLS_PER_HOUR = 20, BUYER_LINES_PER_DAY = 300, DISPUTES_OPEN_MAX = 5, DISPUTES_PER_DAY = 10;
const RECONCILE_MS = 60 * 1000, SUB_RESYNC_MS = 24 * 3600 * 1000;
const LIVE_SUB = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];
// A line still owed (due, overdue or disputed), and one disputed and not answered yet (owed, never overdue).
const OWED = "paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL AND held_sub IS NULL";
const DISPUTED = "(dispute_at IS NOT NULL AND dispute_answer IS NULL)";
const STORE_KEY = /^([a-z0-9]{2,24}|other:[^\r\n]{1,40})$/;
const ORDER_DAY = /^\d{4}-\d{2}-\d{2}$/;

const billingOn = (env) => !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
const stripeMode = (env) => /_live_/.test(String(env.STRIPE_SECRET_KEY || "")) ? "live" : "test";
// An account as billing knows it (the page works it out the same way): never the email itself.
const acctHash = (email) => sha256Hex("acct:" + String(email).trim().toLowerCase());
const money = (c) => "$" + (c % 100 ? (c / 100).toFixed(2) : String(c / 100));
const dayStart = (d) => Date.parse(d + "T00:00:00Z");
// ---- due dates: the end of a Sunday, US Eastern time (2026-11-12) ----
// A checkout is due by the end of the first Sunday after the day it counts from (a Sunday gives the next one), in
// America/New_York with its daylight saving time, and overdue from Monday 00:00 there. due_at keeps that Monday 00:00 less
// 1 ms (Sunday 23:59:59.999 Eastern), so every `due_at < now` stays as it was, and a page formatting it in its own US time
// zone says Sunday. Days are YYYY-MM-DD; only an instant needs the time zone to give its day (etDay).
const DUE_TZ = "America/New_York";
// Built once (it's costly): h23, so midnight is 00, never 24.
const DUE_ET = new Intl.DateTimeFormat("en-US", { timeZone: DUE_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
const DUE_DAY = new Intl.DateTimeFormat("en-US", { timeZone: DUE_TZ, weekday: "short", month: "short", day: "numeric" });
const DUE_LONG = new Intl.DateTimeFormat("en-US", { timeZone: DUE_TZ, weekday: "long", month: "short", day: "numeric" });
const etParts = (t) => Object.fromEntries(DUE_ET.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
// A moment as the seller reads it, US Eastern with its daylight saving time: "Nov 17, 2026, 2:05 PM EST" (the Terms of
// Service's acceptance on a key request). Built from its parts, so the space before PM is a plain one.
const DUE_WHEN = new Intl.DateTimeFormat("en-US", { timeZone: DUE_TZ, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short" });
const etWhen = (t) => { const p = Object.fromEntries(DUE_WHEN.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.month} ${p.day}, ${p.year}, ${p.hour}:${p.minute} ${p.dayPeriod} ${p.timeZoneName}`; };
const etDay = (t) => { const p = etParts(t); return `${p.year}-${p.month}-${p.day}`; };
const addDays = (d, n) => new Date(dayStart(d) + n * 86400000).toISOString().slice(0, 10);   // calendar days, no time zone
// 00:00 Eastern on day d. The clocks change at 02:00 there, so it's there once: 04:00 UTC (EDT) or 05:00 (EST). Without the
// time zone's data (never in the Workers runtime) the US rule: EDT from the second Sunday of March to the first of November.
function etMidnight(d) {
  const u = dayStart(d);
  for (const h of [4, 5]) { const t = u + h * 3600000, p = etParts(t); if (`${p.year}-${p.month}-${p.day}` === d && p.hour === "00" && p.minute === "00") return t; }
  return usMidnight(d);
}
function usMidnight(d) {
  const y = d.slice(0, 4), sunday = (m, n) => { const f = new Date(Date.parse(`${y}-${m}-01T00:00:00Z`)).getUTCDay(); return `${y}-${m}-${String(1 + (7 - f) % 7 + 7 * (n - 1)).padStart(2, "0")}`; };
  return dayStart(d) + (d > sunday("03", 2) && d <= sunday("11", 1) ? 4 : 5) * 3600000;
}
// The end of the first Sunday strictly after day d; the end of the Sunday on or after the instant t (the move of lines from
// before); and the due date of something owed from today (Charge again, Keep, Undo waive, held lines released).
const sundayEndAfter = (d) => { const wd = new Date(dayStart(d)).getUTCDay(); return etMidnight(addDays(d, wd === 0 ? 8 : 8 - wd)) - 1; };
// When day d ends in Eastern time (00:00 Eastern the day after): an account given out before it was out on day d, by the
// days billing counts in (2026-11-18). An order's day is the local one of the FAFO that saw it, so by UTC days an account
// given out on a US evening after midnight UTC was out only from the day after, and that evening's checkouts went unbilled.
const etDayEnd = (d) => etMidnight(addDays(d, 1));
const sundayEndOnOrAfter = (t) => sundayEndAfter(addDays(etDay(t), -1));
const dueNow = (now) => sundayEndAfter(etDay(now));
const dueText = (t) => DUE_DAY.format(new Date(t));          // "Sun, Nov 15"
const dueWords = (t) => DUE_LONG.format(new Date(t));        // "Sunday, Nov 15"
const realDay = (d) => ORDER_DAY.test(String(d || "")) && Number.isFinite(dayStart(d));
const storeKeyOfName = (name) => {
  const p = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  return p === "target" ? "target" : /^pokemon ?cent(er|re)$/.test(p) ? "pokemoncenter" : "";
};
const lineState = (l, now) => l.paid_at ? "paid" : l.canceled_at ? "canceled" : l.waived_at ? "waived" : l.held_sub ? "held"
  : l.dispute_at && !l.dispute_answer ? "disputed" : l.due_at < now ? "overdue" : "due";
const subEnded = (s) => s.status === "canceled" || s.status === "incomplete_expired" || (s.status === "unpaid" && !!s.ended_at);
const subOut = (s) => s ? { status: s.status, cancelAtEnd: !!s.cancel_at_end, extras: s.extras, paused: !!s.paused, periodEnd: s.period_end, slots: MONTHLY_SLOTS + EXTRA_SLOTS * s.extras } : null;
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// Who isn't charged the regular prices, first that applies: the owner's own FAFO (the license that sends order alerts, never
// charged), then Friends and Family (always $5 a checkout): marked so, or (unless marked Charge) approved before
// billing came on, or a key made by hand. A Tester in test mode is Friends and Family only when marked so, or test mode would
// have no one to try it with. "owner" | "family" | null.
const exemptOf = (hash, p, l, sender, since, mode) => sender && sender.key_hash === hash ? "owner"
  : p && p.family === 1 ? "family"
  : p && p.family === 0 ? null
  : mode === "test" && p && p.tester ? null
  : !l || l.issued_at < since ? "family" : null;

// When billing first saw itself on in this mode (since): licenses issued before then are Friends and Family. Stamped once
// (INSERT OR IGNORE), by the first request that finds it missing. And since when orders are billed (from): then, or when it
// was on again after a request saw the keys gone (off_seen), since no FAFO reported its checkouts meanwhile and they aren't
// billed late. And since when Friends and Family are charged (famFrom, family_from): stamped the same way by the first
// request after the worker that charges them came (2026-11-12), when their unpaid lines from before become due the coming
// Sunday at the earliest (familyRaise), in the same batch. Each request first runs the one-time moves of what was there
// before: lines onto the Sunday rule (dueSundays) and a price per checkout below $10 to $10 (priceTen), so no line is
// written and no page shows a price before them. {since, from, famFrom}.
async function onSince(env, mode, now) {
  await dueSundays(env, now).catch((e) => console.error("billing due dates", e && e.message));
  await priceTen(env, now).catch((e) => console.error("billing price", e && e.message));
  const sk = "on_since:" + mode, fk = "family_from:" + mode;
  const read = async () => Object.fromEntries((await env.DB.prepare("SELECT k, v FROM billing_config WHERE k IN (?, ?, ?, 'off_seen')").bind(sk, "back_on:" + mode, fk).all())
    .results.map((r) => [r.k, Number(r.v)]));
  let v = await read();
  if (v[sk] === undefined || v[fk] === undefined) {
    const raise = v[fk] === undefined ? await familyRaise(env, mode, v[sk] || now, now, await currentAlertSender(env)) : null;
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO billing_config (k, v, updated_at) VALUES (?, ?, ?)").bind(sk, String(now), now),
      env.DB.prepare("INSERT OR IGNORE INTO billing_config (k, v, updated_at) VALUES (?, ?, ?)").bind(fk, String(now), now),
      ...(raise ? [raise] : []),
    ]);
    v = await read();
  }
  const since = v[sk] || now;
  let from = Math.max(since, v["back_on:" + mode] || 0);
  if (v.off_seen > from) {
    await env.DB.prepare(`INSERT INTO billing_config (k, v, updated_at) VALUES (?1, ?2, ?2) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at
      WHERE CAST(billing_config.v AS INTEGER) < ?3`).bind("back_on:" + mode, now, v.off_seen).run();
    from = now;
  }
  return { since, from, famFrom: v["family_from:" + mode] || now };
}
// When Friends and Family start being charged (family_from stamped: the first billing request in a mode after the worker that
// charges them came), their unpaid lines from before (from while they were charged, before being moved there) come back on
// their invoice, which hid them while they weren't charged. None may come back overdue, which would turn Submit off at once:
// each (canceled or waived too, which Charge again and Undo waive bring back) is due by the end of the Sunday after today at
// the earliest. Who's Friends and Family is worked out as the Billing page works it out (exemptOf), among the buyers with
// unpaid lines in that mode. The statement goes in the batch that writes family_from, and applies only while family_from
// holds this call's stamp (`now`), so a request that lost the race to stamp it, or a later one, moves nothing. Null when
// none of them has an unpaid line.
async function familyRaise(env, mode, since, now, sender) {
  const [lines, lics, people] = (await env.DB.batch([
    env.DB.prepare("SELECT DISTINCT key_hash FROM billing_lines WHERE mode = ? AND paid_at IS NULL").bind(mode),
    env.DB.prepare("SELECT key_hash, issued_at FROM licenses WHERE key_hash IN (SELECT key_hash FROM billing_lines WHERE mode = ? AND paid_at IS NULL)").bind(mode),
    env.DB.prepare("SELECT * FROM billing_people WHERE key_hash IN (SELECT key_hash FROM billing_lines WHERE mode = ? AND paid_at IS NULL)").bind(mode),
  ])).map((r) => r.results);
  const L = new Map(lics.map((l) => [l.key_hash, l])), P = new Map(people.map((p) => [p.key_hash, p]));
  const hashes = lines.map((x) => x.key_hash).filter((h) => exemptOf(h, P.get(h), L.get(h), sender, since, mode) === "family");
  if (!hashes.length) return null;
  return env.DB.prepare(`UPDATE billing_lines SET due_at = MAX(due_at, ?1) WHERE mode = ?2 AND paid_at IS NULL AND key_hash IN (SELECT value FROM json_each(?3))
    AND (SELECT v FROM billing_config WHERE k = ?4) = ?5`).bind(dueNow(now), mode, JSON.stringify(hashes), "family_from:" + mode, String(now));
}
// The Sunday rule for lines written before it (2026-11-12): every unpaid line, in both modes (waived, canceled, held and
// disputed ones too, which Undo waive and Charge again bring back), goes to the end of the Sunday on or after its due date,
// never earlier, in one statement, with the marker billing_config due_sunday in the same batch. A Sunday's end goes to
// itself, so it can run again and again. For an hour after the marker, while a worker from before can still be writing
// 3-day due dates, each isolate runs it again at most once a minute for lines written since 10 minutes before the marker;
// `all` (the admin summary) runs it over every unpaid line. Never with payments off (onSince isn't reached then).
const DUE_MOVE_MS = 3600000, DUE_RERUN_MS = 60000, DUE_SLACK_MS = 10 * 60000, DUE_AHEAD_MS = 400 * 86400000;
let dueDone = false, dueRan = 0;
async function dueSundays(env, now, all = false) {
  if (!all && (dueDone || now - dueRan < DUE_RERUN_MS)) return;
  dueRan = now;
  const m = await env.DB.prepare("SELECT v FROM billing_config WHERE k = 'due_sunday'").first();
  const at = m ? Number(m.v) : 0;
  if (!all && m && now - at > DUE_MOVE_MS) { dueDone = true; return; }
  const from = all || !m ? 0 : at - DUE_SLACK_MS;
  const r = await env.DB.prepare("SELECT MIN(due_at) AS lo, MAX(due_at) AS hi FROM billing_lines WHERE paid_at IS NULL AND created_at >= ?").bind(from).first();
  // Every Sunday's end from the first line's to a week past the last's, but never more than DUE_AHEAD_MS from now: a line due
  // later than that (an order dated years ahead) keeps its due date (the COALESCE below), and near the year 10000 a Sunday's
  // end stops moving on (addDays writes a 6-digit year), so the loop also stops when the next one isn't later.
  const ends = [];
  const hi = r && r.lo != null ? Math.min(r.hi, now + DUE_AHEAD_MS) + 8 * 86400000 : 0;
  if (r && r.lo != null && r.lo <= hi) {
    for (let s = sundayEndOnOrAfter(r.lo); s <= hi;) {
      ends.push(s);
      const next = sundayEndAfter(etDay(s));
      if (!(next > s)) break;
      s = next;
    }
  }
  const stmts = [];
  if (ends.length) stmts.push(env.DB.prepare(`UPDATE billing_lines SET due_at = COALESCE((SELECT MIN(CAST(value AS INTEGER)) FROM json_each(?1) WHERE CAST(value AS INTEGER) >= billing_lines.due_at), due_at)
    WHERE paid_at IS NULL AND created_at >= ?2 AND due_at NOT IN (SELECT CAST(value AS INTEGER) FROM json_each(?1))`).bind(JSON.stringify(ends), from));
  stmts.push(env.DB.prepare("INSERT OR IGNORE INTO billing_config (k, v, updated_at) VALUES ('due_sunday', ?, ?)").bind(String(now), now));
  const out = await env.DB.batch(stmts);
  return ends.length ? out[0].meta.changes : 0;
}
// The price per checkout from 2026-11-13 (the owner: "Friends and family are always 5 dollars but everyone else is 10 or can
// be set for more later"): $10 to start (PRICE_CHECKOUT), and a price saved lower in the Billing page's box (the worker before
// had $5 to start, PRICE_BEFORE) goes to $10, once. One D1 batch (a transaction) reads the price before (one saved, else
// PRICE_BEFORE), writes the marker billing_config price_ten with a value only this call has (INSERT … DO NOTHING: one call
// ever writes it), and saves '1000' as the price when the price before was below $10 (one saved lower, or none saved, or one
// outside $1 to $100, which counts as none) only while the marker holds this call's value, so a call that lost the race
// writes nothing. Saving it with none saved too means the worker from before (which reads none as $5), still answering for
// a while during the deploy or after a rollback in Cloudflare, bills $10 as well, as the channel was told. A price saved at
// $10 or more stays. The call that wrote the marker tells the channel, when the price was below $10 (with none saved,
// $5 → $10, as it was $5 until then). A Save of the Billing page's price writes the marker too (if it isn't there), so a
// price the owner saves through this worker is never moved by this, even when a D1 error stopped priceTen before it. Once
// the marker is there, each isolate reads it once and never again (priceDone). Run first by onSince (every request that
// writes a line or shows a price gets there before) and the Billing page; never with payments off, so it waits until
// they're on.
let priceDone = false;
async function priceTen(env, now) {
  if (priceDone) return;
  if (await env.DB.prepare("SELECT 1 AS m FROM billing_config WHERE k = 'price_ten'").first()) { priceDone = true; return; }
  const me = `${now}:${randomId(12)}`;
  const [was, , , mark] = await env.DB.batch([
    env.DB.prepare(`SELECT ${priceSql("checkout", "?")} AS p`).bind(PRICE_BEFORE),
    env.DB.prepare("INSERT INTO billing_config (k, v, updated_at) VALUES ('price_ten', ?1, ?2) ON CONFLICT (k) DO NOTHING").bind(me, now),
    env.DB.prepare(`INSERT INTO billing_config (k, v, updated_at) SELECT 'price:checkout', ?1, ?2 WHERE ${priceSql("checkout", PRICE_BEFORE)} < ?3
      AND (SELECT v FROM billing_config WHERE k = 'price_ten') = ?4
      ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`).bind(String(PRICE_CHECKOUT), now, PRICE_CHECKOUT, me),
    env.DB.prepare("SELECT v FROM billing_config WHERE k = 'price_ten'"),
  ]);
  priceDone = true;
  const before = was.results[0].p, mine = !!mark.results[0] && mark.results[0].v === me;
  // In the Billing page's words from 2026-11-16, when the box became the price when an order's amount isn't known.
  if (mine && before < PRICE_CHECKOUT) await billNote(env, `💲 Price when the amount isn't known: ${money(before)} → ${money(PRICE_CHECKOUT)} (from now on; checkouts already on an invoice keep their price)`);
}
// Payments off (the keys taken away) after they were on: noted at most every 5 minutes, for onSince.
let offStamped = 0;
async function offSeen(env, now) {
  if (now - offStamped < 5 * 60000) return;
  const r = await env.DB.prepare(`INSERT INTO billing_config (k, v, updated_at) SELECT 'off_seen', ?1, ?1 WHERE EXISTS (SELECT 1 FROM billing_config WHERE k LIKE 'on_since:%')
    ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at WHERE billing_config.updated_at < ?2`).bind(now, now - 5 * 60000).run();
  if (r.meta && r.meta.changes) offStamped = now;
}

// What billing knows about licenses within one request, each read once: the mode, when billing started, the owner, and per
// license whether billing reaches it (who) and its monthly subscriptions (subs).
function billCtx(env, now = Date.now()) {
  const mode = stripeMode(env), on = billingOn(env), memo = new Map(), subMemo = new Map();
  let starts = null, sender;
  const c = { mode, on, now };
  c.since = async () => (await (starts || (starts = onSince(env, mode, now)))).since;
  c.from = async () => (await (starts || (starts = onSince(env, mode, now)))).from;
  c.famFrom = async () => (await (starts || (starts = onSince(env, mode, now)))).famFrom;
  c.sender = async () => sender !== undefined ? sender : (sender = await currentAlertSender(env));
  c.forget = (hash) => { memo.delete(hash); subMemo.delete(hash); };
  // {hash, on, tester, owner, family, famPrice, exempt, person, bill}: on is billing on for this license (live, or test and a
  // Tester, or the owner's own FAFO, which is never charged but gets Settings → Billing). family: Friends and Family (billing
  // on for them), who pay famPrice (PRICE_FAMILY, $5) per checkout. exempt: not charged at all, "owner" (their own FAFO);
  // null for everyone else, Friends and Family included (never "family" from 2026-11-13: they all pay $5).
  c.who = (hash) => {
    if (!memo.has(hash)) memo.set(hash, (async () => {
      const [p, b, l] = (await env.DB.batch([
        env.DB.prepare("SELECT * FROM billing_people WHERE key_hash = ?").bind(hash),
        env.DB.prepare("SELECT * FROM billing WHERE key_hash = ? AND mode = ?").bind(hash, mode),
        env.DB.prepare("SELECT issued_at FROM licenses WHERE key_hash = ?").bind(hash),
      ])).map((r) => r.results[0] || null);
      const s = await c.sender(), owner = !!(s && s.key_hash === hash), tester = !!(p && p.tester);
      const lon = on && (mode === "live" || tester || owner);
      const cls = lon ? exemptOf(hash, p, l, s, await c.since(), mode) : null, family = cls === "family";
      return { hash, on: lon, tester, owner, family, famPrice: PRICE_FAMILY, exempt: cls === "owner" ? "owner" : null, person: p, bill: b };
    })());
    return memo.get(hash);
  };
  c.subs = (hash) => {
    if (!subMemo.has(hash)) subMemo.set(hash, env.DB.prepare("SELECT * FROM billing_subs WHERE key_hash = ? AND mode = ?").bind(hash, mode).all().then((r) => r.results));
    return subMemo.get(hash);
  };
  // The slots on accounts the owner gave that this license pulled (billing_pulled), read once per request.
  const pullMemo = new Map();
  c.pulled = (hash) => {
    if (!pullMemo.has(hash)) pullMemo.set(hash, env.DB.prepare("SELECT store, profile, batch, pulled_at FROM billing_pulled WHERE key_hash = ?").bind(hash).all().then((r) => r.results));
    return pullMemo.get(hash);
  };
  return c;
}

// ---- Stripe's API (form-encoded, pinned version, no SDK) ----
class StripeError extends Error {
  constructor(status, e) { super(e && e.message || `Stripe answered ${status}`); this.status = status; this.type = e && e.type || ""; this.code = e && e.code || ""; this.param = e && e.param || ""; }
}
class BillLimit extends Error {}
// Nested parameters as Stripe reads them (a[b][0][c]=v), null or "" as an empty value (which unsets), booleans as true/false.
function stripeForm(params, out = new URLSearchParams(), pre = "") {
  for (const [k, v] of Object.entries(params || {})) {
    const key = pre ? `${pre}[${k}]` : k;
    if (v === undefined) continue;
    if (v === null) out.append(key, "");
    else if (Array.isArray(v)) v.forEach((x, i) => x !== null && typeof x === "object" ? stripeForm(x, out, `${key}[${i}]`) : out.append(`${key}[${i}]`, String(x)));
    else if (typeof v === "object") stripeForm(v, out, key);
    else out.append(key, String(v));
  }
  return out;
}
async function stripe(env, method, path, params, o = {}) {
  const form = stripeForm(params), get = method === "GET";
  let r;
  try {
    r = await fetch(stripeApi(env) + path + (get && [...form].length ? "?" + form : ""), { method,
      headers: { authorization: "Bearer " + env.STRIPE_SECRET_KEY, "stripe-version": STRIPE_VERSION,
        ...(get ? {} : { "content-type": "application/x-www-form-urlencoded" }), ...(o.idem ? { "idempotency-key": o.idem } : {}) },
      body: get ? undefined : String(form), signal: AbortSignal.timeout(o.timeout || 8000) });
  } catch (e) { throw new StripeError(0, { message: "Stripe couldn't be reached" }); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new StripeError(r.status, j && j.error);
  return j;
}
// What a buyer's FAFO is told when Stripe says no: a card declined (Stripe's own words), or try again.
const stripeFail = (e) => e.type === "card_error" && e.status >= 400 && e.status < 500
  ? json({ error: e.message }, 402, NO_STORE) : json({ error: "Stripe didn't answer. Try again in a minute." }, 502, NO_STORE);
const missing = (e, what) => e instanceof StripeError && e.code === "resource_missing" && new RegExp(what).test(e.param);

// Calls counted for a license's limits: at most `max` of `kind` in `ms`. False once it's reached (nothing counted then).
async function billCount(env, hash, kind, max, ms, now) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM billing_calls WHERE key_hash = ? AND kind = ? AND at > ?").bind(hash, kind, now - ms).first();
  if (r && r.n >= max) return false;
  await env.DB.prepare("INSERT INTO billing_calls (key_hash, kind, at) VALUES (?, ?, ?)").bind(hash, kind, now).run();
  if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM billing_calls WHERE at < ?").bind(now - 2 * 86400000).run();
  return true;
}

// The name a buyer goes by in the channel: the one they last sent slots under, else their Discord name, else their license.
async function billName(env, hash) {
  const [l, s] = (await env.DB.batch([
    env.DB.prepare("SELECT username, license_key FROM licenses WHERE key_hash = ?").bind(hash),
    env.DB.prepare("SELECT name, key_last4 FROM submissions WHERE key_hash = ? ORDER BY created_at DESC LIMIT 1").bind(hash),
  ])).map((r) => r.results[0] || null);
  return md(s && s.name || (l ? "@" + l.username : s ? `license …${s.key_last4}` : "a key made by hand"));
}
const billNote = (env, content) => webhookPost(env, { content }).catch((e) => console.error("billing note", e));

// ---- coverage, lines, state ----
// Since when a buyer the owner moved from Friends and Family to Charge (or marked Tester, in test mode) is charged: orders
// from before then were placed while they weren't. 0 when that isn't so.
const chargeFrom = (c, p) => p && p.charge_from && (p.family === 0 || (c.mode === "test" && p.tester && p.family == null)) ? p.charge_from : 0;
// Whether an order dated `d` goes on this license's invoice: billing reaches it and it isn't exempt, it's from after billing
// came on (and after they were charged; for Friends and Family, after the Eastern day family_from fell on, as due dates go
// by Eastern days: an order dated that day may be from before it), and no monthly plan of theirs covers that day. `held`:
// their monthly plan is waiting on a payment (one that failed, or a renewal still being paid; never one paused for Friends
// and Family) and the order is after what they paid for, so it waits for that payment (covered if it's paid, due if the
// plan ends). `price`: which price per checkout it's at (lineStmt). {ok, held, price} or {why}.
async function billable(c, w, d) {
  if (!w.on) return { why: "off" };
  if (w.exempt) return { why: w.exempt };
  const start = dayStart(d), end = start + 86400000, charged = chargeFrom(c, w.person);
  if (await c.from() + TZ_SLACK_MS >= end) return { why: "before" };
  if (w.family && d <= etDay(await c.famFrom())) return { why: "family-before" };
  if (charged && charged + TZ_SLACK_MS >= end) return { why: "charge" };
  const subs = await c.subs(w.hash);
  if (subs.some((s) => s.started_at != null && s.paid_through != null && s.started_at - TZ_SLACK_MS < end && s.paid_through + TZ_SLACK_MS >= start)) return { why: "monthly" };
  const cur = w.bill && w.bill.sub_id ? subs.find((s) => s.sub_id === w.bill.sub_id) : null;
  const waiting = cur && !cur.ended_at && !cur.paused && (cur.status === "past_due" || cur.status === "unpaid"
    || ((cur.status === "active" || cur.status === "trialing") && cur.started_at != null && (cur.invoice_status === "draft" || cur.invoice_status === "open")));
  const held = waiting && (cur.paid_through == null || cur.paid_through + TZ_SLACK_MS < start);
  return { ok: true, held: held ? cur.sub_id : null, price: w.family ? "family" : "checkout" };
}
// An open pay session (a Stripe page) holding line `t`.id: its key_hash and mode, as the one-open-per-buyer index has them.
const PAYING_SQL = (t) => `EXISTS (SELECT 1 FROM billing_payments p WHERE p.key_hash = ${t}.key_hash AND p.mode = ${t}.mode AND p.kind = 'pay' AND p.status = 'open'
  AND EXISTS (SELECT 1 FROM json_each(p.line_ids) j WHERE j.value = ${t}.id))`;
// The statements that put one order on a buyer's invoice (billable already checked), for one D1 batch: the line, then its
// basis (billing_line_basis) when the amount it's priced on is known, or it's Friends and Family's. The line's amount:
// Friends and Family's (`price` from billable: "family"), always PRICE_FAMILY, $5; else the tier of the order's amount
// before tax (`basis`, from lineBasis, or the owner's {basis, from: "owner"}: tierPrice, 2026-11-16); else the price when
// the amount isn't known as it is when the line is written (priceSql: the owner's Billing page, else PRICE_CHECKOUT, $10),
// never at $0. Due by the end of the Sunday after the order's day, or after today (Eastern) if that's later, so a late
// alert or report is never overdue as it arrives.
// One order belongs to one buyer, so an alert or the owner never adds one that an alert or the owner put on another buyer's
// invoice (another buyer's own report doesn't count: it's only their word). An alert or the owner takes over a line the
// buyer's FAFO reported, unless their FAFO said the store canceled it (the owner can charge it again), and its due date
// never moves earlier; a buyer's report never touches one from an alert or the owner. Nothing if it's there already, and a
// line already there keeps the amount it was billed at ($10 before 2026-11-12, $5 from then to 2026-11-13, and its own
// basis's or none), with one exception (the 1.9.154 review): a take-over that brings a known amount (`basis`) re-prices the
// buyer's line when that line has none (no billing_line_basis row: it went in at the price when the amount isn't known,
// from a page before 1.9.154) and no open pay session holds it (its Stripe page charges the amounts it was opened with), so
// the alert's or the owner's amount isn't lost; one with a basis of its own, or being paid, keeps its amount and basis. The
// basis row goes on the line this INSERT made (its new id), or on the line just re-priced (no longer the buyer's, at the
// price this statement wrote, and no open pay session holding it, as the upsert decides: a take-over that kept the amount
// a Stripe page holds writes none, even when that amount is the one this statement would have given, the second review):
// INSERT OR IGNORE, so a line that has one keeps it. That also puts it on a line from an alert or the owner already there
// at that same price with none (and not being paid), which then reads as priced on it, as it could have been.
// Friends and Family's lines always get one (basis_from "family", with the amount kept for information, or 0 when none is
// known: the second review), so their $5 lines read "Friends and Family price", never as priced on an amount whose tier is
// more, nor "amount not known", once the owner charges them. The first statement is the line's, whose meta.changes says
// whether it was added or taken over (re-priced or not).
function lineStmt(env, c, l) {
  const today = etDay(c.now), due = sundayEndAfter(l.orderAt > today ? l.orderAt : today), key = l.price === "family" ? "family" : "checkout";
  const b = l.basis && Number.isSafeInteger(l.basis.basis) && l.basis.basis > 0 ? l.basis : null, fixed = linePrice(key, b), id = randomId(12);
  const amount = fixed != null ? "?13" : priceSql("checkout", "?13");
  const solo = l.source === "buyer" ? "1" : "NOT EXISTS (SELECT 1 FROM billing_lines o WHERE o.store = ?3 AND o.order_no = ?4 AND o.mode = ?2 AND o.key_hash <> ?1 AND o.source <> 'buyer')";
  const line = env.DB.prepare(`INSERT INTO billing_lines (id, key_hash, mode, store, store_name, order_no, item, qty, order_at, acct_hash, profile, source, amount, created_at, due_at, held_sub)
    SELECT ?5, ?1, ?2, ?3, ?6, ?4, ?7, ?8, ?9, ?10, ?11, ?12, ${amount}, ?14, ?15, ?16 WHERE ${solo} AND ${amount} > 0
    ON CONFLICT (key_hash, mode, store, order_no) DO UPDATE SET source = excluded.source, acct_hash = excluded.acct_hash, due_at = MAX(billing_lines.due_at, excluded.due_at),
      amount = CASE WHEN ?17 AND NOT EXISTS (SELECT 1 FROM billing_line_basis x WHERE x.line_id = billing_lines.id) AND NOT ${PAYING_SQL("billing_lines")}
        THEN excluded.amount ELSE billing_lines.amount END
    WHERE billing_lines.source = 'buyer' AND excluded.source <> 'buyer' AND billing_lines.paid_at IS NULL AND billing_lines.waived_at IS NULL AND billing_lines.canceled_at IS NULL`)
    .bind(l.hash, c.mode, l.store, l.orderNo, id, String(l.storeName || "").slice(0, 40), String(l.item || "").slice(0, 120), String(l.qty || "").slice(0, 6),
      l.orderAt, l.acctHash || "", String(l.profile || "").slice(0, 80), l.source, fixed != null ? fixed : PRICE_CHECKOUT, c.now, due, l.held || null, b ? 1 : 0);
  const fam = key === "family";
  if (!b && !fam) return [line];
  return [line, env.DB.prepare(`INSERT OR IGNORE INTO billing_line_basis (line_id, basis, basis_from, total) SELECT id, ?2, ?3, ?4 FROM billing_lines
    WHERE key_hash = ?5 AND mode = ?6 AND store = ?7 AND order_no = ?8 AND (id = ?1 OR (source <> 'buyer' AND amount = ?9 AND NOT ${PAYING_SQL("billing_lines")}))`)
    .bind(id, b ? b.basis : 0, fam ? "family" : String(b.from), fam ? "" : String(b.total || "").slice(0, 20), l.hash, c.mode, l.store, l.orderNo, fixed)];
}
const orderNoOf = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40);
// A canceled order: unpaid lines go (free), from an alert (any buyer's line from an alert or the owner) or from the buyer's
// own report (only their own lines: one their FAFO reported, or one the owner added on an account of theirs that was out as a
// slot, as from the bot's log; the owner sees who canceled it and can charge it again). Returns the statement (RETURNING the
// lines' ids).
const cancelStmt = (env, c, store, orderNo, hash) => hash
  ? env.DB.prepare(`UPDATE billing_lines SET canceled_at = ?1, cancel_src = 'buyer' WHERE key_hash = ?2 AND mode = ?3 AND store = ?4 AND order_no = ?5
      AND (source = 'buyer' OR (source = 'owner' AND EXISTS (SELECT 1 FROM billing_accounts a WHERE a.key_hash = ?2 AND a.acct_hash = billing_lines.acct_hash)))
      AND paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL RETURNING id`).bind(c.now, hash, c.mode, store, orderNo)
  : env.DB.prepare(`UPDATE billing_lines SET canceled_at = ?, cancel_src = 'alert' WHERE mode = ? AND store = ? AND order_no = ? AND source IN ('alert', 'owner')
      AND paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL RETURNING id`).bind(c.now, c.mode, store, orderNo);
// A line that stops being owed (canceled, waived, marked paid) while a pay session holds it: that session is expired, so the
// buyer pays the rest in a new one (best effort: if it's paid anyway, the difference is refunded).
async function expireFor(env, c, ids) {
  if (!ids.length) return;
  try {
    const { results } = await env.DB.prepare(`SELECT id, session_id FROM billing_payments WHERE kind = 'pay' AND status = 'open' AND mode = ? AND session_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM json_each(billing_payments.line_ids) j WHERE j.value IN (SELECT value FROM json_each(?)))`).bind(c.mode, JSON.stringify(ids)).all();
    for (const p of results) {
      try {
        const s = await stripe(env, "POST", `/v1/checkout/sessions/${encodeURIComponent(p.session_id)}/expire`);
        if (s.status === "expired") await env.DB.prepare("UPDATE billing_payments SET status = 'expired' WHERE id = ? AND status = 'open'").bind(p.id).run();
      } catch (e) { console.error("billing expire", e && e.message); }
    }
  } catch (e) { console.error("billing expire", e && e.message); }
}

// What a buyer owes: owed (due, overdue and disputed), overdue (never a disputed one), n (lines owed), late (lines overdue).
async function lineTotals(env, c, hash) {
  const r = await env.DB.prepare(`SELECT COALESCE(SUM(amount), 0) AS owed, COUNT(*) AS n,
    COALESCE(SUM(CASE WHEN due_at < ?1 AND NOT ${DISPUTED} THEN amount END), 0) AS overdue, COALESCE(SUM(CASE WHEN due_at < ?1 AND NOT ${DISPUTED} THEN 1 END), 0) AS late
    FROM billing_lines WHERE key_hash = ?2 AND mode = ?3 AND ${OWED}`).bind(c.now, hash, c.mode).first();
  return { owed: r.owed, overdue: r.overdue, n: r.n, late: r.late };
}

// A buyer's billing as GET /billing and the Submit check read it. block: why they can't submit, first that applies (null when
// billing is off for them or they're exempt). A monthly plan is checked with Stripe once a day, once its period has ended,
// and every minute while it waits on a payment (one that failed, a renewal or more slots being paid, a plan being set up),
// so a payment made counts without its webhook; if Stripe doesn't answer, what's kept stands.
async function billingState(env, c, hash) {
  let w = await c.who(hash);
  const out = { on: w.on, mode: c.mode, exempt: w.exempt, family: w.family, tester: w.tester, plan: null, nextPlan: null, sub: null, monthlyOk: false, block: null, owed: 0, overdue: 0, n: 0, late: 0 };
  if (!w.on) return out;
  let s = w.bill && w.bill.sub_id ? (await c.subs(hash)).find((x) => x.sub_id === w.bill.sub_id) : null;
  const waiting = (x) => !w.exempt && !x.ended_at && x.synced_at < c.now - RECONCILE_MS
    && (["past_due", "unpaid", "incomplete", "paused"].includes(x.status) || x.invoice_status === "draft" || x.invoice_status === "open");
  if (s && (w.bill.plan === "monthly" || s.status === "incomplete") && (s.synced_at < c.now - SUB_RESYNC_MS || (s.period_end && s.period_end < c.now) || waiting(s))) {
    try {
      await syncSubscription(env, c, s.sub_id, { timeout: 4000 });
      c.forget(hash); w = await c.who(hash);
      s = w.bill && w.bill.sub_id ? (await c.subs(hash)).find((x) => x.sub_id === w.bill.sub_id) : null;
    } catch (e) { console.error("billing resync", e && e.message); }
  }
  const b = w.bill, live = !!s && !subEnded(s);
  // With the monthly plan no longer offered, a monthly plan whose subscription is gone (or never was) is no plan: they pick
  // pay per checkout, never left waiting on a plan that can't be started.
  const gone = !!b && b.plan === "monthly" && !live && !monthlyOffered(env);
  Object.assign(out, { exempt: w.exempt, family: w.family, plan: b && !gone ? b.plan : null, nextPlan: b && !gone ? b.next_plan : null });
  // Nor is one never paid for (still being set up when the plan went) shown as theirs: an older FAFO (1.9.130 to 1.9.142)
  // would offer only to finish paying for it in Invoice, which /billing/checkout refuses now.
  out.sub = live && !(s.status === "incomplete" && out.plan !== "monthly" && !monthlyOffered(env)) ? subOut(s) : null;
  // Friends and Family pay per checkout with no plan to pick (2026-11-12): never no-plan, and a monthly plan of theirs (paused
  // since they were moved there) never makes them over the limit or past due. Its sub stays, for Cancel.
  if (w.family) Object.assign(out, { plan: "checkout", nextPlan: null });
  out.monthlyOk = out.plan === "monthly" && !!s && (s.status === "active" || s.status === "trialing");
  if (w.exempt) return out;
  Object.assign(out, await lineTotals(env, c, hash));
  if (b && b.dispute_hold) out.block = { reason: "disputed-payment", text: "A payment is disputed with your bank. Contact your seller." };
  else if (out.late) out.block = { reason: "overdue", text: `${plural(out.late, "checkout")} overdue: ${money(out.overdue)}.` };
  else if (out.plan === "monthly" && s && ["past_due", "unpaid", "incomplete", "paused"].includes(s.status) && !s.paused) out.block = { reason: "past-due", text: "Your monthly payment didn't go through." };
  else if (!out.plan && s && s.status === "incomplete" && monthlyOffered(env)) out.block = { reason: "setting-up", text: "Your monthly plan is being set up on Stripe." };
  else if (!out.plan) out.block = { reason: "no-plan", text: "Pick a plan to submit." };
  return out;
}

// The slots a monthly plan gives (10, or 25 with the extra 15) to a license billed on one: while its plan is monthly (whatever
// its subscription's state), and for 30 days after one ended with no plan picked. Null otherwise: Friends and Family and pay
// per checkout keep the limit the owner approved, or the default. With the monthly plan no longer offered (2026-11-12), only
// while its subscription is still going: once it's gone they ask the owner for slots as everyone does, since they can't add
// the extra 15 any more.
async function planSlots(env, hash) {
  if (!billingOn(env)) return null;
  const c = billCtx(env), w = await c.who(hash);
  if (!w.on || w.exempt || w.family || !w.bill || !w.bill.sub_id) return null;
  const s = (await c.subs(hash)).find((x) => x.sub_id === w.bill.sub_id);
  if (!s) return null;
  if (!monthlyOffered(env)) return w.bill.plan === "monthly" && !subEnded(s) ? MONTHLY_SLOTS + EXTRA_SLOTS * s.extras : null;
  return w.bill.plan === "monthly" || (!w.bill.plan && s.ended_at && s.ended_at > c.now - 30 * 86400000) ? MONTHLY_SLOTS + EXTRA_SLOTS * s.extras : null;
}

// ---- own accounts out as slots (recorded whether billing is on or off) ----
// A batch's own accounts, read from its profiles CSVs before assigned accounts are filled in: each row with an email (a store
// login's, or Pokémon Center's checkout email), as its store, profile and the email's hash.
async function slotAccounts(files) {
  const out = [];
  for (const f of files) {
    if (f.kind !== "profiles") continue;
    const rows = parseCsv(f.text), col = (rows[0] || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase()).indexOf("email");
    const store = f.storeKey || storeKeyOfName(f.store);
    if (col < 0 || !store) continue;
    for (const r of rows.slice(1)) {
      const email = String(r[col] || "").trim();
      if (email) out.push({ store, storeName: f.store, profile: String(r[0] || "").slice(0, 80), acct: await acctHash(email) });
    }
  }
  return out;
}
// Written once the batch reached the channel, so nothing needs undoing when it doesn't.
async function recordAccounts(env, hash, batch, rows, now) {
  for (let i = 0; i < rows.length; i += 100) await env.DB.batch(rows.slice(i, i + 100).map((x) => env.DB.prepare(
    "INSERT OR IGNORE INTO billing_accounts (key_hash, store, store_name, profile, acct_hash, batch, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(hash, x.store, x.storeName, x.profile, x.acct, batch, now)));
}
// Pulled slots: an own account's window closes (by the slot's store and profile, else by its email), and a slot on an account
// the owner gave is noted, so orders on it after the pull aren't billed. `x.acct` is that account's row ({store, batch}).
async function pullAccounts(env, hash, slots, now) {
  const stmts = [];
  for (const x of slots) {
    stmts.push(env.DB.prepare("UPDATE billing_accounts SET pulled_at = ? WHERE key_hash = ? AND store_name = ? AND profile = ? AND pulled_at IS NULL").bind(now, hash, x.store, x.profile));
    const store = x.storeKey || storeKeyOfName(x.store);
    if (x.own && store) stmts.push(env.DB.prepare(`UPDATE billing_accounts SET pulled_at = ? WHERE key_hash = ? AND store = ? AND acct_hash = ? AND pulled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM billing_accounts s WHERE s.key_hash = ? AND s.store_name = ? AND s.profile = ? AND s.pulled_at = ?)`).bind(now, hash, store, await acctHash(x.own), hash, x.store, x.profile, now));
    if (x.acct) stmts.push(env.DB.prepare("INSERT OR IGNORE INTO billing_pulled (key_hash, store, profile, batch, pulled_at) VALUES (?, ?, ?, ?, ?)").bind(hash, x.acct.store, x.profile, x.acct.batch, now));
  }
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  if (Math.random() < 0.05) await env.DB.batch([
    env.DB.prepare("DELETE FROM billing_accounts WHERE pulled_at < ?").bind(now - 120 * 86400000),
    env.DB.prepare("DELETE FROM billing_pulled WHERE pulled_at < ?").bind(now - 120 * 86400000)]);
}
// Whether an own account (by its hash) was out as one of this license's slots at that store on that day, among its windows.
const inWindow = (wins, store, acct, d) => wins.some((x) => x.store === store && x.acct_hash === acct && x.sent_at < dayStart(d) + 86400000 + TZ_SLACK_MS
  && (x.pulled_at == null || x.pulled_at >= dayStart(d) - TZ_SLACK_MS));

// A declined batch's own accounts: the lines the buyer's FAFO reported on them, unpaid, come off (cancel_src 'declined',
// so the owner can still Charge again one they did run), unless another batch of theirs had that account out that day.
async function declineLines(env, keyHash, batch) {
  const { results: lines } = await env.DB.prepare(`SELECT id, mode, store, acct_hash, order_at FROM billing_lines WHERE key_hash = ? AND source = 'buyer'
    AND paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL AND acct_hash IN (SELECT acct_hash FROM billing_accounts WHERE key_hash = ? AND batch = ?)`)
    .bind(keyHash, keyHash, batch).all();
  if (!lines.length) return;
  const { results: wins } = await env.DB.prepare(`SELECT store, acct_hash, sent_at, pulled_at FROM billing_accounts WHERE key_hash = ? AND batch <> ?
    AND acct_hash IN (SELECT acct_hash FROM billing_accounts WHERE key_hash = ? AND batch = ?)`).bind(keyHash, batch, keyHash, batch).all();
  const off = lines.filter((l) => !inWindow(wins, l.store, l.acct_hash, l.order_at)), now = Date.now();
  if (!off.length) return;
  await env.DB.batch(off.map((l) => env.DB.prepare("UPDATE billing_lines SET canceled_at = ?, cancel_src = 'declined' WHERE id = ? AND paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL")
    .bind(now, l.id)));
  for (const mode of new Set(off.map((l) => l.mode))) await expireFor(env, { mode }, off.filter((l) => l.mode === mode).map((l) => l.id));
}

// An order alert's line (the owner's FAFO saw an order on an account given to a buyer): placed from the day it was given out
// on (no day before, for billing; by Eastern days, etDayEnd), and not after the buyer pulled that slot, priced on its amount
// before tax (`sub`) or its total (lineBasis). The statements (lineStmt), or null.
async function alertLine(env, c, a, store, orderNo, ev) {
  const d = realDay(ev.at) ? ev.at : day(c.now);
  if (a.assigned_at && a.assigned_at >= etDayEnd(d)) return null;
  const w = await c.who(a.key_hash), ok = await billable(c, w, d);
  if (!ok.ok) return null;
  if ((await c.pulled(a.key_hash)).some((x) => x.store === store && x.profile === (a.profile || "") && x.batch === a.batch && x.pulled_at + TZ_SLACK_MS < dayStart(d))) return null;
  return lineStmt(env, c, { hash: a.key_hash, store, storeName: ev.storeName || a.store_name || store, orderNo, item: ev.item, qty: ev.qty, orderAt: d,
    acctHash: await acctHash(ev.account), profile: a.profile || "", source: "alert", held: ok.held, price: ok.price, basis: lineBasis(ev) });
}
// The owner's FAFO is sending order alerts: noted at most every 5 minutes, for the Billing page (and, with payments off, that
// they are: onSince).
const alertsSeen = (env, lic, now) => billingOn(env) ? env.DB.prepare(`INSERT INTO billing_config (k, v, updated_at) VALUES ('alerts_seen', ?, ?)
  ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at WHERE billing_config.updated_at < ?`).bind(JSON.stringify({ at: now, last4: lic.last4 }), now, now - 5 * 60000).run() : offSeen(env, now);

// ---- POST /submissions: who can send ----
const REFUSAL_WORDS = { "no-plan": () => "they haven't picked a plan", "past-due": () => "their monthly payment didn't go through",
  "setting-up": () => "their monthly plan is still being set up on Stripe", "disputed-payment": () => "a payment is disputed with their bank",
  overdue: (x) => `${plural(x.late, "checkout")} overdue (${money(x.overdue)})`, "over-limit": (x) => `their plan has ${x.slots} slots and they'd have ${x.on} switched on` };
// Billing on for this license and not exempt: a buyer who isn't paid up gets 402 (block), as does a monthly buyer sending
// more slots than their plan has. Nothing is recorded or posted then. The channel hears of a refusal at most every 6 hours.
async function billingGate(env, ctx, lic, b, files) {
  if (!billingOn(env)) return null;
  const c = billCtx(env), w = await c.who(lic.hash);
  if (!w.on || w.exempt) return null;
  await reconcile(env, c, lic.hash);
  const st = await billingState(env, c, lic.hash);
  const on = typeof b.on === "number" && Number.isFinite(b.on) ? Math.max(0, Math.floor(b.on)) : null;
  if (on !== null) await env.DB.prepare(`INSERT INTO billing_people (key_hash, last_on, last_on_at, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (key_hash) DO UPDATE SET last_on = excluded.last_on, last_on_at = excluded.last_on_at, updated_at = excluded.updated_at`).bind(lic.hash, on, c.now, c.now).run();
  let billing = null, error = "";
  if (st.block) { billing = { reason: st.block.reason, due: st.owed, overdue: st.overdue, n: st.n }; error = st.block.text; }
  else if (st.monthlyOk) {
    const rows = files ? files.filter((f) => f.kind === "profiles").reduce((n, f) => n + parseCsv(f.text).length - 1, 0) : Math.floor(Number(b.slots)) || 0;
    const all = on !== null ? Math.max(on, rows) : rows, slots = st.sub.slots;
    if (all > slots) { billing = { reason: "over-limit", slots, on: all }; error = `Your plan has ${slots} slots. Switch ${all - slots} off first.`; }
  }
  if (!billing) return null;
  await env.DB.prepare("INSERT OR IGNORE INTO billing_people (key_hash, updated_at) VALUES (?, ?)").bind(lic.hash, c.now).run();
  const claim = await env.DB.prepare("UPDATE billing_people SET refused_at = ? WHERE key_hash = ? AND (refused_at IS NULL OR refused_at < ?)").bind(c.now, lic.hash, c.now - REFUSE_NOTE_MS).run();
  if (claim.meta && claim.meta.changes) {
    const name = md(String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60) || (lic.username ? "@" + lic.username : `license …${lic.last4}`));
    const n = Math.floor(Number(b.slots)) || 0;
    await billNote(env, `⛔ **${name}** tried to send ${plural(n, "slot")}: ${REFUSAL_WORDS[billing.reason]({ ...st, ...billing })}${on === null ? " · on an older FAFO that can't show why: ask them to restart FAFO or reload app.fafoaco.com" : ""}`);
  }
  return json({ error, billing }, 402, NO_STORE);
}

// ---- reconcile: Stripe's answer without waiting for a webhook ----
// From GET /billing, the Submit check and /billing/checkout, at most every minute per payment: each open session is asked
// about (a paid one is fulfilled, an expired one marked). A monthly plan's lazy check is in billingState. Stripe not
// answering changes nothing.
async function reconcile(env, c, hash) {
  const { results } = await env.DB.prepare("SELECT * FROM billing_payments WHERE key_hash = ? AND mode = ? AND status = 'open' AND session_id IS NOT NULL AND (checked_at IS NULL OR checked_at < ?)")
    .bind(hash, c.mode, c.now - RECONCILE_MS).all();
  for (const p of results) {
    const claim = await env.DB.prepare("UPDATE billing_payments SET checked_at = ? WHERE id = ? AND status = 'open' AND (checked_at IS NULL OR checked_at < ?)").bind(c.now, p.id, c.now - RECONCILE_MS).run();
    if (!(claim.meta && claim.meta.changes)) continue;
    try {
      const s = await stripe(env, "GET", `/v1/checkout/sessions/${encodeURIComponent(p.session_id)}`);
      if (s.status === "complete") await fulfillSession(env, c, s);
      else if (s.status === "expired") await env.DB.prepare("UPDATE billing_payments SET status = 'expired' WHERE id = ? AND status = 'open'").bind(p.id).run();
    } catch (e) { console.error("billing reconcile", e && e.message); }
  }
  c.forget(hash);
}

// ---- fulfilling a paid session ----
// A session Stripe says is done. Monthly: the subscription is synced and the sign-up marked paid. Pay: its lines are marked
// paid (only those still owed, and only by the request that marks the payment paid), and whatever it paid for lines no
// longer owed (canceled, waived or paid another way meanwhile) is refunded. The channel hears once. {kind, state}.
async function fulfillSession(env, c, s) {
  if (typeof s === "string") s = await stripe(env, "GET", `/v1/checkout/sessions/${encodeURIComponent(s)}`);
  const payId = String(s.metadata && s.metadata.fafo_pay || s.client_reference_id || "");
  const row = payId ? await env.DB.prepare("SELECT * FROM billing_payments WHERE id = ?").bind(payId).first() : null;
  const paid = s.payment_status === "paid" || s.payment_status === "no_payment_required";
  if (s.mode === "subscription") {
    if (s.status !== "complete" || !s.subscription) return { kind: "monthly", state: s.status === "expired" ? "expired" : "processing" };
    const sub = await syncSubscription(env, c, typeof s.subscription === "string" ? s.subscription : s.subscription.id);
    if (row && paid) await env.DB.prepare("UPDATE billing_payments SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid'").bind(c.now, row.id).run();
    return { kind: "monthly", state: sub && (sub.status === "active" || sub.status === "trialing") ? "on" : "processing" };
  }
  if (s.status !== "complete" || s.payment_status !== "paid") return { kind: "pay", state: s.status === "expired" ? "expired" : "processing" };
  if (!row || row.kind !== "pay" || row.mode !== c.mode) return { kind: "pay", state: "paid" };
  const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent && s.payment_intent.id || null;
  const name = await billName(env, row.key_hash);
  if (s.amount_total !== row.amount || s.currency !== "usd") {
    const r = await env.DB.prepare("UPDATE billing_payments SET status = 'paid', paid_at = ?, payment_intent = ?, applied = 0 WHERE id = ? AND status <> 'paid' RETURNING id").bind(c.now, pi, row.id).first();
    if (r) await billNote(env, `⚠️ **${name}** paid ${money(s.amount_total || 0)} ${String(s.currency || "").toUpperCase()} on Stripe for an invoice of ${money(row.amount)}: nothing was marked paid. Check it in Stripe.`);
    return { kind: "pay", state: "paid" };
  }
  const [first] = await env.DB.batch([
    env.DB.prepare("UPDATE billing_payments SET status = 'paid', paid_at = ?, payment_intent = ? WHERE id = ? AND status <> 'paid' RETURNING id").bind(c.now, pi, row.id),
    env.DB.prepare(`UPDATE billing_lines SET paid_at = ?1, pay_id = ?2 WHERE id IN (SELECT value FROM json_each(?3)) AND key_hash = ?4 AND paid_at IS NULL AND canceled_at IS NULL
      AND waived_at IS NULL AND EXISTS (SELECT 1 FROM billing_payments p WHERE p.id = ?2 AND p.paid_at = ?1)`).bind(c.now, row.id, row.line_ids, row.key_hash),
  ]);
  const fresh = !!(first.results && first.results.length);
  // What it paid for: the same on every try, since a paid line never changes.
  const got = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS applied, COUNT(*) AS n FROM billing_lines WHERE pay_id = ?").bind(row.id).first();
  const refund = Math.max(0, (s.amount_total || 0) - got.applied);
  await env.DB.prepare("UPDATE billing_payments SET applied = ?, refund = ? WHERE id = ?").bind(got.applied, refund, row.id).run();
  const cur = await env.DB.prepare("SELECT refund_id, refund_err FROM billing_payments WHERE id = ?").bind(row.id).first();
  if (refund > 0 && !cur.refund_id) {
    try {
      if (!pi) throw new Error("no payment to refund");
      const had = await stripe(env, "GET", "/v1/refunds", { payment_intent: pi, limit: 20 });
      const r = (had.data || []).find((x) => x.metadata && x.metadata.fafo_pay === row.id)
        || await stripe(env, "POST", "/v1/refunds", { payment_intent: pi, amount: refund, metadata: { fafo_pay: row.id } }, { idem: `refund:${row.id}` });
      await env.DB.prepare("UPDATE billing_payments SET refund_id = ?, refund_err = NULL WHERE id = ?").bind(r.id, row.id).run();
    } catch (e) {
      console.error("billing refund", e && e.message);
      await env.DB.prepare("UPDATE billing_payments SET refund_err = ? WHERE id = ?").bind(String(e && e.message || "failed").slice(0, 300), row.id).run();
      if (!cur.refund_err) await billNote(env, `⚠️ Couldn't refund ${money(refund)} to **${name}**: refund it in Stripe.`);
    }
  }
  const k = JSON.parse(row.line_ids || "[]").length - got.n;
  if (fresh) await billNote(env, `💳 **${name}** paid ${money(s.amount_total)} for ${plural(got.n, "checkout")}${refund ? ` · refunded ${money(refund)} for ${k} canceled, waived or already paid` : ""}`);
  return { kind: "pay", state: "paid" };
}

// ---- a monthly subscription, as Stripe has it ----
// Kept in billing_subs, whatever its state; then for its license: live (active, trialing) makes it their plan (unless they
// have another live one: the newer is canceled, since Stripe allows two), with held lines it now covers canceled; ended makes
// their plan what they picked for after (pay per checkout) or none, and held lines due. It covers a period only once that
// period's invoice is paid: a renewal is made (and the subscription still active) about an hour before it's charged, and
// that charge can fail. The channel hears of each change once. Returns Stripe's subscription, or null when it's no license's.
async function syncSubscription(env, c, subId, o = {}) {
  const sub = await stripe(env, "GET", `/v1/subscriptions/${encodeURIComponent(subId)}`, { expand: ["latest_invoice"] }, { timeout: o.timeout });
  const cus = typeof sub.customer === "string" ? sub.customer : sub.customer && sub.customer.id;
  let hash = sub.metadata && /^[0-9a-f]{64}$/.test(sub.metadata.fafo_license || "") ? sub.metadata.fafo_license : null;
  if (!hash && cus) { const b = await env.DB.prepare("SELECT key_hash FROM billing WHERE customer_id = ? AND mode = ?").bind(cus, c.mode).first(); hash = b && b.key_hash; }
  if (!hash) return null;
  const prices = await cachedPrices(env, c.mode), items = sub.items && sub.items.data || [];
  const extras = items.filter((i) => i.price && (i.price.lookup_key === LOOKUP_EXTRA || (prices && i.price.id === prices.extra))).reduce((n, i) => n + (i.quantity || 0), 0);
  const ends = items.map((i) => i.current_period_end).filter((x) => x > 0), periodEnd = ends.length ? Math.min(...ends) * 1000 : null;
  const live = sub.status === "active" || sub.status === "trialing", paused = sub.pause_collection ? 1 : 0;
  const ended = subEnded({ status: sub.status, ended_at: sub.ended_at });
  const inv = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice && sub.latest_invoice.id || null;
  const invStatus = sub.latest_invoice && typeof sub.latest_invoice === "object" ? String(sub.latest_invoice.status || "") || null : null;
  const before = await env.DB.prepare("SELECT * FROM billing_subs WHERE sub_id = ?").bind(subId).first();
  // Paid through the end of the period once its invoice is paid (not while it's paused, when Stripe voids them); it never
  // moves on otherwise, and back only to when it ended, if it was ended before then (canceled at once in Stripe).
  await env.DB.prepare(`INSERT INTO billing_subs (sub_id, key_hash, mode, status, cancel_at_end, extras, paused, started_at, paid_through, period_end, ended_at, latest_invoice, invoice_status, synced_at, created_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?14, ?13, ?13)
    ON CONFLICT (sub_id) DO UPDATE SET status = excluded.status, cancel_at_end = excluded.cancel_at_end, extras = excluded.extras, paused = excluded.paused,
      started_at = COALESCE(billing_subs.started_at, excluded.started_at),
      paid_through = CASE WHEN excluded.ended_at IS NOT NULL AND billing_subs.paid_through > excluded.ended_at THEN excluded.ended_at
        WHEN excluded.paid_through IS NULL THEN billing_subs.paid_through WHEN billing_subs.paid_through IS NULL OR excluded.paid_through > billing_subs.paid_through
        THEN excluded.paid_through ELSE billing_subs.paid_through END,
      period_end = excluded.period_end, ended_at = excluded.ended_at, latest_invoice = excluded.latest_invoice, invoice_status = excluded.invoice_status, synced_at = excluded.synced_at`)
    .bind(subId, hash, c.mode, sub.status, sub.cancel_at_period_end ? 1 : 0, extras, paused, live ? Math.min(c.now, sub.start_date ? sub.start_date * 1000 : c.now) : null,
      live && !paused && invStatus === "paid" ? periodEnd : null, periodEnd, ended ? (sub.ended_at ? sub.ended_at * 1000 : c.now) : null, inv, c.now, invStatus).run();
  const row = await env.DB.prepare("SELECT * FROM billing_subs WHERE sub_id = ?").bind(subId).first();
  const b = await env.DB.prepare("SELECT * FROM billing WHERE key_hash = ? AND mode = ?").bind(hash, c.mode).first();
  c.forget(hash);
  const name = () => billName(env, hash);
  if (live) {
    const other = b && b.sub_id && b.sub_id !== subId ? await env.DB.prepare("SELECT * FROM billing_subs WHERE sub_id = ?").bind(b.sub_id).first() : null;
    // (One that was never paid, left being set up, doesn't count: the paid one takes its place.)
    if (other && LIVE_SUB.includes(other.status) && !other.ended_at && other.started_at != null) {
      const gone = await stripe(env, "DELETE", `/v1/subscriptions/${encodeURIComponent(subId)}`, null, { idem: `dupcancel:${subId}` });
      // It never covered anything: canceled before anyone could use it.
      await env.DB.prepare("UPDATE billing_subs SET status = ?, ended_at = ?, started_at = NULL, paid_through = NULL WHERE sub_id = ?").bind(gone.status || "canceled", c.now, subId).run();
      if (await env.DB.prepare("UPDATE billing_subs SET told = 'dup' WHERE sub_id = ? AND told IS NOT 'dup' RETURNING sub_id").bind(subId).first())
        await billNote(env, `⚠️ **${await name()}** paid for a second monthly plan; it was canceled. Refund its first payment in Stripe.`);
      return gone;
    }
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO billing (key_hash, mode, plan, plan_at, customer_id, sub_id, updated_at) VALUES (?1, ?2, 'monthly', ?3, ?4, ?5, ?3)
        ON CONFLICT (key_hash, mode) DO UPDATE SET sub_id = excluded.sub_id, plan = 'monthly', plan_at = CASE WHEN billing.plan = 'monthly' THEN billing.plan_at ELSE excluded.plan_at END,
          next_plan = CASE WHEN billing.plan = 'monthly' THEN billing.next_plan ELSE NULL END, customer_id = COALESCE(billing.customer_id, excluded.customer_id), updated_at = excluded.updated_at`)
        .bind(hash, c.mode, c.now, cus || null, subId),
      env.DB.prepare("UPDATE billing_lines SET canceled_at = ?, cancel_src = 'covered' WHERE held_sub = ? AND paid_at IS NULL AND canceled_at IS NULL AND order_at <= ?")
        .bind(c.now, subId, day((row.paid_through || 0) + TZ_SLACK_MS)),
    ]);
  } else if (!ended && !(b && b.sub_id === subId)) {
    // Not paid up yet (being set up) or any more: theirs while they have no other, so Invoice can say so and offer its invoice.
    await env.DB.prepare(`INSERT INTO billing (key_hash, mode, customer_id, sub_id, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (key_hash, mode) DO UPDATE SET sub_id = excluded.sub_id, customer_id = COALESCE(billing.customer_id, excluded.customer_id), updated_at = excluded.updated_at
      WHERE billing.sub_id IS NULL OR NOT EXISTS (SELECT 1 FROM billing_subs s WHERE s.sub_id = billing.sub_id AND s.status IN ('${LIVE_SUB.join("', '")}') AND s.ended_at IS NULL)`)
      .bind(hash, c.mode, cus || null, subId, c.now).run();
  } else if (ended && b && b.sub_id === subId) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE billing SET plan = CASE WHEN next_plan = 'checkout' THEN 'checkout' ELSE NULL END, plan_at = ?1, next_plan = NULL, updated_at = ?1
        WHERE key_hash = ?2 AND mode = ?3 AND sub_id = ?4 AND plan = 'monthly'`).bind(c.now, hash, c.mode, subId),
      env.DB.prepare("UPDATE billing_lines SET held_sub = NULL, due_at = MAX(due_at, ?) WHERE held_sub = ? AND paid_at IS NULL AND canceled_at IS NULL").bind(dueNow(c.now), subId),
    ]);
  }
  // The channel, once per change (told is claimed): started, more or fewer slots, set to end, payment failed, ended.
  const told = `${row.status}:${row.extras}:${row.cancel_at_end}`, was = before && before.told || "", [ws, wx, wc] = was.split(":");
  if (was !== "dup" && told !== was && await env.DB.prepare("UPDATE billing_subs SET told = ? WHERE sub_id = ? AND told IS NOT ? RETURNING sub_id").bind(told, subId, told).first()) {
    const slots = MONTHLY_SLOTS + EXTRA_SLOTS * row.extras, wasLive = ws === "active" || ws === "trialing";
    const out = async () => { const p = await env.DB.prepare("SELECT last_on FROM billing_people WHERE key_hash = ?").bind(hash).first(); return p && p.last_on != null ? ` · about ${plural(p.last_on, "slot")} out` : ""; };
    let msg = "";
    if (live && !wasLive && ws !== "past_due" && ws !== "unpaid") msg = `🗓️ **${await name()}** started the monthly plan (${slots} slots)`;
    else if (live && wasLive && String(row.extras) !== wx) msg = `🗓️ **${await name()}**'s monthly plan is now ${slots} slots`;
    else if (live && wasLive && row.cancel_at_end && wc !== "1") msg = `🗓️ **${await name()}**'s monthly plan will end <t:${Math.floor((row.period_end || c.now) / 1000)}:D>`;
    else if ((row.status === "past_due" || row.status === "unpaid") && !ended && ws !== "past_due" && ws !== "unpaid") msg = `⚠️ **${await name()}**'s monthly payment failed${await out()}`;
    else if (ended && row.started_at && b && b.sub_id === subId) {
      const pl = await env.DB.prepare("SELECT plan FROM billing WHERE key_hash = ? AND mode = ?").bind(hash, c.mode).first();
      msg = `🗓️ **${await name()}**'s monthly plan ended · ${pl && pl.plan === "checkout" ? "pay per checkout" : "no plan"}${await out()}`;
    }
    if (msg) await billNote(env, msg);
  }
  return sub;
}

// Stripe's ids for the monthly plan's prices, kept per mode; made the first time they're needed (products with fixed ids,
// prices found again by their lookup keys). `n`: made again after Stripe said it no longer has them (a new idempotency key,
// or Stripe would answer with the one that's gone).
async function cachedPrices(env, mode) {
  const row = await env.DB.prepare("SELECT v FROM billing_config WHERE k = ?").bind("prices:" + mode).first();
  try { const v = row && JSON.parse(row.v); return v && v.base && v.extra ? v : null; } catch { return null; }
}
async function ensurePrices(env, c, call, n = 0) {
  const kept = await cachedPrices(env, c.mode);
  if (kept) return kept;
  const list = await call("GET", "/v1/prices", { lookup_keys: [LOOKUP_BASE, LOOKUP_EXTRA], limit: 10 });
  const found = Object.fromEntries((list.data || []).map((p) => [p.lookup_key, p.id]));
  const make = async (lookup, product, name, amount) => {
    try { await call("POST", "/v1/products", { id: product, name }); }
    catch (e) { if (!(e instanceof StripeError && e.code === "resource_already_exists")) throw e; }
    return (await call("POST", "/v1/prices", { product, unit_amount: amount, currency: "usd", recurring: { interval: "month" }, lookup_key: lookup }, { idem: `price:${c.mode}:${lookup}${n ? ":" + n : ""}` })).id;
  };
  const v = { base: found[LOOKUP_BASE] || await make(LOOKUP_BASE, PRODUCT_BASE, "FAFO monthly plan (10 slots)", PRICE_MONTHLY),
    extra: found[LOOKUP_EXTRA] || await make(LOOKUP_EXTRA, PRODUCT_EXTRA, "FAFO extra 15 slots", PRICE_EXTRA) };
  await env.DB.prepare("INSERT INTO billing_config (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at")
    .bind("prices:" + c.mode, JSON.stringify(v), c.now).run();
  return v;
}
const dropPrices = (env, mode) => env.DB.prepare("DELETE FROM billing_config WHERE k = ?").bind("prices:" + mode).run();
// One Stripe customer per license and mode, made the first time it's needed (`n` as for ensurePrices).
async function customerFor(env, c, lic, call, n = 0) {
  const b = await env.DB.prepare("SELECT customer_id FROM billing WHERE key_hash = ? AND mode = ?").bind(lic.hash, c.mode).first();
  if (b && b.customer_id) return b.customer_id;
  const cus = await call("POST", "/v1/customers", { name: lic.username || `License …${lic.last4}`, metadata: { fafo_license: lic.hash } }, { idem: `cus:${c.mode}:${lic.hash}${n ? ":" + n : ""}` });
  await env.DB.prepare(`INSERT INTO billing (key_hash, mode, customer_id, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (key_hash, mode) DO UPDATE SET customer_id = COALESCE(billing.customer_id, excluded.customer_id), updated_at = excluded.updated_at`).bind(lic.hash, c.mode, cus.id, c.now).run();
  return (await env.DB.prepare("SELECT customer_id FROM billing WHERE key_hash = ? AND mode = ?").bind(lic.hash, c.mode).first()).customer_id;
}
const dropCustomer = (env, c, hash) => env.DB.prepare("UPDATE billing SET customer_id = NULL WHERE key_hash = ? AND mode = ?").bind(hash, c.mode).run();
// A customer or price Stripe no longer has (deleted in the Dashboard, or with a sandbox's test data) is made again, once:
// `fn(n)` with n = 0, then 1 after the one that's gone is forgotten.
async function remade(env, c, hash, fn) {
  try { return await fn(0); }
  catch (e) {
    if (missing(e, "customer")) await dropCustomer(env, c, hash);
    else if (missing(e, "price")) await dropPrices(env, c.mode);
    else throw e;
    return fn(1);
  }
}

// ---- buyer routes ----
// The license as premiumGet reads it (one look at each list): a key not in this database while the list of keys made by hand
// can't be read is unknown (503, so the page keeps its last answer), not refused.
async function billingLicense(request, env) {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") || "");
  const norm = m ? m[1].toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (!/^PVLT[A-Z0-9]{16}$/.test(norm)) return { error: json({ error: "license not recognized" }, 401, NO_STORE) };
  const hash = await keyHash(norm);
  const row = await env.DB.prepare("SELECT discord_id, username, revoked_at FROM licenses WHERE key_hash = ?").bind(hash).first();
  const on = row ? !row.revoked_at : await ghListHas(env, hash);
  if (on === null) return { error: json({ error: "the list of keys made by hand can't be read just now" }, 503, NO_STORE) };
  if (!on) return { error: json({ error: "license not recognized" }, 401, NO_STORE) };
  return { lic: { hash, last4: norm.slice(-4), discordId: row ? row.discord_id : null, username: row ? row.username : null } };
}
// dueDays: what pages 1.9.130 to 1.9.143 say a checkout is due after ("3 days"; they need a number). From 2026-11-12 it's
// dueRule "sunday": by the end of the Sunday after it, in dueTz (page 1.9.144+ says so; each line's dueAt is that instant).
// tiers (2026-11-16, page 1.9.154+): the price by the order's amount before tax, [{below, price}] in cents, the last with
// below null; unknown: the price when an order's amount isn't known (the Billing page's box), which checkout also is for
// anyone but Friends and Family, for pages before 1.9.154.
const PRICES = { checkout: PRICE_CHECKOUT, monthly: PRICE_MONTHLY, extra: PRICE_EXTRA, monthlySlots: MONTHLY_SLOTS, extraSlots: EXTRA_SLOTS, extraMax: EXTRA_MAX, dueDays: 3,
  dueRule: "sunday", dueTz: DUE_TZ };
const tiersOut = () => PRICE_TIERS.map((t) => ({ below: t.below, price: t.price }));
// The plans a buyer can pick (page 1.9.143+ reads it; an answer without it is read as both, as before). Friends and Family
// have none to pick: they pay per checkout.
const plansOf = (env, w) => monthlyOffered(env) && !(w && w.family) ? ["checkout", "monthly"] : ["checkout"];
// GET /billing's answer: the plan, the invoice (lines still owed, held or disputed, and the rest from the last 60 days, newest
// first), what's owed, the last day's payments, and which of their own accounts their FAFO should report checkouts on (those
// out as slots in the last 45 days, from the earliest day one was). family: Friends and Family, whose price per checkout
// (prices.checkout, their own; prices.family is that price for anyone) is always $5 (PRICE_FAMILY), whatever the amount.
// Everyone else's checkouts take their tier (prices.tiers) by the amount each line was priced on (basis, basisFrom: from
// billing_line_basis), or prices.unknown when it wasn't known (both null). A Friends and Family line's basisFrom is "family",
// its basis the amount kept for information, or null when none was known; basisTotal is only for "total".
async function billingBody(env, c, lic) {
  const st = await billingState(env, c, lic.hash);
  if (!st.on) return { on: false };
  const w = await c.who(lic.hash), family = w.famPrice, unknown = await checkoutPrice(env);
  const out = { on: true, mode: c.mode, exempt: st.exempt, family: !!st.family, plan: st.plan, nextPlan: st.nextPlan, block: st.block, now: c.now, plans: plansOf(env, st),
    prices: { ...PRICES, checkout: st.family ? family : unknown, family, tiers: tiersOut(), unknown }, sub: st.sub, lines: [], owed: 0, overdue: 0, paid30: 0, payments: [], report: null };
  if (st.exempt) return out;
  const [lines, paid, pays, wins] = await env.DB.batch([
    env.DB.prepare(`SELECT l.*, b.basis AS basis, b.basis_from AS basis_from, b.total AS basis_total FROM billing_lines l LEFT JOIN billing_line_basis b ON b.line_id = l.id
      WHERE l.key_hash = ? AND l.mode = ? AND ((l.paid_at IS NULL AND l.canceled_at IS NULL AND l.waived_at IS NULL) OR l.created_at > ?)
      ORDER BY (l.paid_at IS NULL AND l.canceled_at IS NULL AND l.waived_at IS NULL) DESC, l.created_at DESC LIMIT 300`).bind(lic.hash, c.mode, c.now - 60 * 86400000),
    env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM billing_lines WHERE key_hash = ? AND mode = ? AND paid_at > ?").bind(lic.hash, c.mode, c.now - 30 * 86400000),
    env.DB.prepare("SELECT id, kind, status, amount, refund FROM billing_payments WHERE key_hash = ? AND mode = ? AND created_at > ? ORDER BY created_at DESC LIMIT 20").bind(lic.hash, c.mode, c.now - 86400000),
    env.DB.prepare("SELECT acct_hash, MIN(sent_at) AS first FROM billing_accounts WHERE key_hash = ? AND (pulled_at IS NULL OR pulled_at > ?) GROUP BY acct_hash").bind(lic.hash, c.now - 45 * 86400000),
  ]);
  out.lines = lines.results.sort((a, b) => b.created_at - a.created_at).map((l) => {
    const state = lineState(l, c.now);
    return { id: l.id, store: l.store, storeName: l.store_name, orderNo: l.order_no, item: l.item, qty: l.qty, orderAt: l.order_at, source: l.source, amount: l.amount,
      createdAt: l.created_at, dueAt: l.due_at, state, paidAt: l.paid_at, acctHash: l.acct_hash, profile: l.profile,
      disputable: l.source === "buyer" && !l.dispute_at && (state === "due" || state === "overdue"),
      basis: l.basis ? l.basis : null, basisFrom: l.basis_from == null ? null : l.basis_from,
      basisTotal: l.basis_from !== "total" || !l.basis || !l.basis_total ? null : l.basis_total };
  });
  Object.assign(out, { owed: st.owed, overdue: st.overdue, paid30: paid.results[0].s, payments: pays.results });
  // Not from before billing came on (or on again), nor from before the owner charged them, nor, for Friends and Family, from
  // the Eastern day they were charged from or before (family_from, as billable): none of those are billed.
  if (wins.results.length) {
    const from = Math.max(await c.from(), chargeFrom(c, w.person)) + TZ_SLACK_MS, fam = w.family ? dayStart(addDays(etDay(await c.famFrom()), 1)) : 0;
    out.report = { from: day(Math.max(c.now - 45 * 86400000, Math.min(...wins.results.map((x) => x.first)) - TZ_SLACK_MS, from, fam)), accts: wins.results.map((x) => x.acct_hash) };
  }
  return out;
}

async function billingGet(request, env) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  if (!billingOn(env)) {
    await offSeen(env, Date.now()).catch((e) => console.error("billing", e));
    return json({ on: false }, 200, NO_STORE);
  }
  const c = billCtx(env), w = await c.who(lic.hash);
  if (!w.on) return json({ on: false }, 200, NO_STORE);
  // When their FAFO last asked (the Billing page tells an older FAFO apart), once a day.
  await env.DB.prepare(`INSERT INTO billing_people (key_hash, seen_at, updated_at) VALUES (?1, ?2, ?2) ON CONFLICT (key_hash) DO UPDATE SET seen_at = excluded.seen_at
    WHERE billing_people.seen_at IS NULL OR billing_people.seen_at < ?3`).bind(lic.hash, c.now, c.now - 86400000).run();
  if (!w.exempt) await reconcile(env, c, lic.hash);
  return json(await billingBody(env, c, lic), 200, NO_STORE);
}

// Billing on for this license, and not exempt (Friends and Family come through: they pay, and can cancel a plan paused for
// them): {c, w}, or the answer to give.
async function billingBuyer(env, lic) {
  const c = billCtx(env), w = await c.who(lic.hash);
  if (!c.on || !w.on) return { error: json({ error: "Your seller doesn't take payments here.", on: false }, 409, NO_STORE) };
  if (w.exempt) return { error: json({ error: "Your seller doesn't charge you.", exempt: w.exempt }, 409, NO_STORE) };
  return { c, w };
}
const readBody = async (request, max) => {
  const text = await request.text();
  if (text.length > max) return null;
  try { return JSON.parse(text) || {}; } catch { return {}; }
};
const liveSubOf = async (env, c, w) => {
  const s = w.bill && w.bill.sub_id ? (await c.subs(w.hash)).find((x) => x.sub_id === w.bill.sub_id) : null;
  return s && !subEnded(s) ? s : null;
};

// POST /billing/plan {plan:"checkout"}: pay per checkout. From a monthly plan: one that's paid up ends at its period's end
// and they pay per checkout after; one that isn't paid up is canceled now. Stripe saying no changes nothing.
async function billingPlan(request, env) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  const b = await readBody(request, 2000);
  if (!b) return json({ error: "too large" }, 413, NO_STORE);
  // (The monthly plan was only ever started through Stripe: /billing/checkout.)
  if (b.plan === "monthly" && !monthlyOffered(env)) return json({ error: NO_MONTHLY }, 409, NO_STORE);
  if (b.plan !== "checkout") return json({ error: "plan" }, 400, NO_STORE);
  const g = await billingBuyer(env, lic);
  if (g.error) return g.error;
  const { c, w } = g;
  let message = "";
  // A monthly plan with no subscription left, which billingState reads as none while the plan isn't offered: pay per
  // checkout takes its place whatever it was set to end into.
  let gone = false;
  try {
    const s = w.bill && w.bill.plan === "monthly" ? await liveSubOf(env, c, w) : null;
    gone = !s && !!w.bill && w.bill.plan === "monthly" && !monthlyOffered(env);
    if (s) {
      const sub = await syncSubscription(env, c, s.sub_id);
      const now = await env.DB.prepare("SELECT * FROM billing_subs WHERE sub_id = ?").bind(s.sub_id).first();
      if (sub && (now.status === "active" || now.status === "trialing")) {
        if (!now.cancel_at_end) await stripe(env, "POST", `/v1/subscriptions/${encodeURIComponent(s.sub_id)}`, { cancel_at_period_end: true });
        await env.DB.prepare("UPDATE billing SET next_plan = 'checkout', updated_at = ? WHERE key_hash = ? AND mode = ?").bind(c.now, lic.hash, c.mode).run();
        await syncSubscription(env, c, s.sub_id);
        message = `Your monthly plan ends ${day(now.period_end || c.now)}; after that you pay per checkout.`;
      } else if (sub && !subEnded(now)) {
        await stripe(env, "DELETE", `/v1/subscriptions/${encodeURIComponent(s.sub_id)}`, null, { idem: `subcancel:${s.sub_id}` });
        // What it ends into, before it's synced (which tells the channel).
        await env.DB.prepare("UPDATE billing SET next_plan = 'checkout', updated_at = ? WHERE key_hash = ? AND mode = ?").bind(c.now, lic.hash, c.mode).run();
        await syncSubscription(env, c, s.sub_id);
      }
    }
  } catch (e) {
    if (e instanceof StripeError) { console.error("billing plan", e.message); return stripeFail(e); }
    throw e;
  }
  // Pay per checkout now, unless a paid-up monthly plan runs to its end first.
  await env.DB.prepare(`INSERT INTO billing (key_hash, mode, plan, plan_at, updated_at) VALUES (?1, ?2, 'checkout', ?3, ?3)
    ON CONFLICT (key_hash, mode) DO UPDATE SET plan = 'checkout', plan_at = CASE WHEN billing.plan = 'checkout' THEN billing.plan_at ELSE excluded.plan_at END, next_plan = NULL, updated_at = excluded.updated_at
    WHERE billing.plan IS NULL OR billing.plan = 'checkout' OR (billing.next_plan IS NULL AND NOT EXISTS (SELECT 1 FROM billing_subs s WHERE s.sub_id = billing.sub_id AND s.status IN ('active', 'trialing')))
      OR ?4`)
    .bind(lic.hash, c.mode, c.now, gone ? 1 : 0).run();
  return json({ ...(await billingBody(env, billCtx(env), lic)), ...(message ? { message } : {}) }, 200, NO_STORE);
}

// POST /billing/checkouts {orders:[{account, store, orderNo, at, stage, item?, qty?, sub?, total?}]}: orders on the buyer's own
// accounts that their FAFO found (1.9.130+). Placed: a line, if that account was out as one of their slots at that store on
// that day, priced on its amount before tax (`sub`) or its total (page 1.9.154+; lineBasis), else at the price when the
// amount isn't known. Canceled: their reported line goes, if unpaid. Placed ones before canceled ones; the same report again
// adds nothing.
async function billingCheckouts(request, env, ctx) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  const b = await readBody(request, 200_000);
  if (!b) return json({ error: "too large" }, 413, NO_STORE);
  const list = Array.isArray(b.orders) ? b.orders : null;
  if (!list || !list.length || list.length > 200) return json({ error: "orders" }, 400, NO_STORE);
  const none = { ok: true, added: 0, canceled: 0, ignored: list.length };
  if (!billingOn(env)) return json(none, 200, NO_STORE);
  const c = billCtx(env), w = await c.who(lic.hash);
  if (!w.on || w.exempt) return json(none, 200, NO_STORE);
  if (!(await billCount(env, lic.hash, "report", REPORTS_PER_HOUR, 3600 * 1000, c.now))) return json({ error: "too many reports this hour" }, 429, NO_STORE);
  const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const orders = [];
  let ignored = 0, added = 0, canceled = 0, capped = false;
  for (const o of list) {
    const x = { account: clip(o && o.account, 120).toLowerCase(), store: clip(o && o.store, 64), orderNo: orderNoOf(o && o.orderNo), at: String(o && o.at || ""),
      stage: o && o.stage, item: clip(o && o.item, 120), qty: clip(o && o.qty, 6), sub: clip(o && o.sub, 20), total: clip(o && o.total, 20) };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.account) || !STORE_KEY.test(x.store) || !x.orderNo || !realDay(x.at) || (x.stage !== "placed" && x.stage !== "canceled")) ignored++;
    else orders.push(x);
  }
  const [today, wins] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM billing_lines WHERE key_hash = ? AND mode = ? AND source = 'buyer' AND created_at > ?").bind(lic.hash, c.mode, c.now - 86400000),
    env.DB.prepare("SELECT store, acct_hash, sent_at, pulled_at FROM billing_accounts WHERE key_hash = ?").bind(lic.hash),
  ]);
  // An order the owner sent them (Send to buyer) is never billed, also when their FAFO took its forwarded email for an order of
  // its own (a page before 1.9.139, which didn't know a forward's note). From 1.9.164 alert_details also has orders alerted on an
  // account given to them, with their tracking: never a checkout of their own (those are fromSeller, and billed by the alert).
  const nos = JSON.stringify([...new Set(orders.filter((o) => o.stage === "placed").map((o) => o.orderNo))]);
  const shared = new Set(nos !== "[]" ? (await env.DB.prepare(`SELECT store, order_no FROM alert_details WHERE key_hash = ?1 AND order_no IN (SELECT value FROM json_each(?2))
    UNION SELECT store, order_no FROM alert_accounts WHERE key_hash = ?1 AND order_no IN (SELECT value FROM json_each(?2))`).bind(lic.hash, nos).all()).results.map((r) => r.store + "|" + r.order_no) : []);
  const placed = [];
  for (const x of orders.filter((o) => o.stage === "placed")) {
    if (shared.has(x.store + "|" + x.orderNo)) { ignored++; continue; }
    const acct = await acctHash(x.account), ok = await billable(c, w, x.at);
    if (ok.ok && inWindow(wins.results, x.store, acct, x.at)) placed.push({ x, acct, ok }); else ignored++;
  }
  // New ones only count toward the day's limit (the same report again is common).
  const had = new Set(placed.length ? (await env.DB.prepare("SELECT store, order_no FROM billing_lines WHERE key_hash = ? AND mode = ? AND order_no IN (SELECT value FROM json_each(?))")
    .bind(lic.hash, c.mode, JSON.stringify(placed.map((p) => p.x.orderNo))).all()).results.map((r) => r.store + "|" + r.order_no) : []);
  let room = BUYER_LINES_PER_DAY - today.results[0].n;
  const adds = [];
  for (const { x, acct, ok } of placed) {
    const k = x.store + "|" + x.orderNo;
    if (had.has(k)) { ignored++; continue; }
    had.add(k);
    if (room <= 0) { capped = true; ignored++; continue; }
    room--;
    adds.push(lineStmt(env, c, { hash: lic.hash, store: x.store, storeName: accountStoreName(x.store), orderNo: x.orderNo, item: x.item, qty: x.qty, orderAt: x.at,
      acctHash: acct, profile: "", source: "buyer", held: ok.held, price: ok.price, basis: lineBasis(x) }));
  }
  // One batch for every line and its basis; each line's own INSERT (the first of its statements) says whether it went in.
  const res = adds.length ? await env.DB.batch(adds.flat()) : [];
  for (let i = 0, at = 0; i < adds.length; at += adds[i].length, i++) if (res[at].meta && res[at].meta.changes) added++; else ignored++;
  const cancels = orders.filter((o) => o.stage === "canceled"), gone = [];
  (cancels.length ? await env.DB.batch(cancels.map((x) => cancelStmt(env, c, x.store, x.orderNo, lic.hash))) : []).forEach((r) => {
    const ids = (r.results || []).map((x) => x.id);
    if (ids.length) { canceled += ids.length; gone.push(...ids); } else ignored++;
  });
  if (gone.length) ctx.waitUntil(expireFor(env, c, gone));
  if (capped) {
    await env.DB.prepare("INSERT OR IGNORE INTO billing_people (key_hash, updated_at) VALUES (?, ?)").bind(lic.hash, c.now).run();
    if ((await env.DB.prepare("UPDATE billing_people SET note_at = ? WHERE key_hash = ? AND (note_at IS NULL OR note_at < ?)").bind(c.now, lic.hash, c.now - 86400000).run()).meta.changes)
      await billNote(env, `⚠️ **${await billName(env, lic.hash)}**'s FAFO reported more than ${BUYER_LINES_PER_DAY} checkouts on their own accounts today; the rest weren't added. Add any that should be from the Billing page.`);
  }
  return json({ ok: true, added, canceled, ignored }, 200, NO_STORE);
}

// POST /billing/checkout {kind, extras?, on?, web?, then?}: whatever needs Stripe. pay: a Checkout session for what's owed
// (one at a time; the same one again while it's good). monthly: a Checkout session for the plan. extras: add or remove the
// extra 15 slots. cancel / resume: a monthly plan set to end at its period's end, or not. invoice: the open invoice of a
// plan whose payment failed. {url} to open, or GET /billing's answer. `web` (the web version's address) sends the buyer back
// there after Stripe.
async function billingCheckout(request, env, ctx, url) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  const b = await readBody(request, 4000);
  if (!b) return json({ error: "too large" }, 413, NO_STORE);
  const kind = String(b.kind || "");
  if (!["pay", "monthly", "extras", "cancel", "resume", "invoice"].includes(kind)) return json({ error: "kind" }, 400, NO_STORE);
  const g = await billingBuyer(env, lic);
  if (g.error) return g.error;
  // Friends and Family have no plan to pick (2026-11-12): they pay per checkout, so no monthly plan or its extra slots.
  if ((kind === "monthly" || kind === "extras") && g.w.family) return json({ error: "Friends and Family pay per checkout." }, 409, NO_STORE);
  // The monthly plan no longer offered (2026-11-12): nothing starts or grows one, nor keeps one set to end going. Cancel and
  // paying a failed invoice still work for a subscription that's still going.
  if ((kind === "monthly" || kind === "extras" || kind === "resume") && !monthlyOffered(env)) return json({ error: NO_MONTHLY }, 409, NO_STORE);
  const { c } = g;
  const web = WEB_APPS.indexOf(String(b.web || "")), back = web >= 0 ? `&w=${web}` : "";
  const on = typeof b.on === "number" && Number.isFinite(b.on) ? Math.max(0, Math.floor(b.on)) : null;
  await reconcile(env, c, lic.hash);
  // Only calls that reach Stripe count toward the hour's limit (once per request).
  let counted = false;
  const call = async (...a) => {
    if (!counted) { if (!(await billCount(env, lic.hash, "stripe", STRIPE_CALLS_PER_HOUR, 3600 * 1000, c.now))) throw new BillLimit(); counted = true; }
    return stripe(env, ...a);
  };
  const body = async (status = 200, extra = {}) => json({ ...(await billingBody(env, billCtx(env), lic)), ...extra }, status, NO_STORE);
  const redirect = { success_url: `${url.origin}/billing/done?s={CHECKOUT_SESSION_ID}${back}`, cancel_url: `${url.origin}/billing/done?c=1${back}`, expires_at: Math.floor(c.now / 1000) + SESSION_TTL_S };
  try {
    const w = await c.who(lic.hash);
    if (kind === "pay" || kind === "monthly") {
      const extras = kind === "monthly" ? Math.floor(Number(b.extras)) || 0 : 0;
      let lines = [], want = "";
      if (kind === "pay") {
        const owed = () => env.DB.prepare(`SELECT id, store, store_name, order_no, amount FROM billing_lines WHERE key_hash = ? AND mode = ? AND ${OWED} AND NOT ${DISPUTED} ORDER BY created_at LIMIT 300`)
          .bind(lic.hash, c.mode).all().then((r) => r.results);
        lines = await owed();
        if (!lines.length) return body(409, { error: "Nothing to pay" });
        // A session already open: paid meanwhile (fulfilled, then what's left), still going through, still good for the same
        // lines (its link again), or replaced (expired first).
        const old = await openPayment(env, c, lic.hash, "pay");
        if (old && old.session_id) {
          const r = await settleOpen(env, c, old, call, (s) => old.line_ids === JSON.stringify(lines.map((l) => l.id)) && s.expires_at * 1000 - c.now > 5 * 60000);
          if (r.reuse) return json({ url: old.url, pay: old.id, amount: old.amount, n: lines.length }, 200, NO_STORE);
          if (r.busy) return json({ error: "Your last payment is still going through." }, 409, NO_STORE);
          if (r.paid) { lines = await owed(); if (!lines.length) return body(409, { error: "Nothing to pay" }); }
        } else if (old) return json({ error: "Try again in a moment." }, 409, NO_STORE);
        want = JSON.stringify(lines.map((l) => l.id));
      } else {
        if (on === null) return json({ error: "on" }, 400, NO_STORE);
        if (extras < 0 || extras > EXTRA_MAX) return json({ error: "extras" }, 400, NO_STORE);
        const slots = MONTHLY_SLOTS + EXTRA_SLOTS * extras;
        if (on > slots) return json({ error: `You have ${on} slots switched on; this plan covers ${slots}. Switch ${on - slots} off on Submit first.`, on, slots }, 409, NO_STORE);
        const subs = await remade(env, c, lic.hash, async (n) => call("GET", "/v1/subscriptions", { customer: await customerFor(env, c, lic, call, n), status: "all", limit: 20 }));
        const have = (subs.data || []).find((s) => s.status !== "canceled" && s.status !== "incomplete_expired");
        if (have) { await syncSubscription(env, c, have.id); return body(409, { error: "You already have a monthly plan." }); }
        const old = await openPayment(env, c, lic.hash, "monthly");
        if (old && old.session_id) {
          const r = await settleOpen(env, c, old, call, (s) => old.extras === extras && s.expires_at * 1000 - c.now > 5 * 60000);
          if (r.reuse) return json({ url: old.url, pay: old.id }, 200, NO_STORE);
          if (r.busy || r.paid) return body(409, { error: "Your monthly plan is being set up on Stripe." });
        } else if (old) return json({ error: "Try again in a moment." }, 409, NO_STORE);
      }
      // Claimed before Stripe is asked: a second request meanwhile gets this one's link (one open per kind, by the index).
      const id = randomId(12), amount = kind === "pay" ? lines.reduce((n, l) => n + l.amount, 0) : PRICE_MONTHLY + PRICE_EXTRA * extras;
      const ins = await env.DB.prepare(`INSERT OR IGNORE INTO billing_payments (id, key_hash, mode, kind, extras, line_ids, amount, status, web, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`)
        .bind(id, lic.hash, c.mode, kind, extras, kind === "pay" ? want : "[]", amount, web >= 0 ? web : null, c.now).run();
      if (!(ins.meta && ins.meta.changes)) {
        const win = await openPayment(env, c, lic.hash, kind);
        return win && win.url ? json({ url: win.url, pay: win.id, ...(kind === "pay" ? { amount: win.amount, n: JSON.parse(win.line_ids).length } : {}) }, 200, NO_STORE)
          : json({ error: "Try again in a moment." }, 409, NO_STORE);
      }
      if (kind === "pay") {
        // The claim holds its lines from here on (PAYING_SQL), but a take-over could re-price one of them (lineStmt: a report
        // with no amount, while no pay session held it) between the read above and the claim, or one could stop being owed:
        // read them again by the claim's own line_ids, and charge only what the claim holds. Anything else (an amount that
        // moved, a line gone, canceled, paid or disputed meanwhile) lets the claim go and asks the buyer to try again, on
        // their invoice as it is now (the second review).
        const held = await env.DB.prepare(`SELECT id, store, store_name, order_no, amount FROM billing_lines WHERE key_hash = ? AND mode = ? AND ${OWED} AND NOT ${DISPUTED}
          AND id IN (SELECT value FROM json_each((SELECT line_ids FROM billing_payments WHERE id = ?)))`).bind(lic.hash, c.mode, id).all().then((r) => r.results);
        const was = new Map(lines.map((l) => [l.id, l.amount]));
        if (held.length !== lines.length || held.some((l) => was.get(l.id) !== l.amount) || held.reduce((n, l) => n + l.amount, 0) !== amount) {
          await env.DB.prepare("UPDATE billing_payments SET status = 'failed' WHERE id = ? AND status = 'open' AND session_id IS NULL").bind(id).run();
          return body(409, { error: "Your invoice just changed. Try again." });
        }
        const order = new Map(lines.map((l, i) => [l.id, i]));
        lines = held.sort((x, y) => order.get(x.id) - order.get(y.id));
      }
      try {
        // Each line at the amount it was written at, as the claim holds it (read again above; one Stripe line per amount), so
        // what's paid is the row's amount even if the price changed since.
        const groups = [...lines.reduce((m, l) => m.set(l.amount, [...(m.get(l.amount) || []), l]), new Map())];
        const s = await remade(env, c, lic.hash, async (n) => {
          const customer = await customerFor(env, c, lic, call, n);
          const prices = kind === "monthly" ? await ensurePrices(env, c, call, n) : null;
          const params = kind === "pay"
            ? { mode: "payment", customer, line_items: groups.map(([unit, ls]) => ({ price_data: { currency: "usd", unit_amount: unit, product_data: { name: "FAFO checkouts",
                description: `${plural(ls.length, "checkout")}: ${ls.map((l) => `${l.store_name || accountStoreName(l.store)} #${l.order_no}`).join(", ")}`.slice(0, 500) } }, quantity: ls.length })),
                payment_intent_data: { metadata: { fafo_pay: id } } }
            : { mode: "subscription", customer, line_items: [{ price: prices.base, quantity: 1 }, ...(extras ? [{ price: prices.extra, quantity: 1 }] : [])],
                subscription_data: { metadata: { fafo_license: lic.hash } } };
          return call("POST", "/v1/checkout/sessions", { ...params, allowed_payment_method_types: PAY_METHODS, client_reference_id: id, metadata: { fafo_license: lic.hash, fafo_pay: id }, ...redirect },
            { idem: `${kind}:${id}${n ? ":" + n : ""}` });
        });
        await env.DB.prepare("UPDATE billing_payments SET session_id = ?, url = ?, expires_at = ? WHERE id = ?").bind(s.id, s.url, (s.expires_at || 0) * 1000, id).run();
        return json(kind === "pay" ? { url: s.url, pay: id, amount, n: lines.length } : { url: s.url, pay: id }, 200, NO_STORE);
      } catch (e) {
        await env.DB.prepare("UPDATE billing_payments SET status = 'failed' WHERE id = ?").bind(id).run();
        throw e;
      }
    }
    const st = await billingState(env, c, lic.hash), s = await liveSubOf(env, c, w);
    if (!s) return body(409, { error: "You don't have a monthly plan." });
    // Paying the first invoice of one never paid for (being set up when the plan went) would start the plan: refused too.
    if (kind === "invoice" && s.status === "incomplete" && !monthlyOffered(env)) return body(409, { error: NO_MONTHLY });
    const path = `/v1/subscriptions/${encodeURIComponent(s.sub_id)}`;
    if (kind === "extras") {
      if (!st.monthlyOk) return body(409, { error: "Your monthly plan needs to be paid up for that." });
      const want = Math.floor(Number(b.extras)) || 0;
      if (want < 0 || want > EXTRA_MAX) return json({ error: "extras" }, 400, NO_STORE);
      if (want < s.extras) {
        if (on === null) return json({ error: "on" }, 400, NO_STORE);
        if (on > MONTHLY_SLOTS) return json({ error: `You have ${on} slots switched on. Switch ${on - MONTHLY_SLOTS} off first.`, on, slots: MONTHLY_SLOTS }, 409, NO_STORE);
        const prices = await cachedPrices(env, c.mode), cur = await call("GET", path);
        const item = (cur.items && cur.items.data || []).find((i) => i.price && (i.price.lookup_key === LOOKUP_EXTRA || (prices && i.price.id === prices.extra)));
        if (item) await call("POST", path, { items: [{ id: item.id, deleted: true }], proration_behavior: "create_prorations" });
      } else if (want > s.extras) {
        // Charged now for the rest of the month; a card that needs the buyer (3D Secure) waits on its invoice's page.
        const sub = await call("POST", path, { items: [{ price: (await ensurePrices(env, c, call)).extra, quantity: 1 }], proration_behavior: "always_invoice", payment_behavior: "pending_if_incomplete" });
        if (sub.pending_update) {
          const inv = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice && sub.latest_invoice.id;
          const i = inv ? await call("GET", `/v1/invoices/${encodeURIComponent(inv)}`) : null;
          if (i && i.hosted_invoice_url) return json({ url: i.hosted_invoice_url }, 200, NO_STORE);
        }
      }
      await syncSubscription(env, c, s.sub_id);
      return body();
    }
    if (kind === "cancel" || kind === "resume") {
      await call("POST", path, { cancel_at_period_end: kind === "cancel" });
      await env.DB.prepare("UPDATE billing SET next_plan = ?, updated_at = ? WHERE key_hash = ? AND mode = ?")
        .bind(kind === "cancel" && b.then === "checkout" ? "checkout" : null, c.now, lic.hash, c.mode).run();
      await syncSubscription(env, c, s.sub_id);
      return body();
    }
    // invoice: the oldest open invoice of a plan whose payment failed (or that's being set up), to pay on Stripe's page.
    const open = await call("GET", "/v1/invoices", { subscription: s.sub_id, status: "open", limit: 10 });
    const inv = (open.data || []).filter((i) => i.hosted_invoice_url).sort((x, y) => x.created - y.created)[0];
    if (inv) return json({ url: inv.hosted_invoice_url }, 200, NO_STORE);
    await syncSubscription(env, c, s.sub_id);
    return body();
  } catch (e) {
    if (e instanceof BillLimit) return json({ error: "Too many tries this hour. Try again later." }, 429, NO_STORE);
    if (e instanceof StripeError) { console.error("billing checkout", kind, e.message); return stripeFail(e); }
    throw e;
  }
}
const openPayment = async (env, c, hash, kind) => {
  // A claim whose session was never made (its worker stopped) stops holding the place after 2 minutes.
  await env.DB.prepare("UPDATE billing_payments SET status = 'failed' WHERE key_hash = ? AND mode = ? AND kind = ? AND status = 'open' AND url IS NULL AND created_at < ?")
    .bind(hash, c.mode, kind, c.now - 120000).run();
  return env.DB.prepare("SELECT * FROM billing_payments WHERE key_hash = ? AND mode = ? AND kind = ? AND status = 'open'").bind(hash, c.mode, kind).first();
};
// An open session asked about before another is made: {reuse} (still good: `good(session)`), {busy} (paid but still going
// through), {paid} (fulfilled now), or {} once it's expired (marked only once Stripe says so).
async function settleOpen(env, c, p, call, good) {
  let s = await call("GET", `/v1/checkout/sessions/${encodeURIComponent(p.session_id)}`);
  if (s.status === "open" && good(s)) return { reuse: true };
  if (s.status === "open") {
    try { s = await call("POST", `/v1/checkout/sessions/${encodeURIComponent(p.session_id)}/expire`); }
    catch (e) { if (!(e instanceof StripeError && e.status >= 400 && e.status < 500)) throw e; s = await call("GET", `/v1/checkout/sessions/${encodeURIComponent(p.session_id)}`); }
  }
  if (s.status === "complete") {
    if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") return { busy: true };
    await fulfillSession(env, c, s);
    return { paid: true };
  }
  if (s.status !== "expired") return { busy: true };
  await env.DB.prepare("UPDATE billing_payments SET status = 'expired' WHERE id = ? AND status = 'open'").bind(p.id).run();
  return {};
}

// POST /billing/dispute {id, note}: "Not my seller's checkout?" on a line their FAFO reported. It still counts as owed, never
// as overdue, until the owner answers (Waive or Keep) from the Billing page, whose link the channel gets with the note.
async function billingDispute(request, env, ctx, url) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  const b = await readBody(request, 4000);
  if (!b) return json({ error: "too large" }, 413, NO_STORE);
  const g = await billingBuyer(env, lic);
  if (g.error) return g.error;
  const { c } = g;
  const l = /^[A-Za-z0-9_-]{8,40}$/.test(String(b.id || "")) ? await env.DB.prepare("SELECT * FROM billing_lines WHERE id = ? AND key_hash = ? AND mode = ?").bind(b.id, lic.hash, c.mode).first() : null;
  if (!l || l.source !== "buyer" || l.paid_at || l.canceled_at || l.waived_at || l.held_sub || l.dispute_at) return json({ error: "That checkout can't be disputed." }, 409, NO_STORE);
  const open = await env.DB.prepare(`SELECT COUNT(*) AS n FROM billing_lines WHERE key_hash = ? AND mode = ? AND ${DISPUTED} AND paid_at IS NULL AND waived_at IS NULL AND canceled_at IS NULL`).bind(lic.hash, c.mode).first();
  if (open && open.n >= DISPUTES_OPEN_MAX) return json({ error: `You have ${DISPUTES_OPEN_MAX} waiting for your seller already.` }, 429, NO_STORE);
  if (!(await billCount(env, lic.hash, "dispute", DISPUTES_PER_DAY, 86400000, c.now))) return json({ error: "too many today" }, 429, NO_STORE);
  const note = String(b.note || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const r = await env.DB.prepare("UPDATE billing_lines SET dispute_at = ?, dispute_note = ? WHERE id = ? AND dispute_at IS NULL AND paid_at IS NULL").bind(c.now, note, l.id).run();
  if (r.meta && r.meta.changes) {
    const { link } = await billingListLink(env, lic, url.origin, "", c.now);
    await billNote(env, `❓ **${await billName(env, lic.hash)}** says ${md(l.store_name || accountStoreName(l.store))} #${md(l.order_no)} (${l.order_at}) wasn't your checkout${note ? `: "${md(note)}"` : ""} · [Answer](${link}&b=${lic.hash.slice(0, 16)})`);
  }
  return json(await billingBody(env, billCtx(env), lic), 200, NO_STORE);
}

// GET /billing/done: where Stripe sends the buyer back (no license needed). A paid session is fulfilled at once.
async function billingDone(env, url) {
  const i = /^\d$/.test(url.searchParams.get("w") || "") ? WEB_APPS[Number(url.searchParams.get("w"))] : "";
  const msg = i ? "You can close this tab and go back to FAFO." : "Go back to the FAFO app. It updates by itself.", back = i ? backToWeb(i) : "";
  if (url.searchParams.get("c")) return page(200, "No payment was made", msg, back);
  const id = url.searchParams.get("s") || "";
  let r = null;
  if (billingOn(env) && /^cs_[A-Za-z0-9_]{6,200}$/.test(id)) { try { r = await fulfillSession(env, billCtx(env), id); } catch (e) { console.error("billing done", e && e.message); } }
  return page(200, r && r.state === "paid" ? "Payment received" : r && r.state === "on" ? "Your monthly plan is on" : "Payment is processing", msg, back);
}

// ---- POST /stripe/webhook ----
// Signed with the endpoint's secret (Stripe-Signature: t=…,v1=…, HMAC-SHA256 of "t.body", any v1, within 5 minutes). Every
// valid delivery runs: each handler asks Stripe again and writes only what changes, so a repeat does nothing. A Stripe or D1
// error answers 500 (Stripe tries again); an object that's no license's, or that Stripe no longer has, 200.
async function stripeSigned(env, header, raw, now) {
  let t = "";
  const v1 = [];
  for (const part of String(header).split(",")) {
    const i = part.indexOf("="), k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === "t") t = v; else if (k === "v1" && v) v1.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || !v1.length || Math.floor(now / 1000) - Number(t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`))), (x) => x.toString(16).padStart(2, "0")).join("");
  let ok = false;
  for (const v of v1) if (await sameText(v, mac)) ok = true;
  return ok;
}
async function stripeWebhook(request, env) {
  if (!billingOn(env)) return json({ error: "payments aren't set up" }, 503);
  const raw = await request.text();
  if (raw.length > 1_000_000) return json({ error: "too large" }, 413);
  const c = billCtx(env);
  if (!(await stripeSigned(env, request.headers.get("stripe-signature") || "", raw, c.now))) return json({ error: "bad signature" }, 400);
  let ev; try { ev = JSON.parse(raw); } catch { return json({ error: "bad event" }, 400); }
  if (!!ev.livemode !== (c.mode === "live")) return json({ received: true });
  try { await stripeEvent(env, c, ev); }
  catch (e) {
    if (e instanceof StripeError && (e.code === "resource_missing" || e.status === 404)) return json({ received: true });
    console.error("stripe webhook", ev.type, e && e.message);
    return json({ error: "try again" }, 500);
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (id, type, created_at) VALUES (?, ?, ?)").bind(String(ev.id || randomId(12)).slice(0, 100), String(ev.type || "").slice(0, 100), c.now)
    .run().catch((e) => console.error("billing events", e));
  return json({ received: true });
}
// A payment's license: its payment row (by the PaymentIntent, or the PaymentIntent's fafo_pay), else the Stripe customer's.
async function licenseOfPayment(env, c, pi, customer) {
  if (pi) {
    const p = await env.DB.prepare("SELECT key_hash FROM billing_payments WHERE payment_intent = ? AND mode = ?").bind(pi, c.mode).first();
    if (p) return p.key_hash;
    if (!customer) {
      const intent = await stripe(env, "GET", `/v1/payment_intents/${encodeURIComponent(pi)}`);
      const q = intent.metadata && intent.metadata.fafo_pay ? await env.DB.prepare("SELECT key_hash FROM billing_payments WHERE id = ?").bind(intent.metadata.fafo_pay).first() : null;
      if (q) return q.key_hash;
      customer = typeof intent.customer === "string" ? intent.customer : intent.customer && intent.customer.id;
    }
  }
  const b = customer ? await env.DB.prepare("SELECT key_hash FROM billing WHERE customer_id = ? AND mode = ?").bind(customer, c.mode).first() : null;
  return b ? b.key_hash : null;
}
async function stripeEvent(env, c, ev) {
  const o = ev.data && ev.data.object || {}, idOf = (x) => typeof x === "string" ? x : x && x.id || null;
  const seen = async () => !!(await env.DB.prepare("SELECT 1 AS s FROM billing_events WHERE id = ?").bind(String(ev.id || "")).first());
  switch (ev.type) {
    case "checkout.session.completed": case "checkout.session.async_payment_succeeded":
      return fulfillSession(env, c, String(o.id || ""));
    case "checkout.session.expired": case "checkout.session.async_payment_failed":
      return env.DB.prepare("UPDATE billing_payments SET status = ? WHERE (session_id = ? OR id = ?) AND status = 'open'")
        .bind(ev.type === "checkout.session.expired" ? "expired" : "failed", String(o.id || ""), String(o.metadata && o.metadata.fafo_pay || "")).run();
    case "customer.subscription.created": case "customer.subscription.updated": case "customer.subscription.deleted":
    case "customer.subscription.paused": case "customer.subscription.resumed":
      return syncSubscription(env, c, String(o.id || ""));
    case "invoice.paid": case "invoice.payment_failed": {
      const sub = idOf(o.parent && o.parent.subscription_details && o.parent.subscription_details.subscription);
      return sub ? syncSubscription(env, c, sub) : null;
    }
    case "charge.dispute.created": case "charge.dispute.closed": {
      const hash = await licenseOfPayment(env, c, idOf(o.payment_intent), null);
      if (!hash) return null;
      if (ev.type === "charge.dispute.created") {
        await env.DB.prepare("INSERT OR IGNORE INTO billing (key_hash, mode, updated_at) VALUES (?, ?, ?)").bind(hash, c.mode, c.now).run();
        const r = await env.DB.prepare("UPDATE billing SET dispute_hold = 1, updated_at = ? WHERE key_hash = ? AND mode = ? AND dispute_hold = 0 RETURNING key_hash").bind(c.now, hash, c.mode).first();
        if (r) await billNote(env, `⚠️ **${await billName(env, hash)}** disputed ${money(o.amount || 0)} with their bank. Submit is off for them until you clear it on the Billing page.`);
      } else if (!(await seen())) await billNote(env, `⚖️ **${await billName(env, hash)}**'s dispute of ${money(o.amount || 0)} was closed (${md(o.status || "closed")}). Clear their hold on the Billing page if they should submit again.`);
      return null;
    }
    case "charge.refunded": {
      const pi = idOf(o.payment_intent);
      if (!pi || await seen()) return null;
      const hash = await licenseOfPayment(env, c, pi, idOf(o.customer));
      if (!hash) return null;
      // Not for the refunds the worker made itself (what a payment paid for lines no longer owed).
      const ours = new Set((await env.DB.prepare("SELECT refund_id FROM billing_payments WHERE payment_intent = ? AND refund_id IS NOT NULL").bind(pi).all()).results.map((x) => x.refund_id));
      const theirs = ((await stripe(env, "GET", "/v1/refunds", { payment_intent: pi, limit: 20 })).data || []).filter((r) => !ours.has(r.id) && r.status !== "failed" && r.status !== "canceled")
        .sort((x, y) => y.created - x.created);
      if (theirs.length) await billNote(env, `↩️ Refunded ${money(theirs[0].amount)} to **${await billName(env, hash)}**`);
      return null;
    }
  }
  return null;
}

// ---- the owner's Billing page ----
// A link to it, posted by the owner's FAFO (POST /billing/list) or by a buyer's dispute, for 24 hours. Null if it couldn't be posted.
async function billingListLink(env, lic, origin, name, now) {
  const o = { id: randomId(12), key_hash: lic.hash, key_last4: lic.last4, username: lic.username, name, view_token: randomId(24), created_at: now };
  await env.DB.prepare("INSERT INTO billing_lists (id, key_hash, key_last4, name, username, view_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(o.id, o.key_hash, o.key_last4, o.name, o.username, o.view_token, o.created_at).run();
  return { id: o.id, link: `${origin}/billing/list/${o.id}?t=${o.view_token}` };
}
// POST /billing/list {name}: the owner's own FAFO only (the license that sends order alerts), once payments are set up (either
// mode), 10 a day.
async function billingListAsk(request, env, ctx, url) {
  const { lic, error } = await billingLicense(request, env);
  if (error) return error;
  const s = await currentAlertSender(env);
  if (!s || s.key_hash !== lic.hash) return json({ error: "Only your own FAFO can open billing" }, 403, NO_STORE);
  if (!billingOn(env)) return json({ error: "payments aren't set up" }, 503, NO_STORE);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503, NO_STORE);
  const b = await readBody(request, 2000);
  if (!b) return json({ error: "too large" }, 413, NO_STORE);
  const now = Date.now();
  await env.DB.prepare("DELETE FROM billing_lists WHERE created_at < ?").bind(now - 7 * 86400000).run();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM billing_lists WHERE key_hash = ? AND created_at > ?").bind(lic.hash, now - 86400000).first();
  if (recent && recent.n >= BILL_LISTS_PER_DAY) return json({ error: "too many tries today" }, 429, NO_STORE);
  const o = await billingListLink(env, lic, url.origin, String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 60), now);
  const id = await webhookPost(env, { content: `💳 **Billing**\n[See billing](${o.link}) · the link works for 24 hours` });
  if (!id) { await env.DB.prepare("DELETE FROM billing_lists WHERE id = ?").bind(o.id).run(); return json({ error: "couldn't post to the channel" }, 502, NO_STORE); }
  return json({ status: "sent" }, 200, NO_STORE);
}
// The stores the Billing page adds checkouts at: Target and Pokémon Center, and Costco (page 1.9.148: a profile there checks out
// on the buyer's own Costco account, whose slots the worker records in billing_accounts as any store's).
const BILL_STORES = ["target", "pokemoncenter", "costco"];
// A line of the bot's success log, pasted on the Billing page: an email, an order number (a word with a digit, 6 to 25 long,
// that isn't the email or the date), a store's name outside the email (else the store picked), a date (YYYY-MM-DD, M/D or
// M/D/YY, else the date picked), and the first dollar amount written with a "$" outside the email ("$59.98", "$1,234.56";
// 2026-11-16), taken as the order's amount before tax (`amount`, in cents, else null). The amount is only read: the order
// number is found as before, and a "$" word is never one. A "$" amount right after a minus sign or a dash ("-$5.00",
// "–$5.00", "−$5") or in brackets ("($5.00)", "( $5.00)") is a discount or a credit, never the order's, so the next one
// counts ("Discount -$5.00 | Total $64.18" is $64.18); a dash with a space before the "$" is a separator, as in a bot's log
// ("Success - Target - $59.98" is $59.98); and one running into a letter or digit ("$1e5", "$5.00USD") is no amount.
const PASTE_AMOUNT_RE = /(?<![-\u2013\u2212]|\(\s?)\$(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\p{L}\p{N}]|[.,]\d)/u;
function pasteLine(line, store, date) {
  const text = String(line).replace(/\s+/g, " ").trim();
  const email = (text.match(/[^\s@<>()"',;:|]+@[^\s@<>()"',;:|]+\.[A-Za-z]{2,}/) || [""])[0];
  let rest = email ? text.replace(email, " ") : text, d = date;
  const plain = rest.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const iso = rest.match(/\b\d{4}-\d{2}-\d{2}\b/), us = !iso && rest.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  if (iso) { d = iso[0]; rest = rest.replace(iso[0], " "); }
  else if (us) { d = `${us[3] ? (us[3].length === 2 ? "20" + us[3] : us[3]) : date.slice(0, 4)}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`; rest = rest.replace(us[0], " "); }
  const order = rest.split(/[\s,;|]+/).map((x) => x.replace(/^[#(\[]+|[)\].:]+$/g, "")).find((x) => /\d/.test(x) && x.length >= 6 && x.length <= 25 && /^[A-Za-z0-9-]+$/.test(x)) || "";
  const amt = (email ? text.replace(email, " ") : text).match(PASTE_AMOUNT_RE);
  return { text: text.slice(0, 300), email: email.toLowerCase(), store: /pokemon/i.test(plain) ? "pokemoncenter" : /\btarget\b/i.test(plain) ? "target" : /\bcostco\b/i.test(plain) ? "costco" : store,
    date: realDay(d) ? d : "", orderNo: orderNoOf(order), amount: amt ? moneyCents(amt[0]) : null };
}
// A pasted line's amount as a line's basis: the owner's word, the amount before tax.
const pasteBasis = (x) => x.amount == null ? null : { basis: x.amount, from: "owner", total: "" };
// The buyers who had that email out at that store that day: as their own account (a slot's login or checkout email) or as an
// account the owner gave them (given out by the end of that day in Eastern time, sent, and not pulled before that day, as
// for order alerts). The email is only hashed for the first; the second is the owner's own list.
async function pasteMatches(env, x) {
  if (!x.email || !x.orderNo || !x.date) return [];
  const acct = await acctHash(x.email), start = dayStart(x.date);
  const [own, given] = await env.DB.batch([
    env.DB.prepare("SELECT key_hash, profile FROM billing_accounts WHERE acct_hash = ? AND store = ? AND sent_at < ? AND (pulled_at IS NULL OR pulled_at >= ?)")
      .bind(acct, x.store, start + 86400000 + TZ_SLACK_MS, start - TZ_SLACK_MS),
    env.DB.prepare(`SELECT a.key_hash, a.profile FROM accounts a WHERE a.email_norm = ?1 AND a.store = ?2 AND a.key_hash IS NOT NULL AND a.sent_at IS NOT NULL AND a.assigned_at < ?3
      AND NOT EXISTS (SELECT 1 FROM billing_pulled p WHERE p.key_hash = a.key_hash AND p.store = a.store AND p.profile = COALESCE(a.profile, '') AND p.batch = a.batch AND p.pulled_at + ?4 < ?5)`)
      .bind(x.email, x.store, etDayEnd(x.date), TZ_SLACK_MS, start),
  ]);
  const m = new Map();
  for (const r of [...own.results, ...given.results]) if (!m.has(r.key_hash)) m.set(r.key_hash, { hash: r.key_hash, profile: r.profile || "", acct });
  return [...m.values()];
}
const WHY_TEXT = { off: "Billing is off for them (test mode)", owner: "Your FAFO", before: "Before billing started", monthly: "Monthly plan, not billed",
  charge: "From before you charged them (Friends and Family then)", "family-before": "From before Friends and Family were charged" };
// Whether an order the owner adds would go on that buyer's invoice: {ok, held, price, take} or {why} in words. Their own report
// of it is taken over, unless it's paid, waived, or their FAFO said the store canceled it (Charge again on their invoice undoes
// that); `take` is then that report as it is: {amount, basis, from, total, paying} (paying: an open pay session holds it), for
// takeOver to say whether it's re-priced (lineStmt).
async function ownerOutcome(env, c, hash, x) {
  const ok = await billable(c, await c.who(hash), x.date);
  if (!ok.ok) return { why: WHY_TEXT[ok.why] || ok.why };
  const { results } = await env.DB.prepare(`SELECT l.key_hash, l.source, l.amount, l.paid_at, l.waived_at, l.canceled_at, b.basis, b.basis_from, b.total AS basis_total,
    ${PAYING_SQL("l")} AS paying FROM billing_lines l LEFT JOIN billing_line_basis b ON b.line_id = l.id WHERE l.mode = ? AND l.store = ? AND l.order_no = ?`).bind(c.mode, x.store, x.orderNo).all();
  const mine = results.find((l) => l.key_hash === hash);
  if (mine && (mine.source !== "buyer" || mine.paid_at || mine.waived_at)) return { why: "Already on the invoice" };
  if (mine && mine.canceled_at) return { why: "Canceled by the store, their FAFO said" };
  if (results.some((l) => l.key_hash !== hash && l.source !== "buyer")) return { why: "On another buyer's invoice" };
  return { ok: true, held: ok.held, price: ok.price,
    take: mine ? { amount: mine.amount, basis: mine.basis, from: mine.basis_from, total: mine.basis_total || "", paying: !!mine.paying } : null };
}
// What the owner taking over a buyer's report (`out.take`) with the amount `b` (their basis, or null) does, as lineStmt does
// it: re-priced ({again: true, amount, note}) when they gave an amount and the report has none and isn't being paid, else kept
// ({again: false, amount, note, unused: whether the owner's amount goes unused, paying: whether that's only because a
// payment page holds it, so the words say why: the second review}). note: what it's priced on, in words.
function takeOver(out, b) {
  const t = out.take;
  if (b && t.basis == null && !t.paying) return { again: true, amount: linePrice(out.price, b), note: basisNote(b.basis, "owner", "") };
  return { again: false, amount: t.amount, note: basisNote(t.basis, t.from, t.total), unused: !!b, paying: !!b && t.basis == null && !!t.paying };
}
// Why the owner's amount isn't used, in brackets after the kept line's words: here (the Paste check) or "you typed" (Add).
const unusedWhy = (t, what) => t.paying ? `they're paying it now, so the amount ${what} isn't used` : `the amount ${what} isn't used`;

// The Billing page's price per checkout as typed: dollars with up to 2 decimals ("10", "$12.50"), from $1 to $100, in cents;
// null for anything else.
const priceCents = (v) => {
  const m = /^\$?\s*(\d{1,3})(?:\.(\d{1,2}))?$/.exec(String(v).trim());
  const c = m ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")) : NaN;
  return c >= PRICE_MIN && c <= PRICE_MAX ? c : null;
};
const SOURCE_TEXT = { alert: "Account you gave", buyer: "Their account", owner: "Added by you" };
const STATE_TEXT = { paid: "Paid", canceled: "Canceled · no charge", covered: "Covered by their monthly plan", waived: "Waived", held: "On hold", disputed: "Disputed", overdue: "Overdue", due: "Due" };
const STATE_COLOR = { paid: "#5fd39a", overdue: "#ff8a80", disputed: "#9cc7ff", due: "#ffd27a" };
// The page (24 hours): what's owed, every buyer with their plan, a buyer's invoice (?b=: their key's hash, first 16), and the
// bot's success log pasted to add checkouts. Views answer GET; changes only POST, then back to the view (303), so reloading
// doesn't send them again. Never a whole key, and pasted emails are only matched, never kept.
async function billingListPage(request, env, ctx, url, id) {
  const o = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await env.DB.prepare("SELECT * FROM billing_lists WHERE id = ?").bind(id).first() : null;
  let t = url.searchParams.get("t") || "", form = null;
  if (request.method === "POST") {
    form = await request.formData().catch(() => null);
    t = form && String(form.get("t") || "") || t;
  } else if (request.method !== "GET") {
    return page(405, "Not allowed", "");
  }
  if (!o || !(await sameText(t, o.view_token))) return page(404, "Not found", "This link isn't valid.");
  const now = Date.now();
  if (now > o.created_at + BILL_LIST_TTL_MS) return page(410, "Billing", "This link has expired. Ask again from FAFO: Settings → Billing.");
  if (!billingOn(env)) return page(503, "Billing", "Payments aren't set up: the Stripe keys aren't there.");
  const c = billCtx(env, now);
  // When billing began, with the one-time moves first (onSince): lines onto the Sunday rule, and a price below $10 to $10
  // (priceTen), before any change here, so a price the owner saves is never moved after.
  await c.since();
  const get = (k) => String((form ? form.get(k) : url.searchParams.get(k)) ?? "");
  const action = form ? get("action") : "", bq = get("b").replace(/[^0-9a-f]/g, "").slice(0, 16);
  const key = /^[0-9a-f]{64}$/.test(get("key")) ? get("key") : "", lineId = get("line").slice(0, 40);
  const today = day(now), date = realDay(get("date")) ? get("date") : today, pickStore = BILL_STORES.includes(get("store")) ? get("store") : "target";
  let done = "", err = "", preview = null;
  const lineOf = async () => lineId ? env.DB.prepare("SELECT * FROM billing_lines WHERE id = ? AND mode = ?").bind(lineId, c.mode).first() : null;
  const known = async (h) => !!h && !!(await env.DB.prepare(`SELECT 1 AS k FROM licenses WHERE key_hash = ?1 AND revoked_at IS NULL UNION ALL SELECT 1 FROM billing_people WHERE key_hash = ?1
    UNION ALL SELECT 1 FROM billing WHERE key_hash = ?1`).bind(h).first());
  if (form) {
    if ((action === "family" || action === "charge") && await known(key)) {
      // A live monthly plan stops being charged while they're Friends and Family (Stripe pauses its collection), and starts
      // again when they're charged; if Stripe says no, nothing changes.
      const b = await env.DB.prepare("SELECT sub_id FROM billing WHERE key_hash = ? AND mode = ?").bind(key, c.mode).first();
      const s = b && b.sub_id ? await env.DB.prepare("SELECT * FROM billing_subs WHERE sub_id = ?").bind(b.sub_id).first() : null;
      const was = await c.who(key), price = await checkoutPrice(env);
      try {
        if (s && !subEnded(s)) {
          await stripe(env, "POST", `/v1/subscriptions/${encodeURIComponent(s.sub_id)}`, { pause_collection: action === "family" ? { behavior: "void" } : "" });
          await syncSubscription(env, c, s.sub_id).catch((e) => console.error("billing sync", e && e.message));
        }
        // Charged from now on: orders from while they were Friends and Family aren't billed (chargeFrom). A second Charge keeps the first's time.
        // Friends and Family charged go on pay per checkout, which they were on (they had no plan to pick), not on no plan.
        await env.DB.batch([
          env.DB.prepare(`INSERT INTO billing_people (key_hash, family, charge_from, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key_hash) DO UPDATE SET family = excluded.family,
            charge_from = CASE WHEN excluded.charge_from IS NULL OR billing_people.family = 0 THEN billing_people.charge_from ELSE excluded.charge_from END, updated_at = excluded.updated_at`)
            .bind(key, action === "family" ? 1 : 0, action === "charge" ? now : null, now),
          ...(action === "charge" && was.family ? [env.DB.prepare(`INSERT INTO billing (key_hash, mode, plan, plan_at, updated_at) VALUES (?1, ?2, 'checkout', ?3, ?3)
            ON CONFLICT (key_hash, mode) DO UPDATE SET plan = 'checkout', plan_at = excluded.plan_at, updated_at = excluded.updated_at WHERE billing.plan IS NULL`).bind(key, c.mode, now)] : []),
        ]);
        done = action === "charge" ? `They're charged now, like any buyer approved after payments began: ${tierWords()} (${money(price)} when FAFO can't tell an order's amount), for checkouts from now on.`
          : `They're Friends and Family now: ${money(was.famPrice)} per checkout (what Friends and Family always pay) from now on, with no plan to pick.`;
        if (s && !subEnded(s)) done += action === "family" ? " Stripe stopped charging their monthly plan." : " Stripe charges their monthly plan again.";
      } catch (e) { err = e instanceof StripeError ? `Stripe said no: ${e.message}` : "That didn't work. Try again."; if (!(e instanceof StripeError)) console.error("billing", e); }
    } else if ((action === "tester" || action === "untester") && await known(key)) {
      // In test mode, billing reaches a Tester from now on (unless the owner charged them already, from then).
      const from = action === "tester" && c.mode === "test" ? now : null;
      await env.DB.prepare(`INSERT INTO billing_people (key_hash, tester, charge_from, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key_hash) DO UPDATE SET tester = excluded.tester,
        charge_from = CASE WHEN excluded.charge_from IS NULL OR billing_people.family = 0 THEN billing_people.charge_from ELSE excluded.charge_from END, updated_at = excluded.updated_at`)
        .bind(key, action === "tester" ? 1 : 0, from, now).run();
      done = action === "tester" ? "Marked as a tester: in test mode they pick a plan and pay with Stripe's test cards." : "Not a tester any more.";
    } else if (action === "clear-hold" && await known(key)) {
      await env.DB.prepare("UPDATE billing SET dispute_hold = 0, updated_at = ? WHERE key_hash = ? AND mode = ?").bind(now, key, c.mode).run();
      done = "Hold cleared: they can submit again.";
    } else if (["waive", "unwaive", "mark-paid", "charge-again", "dispute-waive", "dispute-keep"].includes(action)) {
      const l = await lineOf();
      // Owed again from today: due by the end of the Sunday after it (Eastern), or later if it was due later (never earlier).
      const due = dueNow(now);
      const sql = {
        waive: ["UPDATE billing_lines SET waived_at = ?1 WHERE id = ?2 AND paid_at IS NULL AND canceled_at IS NULL AND waived_at IS NULL", () => "Waived."],
        unwaive: [`UPDATE billing_lines SET waived_at = NULL, dispute_answer = CASE WHEN dispute_answer = 'waived' THEN NULL ELSE dispute_answer END, due_at = MAX(due_at, ${due})
          WHERE id = ?2 AND paid_at IS NULL AND waived_at IS NOT NULL AND ?1 > 0`, (d) => `Waive undone: it's owed again, due ${dueWords(d)}.`],
        "mark-paid": ["UPDATE billing_lines SET paid_at = ?1, pay_id = 'manual' WHERE id = ?2 AND paid_at IS NULL AND canceled_at IS NULL", () => "Marked paid."],
        "charge-again": [`UPDATE billing_lines SET canceled_at = NULL, cancel_src = NULL, held_sub = NULL, due_at = MAX(due_at, ${due}) WHERE id = ?2 AND paid_at IS NULL AND canceled_at IS NOT NULL
          AND COALESCE(cancel_src, '') <> 'covered'`, (d) => `It's owed again, due ${dueWords(d)}.`],
        "dispute-waive": [`UPDATE billing_lines SET dispute_answer = 'waived', waived_at = ?1 WHERE id = ?2 AND ${DISPUTED} AND paid_at IS NULL`, () => "Waived: not their checkout."],
        "dispute-keep": [`UPDATE billing_lines SET dispute_answer = 'kept', due_at = MAX(due_at, ${due}) WHERE id = ?2 AND ${DISPUTED} AND paid_at IS NULL`, (d) => `Kept: it's owed, due ${dueWords(d)}.`],
      }[action];
      const r = l ? await env.DB.prepare(sql[0] + " RETURNING due_at").bind(now, l.id).all() : null;
      if (r && r.results && r.results.length) {
        done = sql[1](r.results[0].due_at);
        if (["waive", "mark-paid", "dispute-waive"].includes(action)) ctx.waitUntil(expireFor(env, c, [l.id]));
      } else err = "That checkout changed meanwhile, so nothing was done.";
    } else if (action === "add" && await known(key)) {
      // Add a checkout: the owner's word, so no slot has to have been out; exemption and plans still count.
      // Its amount before tax (2026-11-16), when the owner types one, prices it by its tier; left empty, it's at the price
      // when the amount isn't known.
      const x = { store: pickStore, orderNo: orderNoOf(get("order")), date: realDay(get("date")) ? get("date") : "" };
      const item = [get("item"), get("note")].map((v) => v.replace(/\s+/g, " ").trim()).filter(Boolean).join(" · ");
      const typed = get("amount").trim(), cents = typed ? moneyCents(typed) : null;
      if (!x.orderNo || !x.date) err = "Fill in the order number and its date.";
      else if (typed && cents == null) err = "Not added: type the order's amount before tax in dollars, like 59.98, or leave it empty.";
      else {
        const out = await ownerOutcome(env, c, key, x);
        if (!out.ok) err = `Not added: ${out.why.toLowerCase().replace(/\bfafo\b/g, "FAFO")}.`;
        else {
          const b = cents == null ? null : { basis: cents, from: "owner", total: "" }, what = `${accountStoreName(x.store)} #${x.orderNo}`;
          const [r] = await env.DB.batch(lineStmt(env, c, { hash: key, store: x.store, storeName: accountStoreName(x.store), orderNo: x.orderNo, item, qty: "", orderAt: x.date, source: "owner",
            held: out.held, price: out.price, basis: b }));
          if (!(r.meta && r.meta.changes)) err = "Not added: already on the invoice.";
          else if (!out.take) done = `Added ${what} to their invoice.`;
          else {
            // Their FAFO's report taken over: re-priced at the amount typed (lineStmt: it had none, and no Stripe page holds
            // it), or keeping its own amount. Read back, so the words are what happened.
            const now1 = await env.DB.prepare(`SELECT l.amount, b.basis, b.basis_from, b.total FROM billing_lines l LEFT JOIN billing_line_basis b ON b.line_id = l.id
              WHERE l.key_hash = ? AND l.mode = ? AND l.store = ? AND l.order_no = ?`).bind(key, c.mode, x.store, x.orderNo).first() || { amount: out.take.amount, basis: out.take.basis };
            // In brackets, so a total's own "(from the $64.18 total)" goes in with a comma. An amount typed for a report with
            // none that still has none was kept only because a payment page holds it (lineStmt), which the words say.
            const again = !!b && out.take.basis == null && now1.basis != null, flat = (t) => t.replace(/ \((from the [^)]*)\)/, ", $1");
            const kept = { paying: !!b && out.take.basis == null && now1.basis == null };
            done = again ? `Took over their FAFO's report of ${what} at ${money(now1.amount)} (${[out.price === "family" ? "Friends and Family" : "", basisNote(b.basis, "owner", "")].filter(Boolean).join("; ")}).`
              : `Took over their FAFO's report of ${what}, which keeps ${money(now1.amount)} (${[flat(basisNote(now1.basis, now1.basis_from, now1.total)), b ? unusedWhy(kept, "you typed") : ""].filter(Boolean).join("; ")}).`;
          }
        }
      }
    } else if (action === "price") {
      // Price per checkout (the owner's request, 2026-11-12: "Maybe I want to change it to $10 later"; on 2026-11-13: "everyone
      // else is 10 or can be set for more later"), and from 2026-11-16 the price when an order's amount isn't known (a known
      // amount takes its tier): for checkouts from now on (lineStmt reads it as it writes a line); lines already on an
      // invoice keep theirs. The price before and the write are one transaction, so the channel's note says what it really
      // was, and the same price writes and posts nothing.
      const want = priceCents(get("price"));
      if (want == null) err = `Not saved: type a price from ${money(PRICE_MIN)} to ${money(PRICE_MAX)} in dollars, like 5 or 7.50.`;
      else {
        // The marker of the one-time move to $10 (priceTen) goes in with it, if it isn't there: a price saved here is the
        // owner's choice, never moved to $10 by a later request, also when a D1 error stopped the move at the top.
        const [was, w] = await env.DB.batch([
          env.DB.prepare(`SELECT ${priceSql("checkout", "?")} AS p`).bind(PRICE_CHECKOUT),
          env.DB.prepare(`INSERT INTO billing_config (k, v, updated_at) SELECT 'price:checkout', ?1, ?2 WHERE ${priceSql("checkout", PRICE_CHECKOUT)} <> CAST(?1 AS INTEGER)
            ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`).bind(String(want), now),
          env.DB.prepare("INSERT INTO billing_config (k, v, updated_at) VALUES ('price_ten', ?1, ?2) ON CONFLICT (k) DO NOTHING").bind(`${now}:saved`, now),
        ]);
        if (w.meta && w.meta.changes) {
          await billNote(env, `💲 Price when the amount isn't known: ${money(was.results[0].p)} → ${money(want)} (from now on; checkouts already on an invoice keep their price)`);
          done = `The price when the amount isn't known is ${money(want)} now, for checkouts from now on.`;
        } else done = `The price when the amount isn't known is already ${money(want)}.`;
      }
    } else if (action === "price-family") {
      // A Save from the Friends and Family price box 1.9.144 had before it shipped (2026-11-13: "Friends and family are always
      // 5 dollars"), on a page that still shows it: nothing is written or posted.
      err = `Friends and Family always pay ${money(PRICE_FAMILY)} per checkout.`;
    } else if (action === "paste-preview" || action === "paste-add") {
      const lines = get("paste").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 300);
      const rows = [];
      for (const [i, text] of lines.entries()) {
        const x = pasteLine(text, pickStore, date), m = await pasteMatches(env, x), pick = get("pick" + i);
        const chosen = m.length === 1 ? m[0] : m.find((y) => y.hash === pick) || null;
        rows.push({ i, x, m, chosen, out: !x.email || !x.orderNo || !x.date ? { why: !x.email ? "No email in this line" : !x.orderNo ? "No order number in this line" : "No date" }
          : !m.length ? { why: "No slot out with this email on that date" } : !chosen ? { why: "Pick a buyer" } : await ownerOutcome(env, c, chosen.hash, x) });
      }
      if (action === "paste-preview") preview = { rows, paste: get("paste"), store: pickStore, date };
      else {
        let added = 0;
        for (const r of rows.filter((y) => y.out.ok)) {
          const [res] = await env.DB.batch(lineStmt(env, c, { hash: r.chosen.hash, store: r.x.store, storeName: accountStoreName(r.x.store), orderNo: r.x.orderNo, item: "", qty: "", orderAt: r.x.date,
            acctHash: r.chosen.acct, profile: r.chosen.profile, source: "owner", held: r.out.held, price: r.out.price, basis: pasteBasis(r.x) }));
          if (res.meta && res.meta.changes) added++;
        }
        done = `Added ${plural(added, "checkout")}.`;
        if (rows.length > added) err = `${plural(rows.length - added, "line")} weren't added (preview them to see why).`;
      }
    }
    // After a change, back to the view by its link (303), with what happened.
    if (action !== "paste-preview") {
      const q = new URLSearchParams({ t });
      if (bq) q.set("b", bq);
      if (done) q.set("done", done);
      if (err) q.set("err", err);
      return new Response(null, { status: 303, headers: { location: `${url.pathname}?${q}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    }
  } else { done = get("done").slice(0, 600); err = get("err").slice(0, 600); }

  // When billing began (which also moves lines from before onto the Sunday rule, before the totals are read), and the price.
  const since = await c.since(), sender = await c.sender(), price = await checkoutPrice(env);
  const [lics, people, bills, subs, totals, named, paid30, seenRow] = await env.DB.batch([
    env.DB.prepare("SELECT username, license_key, key_hash, issued_at, revoked_at FROM licenses"),
    env.DB.prepare("SELECT * FROM billing_people"),
    env.DB.prepare("SELECT * FROM billing WHERE mode = ?").bind(c.mode),
    env.DB.prepare("SELECT s.* FROM billing_subs s JOIN billing b ON b.sub_id = s.sub_id WHERE b.mode = ?").bind(c.mode),
    env.DB.prepare(`SELECT key_hash, SUM(amount) AS owed, SUM(CASE WHEN due_at < ? AND NOT ${DISPUTED} THEN amount ELSE 0 END) AS overdue FROM billing_lines WHERE mode = ? AND ${OWED} GROUP BY key_hash`).bind(now, c.mode),
    env.DB.prepare("SELECT key_hash, name, key_last4, MAX(created_at) AS at FROM submissions GROUP BY key_hash"),
    env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM billing_lines WHERE mode = ? AND paid_at > ?").bind(c.mode, now - 30 * 86400000),
    env.DB.prepare("SELECT v FROM billing_config WHERE k = 'alerts_seen'"),
  ]);
  const L = new Map(lics.results.map((l) => [l.key_hash, l])), P = new Map(people.results.map((p) => [p.key_hash, p])), B = new Map(bills.results.map((b) => [b.key_hash, b]));
  const S = new Map(subs.results.map((s) => [s.sub_id, s])), T = new Map(totals.results.map((x) => [x.key_hash, x])), N = new Map(named.results.map((x) => [x.key_hash, x]));
  const keys = new Set([...lics.results.filter((l) => !l.revoked_at).map((l) => l.key_hash), ...P.keys(), ...B.keys(), ...T.keys()]);
  const when = (x) => new Date(x).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const buyers = [...keys].map((h) => {
    const l = L.get(h), p = P.get(h), b = B.get(h), s = b && b.sub_id ? S.get(b.sub_id) : null, tot = T.get(h) || { owed: 0, overdue: 0 }, n = N.get(h);
    // Friends and Family (family) always pay $5 (PRICE_FAMILY); not charged at all (exempt): the owner's own FAFO.
    const cls = exemptOf(h, p, l, sender, since, c.mode), family = cls === "family", exempt = cls === "owner" ? "owner" : null;
    const tester = !!(p && p.tester), reach = c.mode === "live" || tester || exempt === "owner";
    const last4 = l ? last4Of(l.license_key) : n ? n.key_last4 : "";
    const name = [l ? "@" + l.username : "", n && n.name || ""].filter(Boolean).join(" · ") || (last4 ? `License …${last4}` : "A key made by hand");
    const live = s && !subEnded(s);
    // A monthly plan with no subscription left is no plan while the plan isn't offered, as billingState reads it.
    const gone = !!b && b.plan === "monthly" && !live && !monthlyOffered(env);
    const plan = exempt === "owner" ? "Your FAFO" : family ? `Friends and Family · ${money(PRICE_FAMILY)} per checkout` + (live ? " · monthly plan paused" : "")
      : !b || !b.plan || gone ? "No plan" : b.plan === "checkout" ? "Pay per checkout"
      : `Monthly · ${s ? MONTHLY_SLOTS + EXTRA_SLOTS * s.extras : MONTHLY_SLOTS} slots${s && s.period_end ? ` · ${s.cancel_at_end ? "ends" : "renews"} ${day(s.period_end)}` : ""}`;
    const status = exempt ? "Not charged" : !reach ? "Not a tester" : b && b.dispute_hold ? "Dispute hold" : tot.overdue ? `${money(tot.overdue)} overdue`
      : !family && b && b.plan === "monthly" && !gone && s && ["past_due", "unpaid", "incomplete", "paused"].includes(s.status) && !s.paused ? "Payment failed"
      : tot.owed ? `${money(tot.owed)} owed` : !(p && p.seen_at) ? "Older FAFO" : "Paid up";
    return { h, l, p, b, s, tot, exempt, family, tester, reach, last4, name, plan, status, off: !!(l && l.revoked_at), monthly: !exempt && !family && b && b.plan === "monthly" && live };
  });
  buyers.sort((x, y) => (y.tot.overdue - x.tot.overdue) || (y.tot.owed - x.tot.owed) || ((x.exempt === "owner") - (y.exempt === "owner")) || x.name.localeCompare(y.name));
  const hidden = `<input type="hidden" name="t" value="${esc(t)}">`;
  const base = `${url.pathname}?t=${encodeURIComponent(t)}`;
  const btn = (fields, action, text, cls = "ed") => `<form method="post" action="${esc(url.pathname)}">${hidden}${bq ? `<input type="hidden" name="b" value="${esc(bq)}">` : ""}${Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("")}<button class="${cls}" type="submit" name="action" value="${action}">${esc(text)}</button></form>`;
  const msgs = `${done ? `<p class="hint" style="color:#5fd39a;font-weight:600">${esc(done)}</p>` : ""}${err ? `<p class="hint err">${esc(err)}</p>` : ""}`;
  const storeSelect = (cur) => `<select name="store">${BILL_STORES.map((k) => `<option value="${k}"${cur === k ? " selected" : ""}>${esc(accountStoreName(k))}</option>`).join("")}</select>`;

  const one = bq.length === 16 ? buyers.find((x) => x.h.startsWith(bq)) : null;
  if (one) {
    const [lines, batches] = await env.DB.batch([
      env.DB.prepare(`SELECT l.*, b.basis AS basis, b.basis_from AS basis_from, b.total AS basis_total FROM billing_lines l LEFT JOIN billing_line_basis b ON b.line_id = l.id
        WHERE l.key_hash = ? AND l.mode = ? ORDER BY l.created_at DESC LIMIT 200`).bind(one.h, c.mode),
      env.DB.prepare(`SELECT batch, store_name, COUNT(*) AS n, GROUP_CONCAT(profile, ', ') AS profiles, MIN(sent_at) AS sent, MAX(pulled_at) AS pulled,
        SUM(CASE WHEN pulled_at IS NULL THEN 0 ELSE 1 END) AS pulled_n FROM billing_accounts WHERE key_hash = ? GROUP BY batch, store_name ORDER BY sent DESC LIMIT 20`).bind(one.h),
    ]);
    const k = { key: one.h };
    const acts = one.exempt === "owner" ? "" : [one.family ? btn(k, "charge", "Charge") : btn(k, "family", "Friends and Family"),
      c.mode === "test" ? (one.tester ? btn(k, "untester", "Not a tester") : btn(k, "tester", "Tester")) : "",
      one.b && one.b.dispute_hold ? btn(k, "clear-hold", "Clear dispute hold", "ok") : ""].join("");
    const rows = lines.results.map((l) => {
      // A held line its monthly plan's payment then covered was never owed: no Charge again for it.
      const st = lineState(l, now) === "canceled" && l.cancel_src === "covered" ? "covered" : lineState(l, now), f = { line: l.id };
      const a = st === "due" || st === "overdue" ? btn(f, "waive", "Waive") + btn(f, "mark-paid", "Mark paid")
        : st === "disputed" ? btn(f, "dispute-waive", "Waive") + btn(f, "dispute-keep", "Keep", "rm") : st === "waived" ? btn(f, "unwaive", "Undo waive")
        : st === "canceled" ? btn(f, "charge-again", "Charge again") : st === "held" ? btn(f, "waive", "Waive") : "";
      const note = l.dispute_at ? `<br><span style="font-size:12px">“${esc(l.dispute_note || "No note")}”${l.dispute_answer ? ` · ${l.dispute_answer === "waived" ? "you waived it" : "you kept it"}` : ""}</span>` : "";
      return `<tr><td style="white-space:nowrap">${esc(l.order_at)}</td><td class="em">${esc(l.store_name || accountStoreName(l.store))} #${esc(l.order_no)}<br><span style="font-size:12px">${esc([l.item + (l.qty && l.qty !== "1" ? ` ×${l.qty}` : ""), l.profile, SOURCE_TEXT[l.source] || l.source].filter((x) => String(x).trim()).join(" · "))}</span></td>
        <td><span style="color:${STATE_COLOR[st] || "#b9c6ea"}">${esc(STATE_TEXT[st])}</span>${st === "due" || st === "overdue" ? `<br><span style="font-size:12px;white-space:nowrap">due ${esc(dueText(l.due_at))}</span>` : ""}${note}</td><td>${money(l.amount)}<br><span style="font-size:12px">${esc(basisNote(l.basis, l.basis_from, l.basis_total))}</span></td><td class="act">${a}</td></tr>`;
    }).join("");
    const bat = batches.results.map((x) => `<tr><td>${esc(day(x.sent))}</td><td class="em">${esc(x.store_name)}: ${esc(String(x.profiles || "").slice(0, 300))}</td><td>${x.pulled_n ? `${x.pulled_n} of ${x.n} pulled, last ${esc(day(x.pulled))}` : "Still out"}</td></tr>`).join("");
    return page(200, "Billing", "", `${msgs}<p><a class="back" href="${esc(base)}">← All buyers</a></p>
      <p class="who">${esc(one.name)}</p>
      <p class="small">${one.last4 ? `License …${esc(one.last4)} · ` : ""}${esc(one.plan)} · ${esc(one.status)}${one.off ? " · License turned off" : ""}${one.tester ? " · Tester" : ""}</p>
      ${acts ? `<div class="row">${acts}</div>` : ""}
      <p class="small">Friends and Family always pay ${esc(money(PRICE_FAMILY))} per checkout, whatever the order's amount, with no plan to pick; Submit is off for them only while a checkout is overdue or a payment is disputed with their bank. Charge makes them pay like any buyer approved after payments began: ${esc(tierWords())} (${esc(money(price))} when FAFO can't tell an order's amount), for checkouts from then on.${c.mode === "test" ? " In test mode only testers see plans and pay, with Stripe's test cards." : ""}</p>
      <h3>Their invoice</h3>
      ${rows ? `<table><thead><tr><th>Date</th><th>Checkout</th><th>State</th><th>Amount</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="small">No checkouts yet.</p>`}
      <h3>Add a checkout</h3>
      <form class="edit" method="post" action="${esc(url.pathname)}">${hidden}<input type="hidden" name="b" value="${esc(bq)}"><input type="hidden" name="key" value="${esc(one.h)}">
        <label>Store${storeSelect("target")}</label><label>Order number<input name="order" maxlength="40" autocomplete="off" spellcheck="false"></label>
        <label>Date<input name="date" type="date" value="${esc(today)}"></label><label>Item<input name="item" maxlength="80"></label><label>Note<input name="note" maxlength="60"></label>
        <label>Order amount before tax<input name="amount" inputmode="decimal" maxlength="20" autocomplete="off" spellcheck="false" placeholder="Leave empty if you don't know it"></label>
        <p class="hint">Priced by its tier: ${esc(tierList())}. Left empty, it's ${esc(money(price))}, the price when the amount isn't known. Friends and Family always pay ${esc(money(PRICE_FAMILY))}.</p>
        <p class="go"><button class="go" type="submit" name="action" value="add">Add to their invoice</button></p></form>
      ${bat ? `<h3>Recent batches</h3><table><thead><tr><th>Sent</th><th>Slots on their own accounts</th><th>Pulled</th></tr></thead><tbody>${bat}</tbody></table>` : ""}
      <p class="hint">The link works until ${esc(when(o.created_at + BILL_LIST_TTL_MS))}.</p>`, true);
  }

  let seen = null;
  try { seen = seenRow.results[0] ? JSON.parse(seenRow.results[0].v) : null; } catch {}
  const ago = (x) => { const m = Math.max(0, Math.round((now - x) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const alerts = !sender || !seen || now - seen.at > 86400000
    ? `<p class="hint err">Checkouts on accounts you give out aren't being billed: turn on Order alerts for buyers in your desktop FAFO and keep it running.${seen ? ` Last from your FAFO ${esc(ago(seen.at))}.` : ""}</p>`
    : `<p class="small">Order alerts: last from your FAFO ${esc(ago(seen.at))}.</p>`;
  const sum = (f) => buyers.filter((x) => !x.exempt).reduce((n, x) => n + f(x), 0);
  const fam = buyers.filter((x) => x.family && !x.off).length, monthly = buyers.filter((x) => x.monthly).length;
  // The prices as they are now: the tiers by the order's amount before tax (2026-11-16), the Sunday rule, the monthly plan only
  // while it's offered (the owner removed it on 2026-11-12; the buyers already on one keep it), Friends and Family's (always
  // $5), and the price when the amount isn't known, from the box below.
  const prices = `A checkout is ${tierWords()}, due by the end of the Sunday after it (Eastern time; free if the store cancels it first)${monthlyOffered(env)
    ? `, or ${money(PRICE_MONTHLY)} a month for ${MONTHLY_SLOTS} slots (${money(PRICE_MONTHLY + PRICE_EXTRA)} for ${MONTHLY_SLOTS + EXTRA_SLOTS})`
    : monthly ? `. The monthly plan isn't offered any more: ${monthly === 1 ? "1 buyer with one keeps it until it ends" : `${monthly} buyers with one keep theirs until they end`}` : ""}. Friends and Family pay ${
      money(PRICE_FAMILY)} per checkout, due the same way. When FAFO can't tell an order's amount, it's ${money(price)}.`;
  const box = (id, label, cents, hint) => `<form class="edit" method="post" action="${esc(url.pathname)}">${hidden}
      <label for="${id}">${label}</label>
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span aria-hidden="true" style="color:#e6ecff;font-weight:600">$</span><input id="${id}" name="price" value="${(cents / 100).toFixed(2)}" inputmode="decimal" maxlength="8" required autocomplete="off" spellcheck="false" style="width:9ch;margin:0"><button class="go" style="width:auto;padding:10px 18px" type="submit" name="action" value="${id}">Save</button></div>
      <p class="hint">${hint}</p></form>`;
  const priceBox = box("price", "Price when the amount isn't known", price, `For checkouts FAFO can't tell the amount of (a buyer's FAFO that hasn't updated, or one you add without an amount). From now on; ones already on an invoice keep their price. Friends and Family always pay ${money(PRICE_FAMILY)}.`);
  // What a pasted line will add: the price it gives (Friends and Family's, its amount's tier, or the price when the amount
  // isn't known) and what it's priced on; or, for their FAFO's report of it, whether taking it over re-prices it (takeOver,
  // as lineStmt decides) or it keeps its own amount, saying so when the line's amount then isn't used.
  const pasteOutcome = (r) => {
    const b = pasteBasis(r.x), p = linePrice(r.out.price, b), fam = r.out.price === "family" ? " (Friends and Family)" : "";
    if (r.out.take) {
      const t = takeOver(r.out, b);
      return t.again ? `Will take over their FAFO's report · ${money(t.amount)}${fam} · ${t.note}`
        : `Will take over their FAFO's report · keeps ${money(t.amount)} · ${t.note}${t.unused ? ` (${unusedWhy(t, "here")})` : ""}`;
    }
    return `Will add${r.out.held ? " (on hold: their monthly payment failed)" : ""} · ${money(p != null ? p : price)}${fam} · ${basisNote(b && b.basis, "owner", "")}`;
  };
  let pastePart;
  if (preview) {
    const ok = preview.rows.filter((r) => r.out.ok).length;
    const who = (h) => (buyers.find((x) => x.h === h) || { name: "A buyer" }).name;
    pastePart = `<h3>Paste checkouts: check before adding</h3>
      <form class="edit" method="post" action="${esc(url.pathname)}">${hidden}<input type="hidden" name="store" value="${esc(preview.store)}"><input type="hidden" name="date" value="${esc(preview.date)}">
      <textarea name="paste" hidden>${esc(preview.paste)}</textarea>
      <table><thead><tr><th>Line</th><th>Buyer</th><th>Outcome</th></tr></thead><tbody>${preview.rows.map((r) => `<tr><td class="em">${esc(r.x.text)}<br><span style="font-size:12px">${esc([accountStoreName(r.x.store), r.x.orderNo ? "#" + r.x.orderNo : "", r.x.date, r.x.amount != null ? usd(r.x.amount) : ""].filter(Boolean).join(" · "))}</span></td>
        <td>${r.m.length > 1 ? `<select name="pick${r.i}" aria-label="Pick a buyer"><option value="">Pick a buyer</option>${r.m.map((y) => `<option value="${esc(y.hash)}"${r.chosen && r.chosen.hash === y.hash ? " selected" : ""}>${esc(who(y.hash))}${y.profile ? ` · ${esc(y.profile)}` : ""}</option>`).join("")}</select>`
          : r.chosen ? `${esc(who(r.chosen.hash))}${r.chosen.profile ? `<br><span style="font-size:12px">${esc(r.chosen.profile)}</span>` : ""}` : ""}</td>
        <td${r.out.ok ? ' style="color:#5fd39a"' : ""}>${esc(r.out.ok ? pasteOutcome(r) : r.out.why)}</td></tr>`).join("")}</tbody></table>
      <div class="row"><button class="ok" type="submit" name="action" value="paste-add">Add ${plural(ok, "checkout")}</button><button class="ed" style="width:auto" type="submit" name="action" value="paste-preview">Check again</button></div></form>
      <p><a class="back" href="${esc(base)}">← Start over</a></p>`;
  } else {
    pastePart = `<h3>Paste checkouts</h3>
      <form class="edit" method="post" action="${esc(url.pathname)}">${hidden}
        <label>Your bot's success log, one checkout per line<textarea name="paste" rows="5" spellcheck="false" autocomplete="off" placeholder="Each line needs the account's email and the order number"></textarea></label>
        <label>Store, for lines that don't name one${storeSelect("target")}</label><label>Date, for lines without one<input name="date" type="date" value="${esc(today)}"></label>
        <p class="hint">Each line is matched to the buyer who had that email out as a slot that day (their own account, or one you gave them). A dollar amount on a line (like $59.98) is taken as the order's amount before tax and prices it by its tier; without one, it's ${esc(money(price))}. Nothing is added until you check and confirm.</p>
        <p class="go"><button class="go" type="submit" name="action" value="paste-preview">Check</button></p></form>`;
  }
  const fold = (x) => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const body = buyers.filter((x) => !x.off || x.tot.owed).map((x) => `<tr data-q="${esc(fold(`${x.name} ${x.last4} ${x.plan} ${x.status}`))}"><td class="em">${esc(x.name)}${x.last4 ? `<br><span style="font-size:12px;color:#8090b8">License …${esc(x.last4)}${x.tester ? " · Tester" : ""}</span>` : ""}</td>
    <td>${esc(x.plan)}</td><td class="st"${/overdue|failed|hold/.test(x.status) ? ' style="color:#ff8a80"' : / owed/.test(x.status) ? ' style="color:#ffd27a"' : ""}>${esc(x.status)}</td>
    <td class="act"><a href="${esc(base)}&b=${x.h.slice(0, 16)}">Details</a></td></tr>`).join("");
  return page(200, "Billing", "", `${msgs}
    <p class="who">${c.mode === "test" ? "Test mode: only testers are charged" : "Payments are on"}</p>
    <p class="small">Owed ${money(sum((x) => x.tot.owed))} · Overdue ${money(sum((x) => x.tot.overdue))} · Paid in the last 30 days ${money(paid30.results[0].s)} · ${plural(monthly, "monthly plan")} · ${fam} Friends and Family</p>
    ${alerts}
    <p class="small">${esc(prices)} Buyers you approved before payments began are Friends and Family; Details moves anyone either way. Refunds are made in your Stripe Dashboard.</p>
    ${priceBox}
    ${pastePart}
    <h3>Buyers</h3>
    ${body ? `<div class="find"><input type="search" id="find" placeholder="Search by name, last 4, plan or status" aria-label="Search buyers"><span class="shown" id="shown"></span></div>
    <table><thead><tr><th>Buyer</th><th>Plan</th><th>Status</th><th></th></tr></thead><tbody>${body}</tbody></table>${PREMIUM_SCRIPT}` : "<p>No buyers yet.</p>"}
    <p class="hint">The link works until ${esc(when(o.created_at + BILL_LIST_TTL_MS))}.</p>`, true);
}

async function admin(request, env, path) {
  const auth = request.headers.get("authorization") || "";
  if (!env.ADMIN_TOKEN || !(await sameText(auth, "Bearer " + env.ADMIN_TOKEN))) return json({ error: "unauthorized" }, 401);

  if (request.method === "GET" && path === "/admin/pictures") {
    const q = String(new URL(request.url).searchParams.get("q") || "").slice(0, 300), words = pictureWords(q), trace = { groups: [], fits: [] };
    const cached = await env.DB.prepare("SELECT q, product_id, name, until, at FROM picture_finds WHERE q = ?").bind(picKeyOf(words)).first();
    const r = new Set(words.filter((w) => !isSeries(w))).size < 2 ? { product: null, short: true } : await pictureSearch(env, words, Date.now(), trace);
    return json({ q, words, cached, result: r, ...trace }, 200, NO_STORE);
  }
  if (request.method === "GET" && path === "/admin/billing") {
    const mode = stripeMode(env), now = Date.now();
    // Every unpaid line written before the Sunday rule on it (its marker too), and a price below $10 moved to $10 (priceTen),
    // as it shows the price; with payments off, nothing's written.
    if (billingOn(env)) {
      await dueSundays(env, now, true);
      await priceTen(env, now).catch((e) => console.error("billing price", e && e.message));
    }
    const [people, plans, owed, cfg] = await env.DB.batch([
      env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN family = 1 THEN 1 ELSE 0 END), 0) AS family, COALESCE(SUM(CASE WHEN family = 0 THEN 1 ELSE 0 END), 0) AS charge,
        COALESCE(SUM(tester), 0) AS testers, COALESCE(SUM(CASE WHEN seen_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS seen FROM billing_people`),
      env.DB.prepare("SELECT COALESCE(plan, 'none') AS plan, COUNT(*) AS n FROM billing WHERE mode = ? GROUP BY plan").bind(mode),
      env.DB.prepare(`SELECT COALESCE(SUM(amount), 0) AS owed, COALESCE(SUM(CASE WHEN due_at < ? AND NOT ${DISPUTED} THEN amount END), 0) AS overdue, COUNT(*) AS lines
        FROM billing_lines WHERE mode = ? AND ${OWED}`).bind(now, mode),
      env.DB.prepare("SELECT k, v FROM billing_config"),
    ]);
    const conf = Object.fromEntries(cfg.results.map((x) => [x.k, x.v])), parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
    const num = (k) => conf[k] ? Number(conf[k]) : null, unknown = await checkoutPrice(env);
    // prices.tiers: the price by the order's amount before tax (2026-11-16); prices.checkout (and prices.unknown): the price
    // when the amount isn't known as set now (the Billing page's box, 2026-11-12, the price per checkout until 2026-11-16), and prices.family Friends and
    // Family's (always $5, 2026-11-13); familyFrom: since when Friends and Family are charged; dueSunday: when unpaid lines
    // were moved onto the Sunday rule; priceTen: when a price below $10 was moved to $10 (or found $10 or more, or a price
    // was saved on the Billing page first); offered: the plans buyers can pick.
    return json({ on: billingOn(env), mode, onSince: { live: num("on_since:live"), test: num("on_since:test") }, backOn: { live: num("back_on:live"), test: num("back_on:test") }, offSeen: num("off_seen"),
      familyFrom: { live: num("family_from:live"), test: num("family_from:test") }, dueSunday: num("due_sunday"), priceTen: conf.price_ten ? parseInt(conf.price_ten, 10) : null,
      alertsSeen: parse(conf.alerts_seen || "null"), prices: { checkout: unknown, unknown, family: PRICE_FAMILY, tiers: tiersOut(), live: parse(conf["prices:live"] || "null"), test: parse(conf["prices:test"] || "null") }, offered: plansOf(env),
      people: people.results[0], plans: Object.fromEntries(plans.results.map((x) => [x.plan, x.n])), owed: owed.results[0] }, 200, NO_STORE);
  }
  if (request.method === "GET" && path === "/admin/premium") {
    const { results } = await env.DB.prepare(
      "SELECT p.key_last4, p.granted_at, l.username FROM premium p LEFT JOIN licenses l ON l.key_hash = p.key_hash ORDER BY p.granted_at DESC").all();
    const s = await currentAlertSender(env);
    return json({ premium: results, alertSender: s ? { key_last4: s.key_last4, username: s.username || null } : null });
  }
  if (request.method === "GET" && path === "/admin/licenses") {
    // Each with the Terms of Service its user accepted (2026-11-17): {version, at}, or null for a key from before them.
    const { results } = await env.DB.prepare(
      `SELECT l.discord_id, l.username, l.license_key, l.issued_at, l.revoked_at, t.version AS terms_version, t.accepted_at AS terms_at
       FROM licenses l LEFT JOIN terms_accepts t ON t.discord_id = l.discord_id ORDER BY l.issued_at DESC`).all();
    return json({ licenses: results.map(({ terms_version, terms_at, ...l }) => ({ ...l, terms: terms_version ? { version: terms_version, at: terms_at } : null })) });
  }
  if (request.method === "GET" && path === "/admin/slots") {
    // `limits`: the one number per license from before 2026-11-18 (each store's until it has its own); `storeLimits`: each
    // license with a number of its own at a store, by its last 4 (each store's limit, the base the others have, their sum and
    // the smallest); each request with its numbers per store (`stores`, once it has them).
    const origin = new URL(request.url).origin;
    const [limits, own, reqs, reqStores] = await env.DB.batch([
      env.DB.prepare("SELECT key_hash, slot_limit, updated_at FROM slot_limits ORDER BY updated_at DESC"),
      env.DB.prepare(`SELECT s.key_hash, s.store, s.slot_limit, s.updated_at, b.slot_limit AS base, l.username,
        COALESCE(substr(l.license_key, -4), (SELECT key_last4 FROM slot_requests r WHERE r.key_hash = s.key_hash ORDER BY r.created_at DESC LIMIT 1)) AS key_last4
        FROM slot_store_limits s LEFT JOIN slot_limits b ON b.key_hash = s.key_hash LEFT JOIN licenses l ON l.key_hash = s.key_hash`),
      env.DB.prepare("SELECT * FROM slot_requests ORDER BY created_at DESC LIMIT 200"),
      env.DB.prepare(`SELECT request_id, store, current_limit, requested, granted FROM slot_request_stores
        WHERE request_id IN (SELECT id FROM slot_requests ORDER BY created_at DESC LIMIT 200)`),
    ]);
    const byKey = new Map();
    for (const r of own.results) {
      let x = byKey.get(r.key_hash);
      if (!x) {
        const base = r.base ?? slotDefault(env);
        byKey.set(r.key_hash, x = { key_last4: r.key_last4 || null, username: r.username || null, base, stores: Object.fromEntries(SLOT_STORES.map((k) => [k, base])), updated_at: 0 });
      }
      if (SLOT_STORES.includes(r.store)) x.stores[r.store] = r.slot_limit;
      x.updated_at = Math.max(x.updated_at, r.updated_at);
    }
    // `total` the stores' sum, `limit` the smallest (the one limit FAFO before 1.9.158 is given: storeLimits).
    const storeLimitsOut = [...byKey.values()].map((x) => { const v = SLOT_STORES.map((k) => x.stores[k]);
      return { ...x, limit: Math.min(...v), total: v.reduce((n, k) => n + k, 0) }; }).sort((a, b) => b.updated_at - a.updated_at);
    const rowsOf = new Map();
    for (const r of reqStores.results) (rowsOf.get(r.request_id) || rowsOf.set(r.request_id, []).get(r.request_id)).push(r);
    return json({ default: slotDefault(env), stores: SLOT_STORES, limits: limits.results, storeLimits: storeLimitsOut,
      requests: reqs.results.map(({ review_token, key_hash, ...q }) => {
        const out = slotRequestOut(q, slotRowsOrder(rowsOf.get(q.id) || []));
        return { ...q, ...(out.stores ? { stores: out.stores } : {}), review_url: `${origin}/slots/review/${q.id}?t=${review_token}` };
      }) });
  }
  if (request.method === "GET" && path === "/admin/submissions") {
    const origin = new URL(request.url).origin;
    const [keys, subs, pulls] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM submit_keys ORDER BY created_at DESC LIMIT 50"),
      env.DB.prepare(`SELECT s.id, s.key_last4, s.name, s.username, s.slots, s.bytes, s.key_id, s.created_at, r.status AS review, r.decided_at, r.review_token
        FROM submissions s LEFT JOIN submission_reviews r ON r.id = s.id ORDER BY s.created_at DESC LIMIT 200`),
      env.DB.prepare("SELECT id, key_last4, name, username, slots, key_id, created_at FROM pulls ORDER BY created_at DESC LIMIT 200"),
    ]);
    return json({ keys: keys.results.map(({ review_token, key_hash, ...k }) => ({ ...k, review_url: `${origin}/submit/review/${k.id}?t=${review_token}` })),
      submissions: subs.results.map(({ review_token, ...x }) => review_token ? { ...x, review_url: `${origin}/submissions/review/${x.id}?t=${review_token}` } : x), pulls: pulls.results });
  }
  if (request.method === "GET" && path === "/admin/applications") {
    // Each with the Terms of Service its user accepted (2026-11-17): {version, at}, or null for a request from before them.
    const { results } = await env.DB.prepare(
      `SELECT a.discord_id, a.username, a.status, a.created_at, a.decided_at, a.review_token, t.version AS terms_version, t.accepted_at AS terms_at
       FROM applications a LEFT JOIN terms_accepts t ON t.discord_id = a.discord_id ORDER BY a.created_at DESC`).all();
    const origin = new URL(request.url).origin;
    return json({ applications: results.map(({ review_token, terms_version, terms_at, ...a }) => ({ ...a,
      terms: terms_version ? { version: terms_version, at: terms_at } : null, review_url: `${origin}/review/${a.discord_id}?t=${review_token}` })) });
  }
  if (request.method === "GET" && path === "/admin/accounts") {
    const origin = new URL(request.url).origin;
    const [stores, given, offers, removals] = await env.DB.batch([
      env.DB.prepare(`SELECT store, COUNT(*) AS total, SUM(CASE WHEN key_hash IS NULL THEN 1 ELSE 0 END) AS free,
        SUM(CASE WHEN sent_at IS NOT NULL THEN 1 ELSE 0 END) AS sent FROM accounts WHERE ${OWN_ACCOUNT} GROUP BY store ORDER BY store`),
      env.DB.prepare(`SELECT store, email, key_last4, store_name, profile, batch, assigned_at, sent_at, NOT (${OWN_ACCOUNT}) AS reused FROM accounts WHERE key_hash IS NOT NULL ORDER BY assigned_at DESC LIMIT 500`),
      env.DB.prepare("SELECT id, store, store_name, count, key_last4, name, username, status, added, created_at, decided_at, review_token FROM account_offers ORDER BY created_at DESC LIMIT 50"),
      env.DB.prepare("SELECT id, count, key_last4, name, username, status, removed, created_at, decided_at, review_token FROM account_removals ORDER BY created_at DESC LIMIT 50"),
    ]);
    // The one list's inboxes (2026-10-23): how many accounts each has, and how many are free.
    const inboxes = (await listInboxes(env)).map((b) => ({ name: b.name, mine: !!b.mine, total: b.n, free: b.free }));
    // Accounts that don't work, set aside (2026-10-23): how many on each list.
    const { results: setAside } = await env.DB.prepare("SELECT list, COUNT(*) AS n FROM accounts_aside GROUP BY list").all();
    const aside = Object.fromEntries(Object.keys(ASIDE).map((k) => [k, (setAside.find((r) => r.list === k) || { n: 0 }).n]));
    return json({ limit: assignLimit(env), stores: stores.results, inboxes, aside, given: given.results,
      offers: offers.results.map(({ review_token, ...o }) => ({ ...o, review_url: `${origin}/accounts/review/${o.id}?t=${review_token}` })),
      removals: removals.results.map(({ review_token, ...o }) => ({ ...o, review_url: `${origin}/accounts/removal/${o.id}?t=${review_token}` })) });
  }
  // {email} (with {store} if it's on more than one store's list), or free: {key} for every account a license has.
  if (request.method === "POST" && (path === "/admin/accounts/free" || path === "/admin/accounts/remove")) {
    const b = await request.json().catch(() => ({}));
    const free = path === "/admin/accounts/free", email = String(b.email || "").trim().toLowerCase();
    const where = free && b.key && !email ? ["key_hash = ?", await keyHash(b.key)]
      : email ? (b.store ? ["email_norm = ? AND store = ?", email, String(b.store)] : ["email_norm = ?", email]) : null;
    if (!where) return json({ error: free ? "send {email} or {key}" : "send {email}" }, 400);
    const r = free ? await freeAccounts(env, where[0], ...where.slice(1)) : await env.DB.prepare(`DELETE FROM accounts WHERE ${where[0]}`).bind(...where.slice(1)).run();
    await sweepParked(env);   // a Target account parked for a Pokémon Center slot freed here goes back too
    if (!free) await sweepInboxes(env);
    const { results: stores } = await env.DB.prepare("SELECT DISTINCT store FROM accounts").all();
    for (const x of stores) await stockCheck(env, x.store, x.store, false);
    return json({ ok: true, changed: r.meta ? r.meta.changes : 0 });
  }
  if (request.method === "POST" && (path === "/admin/revoke" || path === "/admin/restore")) {
    const b = await request.json().catch(() => ({}));
    const where = b.discord_id ? ["discord_id = ?", String(b.discord_id)]
      : b.key ? ["key_hash = ?", await keyHash(b.key)] : null;
    if (!where) return json({ error: "send {discord_id} or {key}" }, 400);
    const set = path === "/admin/revoke" ? "revoked_at = " + Date.now() : "revoked_at = NULL";
    const [upd] = await env.DB.batch([
      env.DB.prepare(`UPDATE licenses SET ${set} WHERE ${where[0]}`).bind(where[1]),
      env.DB.prepare("UPDATE list_state SET version = version + 1 WHERE id = 1"),
    ]);
    return json({ ok: true, changed: upd.meta ? upd.meta.changes : 0 });
  }
  if (path === "/admin/vaults" && request.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT v.key_hash, v.rev, v.size, v.device, v.created_at, v.updated_at, v.fails, l.username, l.discord_id
      FROM vaults v LEFT JOIN licenses l ON l.key_hash = v.key_hash ORDER BY v.updated_at DESC`).all();
    return json({ vaults: results.map((r) => ({ license: r.key_hash.slice(0, 12), username: r.username || null, discordId: r.discord_id || null, rev: r.rev, size: r.size, device: r.device, createdAt: r.created_at, updatedAt: r.updated_at, wrongPasswords: r.fails })) });
  }
  if (path === "/admin/alerts" && request.method === "GET") {
    const senders = await env.DB.prepare("SELECT id, key_last4, name, username, status, created_at, decided_at FROM alert_senders ORDER BY created_at DESC LIMIT 50").all();
    const sent = await env.DB.prepare(`SELECT a.key_hash, COUNT(*) AS n, MAX(a.created_at) AS last, l.username, w.key_hash IS NOT NULL AS hook
      FROM alerts a LEFT JOIN licenses l ON l.key_hash = a.key_hash LEFT JOIN alert_webhooks w ON w.key_hash = a.key_hash GROUP BY a.key_hash ORDER BY last DESC`).all();
    return json({ senders: senders.results, buyers: sent.results.map((r) => ({ license: r.key_hash.slice(0, 12), username: r.username || null, alerts: r.n, last: r.last, discordWebhook: !!r.hook })) });
  }
  if (path === "/admin/raffles" && request.method === "GET") {
    // The webhooks for Target drawing wins: how many are set, the wins they posted, and how many failed last. No win is kept for
    // a buyer since 2026-12-08 (the owner: "Keep Target Raffle separate from buyer's link accounts").
    const h = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(posted), 0) AS posted, COALESCE(SUM(CASE WHEN last_error IS NOT NULL THEN 1 ELSE 0 END), 0) AS failing FROM raffle_webhooks").first();
    return json({ hooks: { set: h.n, posted: h.posted, failing: h.failing } }, 200, NO_STORE);
  }
  return json({ error: "not found" }, 404);
}

async function sameText(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(x, y)
    : btoa(String.fromCharCode(...new Uint8Array(x))) === btoa(String.fromCharCode(...new Uint8Array(y)));
}

// ---- keys ----------------------------------------------------------------------------

// Matches the app: PVLT-XXXX-XXXX-XXXX-XXXX, hashed as sha256("pvlt:" + key without dashes).
function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => KEY_ALPHABET[b & 31]).join("");
  return "PVLT-" + chars.match(/.{4}/g).join("-");
}
async function keyHash(key) {
  const norm = String(key || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pvlt:" + norm));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
// ============ The owner's master list (2026-12-12) ============
// The owner: "every time a buyer pull a profile back or submits a new profile then a new master list is automatically
// created and be send to my discord"; their choices: built in their own FAFO, posted once things go quiet, approved slots
// only, and Costco first ("build it for Costco only"). This worker can't read it. Each Costco batch posted to the channel
// is kept sealed for the owner's collecting key (the submit_keys key the owner confirmed: the PVSUB1 scheme FAFO's codes
// use, ECDH P-256, HKDF-SHA-256 with info "profile-vault-submission-v1", AES-GCM), and so is what a buyer's FAFO sends of
// its approved Costco slots from before this began (a backfill, one per license, replaced as it changes). A batch counts
// once the owner approves it (`ok`); a declined one is deleted. Pulls are kept as a hash of the buyer and the profile's
// name (masterPullHash), never the name. The owner's FAFO asks GET /master/status every minute, and once nothing has
// changed for 5 minutes fetches GET /master/feed, opens the items, drops pulled slots and posts the files with POST
// /master/post, which claims `posted_upto` first so two of the owner's devices post once.
// Hayha first, then Stellar (the owner, 2026-12-15: "all hayha first then stellar"); the files post in this Map's order.
const MASTER_FILES = new Map([["master-costco-profile-hayha.Hayha", "application/octet-stream"], ["master-costco-logins.txt", "text/plain"],
  ["master-costco-profile-stellar.json", "application/json"], ["master-costco-accounts-stellar.csv", "text/csv"], ["master-costco-imap-stellar.csv", "text/csv"],
  // What to take out of the bots and add since the list before (the owner, 2026-12-13): FAFO compares the list it posts with
  // the last one's record (posted_snap below). The profiles added since also come on their own, Hayha then Stellar, so the owner
  // can import just the additions (the owner, 2026-12-15); they're sent only when there's something new.
  ["master-costco-changes-profile-hayha.Hayha", "application/octet-stream"], ["master-costco-changes-profile-stellar.json", "application/json"],
  ["master-costco-changes.txt", "text/plain"]]);
// Target's and Pokémon Center's lists (2026-12-14): Stellar's profiles and Valor's, Target's Stellar account and IMAP lists,
// and each one's changes, posted in this order.
const MASTER_STORE_FILES = {
  costco: MASTER_FILES,
  target: new Map([["master-target-profile-stellar.json", "application/json"], ["master-target-profile-valor.json", "application/json"],
    ["master-target-accounts-stellar.csv", "text/csv"], ["master-target-imap-stellar.csv", "text/csv"], ["master-target-changes.txt", "text/plain"]]),
  pokemoncenter: new Map([["master-pokemoncenter-profile-stellar.json", "application/json"], ["master-pokemoncenter-profile-valor.json", "application/json"],
    ["master-pokemoncenter-changes.txt", "text/plain"]]),
};
const MASTER_FILE_MAX = 3000000, MASTER_SEALED_MAX = 1900000, MASTER_KEEP_MS = 365 * 86400000, MASTER_BACKFILLS_PER_DAY = 40;
const MASTER_SEALED_RE = /^PVSUB1\.[A-Za-z0-9_-]{80,100}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$/;
const masterNorm = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const masterBid = (hash) => String(hash).slice(0, 16);
const isCostcoKey = (key, name) => [String(key || "").replace(/^other:/, ""), name].some((x) => String(x || "").trim().toLowerCase() === "costco");
// Target and Pokémon Center have master lists of their own (2026-12-14, the owner: "Create a master list for Pokémon center
// and target"; their choices: Stellar and Valor files, a slot on Use Assigned Account with the account it has now, and a post
// per store). Costco's keys, kinds and hashes are as they were; the other stores' carry their key.
const MASTER_LIST_STORES = ["costco", "target", "pokemoncenter"];
const MASTER_STORE_NAMES = { costco: "Costco", target: "Target", pokemoncenter: "Pokémon Center" };
function masterStoreOf(key, name) {
  if (isCostcoKey(key, name)) return "costco";
  const k = String(key || "").trim().toLowerCase(), n = String(name || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (k === "target" || (!k && n === "target")) return "target";
  if (k === "pokemoncenter" || (!k && n === "pokemon center")) return "pokemoncenter";
  return "";
}
const masterKind = (base, store) => store === "costco" ? base : base + ":" + store;
// The kinds of a store's events, for SQL (from the constants above only).
const masterKindsSql = (store) => "(" + ["approve", "pull", "backfill", "reassign"].map((b) => `'${masterKind(b, store)}'`).join(", ") + ")";
const masterK = (store, k) => store === "costco" ? k : k + ":" + store;
// A pull's hash: the buyer's first 16 hex and the profile's name, and for Target and Pokémon Center the store's key too (a
// person's Target and Pokémon Center profiles share a name).
const masterPullHash = (hash, profile, store = "costco") => sha256Hex(masterBid(hash) + "|" + (store === "costco" ? "" : store + "|") + masterNorm(profile));
const masterLabel = (lic, name) => sentBy(lic.username, name || "", lic.last4).bold || `license …${lic.last4}`;
// The last list's record (posted_snap: its slots by buyer and profile, sealed for the owner's key, up to 1.9 MB) is read only
// by the feed, never by every status.
async function masterState(env) {
  const { results } = await env.DB.prepare("SELECT k, v FROM master_state WHERE k <> 'posted_snap' AND k NOT LIKE 'posted_snap:%'").all();
  return Object.fromEntries(results.map((r) => [r.k, r.v]));
}
const masterSet = (env, k, v) => env.DB.prepare("INSERT INTO master_state (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, String(v));
// On while the owner's collecting key is confirmed and they haven't turned it off.
async function masterOn(env) {
  const [key, st] = await Promise.all([activeSubmitKey(env), masterState(env)]);
  return { key, st, on: !!(key && key.pub) && st.off !== "1" };
}
function b64uOf(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const bytesOfB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function sealForOwner(pubB64u, payload) {
  const ECDH = { name: "ECDH", namedCurve: "P-256" };
  const pub = await crypto.subtle.importKey("raw", bytesOfB64u(pubB64u), ECDH, false, []);
  const eph = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const epk = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, eph.privateKey, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: epk, info: new TextEncoder().encode("profile-vault-submission-v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(payload))));
  return "PVSUB1." + [b64uOf(epk), b64uOf(iv), b64uOf(ct)].join(".");
}
const masterEvent = (env, kind, hash, label, n, at) => env.DB.prepare("INSERT INTO master_events (id, at, kind, key_hash, label, n) VALUES (?, ?, ?, ?, ?, ?)")
  .bind(randomId(12), at, kind, hash, label, n);
// A batch's Costco, Target and Pokémon Center groups, sealed for the owner, once its message is recorded: each group's slots
// CSV as posted, the page's own AYCD list for those rows (1.9.87+), its logins (Costco's with their inbox access, the lines
// Kim-costco-logins.txt has; Target's email:password), Target's and Pokémon Center's inbox access file (email:app password, a
// line per inbox) and which rows were on Use Assigned Account (`asg`, [first row, how many]: the owner's FAFO shows those
// with the account they have now).
async function masterKeepBatch(env, s, lic, files, label) {
  if (!files) return;
  const groups = files.filter((f) => f.kind === "profiles" && masterStoreOf(f.storeKey, f.store) && (masterStoreOf(f.storeKey, f.store) !== "costco" || isCostcoFile(f, files)));
  if (!groups.length) return;
  const m = await masterOn(env);
  if (!m.on) return;
  const counts = {};
  const out = groups.map((f) => {
    const st = masterStoreOf(f.storeKey, f.store);
    const a = files.find((x) => x.kind === "aycd" && x.store === f.store && x.storeKey === f.storeKey);
    const im = st === "costco" ? null : files.find((x) => x.kind === "imap" && x.store === f.store && (x.storeKey || "") === (f.storeKey || ""));
    const g = { store: f.store, storeKey: f.storeKey || "", csv: f.text, aycd: a && a.app ? a.list : null, logins: masterLoginsOf(f, files),
      ...(im ? { imap: String(im.text || "") } : {}), ...(Array.isArray(f.masterAsg) ? { asg: f.masterAsg } : {}) };
    counts[st] = (counts[st] || 0) + parseCsv(g.csv).slice(1).filter((r) => r.some((c) => String(c).trim())).length;
    return g;
  });
  const slots = Object.values(counts).reduce((n, x) => n + x, 0);
  const sealed = await sealForOwner(m.key.pub, { v: 1, kind: "batch", groups: out });
  if (sealed.length > MASTER_SEALED_MAX) { console.error("master: batch too large to keep", s.id); return; }
  // Its Approve link went out with its first message, so the owner may have decided already: the review's status is read in
  // the same statement as the row is written (a declined batch isn't kept, an approved one is kept approved, with its events),
  // and a decision after it finds the row (masterDecided).
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`INSERT OR REPLACE INTO master_items (id, kind, key_hash, label, key_pub, sealed, slots, sig, ok, created_at)
      SELECT ?, 'batch', ?, ?, ?, ?, ?, '', CASE WHEN r.status = 'approved' THEN 1 ELSE 0 END, ? FROM submission_reviews r WHERE r.id = ? AND r.status <> 'declined'`)
      .bind(s.id, lic.hash, label, m.key.pub, sealed, slots, now, s.id),
    env.DB.prepare("DELETE FROM master_item_stores WHERE id = ?").bind(s.id),
    ...Object.entries(counts).map(([st, n]) => env.DB.prepare(`INSERT INTO master_item_stores (id, store, slots) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM master_items WHERE id = ?)`)
      .bind(s.id, st, n, s.id)),
    ...masterApproveEvents(env, s.id, now),
  ]);
}
// An approved batch's events, one per store with slots ('approve' for Costco, 'approve:target'…), each written once; one
// kept before 2026-12-14 has no store rows and is Costco's.
const masterApproveEvents = (env, id, at) => [
  env.DB.prepare(`INSERT OR IGNORE INTO master_events (id, at, kind, key_hash, label, n)
    SELECT 'approve:' || CASE WHEN s.store = 'costco' THEN '' ELSE s.store || ':' END || i.id, ?2, CASE WHEN s.store = 'costco' THEN 'approve' ELSE 'approve:' || s.store END,
      i.key_hash, i.label, s.slots FROM master_items i JOIN master_item_stores s ON s.id = i.id WHERE i.id = ?1 AND i.kind = 'batch' AND i.ok = 1 AND s.slots > 0`).bind(id, at),
  env.DB.prepare(`INSERT OR IGNORE INTO master_events (id, at, kind, key_hash, label, n) SELECT 'approve:' || i.id, ?2, 'approve', i.key_hash, i.label, i.slots FROM master_items i
    WHERE i.id = ?1 AND i.kind = 'batch' AND i.ok = 1 AND i.slots > 0 AND NOT EXISTS (SELECT 1 FROM master_item_stores s WHERE s.id = i.id)`).bind(id, at),
];
// A profiles file's logins: the logins file after it with its store's name, before that store's next profiles file (logins
// follow their store's profiles); Costco's as they go to the channel (costcoLogins).
function masterLoginsOf(f, files) {
  for (let i = files.indexOf(f) + 1; i < files.length; i++) {
    const x = files[i];
    if (x.store !== f.store) continue;
    if (x.kind === "profiles") break;
    if (x.kind === "logins") return isCostcoFile(f, files) ? costcoLogins(x, files) : String(x.text || "");
  }
  return "";
}
// The owner's decision on a batch: approved, it's in the list from now (an event, so the list posts); declined, it goes.
async function masterDecided(env, r, status, now) {
  if (status !== "approved") { await env.DB.batch([env.DB.prepare("DELETE FROM master_items WHERE id = ? AND kind = 'batch'").bind(r.id),
    env.DB.prepare("DELETE FROM master_item_stores WHERE id = ? AND NOT EXISTS (SELECT 1 FROM master_items WHERE id = ?)").bind(r.id, r.id)]); return; }
  const it = await env.DB.prepare("UPDATE master_items SET ok = 1 WHERE id = ? AND kind = 'batch' AND ok = 0 RETURNING key_hash, label, slots").bind(r.id).first();
  if (it && it.slots > 0) await env.DB.batch(masterApproveEvents(env, r.id, now));
}
// The owner's decisions that masterDecided didn't write (it runs once, and a D1 error there is only logged): an approved
// batch still at ok 0 is approved now, with its event; a declined one goes.
async function masterCatchUp(env, now) {
  // From the few rows still waiting (master_items_pending), each review read by its id: never a scan of the reviews.
  const [ok] = await env.DB.batch([
    env.DB.prepare(`UPDATE master_items SET ok = 1 WHERE kind = 'batch' AND ok = 0
      AND EXISTS (SELECT 1 FROM submission_reviews r WHERE r.id = master_items.id AND r.status = 'approved') RETURNING id, key_hash, label, slots`),
    env.DB.prepare(`DELETE FROM master_items WHERE kind = 'batch' AND ok = 0
      AND EXISTS (SELECT 1 FROM submission_reviews r WHERE r.id = master_items.id AND r.status = 'declined')`),
  ]);
  const evs = ok.results.filter((r) => r.slots > 0);
  if (evs.length) await env.DB.batch(evs.flatMap((r) => masterApproveEvents(env, r.id, now)));
}
// A pull of Costco slots: a hash for each, and an event so the list posts again.
// Page 1.9.171+ names the batch the pulled copy went out in, and drops only that copy (masterBuild), so a pull that arrives
// late, or is sent again, never drops a copy sent after it; a slot renamed since it was sent also gives the name it went out
// under (`sent`). From an older FAFO a pull has no batch and drops by time. One pull's event is written once (by its batch
// id), so an attempt sent again after a failed post isn't counted twice.
async function masterPulled(env, lic, slots, name, now, batch) {
  const by = new Map();
  for (const x of slots) { const st = x.profile ? masterStoreOf(x.storeKey, x.store) : ""; if (st) by.set(st, (by.get(st) || []).concat(x)); }
  if (!by.size) return;
  const keys = new Map();
  for (const [st, co] of by) for (const x of co) for (const n of [x.profile, x.sent].filter(Boolean)) keys.set(st + "|" + masterNorm(n) + "|" + x.batch, [st, masterNorm(n), x.batch]);
  const rows = await Promise.all([...keys.values()].map(async ([st, n, b]) => [await masterPullHash(lic.hash, n, st), b]));
  // One event per store (Costco's id as before), each written once.
  const evs = [...by.keys()].map((st) => ({ st, id: "pull:" + (st === "costco" ? "" : st + ":") + lic.hash.slice(0, 16) + ":" + batch, n: by.get(st).length }));
  // A pull sent again (its post failed) keeps the time it first came: one with no batch drops by time.
  const first = await env.DB.prepare("SELECT MIN(at) AS at FROM master_events WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(evs.map((e) => e.id))).first();
  if (first && first.at) now = first.at;
  await env.DB.batch([...rows.map(([h, b]) => env.DB.prepare(b
      ? "INSERT INTO master_pulls (key_hash, h, batch, at) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM master_pulls WHERE key_hash = ?1 AND h = ?2 AND batch = ?3)"
      : "INSERT OR IGNORE INTO master_pulls (key_hash, h, batch, at) VALUES (?1, ?2, ?3, ?4)").bind(lic.hash, h, b, now)),
    ...evs.map((e) => env.DB.prepare("INSERT OR IGNORE INTO master_events (id, at, kind, key_hash, label, n) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(e.id, now, masterKind("pull", e.st), lic.hash, masterLabel(lic, name), e.n))]);
}
// Reassigned accounts (See my list's Reassign): an event at each store a slot of theirs is at, by buyer, so Target's and
// Pokémon Center's master lists post with the new accounts.
async function masterReassigned(env, swapped, now) {
  const by = new Map();
  for (const x of swapped) for (const u of x.us || []) {
    if (u.store !== "target" && u.store !== "pokemoncenter") continue;
    const k = x.a.key_hash + "|" + u.store;
    by.set(k, { hash: x.a.key_hash, last4: x.a.key_last4, store: u.store, n: ((by.get(k) || {}).n || 0) + 1 });
  }
  if (!by.size) return;
  const hashes = [...new Set([...by.values()].map((x) => x.hash))];
  const { results } = await env.DB.prepare("SELECT key_hash, username FROM licenses WHERE key_hash IN (SELECT value FROM json_each(?))").bind(JSON.stringify(hashes)).all();
  const names = new Map(results.map((r) => [r.key_hash, r.username]));
  await env.DB.batch([...by.values()].map((x) => masterEvent(env, masterKind("reassign", x.store), x.hash,
    names.get(x.hash) ? "@" + names.get(x.hash) : `license …${x.last4 || ""}`, x.n, now)));
}
async function masterOwner(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return { err: json({ error: "license not recognized" }, 401) };
  const owner = await ownerHash(env);
  if (!owner || owner !== lic.hash) return { err: json({ error: "only your FAFO, the one that sends order alerts" }, 403) };
  return { lic };
}
// Buyers whose approved batches from before the lists began haven't been sent by their FAFO yet: Costco's from before
// `since`, Target's and Pokémon Center's from before `since_stores` (when their lists began), whose backfill has to be one a
// page 1.9.173+ sent (with its store rows: an older page's has Costco's only).
async function masterWaiting(env, store, since, owner, pub, since2) {
  if (!since) return [];
  // Costco's as before (pages 1.9.171 and 1.9.172 show it); Target's or Pokémon Center's: batches with that store's slots from
  // before since_stores (its own part of the review's stores line, "Target 3 (…) · Pokémon Center 1", never a note in another
  // store's part such as "reused from Target"), and no backfill for this key that a page 1.9.173+ sent (its store rows, that store's among them).
  const sql = store === "costco"
    ? `r.stores LIKE '%Costco%' AND r.created_at < ?1
        AND NOT EXISTS (SELECT 1 FROM master_items i WHERE i.key_hash = r.key_hash AND i.kind = 'backfill' AND i.key_pub = ?3)`
    : `(r.stores LIKE ?5 OR r.stores LIKE ?7) AND r.created_at < ?4
        AND NOT EXISTS (SELECT 1 FROM master_items i WHERE i.key_hash = r.key_hash AND i.kind = 'backfill' AND i.key_pub = ?3
          AND EXISTS (SELECT 1 FROM master_item_stores x WHERE x.id = i.id AND x.store = ?6))`;
  const { results } = await env.DB.prepare(`SELECT s.key_hash, MAX(s.username) AS username, MAX(s.name) AS name, MAX(s.key_last4) AS key_last4
    FROM submission_reviews r JOIN submissions s ON s.id = r.id
    WHERE r.status = 'approved' AND r.key_hash <> ?2 AND ${sql}
    GROUP BY s.key_hash LIMIT 50`).bind(...[Number(since), owner || "", pub || ""].concat(store === "costco" ? [] : [Number(since2 || since), (MASTER_STORE_NAMES[store] || store) + " %", store, "% · " + (MASTER_STORE_NAMES[store] || store) + " %"])).all();
  return results.map((x) => sentBy(x.username, x.name, x.key_last4).bold || `license …${x.key_last4}`);
}
async function masterStatusGet(request, env) {
  const o = await masterOwner(request, env);
  if (o.err) return o.err;
  const m = await masterOn(env);
  if (m.on) { await masterDropStale(env, Date.now()); await masterCatchUp(env, Date.now()); }
  // It starts (again) when it's first on and when the owner confirms another key: what was kept for the old key isn't served,
  // so every buyer with approved Costco slots from before is waited on until their FAFO sends them for this one.
  if (m.on && (!m.st.since || m.st.since_pub !== m.key.pub)) {
    const t = String(Date.now());
    await env.DB.batch([masterSet(env, "since", t), masterSet(env, "since_pub", m.key.pub), masterSet(env, "since_stores", t)]);
    m.st.since = t; m.st.since_pub = m.key.pub; m.st.since_stores = t;
  }
  // Target's and Pokémon Center's lists began with this worker (2026-12-14): their batches from before are waited on from then.
  if (m.on && !m.st.since_stores) { const t = String(Date.now()); await masterSet(env, "since_stores", t).run(); m.st.since_stores = t; }
  const [ch, cnt] = await env.DB.batch([
    env.DB.prepare("SELECT kind, MAX(at) AS at FROM master_events WHERE kind <> 'heard' GROUP BY kind"),
    env.DB.prepare("SELECT COUNT(*) AS items, COUNT(DISTINCT key_hash) AS buyers FROM master_items WHERE key_pub = ? AND (ok = 1 OR kind = 'backfill')").bind(m.key ? m.key.pub : ""),
  ]);
  const num = (k) => Number(m.st[k] || 0);
  // Each store's own list: when it last changed (its events) and what it last posted. Costco's are also the top-level fields
  // pages 1.9.171 and 1.9.172 read.
  const stores = Object.fromEntries(MASTER_LIST_STORES.map((st) => {
    const kinds = ["approve", "pull", "backfill", "reassign"].map((b) => masterKind(b, st));
    return [st, { changedAt: Math.max(0, ...ch.results.filter((r) => kinds.includes(r.kind)).map((r) => Number(r.at || 0))),
      postedUpTo: num(masterK(st, "posted_upto")), postedAt: num(masterK(st, "posted_at")), postedSlots: num(masterK(st, "posted_slots")),
      postedBuyers: num(masterK(st, "posted_buyers")) }];
  }));
  return json({ on: m.on, off: m.st.off === "1", pub: m.key ? m.key.pub : null, keyId: m.key ? m.key.key_id : null, since: num("since"), now: Date.now(),
    ...stores.costco, stores, items: cnt.results[0].items, buyers: cnt.results[0].buyers,
    // Who it's waiting on reads every batch's review: only when asked (?w=1: the owner's FAFO asks while Settings shows, or
    // every 10 minutes), else left out.
    // Who each list waits on (Costco's also as `waiting`, which pages 1.9.171 and 1.9.172 show).
    ...(new URL(request.url).searchParams.get("w") === "1" ? await (async () => {
      const by = {};
      for (const st of MASTER_LIST_STORES) by[st] = m.on ? await masterWaiting(env, st, m.st.since, o.lic.hash, m.key.pub, m.st.since_stores) : [];
      return { waiting: by.costco, waitingBy: by };
    })() : {}) });
}
async function masterFeedGet(request, env) {
  const o = await masterOwner(request, env);
  if (o.err) return o.err;
  const m = await masterOn(env);
  if (!m.on) return json({ on: false, items: [], pulls: [], changedAt: 0 });
  const now = Date.now();
  await masterDropStale(env, now);
  await env.DB.batch([env.DB.prepare("DELETE FROM master_items WHERE kind = 'batch' AND created_at < ?").bind(now - MASTER_KEEP_MS),
    env.DB.prepare("DELETE FROM master_pulls WHERE at < ?").bind(now - MASTER_KEEP_MS), env.DB.prepare("DELETE FROM master_events WHERE at < ?").bind(now - MASTER_KEEP_MS),
    env.DB.prepare("DELETE FROM master_item_stores WHERE NOT EXISTS (SELECT 1 FROM master_items i WHERE i.id = master_item_stores.id)")]);
  // Which store's list: Costco's when not named (pages 1.9.171 and 1.9.172), else ?store=target or pokemoncenter.
  const store = new URL(request.url).searchParams.get("store") || "costco";
  if (!MASTER_LIST_STORES.includes(store)) return json({ error: "store" }, 400);
  const [items, pulls, ch, snap, snapPub] = await env.DB.batch([
    // Only the items with slots at this store (one with no store rows is Costco's: a batch or backfill from before 2026-12-14).
    env.DB.prepare(`SELECT id, kind, key_hash, label, sealed, created_at FROM master_items WHERE key_pub = ?1 AND (ok = 1 OR kind = 'backfill')
      AND (EXISTS (SELECT 1 FROM master_item_stores s WHERE s.id = master_items.id AND s.store = ?2 AND s.slots > 0)
        OR (?2 = 'costco' AND NOT EXISTS (SELECT 1 FROM master_item_stores s WHERE s.id = master_items.id))) ORDER BY created_at`).bind(m.key.pub, store),
    env.DB.prepare("SELECT key_hash, h, batch, at FROM master_pulls"),
    env.DB.prepare(`SELECT MAX(at) AS at FROM master_events WHERE kind IN ${masterKindsSql(store)}`),
    env.DB.prepare("SELECT v FROM master_state WHERE k = ?").bind(masterK(store, "posted_snap")),
    env.DB.prepare("SELECT v FROM master_state WHERE k = ?").bind(masterK(store, "posted_snap_pub")),
  ]);
  // The last list's record, only when it was sealed for this key (one for an old key can't be opened).
  const snapV = snap.results[0] && snap.results[0].v, snapP = snapPub.results[0] && snapPub.results[0].v;
  const bfHashes = [...new Set(items.results.filter((i) => i.kind === "backfill").map((i) => i.key_hash))];
  // A backfill's buyer's slot limit at each store (their own number there, else the license's one number from before, else
  // the default): the owner's FAFO takes at most that many of its slots there.
  const lim = new Map();
  if (bfHashes.length) {
    const [one, own] = await env.DB.batch([
      env.DB.prepare("SELECT key_hash, slot_limit FROM slot_limits WHERE key_hash IN (SELECT value FROM json_each(?))").bind(JSON.stringify(bfHashes)),
      env.DB.prepare("SELECT key_hash, store, slot_limit FROM slot_store_limits WHERE key_hash IN (SELECT value FROM json_each(?))").bind(JSON.stringify(bfHashes)),
    ]);
    for (const r of one.results) for (const st of MASTER_LIST_STORES) lim.set(r.key_hash + "|" + st, r.slot_limit);
    for (const r of own.results) lim.set(r.key_hash + "|" + r.store, r.slot_limit);
  }
  const maxOf = (h, st) => lim.get(h + "|" + st) || slotDefault(env);
  // Target's and Pokémon Center's slots on Use Assigned Account check out with one of the owner's accounts: the one each has
  // now (by buyer, store and profile, the newest), so a Reassign shows in the next list. Only the owner's FAFO reads this.
  let assigned = [];
  if (store !== "costco") {
    const { results } = await env.DB.prepare(`SELECT key_hash, profile, email, password FROM accounts WHERE store = ? AND key_hash IS NOT NULL
      AND sent_at IS NOT NULL AND profile IS NOT NULL AND profile <> '' ORDER BY sent_at, assigned_at`).bind(store).all();
    assigned = results.map((a) => ({ bid: masterBid(a.key_hash), p: masterNorm(a.profile), e: a.email, pw: store === "target" ? a.password : "" }));
  }
  return json({ on: true, pub: m.key.pub, store, changedAt: Number(ch.results[0].at || 0),
    snap: snapV && snapP === m.key.pub ? snapV : null,
    items: items.results.map((i) => ({ id: i.id, kind: i.kind, bid: masterBid(i.key_hash), label: i.label, at: i.created_at, sealed: i.sealed,
      ...(i.kind === "backfill" ? { max: maxOf(i.key_hash, store), maxs: Object.fromEntries(MASTER_LIST_STORES.map((st) => [st, maxOf(i.key_hash, st)])) } : {}) })),
    pulls: pulls.results.map((p) => ({ bid: masterBid(p.key_hash), h: p.h, b: p.batch || "", at: p.at })), assigned });
}
async function masterRead(request, max) {
  if (Number(request.headers.get("content-length") || 0) > max) return null;
  const text = await request.text();
  if (text.length > max) return null;
  try { const b = JSON.parse(text); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; } catch { return {}; }
}
const masterCount = (n, one, many) => `${n} ${n === 1 ? one : many}`;
async function masterPost(request, env) {
  const o = await masterOwner(request, env);
  if (o.err) return o.err;
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503);
  const m = await masterOn(env);
  if (!m.on) return json({ error: "off" }, 409);
  const b = await masterRead(request, MASTER_FILE_MAX * MASTER_FILES.size + MASTER_SEALED_MAX + 20000);
  if (!b) return json({ error: "too large" }, 413);
  // Which store's list (page 1.9.173+): Costco's when not named.
  const store = b.store == null ? "costco" : b.store;
  if (!MASTER_LIST_STORES.includes(store)) return json({ error: "store" }, 400);
  const FILES = MASTER_STORE_FILES[store], K = (k) => masterK(store, k);
  const files = Array.isArray(b.files) ? b.files : [];
  const names = new Set();
  if (!files.length || files.length > FILES.size || files.some((f) => !f || !FILES.has(f.name) || names.has(f.name) || !names.add(f.name)
    || typeof f.text !== "string" || f.text.length > MASTER_FILE_MAX)) return json({ error: "files" }, 400);
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : null;
  const upTo = int(b.upTo, 8.64e15), slots = int(b.slots, 100000), buyers = int(b.buyers, 100000), force = b.force === true;
  if (upTo === null || slots === null || buyers === null) return json({ error: "counts" }, 400);
  // The list's record for the next one to compare with, sealed in the owner's FAFO, and its changes (page 1.9.171+).
  const snapIn = b.snap == null ? null : typeof b.snap === "string" && b.snap.length <= MASTER_SEALED_MAX && MASTER_SEALED_RE.test(b.snap) ? b.snap : false;
  const chg = b.chg && typeof b.chg === "object" && !Array.isArray(b.chg)
    ? { out: int(b.chg.out, 100000), add: int(b.chg.add, 100000), left: b.chg.left == null ? 0 : int(b.chg.left, 100000), first: b.chg.first === true, bad: b.chg.bad === true } : null;
  if (snapIn === false || (b.chg != null && (!chg || chg.out === null || chg.add === null || chg.left === null))) return json({ error: "snap" }, 400);
  // A record sealed for another key than the one confirmed now (it changed while the owner's FAFO built the list) isn't kept.
  const snapKeep = snapIn && b.pub === m.key.pub ? snapIn : null;
  const prev = Number(m.st[K("posted_upto")] || 0), now = Date.now(), okUpTo = Number(m.st[K("posted_ok")] || 0);
  if (!force && upTo <= prev) return json({ ok: true, already: true });
  // Claimed before posting, so a second device (or a second tab) with the same changes posts nothing.
  const claim = await env.DB.prepare(`INSERT INTO master_state (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v
    WHERE CAST(master_state.v AS INTEGER) < CAST(excluded.v AS INTEGER) RETURNING v`).bind(K("posted_upto"), String(upTo)).first();
  if (!claim && !force) return json({ ok: true, already: true });
  const { results: ev } = await env.DB.prepare(`SELECT kind, key_hash, MAX(label) AS label, SUM(n) AS n, MIN(at) AS first FROM master_events
    WHERE at > ? AND at <= ? AND kind IN ${masterKindsSql(store)} GROUP BY kind, key_hash ORDER BY first LIMIT 40`).bind(okUpTo, Math.max(upTo, prev)).all();
  const words = { approve: "approved", pull: "pulled", backfill: "sent from before", reassign: "reassigned" };
  const since = ev.filter((x) => x.n > 0).map((x) => `**${md(x.label)}** ${words[x.kind.split(":")[0]] || x.kind} ${x.n}`).join(" · ");
  // Never fails the post: a failure here would leave the claim taken with nothing posted.
  const waiting = await masterWaiting(env, store, m.st.since, o.lic.hash, m.key.pub, m.st.since_stores).catch((e) => { console.error("master waiting", e); return []; });
  const name = MASTER_STORE_NAMES[store], chFile = `master-${store}-changes.txt`;
  const what = store === "costco"
    ? `Costco's profiles for Hayha (.Hayha) with its logins (email:::password:::imap email:::app password, .txt), then for Stellar (.json) with its account and IMAP lists (.csv).${names.has("master-costco-changes-profile-stellar.json") ? " The new profiles since the last list come on their own as Hayha and Stellar files too." : ""} Each profile is named after its buyer: "name - profile".`
    : store === "target"
    ? `Target's profiles for Stellar (.json) and Valor (.json), Stellar's account and IMAP lists (.csv), in the same order. Slots on Use Assigned Account have the account they have now. Each profile is named after its buyer: "name - profile".`
    : `Pokémon Center's profiles for Stellar (.json) and Valor (.json), in the same order, each with the email it checks out with (on Use Assigned Account, your account's). Each profile is named after its buyer: "name - profile".`;
  let content = (store === "costco" ? `📋 **Master list** · **${masterCount(slots, "approved slot", "approved slots")}** from **${masterCount(buyers, "buyer", "buyers")}**\nCostco ${slots}`
      : `📋 **${name} master list** · **${masterCount(slots, "approved slot", "approved slots")}** from **${masterCount(buyers, "buyer", "buyers")}**`)
    + (since ? `\n-# Since the last list: ${since}` : "")
    + (chg ? `\n-# ${chg.first ? `Changes for your bots: ${chg.bad ? "the last list's record couldn't be opened" : "no list before this one to compare with"}, so all ${masterCount(chg.add, "profile is", "profiles are")} ${chg.bad ? "listed as " : ""}new`
      : chg.out || chg.add ? `Changes for your bots: ${chg.out} pulled (take out), ${chg.add} new (add)` : "No changes for your bots since the last list"}`
      + (chg.left ? `; ${masterCount(chg.left, "slot", "slots")} left the list without a pull (leave ${chg.left === 1 ? "it" : "them"} in)` : "") + `, in ${chFile}.` : "")
    + (waiting.length ? `\n-# Still waiting on ${waiting.slice(0, 8).map((x) => `**${md(x)}**`).join(", ")}${waiting.length > 8 ? ` and ${waiting.length - 8} more` : ""}: their slots from before join once they open FAFO.` : "")
    + `\n-# ${what}`;
  if (content.length > 1900) content = content.slice(0, 1890) + "…";
  const order = [...FILES.keys()];
  const sorted = files.slice().sort((x, y) => order.indexOf(x.name) - order.indexOf(y.name)).map((f) => ({ name: f.name, text: f.text, type: FILES.get(f.name) }));
  let id = null;
  try { id = await webhookPost(env, { content }, sorted); } catch (e) { console.error("master", e); }
  if (!id) {
    // Back to the last post that went (not to what this request read before claiming: another device may have posted since).
    if (claim) await env.DB.prepare(`UPDATE master_state SET v = COALESCE((SELECT v FROM master_state WHERE k = ?2), '0')
      WHERE k = ?1 AND v = ?3`).bind(K("posted_upto"), K("posted_ok"), String(upTo)).run().catch(() => {});
    return json({ error: "couldn't post to the channel" }, 502);
  }
  await env.DB.batch([masterSet(env, K("posted_at"), now), masterSet(env, K("posted_slots"), slots), masterSet(env, K("posted_buyers"), buyers),
    env.DB.prepare(`INSERT INTO master_state (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v
      WHERE CAST(master_state.v AS INTEGER) < CAST(excluded.v AS INTEGER)`).bind(K("posted_ok"), String(upTo)),
    ...(force ? [env.DB.prepare(`UPDATE master_state SET v = ? WHERE k = ? AND CAST(v AS INTEGER) < ?`).bind(String(upTo), K("posted_upto"), upTo)] : []),
    // The record goes with the newest list posted (posted_ok is this post's now), never with an older one that posted later,
    // nor once the list was turned off meanwhile (off forgets it), or off and on again (it started again: `since`). A list too big for one (page 1.9.171 sends the counts and
    // no record) forgets the last one, so the next list isn't compared with one from before it.
    ...(snapKeep ? [K("posted_snap"), K("posted_snap_pub")].map((k, j) => env.DB.prepare(`INSERT INTO master_state (k, v) SELECT ?1, ?2
      WHERE (SELECT CAST(v AS INTEGER) FROM master_state WHERE k = ?5) <= ?3 AND NOT EXISTS (SELECT 1 FROM master_state WHERE k = 'off' AND v = '1')
        AND COALESCE((SELECT v FROM master_state WHERE k = 'since'), '') = ?4
      ON CONFLICT (k) DO UPDATE SET v = excluded.v`).bind(k, j ? m.key.pub : snapKeep, upTo, String(m.st.since || ""), K("posted_ok")))
      : chg && snapIn === null ? [env.DB.prepare(`DELETE FROM master_state WHERE k IN (?2, ?3)
      AND (SELECT CAST(v AS INTEGER) FROM master_state WHERE k = ?4) <= ?1`).bind(upTo, K("posted_snap"), K("posted_snap_pub"), K("posted_ok"))] : [])]);
  return json({ ok: true, posted: true });
}
async function masterOnPost(request, env) {
  const o = await masterOwner(request, env);
  if (o.err) return o.err;
  const b = await masterRead(request, 2000);
  if (!b || typeof b.on !== "boolean") return json({ error: "on" }, 400);
  const st = await masterState(env);
  // On again after off: everything kept was deleted, so it starts again (buyers' FAFOs send their slots from before again).
  if (b.on) await env.DB.batch([masterSet(env, "off", "0"), ...(st.since && st.off !== "1" ? [] : [masterSet(env, "since", Date.now()), masterSet(env, "since_pub", ""), masterSet(env, "since_stores", Date.now())])]);
  // Off: nothing is kept for it any more (buyers' FAFOs send theirs again once it's back on).
  else await env.DB.batch([masterSet(env, "off", "1"), env.DB.prepare("DELETE FROM master_items"), env.DB.prepare("DELETE FROM master_item_stores"),
    env.DB.prepare("DELETE FROM master_state WHERE k LIKE 'posted_snap%'")]);
  return json({ ok: true, on: b.on });
}
// A buyer's FAFO: whether the list is on, the owner's key, which of this license's batches the list already has, and the
// signature of what this vault (`v`, its own id: a license's two vaults that don't sync each send theirs) last sent.
const MASTER_VID_RE = /^[a-z0-9]{6,24}$/, MASTER_VAULTS = 4, MASTER_STALE_MS = 14 * 86400000;
// A backfill whose vault hasn't asked for 14 days (erased, or a browser no longer used) goes; one that had slots is a change,
// so the list posts without them.
async function masterDropStale(env, now) {
  const { results } = await env.DB.prepare("DELETE FROM master_items WHERE kind = 'backfill' AND seen_at < ? RETURNING id, key_hash, label, slots").bind(now - MASTER_STALE_MS).all();
  await masterGoneEvents(env, results, now);
}
// Backfills that went (not seen for 14 days, or a license's fifth vault): a change at each store they had slots at (one from
// before 2026-12-14, with no store rows, at Costco), and their store rows go.
async function masterGoneEvents(env, rows, now) {
  const gone = rows.filter((r) => r.slots > 0);
  if (!rows.length) return;
  const { results: by } = await env.DB.prepare("SELECT id, store, slots FROM master_item_stores WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(rows.map((r) => r.id))).all();
  const evs = [];
  for (const r of gone) {
    const mine = by.filter((x) => x.id === r.id);
    const sts = mine.length ? mine.filter((x) => x.slots > 0).map((x) => x.store) : ["costco"];
    for (const st of sts) evs.push(masterEvent(env, masterKind("backfill", st), r.key_hash, r.label, 0, now));
  }
  await env.DB.batch([...evs, env.DB.prepare("DELETE FROM master_item_stores WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(rows.map((r) => r.id)))]);
}
async function masterBackfillGet(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const m = await masterOn(env);
  if (!m.on) return json({ on: false });
  const v = new URL(request.url).searchParams.get("v") || "";
  const [have, bf] = await env.DB.batch([
    // With each one's stores (a batch kept before 2026-12-14 has no store rows: it was kept for Costco's slots only).
    env.DB.prepare(`SELECT i.id, (SELECT group_concat(s.store) FROM master_item_stores s WHERE s.id = i.id AND s.slots > 0) AS stores
      FROM master_items i WHERE i.key_hash = ? AND i.kind = 'batch' AND i.ok = 1 AND i.key_pub = ? LIMIT 5000`).bind(lic.hash, m.key.pub),
    env.DB.prepare("SELECT sig, key_pub FROM master_items WHERE id = ?").bind(`bf:${lic.hash}:${MASTER_VID_RE.test(v) ? v : "-"}`),
  ]);
  const row = bf.results[0];
  // Still in use: its vault asked (at most a write an hour).
  if (row && MASTER_VID_RE.test(v)) await env.DB.prepare("UPDATE master_items SET seen_at = ? WHERE id = ? AND seen_at < ?")
    .bind(Date.now(), `bf:${lic.hash}:${v}`, Date.now() - 3600000).run();
  // `stores`: this worker keeps Target's and Pokémon Center's slots from before too (page 1.9.173 sends them only then).
  // `haveBy`: the batches each store's list has, so page 1.9.173 sends a batch's other stores' slots as from before (a mixed
  // batch kept before 2026-12-14 has only its Costco slots kept).
  const haveBy = Object.fromEntries(MASTER_LIST_STORES.map((st) => [st, have.results.filter((x) => x.stores == null ? st === "costco" : x.stores.split(",").includes(st)).map((x) => x.id)]));
  return json({ on: true, pub: m.key.pub, keyId: m.key.key_id, have: have.results.map((x) => x.id), haveBy, sig: row && row.key_pub === m.key.pub ? row.sig : "", stores: true });
}
async function masterBackfillPost(request, env) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const m = await masterOn(env);
  if (!m.on) return json({ error: "off" }, 409);
  const b = await masterRead(request, MASTER_SEALED_MAX + 4000);
  if (!b) return json({ error: "too large" }, 413);
  if (b.pub !== m.key.pub) return json({ error: "key changed" }, 409);
  const sealed = String(b.sealed || ""), sig = String(b.sig || ""), slots = b.slots, v = String(b.v || "");
  if (sealed.length > MASTER_SEALED_MAX) return json({ error: "too large" }, 413);
  if (!MASTER_SEALED_RE.test(sealed)) return json({ error: "sealed" }, 400);
  if (!MASTER_VID_RE.test(v)) return json({ error: "v" }, 400);
  if (!/^[a-z0-9]{1,24}$/.test(sig) || !Number.isInteger(slots) || slots < 0 || slots > 5000) return json({ error: "sig" }, 400);
  // Its slots at each store (page 1.9.173+, which sends Target's and Pokémon Center's too); an older page's are Costco's.
  let counts = null;
  if (b.stores != null) {
    if (!b.stores || typeof b.stores !== "object" || Array.isArray(b.stores)) return json({ error: "stores" }, 400);
    counts = Object.fromEntries(MASTER_LIST_STORES.map((st) => [st, b.stores[st] == null ? 0 : b.stores[st]]));
    if (Object.values(counts).some((n) => !Number.isInteger(n) || n < 0 || n > 5000) || Object.values(counts).reduce((x, y) => x + y, 0) !== slots) return json({ error: "stores" }, 400);
  }
  // Each store's slots' signature (page 1.9.173+): only a store whose own slots changed is a change of its list.
  let sigs = null;
  if (b.sigs != null) {
    if (!counts || !b.sigs || typeof b.sigs !== "object" || Array.isArray(b.sigs)) return json({ error: "sigs" }, 400);
    sigs = Object.fromEntries(MASTER_LIST_STORES.map((st) => [st, b.sigs[st] == null ? "" : b.sigs[st]]));
    if (Object.values(sigs).some((x) => typeof x !== "string" || !/^[a-z0-9]{0,24}$/.test(x))) return json({ error: "sigs" }, 400);
  }
  const now = Date.now(), id = `bf:${lic.hash}:${v}`;
  const [prev, recent, named, prevBy] = await env.DB.batch([
    env.DB.prepare("SELECT sig, key_pub, slots FROM master_items WHERE id = ?").bind(id),
    // Requests, not events: one writes an event for each store it changes, all at its own time.
    env.DB.prepare("SELECT COUNT(DISTINCT at) AS n FROM master_events WHERE key_hash = ? AND (kind IN ('backfill', 'heard') OR kind LIKE 'backfill:%') AND at > ?").bind(lic.hash, now - 86400000),
    env.DB.prepare("SELECT name FROM submissions WHERE key_hash = ? AND name <> '' ORDER BY created_at DESC LIMIT 1").bind(lic.hash),
    env.DB.prepare("SELECT store, slots, sig FROM master_item_stores WHERE id = ?").bind(id),
  ]);
  const p = prev.results[0];
  // A page 1.9.173 sent this vault's slots at every store: one before it (another device of the vault, not updated yet) sends
  // Costco's only, and isn't let to take them back out (the two would replace each other every 10 minutes).
  if (p && !counts && prevBy.results.length && p.key_pub === m.key.pub) {
    await env.DB.prepare("UPDATE master_items SET seen_at = ? WHERE id = ?").bind(now, id).run();
    return json({ ok: true, same: true });
  }
  if (p && p.sig === sig && p.key_pub === m.key.pub) {
    await env.DB.prepare("UPDATE master_items SET seen_at = ? WHERE id = ?").bind(now, id).run();
    return json({ ok: true, same: true });
  }
  if (recent.results[0].n >= MASTER_BACKFILLS_PER_DAY) return json({ error: "too many today" }, 429);
  // Named as its batches are: the Discord name, else (a key made by hand) the name it last sent slots under.
  const label = masterLabel(lic, named.results.length ? named.results[0].name : "");
  // A store whose slots here change (any now, or some before for this key) has a change; an empty one where there was none
  // changes nothing in any list: noted as heard, which doesn't move changedAt, so the owner's FAFO doesn't post again.
  const now2 = counts || { costco: slots };
  const before = {}, sigBefore = {};
  if (p && p.key_pub === m.key.pub) { if (prevBy.results.length) for (const r of prevBy.results) { before[r.store] = r.slots; sigBefore[r.store] = r.sig || ""; } else before.costco = p.slots; }
  // With both signatures known, only a store whose own slots' signature moved; else any with slots now or before.
  const changed = MASTER_LIST_STORES.filter((st) => sigs && sigs[st] && sigBefore[st] ? sigs[st] !== sigBefore[st] || (now2[st] || 0) !== (before[st] || 0)
    : (now2[st] || 0) > 0 || (before[st] || 0) > 0);
  const evs = changed.length ? changed.map((st) => masterEvent(env, masterKind("backfill", st), lic.hash, label, now2[st] || 0, now)) : [masterEvent(env, "heard", lic.hash, label, slots, now)];
  const res = await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO master_items (id, kind, key_hash, label, key_pub, sealed, slots, sig, ok, created_at, seen_at) VALUES (?, 'backfill', ?, ?, ?, ?, ?, ?, 1, ?, ?)")
      .bind(id, lic.hash, label, m.key.pub, sealed, slots, sig, now, now),
    env.DB.prepare("DELETE FROM master_item_stores WHERE id = ?").bind(id),
    ...(counts ? MASTER_LIST_STORES.map((st) => env.DB.prepare("INSERT INTO master_item_stores (id, store, slots, sig) VALUES (?, ?, ?, ?)").bind(id, st, counts[st], sigs ? sigs[st] : "")) : []),
    ...evs,
    // A license's vaults that don't sync: the ones that asked last are kept.
    env.DB.prepare(`DELETE FROM master_items WHERE kind = 'backfill' AND key_hash = ? AND id NOT IN
      (SELECT id FROM master_items WHERE kind = 'backfill' AND key_hash = ? ORDER BY seen_at DESC, created_at DESC LIMIT ${MASTER_VAULTS}) RETURNING id, key_hash, label, slots`).bind(lic.hash, lic.hash),
  ]);
  const evicted = res[res.length - 1];
  // One that had slots going is a change too (a second later, so it isn't the same event).
  if (evicted.results.length) await masterGoneEvents(env, evicted.results, now);   // at this request's time: one request in the day's count
  return json({ ok: true });
}

function randomId(n) {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---- copy of GitHub's files ---------------------------------------------------------------
// The app's update.json, released pages and licenses.json, from GitHub, for networks that block
// raw.githubusercontent.com (security filters often do: anyone can host files there). Only those names, always
// from MIRROR_BASE, never with the request's query, so this can't fetch anything else. Pages never change once
// released, so they're kept a day; update.json and licenses.json a minute. A page goes out as text, so opened in
// a browser it shows rather than runs (the desktop app checks its bytes, not its type).
const MIRROR_BASE = "https://raw.githubusercontent.com/dolamv-coder/profile-vault-updates/main/";
const MIRROR_FILES = /^(update\.json|licenses\.json|index-\d{1,3}\.\d{1,3}\.\d{1,4}\.html)$/;
async function mirror(env, name) {
  if (!MIRROR_FILES.test(name)) return json({ error: "not found" }, 404);
  const pageFile = name.endsWith(".html");
  let r;
  try {
    r = await fetch((env.MIRROR_BASE || MIRROR_BASE) + name, {
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": pageFile ? 86400 : 60, "404": 30, "500-599": 0 } },
    });
  } catch (e) {
    return json({ error: "GitHub didn't answer" }, 502, { "cache-control": "no-store" });
  }
  if (!r.ok) return json({ error: "GitHub answered " + r.status }, r.status === 404 ? 404 : 502, { "cache-control": "no-store" });
  return new Response(r.body, { status: 200, headers: { ...CORS,
    "content-type": pageFile ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": pageFile ? "public, max-age=86400" : "no-store" } });
}

// ---- product pictures (app 1.9.113) ---------------------------------------------------------
// The owner's request (2026-10-12: "make FAFO put the picture on automatically after every order completion"): an
// order whose email has no product photo (Target's pre-orders show a gray bag, Pokémon Center's emails have none) gets
// one by itself. The app sends the item's name; the worker looks it up among the sealed Pokémon TCG products in
// TCGplayer's catalog, as tcgcsv.com publishes it each day (the Pokémon category's groups, one per set or kind of
// product, and each group's products), and answers the one whose name has the same words, written the same way
// (pictureWords: "Elite Trainer Box" is ETB, Pokémon Center's own edition is not the store's, a Booster Display is
// the Booster Box, a series' name is one word), with its picture. Never a near match: an order without a picture shows
// its store's mark, while another product's picture would be wrong, so a name with a word the product's lacks, or the
// other way round, another series' product, or two products that fit, gets nothing. Lists read from the catalog are
// kept a day and what a name found a week (nothing found, 6 hours) in D1, so the catalog is asked about once a day per
// list whoever asks, and its pictures once a week per product. A list that can't be read is tried again after an hour,
// and its last copy is used meanwhile. Asks need a license key; what's kept about who asked is a count per license per
// day, for the daily limit (PIC_ASKS_PER_DAY, asks not answered from what's kept), for two days.
const PIC_CATALOG = "https://tcgcsv.com/tcgplayer/3/";   // 3 is Pokémon
const PIC_IMAGES = ["https://product-images.tcgplayer.com/fit-in/200x200/{id}.jpg", "https://product-images.tcgplayer.com/fit-in/400x400/{id}.jpg",
  "https://tcgplayer-cdn.tcgplayer.com/product/{id}_200w.jpg"];
const PIC_LIST_MS = 86400000, PIC_RETRY_MS = 3600000, PIC_FOUND_MS = 7 * 86400000, PIC_MISS_MS = 6 * 3600000;
const PIC_KEEP_MS = 30 * 86400000;      // rows older than this go
const PIC_NEWEST = 10;                  // the newest groups are searched for every name (new sets, pre-orders)
const PIC_NAMED = 6;                    // and up to this many more that share a word with it ("Delta Reign", a series)
const PIC_BUILDS = 3;                   // groups read from the catalog in one ask; the rest on the next (the app asks again)
const PIC_ASKS_PER_DAY = 300;
const PIC_LIST_MAX = 8_000_000, PIC_IMAGE_MAX = 600_000;
const PIC_UA = "FAFO license worker (+https://fafoaco.com)";
const picListMs = (env) => Number(env.PICTURES_LIST_MS) > 0 ? Number(env.PICTURES_LIST_MS) : PIC_LIST_MS;   // tests set it
const picAsksPerDay = (env) => Number(env.PICTURES_ASKS_PER_DAY) > 0 ? Number(env.PICTURES_ASKS_PER_DAY) : PIC_ASKS_PER_DAY;
// Written the same way on both sides, on the lowercase name without accents or punctuation, in this order.
const PIC_PHRASES = [
  [/(?<= )pokemon center(?= )/g, "pkc"],
  [/(?<= )(pokemon )?trading card game(?= )/g, ""], [/(?<= )tcg(?= )/g, ""],
  [/(?<= )elite trainer box(es)?(?= )/g, "etb"],
  [/(?<= )ultra premium collection(?= )/g, "upc"],
  [/(?<= )super premium collection(?= )/g, "spc"],
  [/(?<= )(3|three) (booster |pack )?blister(?= )/g, "blister3"],
  [/(?<= )booster bundle box(es)?(?= )/g, "booster bundle"],      // Target's name for the Booster Bundle
  [/(?<= )(booster )?display( box)?(?= )|(?<= )booster box(?= )/g, "boosterbox"],
  [/(?<= )\d+ (booster )?packs?(?= )/g, ""],      // what's inside: "(36 Packs)", "6 Booster Packs"
  // A series' name is one word (s_…): a store writes "Mega Evolution—Delta Reign" where the catalog writes "Delta Reign"
  // (its group is "ME03: Delta Reign"), but a series' own set is named after it ("Mega Evolution Booster Bundle"), so
  // it's not dropped (pictureFits).
  [/(?<= )scarlet and violet(?= )/g, "s_sv"], [/(?<= )sword and shield(?= )/g, "s_swsh"],
  [/(?<= )sun and moon(?= )/g, "s_sm"], [/(?<= )mega evolution(?= )/g, "s_me"],
  [/(?<= )pre ?order(?= )|(?<= )only at(?= )/g, ""],
];
const PIC_STOP = new Set(["the", "and", "a", "an", "of", "for", "with", "by", "in", "on", "new", "english", "sealed", "exclusive",
  "target", "pokemon", "sv", "swsh", "sm", "xy", "bw", "me"]);
// Words that say what kind of product it is: a group isn't picked for sharing one of these with a name.
const PIC_KIND = new Set(["pkc", "etb", "upc", "spc", "blister3", "blister", "boosterbox", "booster", "bundle", "pack", "collection", "box",
  "tin", "case", "premium", "figure", "poster", "binder", "build", "battle", "stadium", "deck", "sleeved", "mini", "pin", "kit", "calendar",
  "chest", "portfolio", "playmat", "sleeve", "theme", "starter", "trainer", "toolkit", "accessory", "pouch", "holiday", "special", "card",
  "product", "miscellaneou", "promo"]);
const isSeries = (w) => w.startsWith("s_");
function pictureWords(name) {
  let s = String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/['’`]/g, "");
  s = s.replace(/\b(sv|swsh|sm|xy|bw|me|s)\d{1,2}(\.\d|pt\d)?[a-z]?\b/g, " ");   // set codes: "S8.5", "SV8.5", "ME03"
  s = " " + s.replace(/[^a-z0-9]+/g, " ").trim() + " ";
  for (const [re, to] of PIC_PHRASES) s = s.replace(re, to).replace(/ {2,}/g, " ");
  return s.trim().split(" ").filter(Boolean)
    .map((w) => w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)
    .filter((w) => !PIC_STOP.has(w));
}
// A product fits a name when every word of its name is in the name, its series too, and every word of the name is in
// its name (or its group's: an "Elite Trainer Box" in the group "Delta Reign"), but for the name's series, which the
// catalog leaves to its group's code. Never another series' product. `exact`: the product's name alone has them all.
function pictureFits(q, words, groupWords) {
  const c = new Set(words);
  if ([...c].filter((w) => !isSeries(w)).length < 2) return null;
  for (const w of c) if (!q.has(w)) return null;
  const its = [...c, ...groupWords].filter(isSeries);
  if (its.length && [...q].some(isSeries) && !its.some((w) => q.has(w))) return null;
  let fromGroup = 0;
  for (const w of q) if (!c.has(w) && !isSeries(w)) { if (groupWords.has(w)) fromGroup++; else return null; }
  return { exact: fromGroup === 0 };
}
const picKeyOf = (words) => [...new Set(words)].sort().join(" ");
const catalogBase = (env) => String(env.PICTURES_CATALOG || PIC_CATALOG).replace(/\/*$/, "/");
async function catalogGet(env, path) {
  const r = await fetch(catalogBase(env) + path, { headers: { "user-agent": PIC_UA, accept: "application/json" },
    cf: { cacheEverything: true, cacheTtl: 3600 }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("catalog answered " + r.status);
  const text = await r.text();
  if (text.length > PIC_LIST_MAX) throw new Error("catalog list too big");
  const j = JSON.parse(text);
  const list = Array.isArray(j) ? j : j && j.success !== false && Array.isArray(j.results) ? j.results : null;
  if (!list) throw new Error("catalog answer without a list");
  return list;
}
// A list kept in D1 (`body`: the list as JSON, or {"unread":1} for one that couldn't be read and has no copy yet).
const picBody = (row) => { try { const v = JSON.parse(row.body); return Array.isArray(v) ? v : null; } catch (e) { return null; } };
async function picRows(env, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    const { results } = await env.DB.prepare(`SELECT id, body, until, at FROM picture_lists WHERE id IN (${part.map(() => "?").join(", ")})`).bind(...part).all();
    for (const r of results) out.set(r.id, r);
  }
  return out;
}
const PIC_PUT = "INSERT INTO picture_lists (id, body, until, at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, until = excluded.until, at = excluded.at";
// Reads a list from the catalog and keeps it. One that can't be read keeps its last copy (used meanwhile), or an
// "unread" mark, for an hour, so the next asks don't try it again straight away. {list} or {list: null}.
async function picRead(env, id, read, now, row) {
  try {
    const list = await read();
    await env.DB.prepare(PIC_PUT).bind(id, JSON.stringify(list), now + picListMs(env), now).run();
    return { list, read: true };
  } catch (e) {
    console.error("picture catalog", id, e && e.message);
    await env.DB.prepare(PIC_PUT).bind(id, row ? row.body : '{"unread":1}', now + PIC_RETRY_MS, row ? row.at : now).run();
    return { list: row ? picBody(row) : null };
  }
}
// The groups, newest first: {id, name, at}.
const picGroupsRead = (env) => async () => (await catalogGet(env, "groups"))
  .filter((g) => g && Number.isInteger(g.groupId) && g.name)
  .map((g) => ({ id: g.groupId, name: String(g.name).slice(0, 200), at: String(g.publishedOn || g.modifiedOn || "") }))
  .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
// A group's sealed products (no card number or rarity, which cards have): {id, name}.
const picSealedRead = (env, gid) => async () => (await catalogGet(env, gid + "/products"))
  .filter((p) => p && Number.isInteger(p.productId) && (p.name || p.cleanName)
    && !(Array.isArray(p.extendedData) && p.extendedData.some((e) => e && /^(number|rarity)$/i.test(String(e.name || "")))))
  .map((p) => ({ id: p.productId, name: String(p.name || p.cleanName).slice(0, 300) }));
// The product a name is, or none. Groups are searched from what's kept: a fresh copy, or one read now (PIC_BUILDS an
// ask), or a day-old copy past that. `more`: a group never read yet was left for the next ask, and nothing was found.
// `incomplete`: a group couldn't be read (so nothing found isn't kept long). `trace` (admin) lists the groups searched and
// every product that fit.
async function pictureSearch(env, words, now, trace) {
  const q = new Set(words);
  const gRows = await picRows(env, ["groups"]), gRow = gRows.get("groups");
  let groupList = gRow && gRow.until > now ? picBody(gRow) : null;
  if (!groupList) groupList = (await picRead(env, "groups", picGroupsRead(env), now, gRow && picBody(gRow) ? gRow : null)).list;
  if (!groupList) return { failed: true };
  const groups = groupList.map((x) => ({ ...x, words: new Set(pictureWords(x.name)) }));
  const shares = (x) => [...x.words].filter((w) => q.has(w) && !PIC_KIND.has(w)).length;
  const named = groups.map((x) => [x, shares(x)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, PIC_NAMED).map(([x]) => x);
  const pick = [...new Set([...named, ...groups.slice(0, PIC_NEWEST)])];
  const rows = await picRows(env, pick.map((x) => "g:" + x.id));
  let builds = 0, more = false, unread = 0;
  const fits = [];
  for (const x of pick) {
    const id = "g:" + x.id, row = rows.get(id);
    let list;
    if (row && row.until > now) list = picBody(row);
    else if (builds < PIC_BUILDS) { builds++; list = (await picRead(env, id, picSealedRead(env, x.id), now, row && picBody(row) ? row : null)).list; }
    else if (row && picBody(row)) list = picBody(row);
    else { more = true; continue; }
    if (!list) { unread++; continue; }
    if (trace) trace.groups.push(x.name);
    for (const p of list) {
      const f = pictureFits(q, pictureWords(p.name), x.words);
      if (f) fits.push({ id: p.id, name: p.name, group: x.name, exact: f.exact });
    }
  }
  if (trace) trace.fits = fits;
  if (!fits.length) return more ? { more: true } : { product: null, incomplete: unread > 0 };
  const exact = fits.filter((f) => f.exact), pool = exact.length ? exact : fits;
  // Two different products fit: neither (the same product found in two groups is one).
  if (new Set(pool.map((f) => f.id)).size > 1) return { product: null, ambiguous: true };
  return { product: pool[0] };
}
// The product's picture as a data: address, from TCGplayer's image servers (only its own addresses, by number).
async function pictureImage(env, id) {
  const tries = env.PICTURES_IMAGES ? String(env.PICTURES_IMAGES).split(/\s+/).filter(Boolean) : PIC_IMAGES;
  for (const t of tries) {
    try {
      const r = await fetch(t.replace("{id}", String(id)), { headers: { "user-agent": PIC_UA, accept: "image/*" },
        cf: { cacheEverything: true, cacheTtl: 7 * 86400 }, signal: AbortSignal.timeout(15000) });
      const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) continue;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (!buf.length || buf.length > PIC_IMAGE_MAX) continue;
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return `data:${type};base64,${btoa(bin)}`;
    } catch (e) { console.error("picture image", id, e && e.message); }
  }
  return null;
}
const pictureOut = (row) => row && row.product_id && row.image
  ? { found: true, name: row.name, product: row.product_id, source: "TCGplayer", image: row.image }
  : { found: false };
// GET /pictures/find?q=NAME (license Bearer): {found, name, product, source, image} or {found:false}, {more:true} (ask
// again in a minute: the catalog's lists are still being read), 502 when the catalog can't be reached, 429 past the
// day's asks.
async function pictureFind(request, env, ctx, url) {
  const lic = await slotLicense(request, env);
  if (!lic) return json({ error: "license not recognized" }, 401);
  const words = pictureWords(String(url.searchParams.get("q") || "").slice(0, 300));
  if (new Set(words.filter((w) => !isSeries(w))).size < 2) return json({ found: false }, 200, NO_STORE);
  const key = picKeyOf(words), now = Date.now();
  const row = await env.DB.prepare("SELECT * FROM picture_finds WHERE q = ?").bind(key).first();
  if (row && row.until > now) return json(pictureOut(row), 200, NO_STORE);
  const asked = await env.DB.prepare(`INSERT INTO picture_asks (key_hash, day, n) VALUES (?, ?, 1)
    ON CONFLICT (key_hash, day) DO UPDATE SET n = n + 1 RETURNING n`).bind(lic.hash, day(now)).first();
  if (asked && asked.n > picAsksPerDay(env)) return json({ error: "too many lookups today" }, 429, NO_STORE);
  // Old rows go now and then (indexed, so it's cheap).
  if (Math.random() < 0.05) ctx.waitUntil(env.DB.batch([
    env.DB.prepare("DELETE FROM picture_finds WHERE at < ?").bind(now - PIC_KEEP_MS),
    env.DB.prepare("DELETE FROM picture_lists WHERE at < ?").bind(now - PIC_KEEP_MS),
    env.DB.prepare("DELETE FROM picture_asks WHERE day < ?").bind(day(now - 2 * 86400000)),
  ]).catch((e) => console.error("picture purge", e)));
  const r = await pictureSearch(env, words, now);
  if (r.failed) return json({ error: "the catalog didn't answer" }, 502, NO_STORE);
  if (r.more) return json({ found: false, more: true }, 200, NO_STORE);
  const p = r.product, image = p ? await pictureImage(env, p.id) : null;
  const out = { q: key, product_id: p && image ? p.id : null, name: p && image ? p.name : null, image,
    until: now + (p ? (image ? PIC_FOUND_MS : PIC_RETRY_MS) : r.incomplete ? PIC_RETRY_MS : PIC_MISS_MS), at: now };
  await env.DB.prepare("INSERT INTO picture_finds (q, product_id, name, image, until, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(q) DO UPDATE SET product_id = excluded.product_id, name = excluded.name, image = excluded.image, until = excluded.until, at = excluded.at")
    .bind(out.q, out.product_id, out.name, out.image, out.until, out.at).run();
  return json(pictureOut(out), 200, NO_STORE);
}

// ---- interests (page 1.9.142) ---------------------------------------------------------------
// The owner's request (2026-11-12): "Create an 'Interests' tab between IMAP and Submit. Interests include sets of Skus that
// I input for buyers to see if they want me to run that on their profiles or not... look them up and give a description
// with picture. Create checkbox for buyer to tick. These skus will be imported along with buyer's submission of profiles."
// The owner's FAFO (the one allowed to send order alerts, ownerHash) keeps one list here, which every buyer's FAFO shows;
// the ticks stay in each buyer's vault, and Submit sends the ones ticked then with each batch (the owner chose "A file
// only": a <buyer>-<store>-skus.txt beside the store's other files, and no change to the message; since 2026-11-20 two,
// -shikari-skus.txt and -valor-skus.txt: skuFiles). Until the owner first
// saves the list, it's INTEREST_SEED, the SKUs they gave. Each item's picture is the owner's upload (pic, kept here by
// its hash) or, with none, its TCGplayer product's (tcg), fetched from TCGplayer's image servers the first time a page
// asks and kept. Pictures are served without a license, as an <img> can't send one, and only those the list shows.
const INTEREST_MAX = 300;
const INTEREST_STORES = new Set(["target", "pokemoncenter"]);   // the page's store keys, as the batch files' storeKey
const INTEREST_SKU = /^[A-Za-z0-9-]{3,24}$/;                   // Target's TCINs are 8 to 10 digits; Pokémon Center's have hyphens
const INTEREST_PIC_MAX = 150 * 1024;                          // an upload, decoded (the page's copies are far smaller)
const INTEREST_BODY_MAX = 1_000_000;
// Text as the list keeps it: one line, without control characters.
const interestText = (v) => typeof v === "string" ? v.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/g, "").replace(/\s+/g, " ").trim() : v == null ? "" : null;
// One item as the owner's FAFO sent it, checked and with only the fields the list keeps, or {error}.
function interestItem(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return { error: "that isn't a product" };
  const sku = typeof x.sku === "number" && Number.isSafeInteger(x.sku) ? String(x.sku) : interestText(x.sku);
  if (!sku || !INTEREST_SKU.test(sku)) return { error: "a SKU is 3 to 24 letters, digits or hyphens" };
  if (!INTEREST_STORES.has(x.store)) return { error: "the store is Target or Pokémon Center" };
  const name = interestText(x.name), about = interestText(x.about), set = interestText(x.set);
  if (!name || name.length > 120) return { error: "a name is 1 to 120 characters" };
  if (about === null || about.length > 400) return { error: "a description is 400 characters at most" };
  if (set === null || set.length > 60) return { error: "a set's name is 60 characters at most" };
  const pic = x.pic == null ? "" : x.pic, tcg = x.tcg == null ? "" : typeof x.tcg === "number" && Number.isSafeInteger(x.tcg) ? String(x.tcg) : x.tcg;
  if (pic !== "" && !(typeof pic === "string" && /^h[0-9a-f]{32}$/.test(pic))) return { error: "that picture isn't one uploaded here" };
  if (tcg !== "" && !(typeof tcg === "string" && /^\d{1,10}$/.test(tcg))) return { error: "a TCGplayer product is its number" };
  return { item: { sku, store: x.store, name, about, set, pic, tcg } };
}
// Products added to the list once, after the seed (INTEREST_ADDS; the owner's request, 2026-11-12: "here are the product
// that may be dropping on friday", to add the new ones and keep everything else). The owner may have saved the list since
// 1.9.142 or not, so each addition goes onto whichever list there is, once (interest_adds): in the seed while nothing is
// saved, and at the end of a saved list, the products it doesn't have, with a new rev so every FAFO fetches it. Applied
// once, so a product the owner takes off afterwards stays off. Each goes through interestItem, as the seed does.
let interestAdds = null;
const addsList = () => interestAdds ??= INTEREST_ADDS.map((a) => ({ id: a.id, items: a.items.map((x, i) => {
  const r = interestItem(x);
  if (r.error) console.error("interests: addition", a.id, "item", i, "skipped:", r.error);
  return r.item;
}).filter(Boolean) }));
const interestAdded = new Set();   // this isolate's: the additions D1 has as applied, so later calls cost nothing
const interestKey = (it) => it.store + ":" + it.sku.toLowerCase();
// `items`, then the products of `more` it doesn't have (by store and SKU), in their order, up to INTEREST_MAX. A product
// already there keeps what the owner wrote for it.
function interestMerge(items, more) {
  const out = [...items], have = new Set(items.map(interestKey));
  for (const it of more) {
    const k = interestKey(it);
    if (have.has(k)) continue;
    if (out.length >= INTEREST_MAX) { console.error("interests: the list is full, so", it.store, it.sku, "wasn't added"); continue; }
    have.add(k); out.push(it);
  }
  return out;
}
let interestSeed = null;
const seedItems = () => interestSeed ??= interestMerge([], [...INTEREST_SEED.map((x) => interestItem(x).item).filter(Boolean), ...addsList().flatMap((a) => a.items)]);
// The seed's rev counts the additions in it (1.9.142's seed alone was rev 0), so a FAFO that has the seed from before one
// fetches it again rather than hearing it's the same; an addition stays in INTEREST_ADDS once it's out, for that.
const seedRev = () => INTEREST_ADDS.length;
const markAdd = (env, id, now) => env.DB.prepare("INSERT OR IGNORE INTO interest_adds (id, at) VALUES (?, ?)").bind(id, now);
// The list as it is now: what the owner last saved, or the seed until then, with any addition not applied yet put on it
// first. Throws when D1 does.
async function interestList(env, again = false) {
  // The additions this isolate didn't have as applied before the row was read. One applied after that, by another call here
  // or in another isolate, may be on a newer row than the one read, which is read again then (the review of 1.9.143).
  const pending = addsList().filter((a) => !interestAdded.has(a.id));
  const row = await env.DB.prepare("SELECT rev, items FROM interest_list WHERE id = 1").first();
  // The seed has every addition. They're noted as applied with the owner's first save, in its batch (interestsPut), never
  // before: a list saved some other way (by the worker from before, still answering while this one deploys) has none of
  // them, and gets them at its next read.
  if (!row) return { rev: seedRev(), items: seedItems(), seed: true };
  const list = { rev: row.rev, items: JSON.parse(row.items) };
  const reread = () => again ? list : interestList(env, true);
  let due = pending.filter((a) => !interestAdded.has(a.id));
  if (!due.length) return pending.length ? await reread() : list;
  // An addition that can't be read or written just now waits for the next call, and the list is answered as it is, so it
  // never stops buyers' FAFOs, batches or pictures reading the list.
  try {
    // Applied already by another isolate, or by this one's worker before it restarted.
    const { results } = await env.DB.prepare("SELECT id FROM interest_adds WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(due.map((a) => a.id))).all();
    for (const r of results) interestAdded.add(r.id);
    due = due.filter((a) => !interestAdded.has(a.id));
    if (!due.length) return await reread();
    const items = interestMerge(list.items, due.flatMap((a) => a.items)), now = Date.now();
    if (items.length === list.items.length) {
      // Every product is on the list already (or it's full): nothing to add, only noted as applied.
      if (list.rev > seedRev()) {
        await env.DB.batch(due.map((a) => markAdd(env, a.id, now)));
        due.forEach((a) => interestAdded.add(a.id));
        return list;
      }
      // A row at the seed's rev or below gets a new rev too: the worker from before saved it while this one deployed (its
      // first save has the seed's rev), and a FAFO may have that rev for the seed (the review of 1.9.143). Noted as applied
      // only with the new rev, so a call that loses the race never notes it on a row that kept the seed's.
      const res = await env.DB.batch([
        env.DB.prepare("UPDATE interest_list SET rev = rev + 1, updated_at = ? WHERE id = 1 AND rev = ?").bind(now, list.rev),
        ...due.map((a) => env.DB.prepare(`INSERT OR IGNORE INTO interest_adds (id, at) SELECT ?, ? WHERE (SELECT rev FROM interest_list WHERE id = 1) = ?
          AND (SELECT items FROM interest_list WHERE id = 1) = ?`).bind(a.id, now, list.rev + 1, row.items)),
      ]);
      if (res[0].meta && res[0].meta.changes) { due.forEach((a) => interestAdded.add(a.id)); return { rev: list.rev + 1, items: list.items }; }
      return await reread();
    }
    // Written only over the rev read, and noted as applied only once this list is the one saved (as the save's picture
    // cleanup), so a call that loses the race never notes it without its products.
    const body = JSON.stringify(items);
    const res = await env.DB.batch([
      env.DB.prepare("UPDATE interest_list SET rev = rev + 1, items = ?, updated_at = ? WHERE id = 1 AND rev = ?").bind(body, now, list.rev),
      ...due.map((a) => env.DB.prepare("INSERT OR IGNORE INTO interest_adds (id, at) SELECT ?, ? WHERE (SELECT items FROM interest_list WHERE id = 1) = ?").bind(a.id, now, body)),
    ]);
    if (res[0].meta && res[0].meta.changes) { due.forEach((a) => interestAdded.add(a.id)); return { rev: list.rev + 1, items }; }
    // Another call, or the owner's save, wrote first: read it again and try once more, else leave it for the next call.
    return await reread();
  } catch (e) { console.error("interests: addition", e); return list; }
}
// The picture an item shows: its upload, else its TCGplayer product's, else none.
const interestRef = (it) => it.pic || (it.tcg ? "t" + it.tcg : "");
const interestsOut = (list, owner) => ({ rev: list.rev, owner, items: list.items.map((it) => ({ sku: it.sku, store: it.store, name: it.name,
  about: it.about, set: it.set, ref: interestRef(it), ...(owner ? { pic: it.pic, tcg: it.tcg } : {}) })) });
// The license, and whether it's the owner's FAFO (the one that sends order alerts), or the answer to send instead.
async function interestLicense(request, env, ownerOnly) {
  // As GET /premium: a key made by hand that can't be checked just now gets a 503, so the page keeps the list it has (a 401
  // reads as no list there, and a batch sent meanwhile would go without the buyer's ticks).
  const lic = await readLicense(request, env);
  if (lic === "unknown") return { error: json({ error: GH_LIST_DOWN }, 503, NO_STORE) };
  if (!lic) return { error: json({ error: "license not recognized" }, 401, NO_STORE) };
  let owner;
  try { owner = lic.hash === await ownerHash(env); } catch (e) { console.error("interests", e); return { error: json({ error: "try again in a minute" }, 503, NO_STORE) }; }
  if (ownerOnly && !owner) return { error: json({ error: "only your seller's FAFO can change this" }, 403, NO_STORE) };
  return { lic, owner };
}

// GET /interests?rev=N (license Bearer): the list, or {same:true} when the page has its rev already.
async function interestsGet(request, env, url) {
  const w = await interestLicense(request, env, false);
  if (w.error) return w.error;
  let list;
  try { list = await interestList(env); } catch (e) { console.error("interests", e); return json({ error: "try again in a minute" }, 503, NO_STORE); }
  // A buyer's last send from the Interests page (POST /interests/send, page 1.9.155), {at, sig} or null, with the list or
  // without it, so each of their devices knows whether its picks are the ones the owner has. Left out if it can't be read.
  const sent = w.owner ? undefined : await interestSent(env, w.lic.hash).catch((e) => { console.error("interests", e); return undefined; });
  const more = sent === undefined ? {} : { sent };
  const have = url.searchParams.get("rev");
  if (/^\d+$/.test(have || "") && Number(have) === list.rev) return json({ rev: list.rev, owner: w.owner, same: true, ...more }, 200, NO_STORE);
  return json({ ...interestsOut(list, w.owner), ...more }, 200, NO_STORE);
}

// PUT /interests (the owner's FAFO): the whole list, made from rev. A save from another device since then is a 409, and the
// page reloads the list for the owner to make their change again.
async function interestsPut(request, env) {
  const w = await interestLicense(request, env, true);
  if (w.error) return w.error;
  const text = await request.text();
  if (text.length > INTEREST_BODY_MAX) return json({ error: "too large" }, 413, NO_STORE);
  let b; try { b = JSON.parse(text); } catch { b = null; }
  if (!b || typeof b !== "object" || !Array.isArray(b.items)) return json({ error: "items" }, 400, NO_STORE);
  if (b.items.length > INTEREST_MAX) return json({ error: `the list holds ${INTEREST_MAX} products at most`, at: INTEREST_MAX }, 400, NO_STORE);
  const items = [], seen = new Set();
  for (let i = 0; i < b.items.length; i++) {
    const r = interestItem(b.items[i]);
    if (r.error) return json({ error: r.error, at: i }, 400, NO_STORE);
    const k = r.item.store + ":" + r.item.sku.toLowerCase();
    if (seen.has(k)) return json({ error: "that SKU is on the list already", at: i }, 400, NO_STORE);
    seen.add(k); items.push(r.item);
  }
  // An upload has to be here already (POST /interests/pic). Read with json_each: D1 binds at most 100 values a query.
  const pics = [...new Set(items.map((it) => it.pic).filter(Boolean))];
  if (pics.length) {
    const { results } = await env.DB.prepare("SELECT ref FROM interest_pics WHERE ref IN (SELECT value FROM json_each(?))").bind(JSON.stringify(pics)).all();
    const have = new Set(results.map((r) => r.ref)), at = items.findIndex((it) => it.pic && !have.has(it.pic));
    if (at >= 0) return json({ error: "that picture wasn't uploaded", at }, 400, NO_STORE);
  }
  const rev = b.rev, now = Date.now(), body = JSON.stringify(items);
  const cur = await interestList(env);
  if (!Number.isInteger(rev) || rev !== cur.rev) return json({ error: "changed", rev: cur.rev }, 409, NO_STORE);
  // Written only over the rev it was made from. A first save, made from the seed, makes the row, and is a 409 if one is
  // there by then: it was saved after the seed was read (by the worker from before while this one deploys, say, whose first
  // save has the seed's rev too: the review of 1.9.143). The pictures no item shows any more go in the same batch, only
  // once this list is the one saved: a "t" one is fetched again if an item shows it later, and an upload is left a day, as
  // the owner's other device may be about to save a list that shows it. A first save was made from the seed, which has
  // every addition: they're noted as applied with it.
  const keep = JSON.stringify([...new Set(items.map(interestRef).filter(Boolean))]);
  const res = await env.DB.batch([
    cur.seed ? env.DB.prepare("INSERT INTO interest_list (id, rev, items, updated_at) VALUES (1, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING rev").bind(rev + 1, body, now)
      : env.DB.prepare(`INSERT INTO interest_list (id, rev, items, updated_at) VALUES (1, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, items = excluded.items, updated_at = excluded.updated_at WHERE interest_list.rev = ? RETURNING rev`)
      .bind(rev + 1, body, now, rev),
    env.DB.prepare(`DELETE FROM interest_pics WHERE ref NOT IN (SELECT value FROM json_each(?)) AND (substr(ref, 1, 1) = 't' OR at < ?)
      AND (SELECT items FROM interest_list WHERE id = 1) = ?`).bind(keep, now - 86400000, body),
    ...(cur.seed && INTEREST_ADDS.length ? [env.DB.prepare(`INSERT OR IGNORE INTO interest_adds (id, at) SELECT value, ? FROM json_each(?)
      WHERE (SELECT items FROM interest_list WHERE id = 1) = ?`).bind(now, JSON.stringify(INTEREST_ADDS.map((a) => a.id)), body)] : []),
  ]);
  // Saved only if that write returned the row it wrote: D1's count of changes takes in a trigger's writes too (the test puts
  // the save of the worker from before in with one).
  if (!res[0].results || !res[0].results.length) return json({ error: "changed", rev: (await interestList(env)).rev }, 409, NO_STORE);
  if (cur.seed) for (const a of INTEREST_ADDS) interestAdded.add(a.id);
  return json(interestsOut({ rev: rev + 1, items }, true), 200, NO_STORE);
}

// What a picture's bytes are, by their first bytes (whatever the data: address said).
const imageType = (b) => b.length > 3 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "image/png"
  : b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg"
  : b.length > 11 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP" ? "image/webp" : "";

// POST /interests/pic (the owner's FAFO): a picture pasted or chosen in the item's editor, kept by its hash, so the same
// picture twice is one row. Its time is set again, so a save elsewhere doesn't drop it as an old upload nothing shows.
async function interestPicPost(request, env) {
  const w = await interestLicense(request, env, true);
  if (w.error) return w.error;
  const text = await request.text();
  if (text.length > Math.ceil(INTEREST_PIC_MAX / 3) * 4 + 200) return json({ error: "that picture is too large" }, 413, NO_STORE);
  let b; try { b = JSON.parse(text); } catch { b = null; }
  const m = /^data:image\/(?:webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(b && typeof b.data === "string" ? b.data : "");
  let bytes = null;
  if (m) { try { bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)); } catch { bytes = null; } }
  if (bytes && bytes.length > INTEREST_PIC_MAX) return json({ error: "that picture is too large" }, 413, NO_STORE);
  const type = bytes ? imageType(bytes) : "";
  if (!type) return json({ error: "that isn't a WebP, JPEG or PNG picture" }, 400, NO_STORE);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
  const ref = "h" + hash.slice(0, 32);
  await env.DB.prepare("INSERT INTO interest_pics (ref, type, data, at) VALUES (?, ?, ?, ?) ON CONFLICT (ref) DO UPDATE SET at = excluded.at")
    .bind(ref, type, m[1], Date.now()).run();
  return json({ ref }, 200, NO_STORE);
}

// GET /interests/pic/REF: only a picture the list shows. An upload never changes (its name is its hash); a TCGplayer
// product's is fetched the first time and kept. Anything missing is a 404 the browser doesn't keep, so it's asked again.
async function interestPic(env, ref) {
  const head = { "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin", "x-content-type-options": "nosniff" };
  const none = (status = 404) => new Response(status === 404 ? "not found" : "try again later", { status, headers: { ...head, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (!/^(h[0-9a-f]{32}|t\d{1,10})$/.test(ref)) return none();
  let row;
  try {
    if (!(await interestList(env)).items.some((it) => interestRef(it) === ref)) return none();
    row = await env.DB.prepare("SELECT type, data FROM interest_pics WHERE ref = ?").bind(ref).first();
  } catch (e) { console.error("interests", e); return none(503); }
  if (!row && ref[0] === "t") {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(await pictureImage(env, ref.slice(1)) || "");
    if (!m) return none();
    row = { type: m[1], data: m[2] };
    await env.DB.prepare("INSERT OR IGNORE INTO interest_pics (ref, type, data, at) VALUES (?, ?, ?, ?)").bind(ref, row.type, row.data, Date.now()).run()
      .catch((e) => console.error("interests", e));
  }
  if (!row) return none();
  const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: { ...head, "content-type": row.type,
    "cache-control": ref[0] === "h" ? "public, max-age=31536000, immutable" : "public, max-age=604800" } });
}

// The products a buyer ticked (`interests` from page 1.9.142: {storeKey: [sku]}), as wanted: at most 10 stores and 300 SKUs
// each, a store the list has and a SKU it could have, in lower case. Anything malformed is left out.
function interestWants(sent) {
  const want = new Map();
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return want;
  for (const [k, v] of Object.entries(sent).slice(0, 10)) {
    if (!INTEREST_STORES.has(k) || !Array.isArray(v)) continue;
    const skus = v.slice(0, INTEREST_MAX).map((x) => typeof x === "number" && Number.isSafeInteger(x) ? String(x) : x)
      .filter((x) => typeof x === "string" && INTEREST_SKU.test(x)).map((x) => x.toLowerCase());
    if (skus.length) want.set(k, new Set(skus));
  }
  return want;
}
// The list's items at that store that were ticked, in the list's order, once each, as the list writes their SKUs.
const interestKept = (list, want, store) => !want.has(store) ? []
  : [...new Set(list.items.filter((it) => it.store === store && want.get(store).has(it.sku.toLowerCase())).map((it) => it.sku))];

// The products a batch's buyer ticked, per store, as the list has them now: for each store the batch sends profiles for,
// the list's items at that store that were ticked (interestKept). A list that can't be read sends none: the batch goes on
// either way. Older apps send no `interests`, and nothing changes for them.
async function batchSkus(env, files, sent) {
  const out = new Map(), want = interestWants(sent);
  if (!files.some((f) => f.kind === "profiles" && want.has(f.storeKey))) return out;
  let list;
  try { list = await interestList(env); } catch (e) { console.error("interests", e); return out; }
  for (const f of files) {
    if (f.kind !== "profiles" || !want.has(f.storeKey) || out.has(f.storeKey)) continue;
    const skus = interestKept(list, want, f.storeKey);
    if (skus.length) out.set(f.storeKey, skus);
  }
  return out;
}

// ---- Interests sent on their own (page 1.9.155) ---------------------------------------------
// The owner's request (2026-11-17): "Revamp Interests Tab. Include a submit button in Interests, that way buyers doesn't
// have to unsubmit and submit their profiles again. Submit can directly send sku numbers to FAFO's discord." Until then a
// buyer's ticks reached the owner only with a batch of slots (batchSkus above), so sending new picks meant pulling slots and
// submitting them again. POST /interests/send posts the picks on their own: one message to the channel batches go to, with
// the same SKU files per store a batch has (skuFiles). D1 interest_sends keeps per license only the day's count of
// posts (for the limit), when the last one went and its picks' sig, so the same picks again post nothing and each of the
// buyer's devices can tell from GET /interests (`sent`) whether its picks changed since. The picks themselves aren't kept.
// Slot batches send their SKUs as before, and don't count here.
const INTEREST_SENDS_PER_DAY = 20;
const INTEREST_SEND_MAX = 32 * 1024;   // the body, {interests: {storeKey: [sku]}, name}, in bytes
// A set of picks as a short hash, which the page works out the same way: the first 16 hex of the SHA-256 of the kept picks
// as JSON with no spaces: an object of each store with picks, keys sorted, to its SKUs as the list writes them, in the
// list's order; "{}" with none.
async function interestSig(kept) {
  const o = {};
  for (const k of [...kept.keys()].sort()) if (kept.get(k).length) o[k] = kept.get(k);
  return (await sha256Hex(JSON.stringify(o))).slice(0, 16);
}
// The license's last send that posted, for GET /interests: {at, sig}, or null if it never sent.
async function interestSent(env, hash) {
  const r = await env.DB.prepare("SELECT last_at, last_sig FROM interest_sends WHERE key_hash = ?").bind(hash).first();
  return r && r.last_at > 0 ? { at: r.last_at, sig: r.last_sig } : null;
}

// POST /interests/send {interests: {storeKey: [sku]}, name} (license Bearer; a buyer's FAFO, never the owner's): the SKUs
// ticked that the list has now, posted to the channel. {ok, at, counts: {storeKey: n}, sig}; {ok, same: true, at, sig}
// when they're the picks the last post had, posting nothing; 429 {error: "limit", limit} past INTEREST_SENDS_PER_DAY posts
// today (UTC); 502 {error: "discord"} when the post fails, with nothing recorded.
async function interestsSend(request, env) {
  const w = await interestLicense(request, env, false);
  if (w.error) return w.error;
  if (w.owner) return json({ error: "your FAFO keeps the list: buyers send their picks" }, 403, NO_STORE);
  if (!env.DISCORD_WEBHOOK_URL) return json({ error: "the Discord channel isn't set up" }, 503, NO_STORE);
  const text = await cappedBody(request, INTEREST_SEND_MAX);
  if (text === null) return json({ error: "too large" }, 413, NO_STORE);
  let b; try { b = JSON.parse(text); } catch { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return json({ error: "bad request" }, 400, NO_STORE);
  let list;
  try { list = await interestList(env); } catch (e) { console.error("interests", e); return json({ error: "try again in a minute" }, 503, NO_STORE); }
  // Every store's, in the list's order; a store or SKU the list doesn't have is left out, and `interests` that isn't right
  // counts as none ticked.
  const want = interestWants(b.interests), kept = new Map();
  for (const k of INTEREST_STORES) { const skus = interestKept(list, want, k); if (skus.length) kept.set(k, skus); }
  const sig = await interestSig(kept), hash = w.lic.hash, today = day(Date.now());
  const last = await env.DB.prepare("SELECT last_at, last_sig FROM interest_sends WHERE key_hash = ?").bind(hash).first();
  if (last && last.last_at > 0 && last.last_sig === sig) return json({ ok: true, same: true, at: last.last_at, sig }, 200, NO_STORE);
  // The post is counted before it goes, in one statement, so sends at once can't pass the limit together; one that doesn't
  // reach the channel is taken off again. A license's first row says it never sent (last_at 0) until a post goes.
  const got = await env.DB.prepare(`INSERT INTO interest_sends (key_hash, day, n, last_at, last_sig) VALUES (?1, ?2, 1, 0, '')
    ON CONFLICT (key_hash) DO UPDATE SET n = CASE WHEN interest_sends.day = excluded.day THEN interest_sends.n + 1 ELSE 1 END, day = excluded.day
    WHERE interest_sends.day <> excluded.day OR interest_sends.n < ?3 RETURNING n`).bind(hash, today, INTEREST_SENDS_PER_DAY).first();
  if (!got) return json({ error: "limit", limit: INTEREST_SENDS_PER_DAY }, 429, NO_STORE);
  // Who sent it: their Discord name (sentBy, as batches since 2026-12-12), else the name typed in Submit's window (a key made
  // by hand), then the license's last 4, as a batch's message has it.
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim().slice(0, 60) : "", username = w.lic.username || "";
  const by = sentBy(username, name, w.lic.last4);
  const shown = by.bold || `license …${w.lic.last4}`;
  const who = by.bold ? `license …${w.lic.last4}` : "";
  const content = (kept.size ? `🎯 **${md(shown)}** sent their Interests: ${[...kept].map(([k, v]) => `${md(accountStoreName(k))} ${v.length}`).join(" · ")}`
    : `🎯 **${md(shown)}** cleared their Interests: no products picked`) + (who ? `\n-# ${who}` : "");
  // Named and written as a batch's SKU files: Shikari's, then Valor's, per store (skuFiles).
  const buyer = by.slug;
  const files = [...kept].flatMap(([k, v]) => skuFiles(`${buyer}-${storeSlug(accountStoreName(k))}`, v));
  let id = null;
  try { id = await webhookPost(env, { content }, files); } catch (e) { console.error("webhook", e); }
  if (!id) {
    await env.DB.batch([
      env.DB.prepare("UPDATE interest_sends SET n = n - 1 WHERE key_hash = ? AND day = ? AND n > 0").bind(hash, today),
      env.DB.prepare("DELETE FROM interest_sends WHERE key_hash = ? AND n = 0 AND last_at = 0").bind(hash),
    ]).catch((e) => console.error("interests", e));
    return json({ error: "discord" }, 502, NO_STORE);
  }
  // The newest post's picks win, if two went at once.
  const at = Date.now();
  await env.DB.prepare("UPDATE interest_sends SET last_at = ?1, last_sig = ?2 WHERE key_hash = ?3 AND last_at < ?1").bind(at, sig, hash).run()
    .catch((e) => console.error("interests", e));
  return json({ ok: true, at, counts: Object.fromEntries([...kept].map(([k, v]) => [k, v.length])), sig }, 200, NO_STORE);
}

// ---- inbox test (page 1.9.149) -------------------------------------------------------------------
// The owner (2026-11-14), with a screenshot of the web version's saved inboxes, each with a disabled Test and "Status shows
// in the desktop app": "how come I can't test the connection while on the website?"; offered a test from this worker, with
// its caveats: "put it in 1.9.149". A browser can't open an IMAP connection, so the web version's Test sends the inbox's
// email and app password here, and this worker signs in for it (src/imap.js): TLS to port 993 only, on a mail server's
// public name, then INBOX opened read-only and a sign-out. Nothing about the inbox is kept or logged: the body is read with
// a cap, parsed in a try that never logs (V8 quotes the input in a parse error, and the router logs uncaught errors'
// stacks), and errors here log only their name. D1 inbox_tests keeps per license the day's count, its failed sign-ins and
// the running test's hold, for the limits: one at a time, INBOX_TESTS_PER_DAY a day and INBOX_TEST_FAILS_PER_DAY failed
// sign-ins a day (so it can't be used to guess a password), and INBOX_TESTS_ALL_PER_DAY across every license (a bound if
// keys ever stop needing the owner's approval: REQUIRE_APPROVAL = ""). The env's INBOX_TEST_* settings are for
// test/e2e.mjs only, which checks wrangler.toml sets none of them.
const INBOX_TEST_MS = 15000, INBOX_TESTS_PER_DAY = 30, INBOX_TEST_FAILS_PER_DAY = 10, INBOX_TESTS_ALL_PER_DAY = 500;
const INBOX_BODY_MAX = 12000;           // characters of JSON: an address and a password/server/port, or an OAuth refresh token (up to 8000) with its Client ID, secret and tenant
const envOver = (v, dflt) => Number(v) > 0 ? Number(v) : dflt;   // a test setting, taken only when greater than 0
// Names that are never a mail server on the internet: local, private, reserved, and FAFO's own.
const INBOX_HOST_NOT = ["localhost", "local", "internal", "intranet", "lan", "home", "corp", "home.arpa", "arpa", "test", "example",
  "invalid", "onion", "fafoaco.com", "workers.dev"];
// A mail server's DNS name (lower case, no trailing dot): at most 253 characters of letters, digits, dots and hyphens, two
// labels or more, each 1 to 63 characters not starting or ending with a hyphen, and a top-level label of letters (or an
// xn-- one), so never an IP address, written dotted, as a number or in hex (IPv6 has colons). What this can't stop: a
// public name whose DNS points at a private address, and DNS rebinding; only the runtime can refuse those after DNS.
const imapHostOk = (h) => {
  if (h.length > 253 || !/^[a-z0-9.-]+$/.test(h)) return false;
  const labels = h.split(".");
  if (labels.length < 2 || !labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return false;
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1])) return false;
  return !INBOX_HOST_NOT.some((x) => h === x || h.endsWith("." + x));
};
// Where to connect: the name asked for, on port 993. Tests only (INBOX_TEST_CONNECT, "host=target" pairs, * for any other
// host) send a host that passed every check to a pretend server, and only to localhost or 127.0.0.1.
function inboxTestTarget(env, host) {
  let exact = null, any = null;
  for (const pair of String(env.INBOX_TEST_CONNECT || "").split(",")) {
    const i = pair.indexOf("=");
    if (i < 1) continue;
    const from = pair.slice(0, i).trim().toLowerCase(), to = pair.slice(i + 1).trim();
    if (from === host && exact === null) exact = to;
    else if (from === "*" && any === null) any = to;
  }
  const m = /^(localhost|127\.0\.0\.1):(\d{1,5})$/.exec(exact !== null ? exact : any !== null ? any : "");
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 65535) return { hostname: m[1], port: Number(m[2]) };
  return { hostname: host, port: 993 };
}
// The request's body, read with a cap (a chunked upload has no content-length): null when it's too large, more than `max`
// bytes by its content-length or characters as read (POST /inbox/test, POST /interests/send).
async function cappedBody(request, max) {
  const len = request.headers.get("content-length");
  if (len !== null && Number(len) > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2 * max) { reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  const text = new TextDecoder().decode(all);
  return text.length > max ? null : text;
}
const inboxBody = (request) => cappedBody(request, INBOX_BODY_MAX);
const INBOX_PW_BAD = /[\0\r\n\u2028\u2029]/;
const untilMidnight = (now) => Math.max(1, Math.ceil((Math.floor(now / 86400000) * 86400000 + 86400000 - now) / 1000));
// Outlook OAuth (1.9.178): trade a refresh token for an access token for IMAP XOAUTH2. The token endpoint is
// login.microsoftonline.com; MS_TOKEN_URL (with {tenant}) overrides it for tests. Returns {ok, token} or {ok:false, why, text}.
const MS_TENANTS = new Set(["consumers", "organizations", "common"]);
async function msAccessToken(env, { clientId, clientSecret, refreshToken, tenant }) {
  const base = env.MS_TOKEN_URL || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token";
  const url = base.replace("{tenant}", encodeURIComponent(MS_TENANTS.has(tenant) ? tenant : "consumers"));
  const form = new URLSearchParams({ client_id: clientId, grant_type: "refresh_token", refresh_token: refreshToken,
    scope: "https://outlook.office.com/IMAP.AccessAsUser.All offline_access" });   // v2.0 scope host is outlook.office.com, not office365.com (office365.com → AADSTS70011); the IMAP server stays outlook.office365.com
  if (clientSecret) form.set("client_secret", clientSecret);
  let res;
  try { res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { return { ok: false, why: "connect", text: "" }; }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && typeof j.access_token === "string" && j.access_token) return { ok: true, token: j.access_token };
  const msg = j && (j.error_description || j.error) ? String(j.error_description || j.error) : "Couldn't get an access token (HTTP " + res.status + ")";
  return { ok: false, why: "auth", text: msg.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) };
}
// Connect Outlook account (1.9.178, device code flow): mint a refresh token by signing in once, with nothing to paste.
// The browser can't call Microsoft (no CORS), so the worker proxies the two device-code steps. It signs in with the Client
// ID the page sends (the account's own), else env.MS_CLIENT_ID (FAFO's own registered app), so a buyer with nothing pasted
// can still Connect. Nothing of the device code or the refresh token is kept or logged. MS_DEVICE_URL (with {tenant})
// overrides the device-code endpoint for tests, as MS_TOKEN_URL does the token endpoint.
const MS_DEVICE_SCOPE = "offline_access https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send";   // v2.0 scope host is outlook.office.com (office365.com → AADSTS70011)
const OAUTH_DEVICE_STARTS_PER_DAY = 40;
const msEndpoint = (env, kind, tenant) => {
  const base = kind === "device"
    ? (env.MS_DEVICE_URL || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/devicecode")
    : (env.MS_TOKEN_URL || "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token");
  return base.replace("{tenant}", encodeURIComponent(MS_TENANTS.has(tenant) ? tenant : "consumers"));
};
const msClean = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
// The Client ID the page sent, else FAFO's own app, with the kind of error to answer when there's neither.
const deviceClientId = (env, body) => {
  const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
  if (clientId.length > 200) return { error: "clientId" };
  const cid = clientId || (typeof env.MS_CLIENT_ID === "string" ? env.MS_CLIENT_ID.trim() : "");
  return cid ? { cid } : { error: "no-app" };
};
// POST /oauth/device/start (license Bearer): {clientId?, tenant?} -> {userCode, verificationUri, deviceCode, interval,
// expiresIn, message}, or {error} (no-app when no Client ID and no FAFO app, limit at the daily cap, connect/ms on failure).
async function oauthDeviceStart(request, env) {
  const lic = await readLicense(request, env);
  if (lic === "unknown") return json({ error: GH_LIST_DOWN }, 503, NO_STORE);
  if (!lic) return json({ error: "license not recognized" }, 401, NO_STORE);
  const text = await cappedBody(request, 2000);
  if (text === null) return json({ error: "too large" }, 413, NO_STORE);
  let body; try { body = JSON.parse(text); } catch { body = undefined; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad request" }, 400, NO_STORE);
  const cc = deviceClientId(env, body);
  if (cc.error) return json({ error: cc.error }, 400, NO_STORE);
  const tenant = MS_TENANTS.has(body.tenant) ? body.tenant : "consumers";
  const now = Date.now(), today = day(now), cap = envOver(env.OAUTH_DEVICE_STARTS_PER_DAY, OAUTH_DEVICE_STARTS_PER_DAY);
  const got = await env.DB.prepare(`INSERT INTO oauth_devices (key_hash, day, n) VALUES (?1, ?2, 1)
    ON CONFLICT (key_hash) DO UPDATE SET n = CASE WHEN oauth_devices.day = excluded.day THEN oauth_devices.n + 1 ELSE 1 END, day = excluded.day
    WHERE oauth_devices.day <> excluded.day OR oauth_devices.n < ?3 RETURNING n`).bind(lic.hash, today, cap).first();
  if (!got) return json({ error: "limit", retryAfter: untilMidnight(now) }, 429, NO_STORE);
  const form = new URLSearchParams({ client_id: cc.cid, scope: MS_DEVICE_SCOPE });
  let res;
  try { res = await fetch(msEndpoint(env, "device", tenant), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { return json({ error: "connect" }, 502, NO_STORE); }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && typeof j.device_code === "string" && j.device_code && typeof j.user_code === "string" && j.user_code) {
    return json({ userCode: j.user_code, verificationUri: typeof j.verification_uri === "string" ? j.verification_uri : (typeof j.verification_url === "string" ? j.verification_url : "https://microsoft.com/devicelogin"),
      deviceCode: j.device_code, interval: Number(j.interval) > 0 ? Number(j.interval) : 5, expiresIn: Number(j.expires_in) > 0 ? Number(j.expires_in) : 900,
      message: typeof j.message === "string" ? msClean(j.message).slice(0, 400) : "" }, 200, NO_STORE);
  }
  const msg = j && (j.error_description || j.error) ? msClean(j.error_description || j.error) : ("Microsoft device sign-in failed (HTTP " + res.status + ")");
  return json({ error: "ms", text: msg.slice(0, 200) }, 502, NO_STORE);
}
// POST /oauth/device/poll (license Bearer): {deviceCode, clientId?, tenant?} -> {status}. status: ok (with refreshToken),
// pending, slow_down, expired, denied, connect, or error (with text). A pending answer is a 200, as the page polls on it.
async function oauthDevicePoll(request, env) {
  const lic = await readLicense(request, env);
  if (lic === "unknown") return json({ error: GH_LIST_DOWN }, 503, NO_STORE);
  if (!lic) return json({ error: "license not recognized" }, 401, NO_STORE);
  const text = await cappedBody(request, 4000);
  if (text === null) return json({ error: "too large" }, 413, NO_STORE);
  let body; try { body = JSON.parse(text); } catch { body = undefined; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad request" }, 400, NO_STORE);
  const deviceCode = typeof body.deviceCode === "string" ? body.deviceCode.trim() : "";
  if (!deviceCode || deviceCode.length > 4000) return json({ error: "deviceCode" }, 400, NO_STORE);
  const cc = deviceClientId(env, body);
  if (cc.error) return json({ error: cc.error }, 400, NO_STORE);
  const tenant = MS_TENANTS.has(body.tenant) ? body.tenant : "consumers";
  const form = new URLSearchParams({ client_id: cc.cid, grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: deviceCode });
  let res;
  try { res = await fetch(msEndpoint(env, "token", tenant), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }); }
  catch { return json({ status: "connect" }, 200, NO_STORE); }
  let j = null; try { j = await res.json(); } catch {}
  if (res.ok && j && typeof j.refresh_token === "string" && j.refresh_token) return json({ status: "ok", refreshToken: j.refresh_token }, 200, NO_STORE);
  const err = j && typeof j.error === "string" ? j.error : "";
  if (err === "authorization_pending") return json({ status: "pending" }, 200, NO_STORE);
  if (err === "slow_down") return json({ status: "slow_down" }, 200, NO_STORE);
  if (err === "expired_token") return json({ status: "expired" }, 200, NO_STORE);
  if (err === "authorization_declined" || err === "access_denied") return json({ status: "denied" }, 200, NO_STORE);
  const msg = j && (j.error_description || j.error) ? msClean(j.error_description || j.error) : ("Microsoft sign-in failed (HTTP " + res.status + ")");
  return json({ status: "error", text: msg.slice(0, 200) }, 200, NO_STORE);
}
// POST /inbox/test (license Bearer): {email, password, host, port} for IMAP, or {email, authMethod:"oauth", clientId,
// refreshToken, clientSecret, tenant} for Outlook OAuth. {ok:true, messages} or {ok:false, why, text}, as src/imap.js
// answers. A wrong mailbox password (or a refused token) is a 200 too: 401 is the license's.
async function inboxTestPost(request, env, ctx) {
  const lic = await readLicense(request, env);
  if (lic === "unknown") return json({ error: GH_LIST_DOWN }, 503, NO_STORE);
  if (!lic) return json({ error: "license not recognized" }, 401, NO_STORE);
  let held = 0, r = null;
  try {
    const text = await inboxBody(request);
    if (text === null) return json({ error: "too large" }, 413, NO_STORE);
    let body;
    try { body = JSON.parse(text); } catch { body = undefined; }   // never logged or thrown on: its message quotes the input
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad request" }, 400, NO_STORE);
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (!imapAddrOk(email)) return json({ error: "email" }, 400, NO_STORE);
    const oauth = body.authMethod === "oauth";
    let host, password, oa = null;
    if (oauth) {
      const str = (x) => typeof x === "string" ? x.trim() : "";
      const clientId = str(body.clientId), refreshToken = str(body.refreshToken), clientSecret = typeof body.clientSecret === "string" ? body.clientSecret : "";
      if (!clientId || clientId.length > 200) return json({ error: "clientId" }, 400, NO_STORE);
      if (!refreshToken || refreshToken.length > 8000) return json({ error: "refreshToken" }, 400, NO_STORE);
      if (clientSecret.length > 1000) return json({ error: "clientSecret" }, 400, NO_STORE);
      oa = { clientId, refreshToken, clientSecret, tenant: MS_TENANTS.has(body.tenant) ? body.tenant : "consumers" };
      host = "outlook.office365.com";
    } else {
      password = body.password;
      if (typeof password !== "string" || password.length < 1 || password.length > IMAP_PW_MAX || !/\S/.test(password) || INBOX_PW_BAD.test(password)) {
        return json({ error: "password" }, 400, NO_STORE);
      }
      if (String(body.port).trim() !== "993") return json({ error: "port" }, 400, NO_STORE);
      host = typeof body.host === "string" ? body.host.toLowerCase().replace(/\.$/, "") : "";
      if (!imapHostOk(host)) return json({ error: "host" }, 400, NO_STORE);
    }

    // The limits, in one statement: it counts the test and takes the hold (its value is the hold's token), unless this
    // license is busy or at a cap, or every license together is. When the SELECT yields no row there's neither an insert
    // nor a conflict, so nothing changes.
    const now = Date.now(), ms = envOver(env.INBOX_TEST_TIMEOUT_MS, INBOX_TEST_MS), today = day(now), hold = now + ms + 15000;
    const perDay = envOver(env.INBOX_TESTS_PER_DAY, INBOX_TESTS_PER_DAY), failCap = envOver(env.INBOX_TEST_FAILS_PER_DAY, INBOX_TEST_FAILS_PER_DAY);
    const allCap = envOver(env.INBOX_TESTS_ALL_PER_DAY, INBOX_TESTS_ALL_PER_DAY);
    const got = await env.DB.prepare(`INSERT INTO inbox_tests (key_hash, day, n, fails, busy_until)
      SELECT ?1, ?2, 1, 0, ?4 WHERE (SELECT COALESCE(SUM(n), 0) FROM inbox_tests WHERE day = ?2) < ?7
      ON CONFLICT (key_hash) DO UPDATE SET
        n = CASE WHEN inbox_tests.day = excluded.day THEN inbox_tests.n + 1 ELSE 1 END,
        fails = CASE WHEN inbox_tests.day = excluded.day THEN inbox_tests.fails ELSE 0 END,
        day = excluded.day, busy_until = excluded.busy_until
      WHERE inbox_tests.busy_until <= ?3 AND (inbox_tests.day <> excluded.day OR (inbox_tests.n < ?5 AND inbox_tests.fails < ?6))
      RETURNING n`).bind(lic.hash, today, now, hold, perDay, failCap, allCap).first();
    if (!got) {
      const row = await env.DB.prepare("SELECT day, n, fails, busy_until FROM inbox_tests WHERE key_hash = ?").bind(lic.hash).first();
      const retryAfter = untilMidnight(now);
      if (row && row.busy_until > now) return json({ error: "busy" }, 429, { ...NO_STORE, "retry-after": "15" });
      if (row && row.day === today && row.fails >= failCap) return json({ error: "fails", limit: failCap, retryAfter }, 429, NO_STORE);
      if (row && row.day === today && row.n >= perDay) return json({ error: "limit", limit: perDay, retryAfter }, 429, NO_STORE);
      // Under its own caps and not busy now: either every license together is at the cap, or its other test's hold was
      // released between the two statements (it was busy). Today's sum never goes down, so it tells them apart.
      const all = await env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS s FROM inbox_tests WHERE day = ?").bind(today).first();
      if (all && all.s >= allCap) return json({ error: "everyone", retryAfter }, 429, NO_STORE);
      return json({ error: "busy" }, 429, { ...NO_STORE, "retry-after": "15" });
    }
    held = hold;
    if (Math.random() < 0.05) {
      ctx.waitUntil(env.DB.prepare("DELETE FROM inbox_tests WHERE day < ? AND busy_until < ?").bind(day(now - 2 * 86400000), now).run()
        .catch((e) => console.error("inbox test purge", e && e.message)));
    }
    if (oa) {
      const tok = await msAccessToken(env, oa);
      r = tok.ok ? await imapSignIn({ to: inboxTestTarget(env, host), email, accessToken: tok.token, ms }) : { ok: false, why: tok.why, text: tok.text || "" };
    } else {
      r = await imapSignIn({ to: inboxTestTarget(env, host), email, password, ms });
    }
    return json(r.ok ? (typeof r.messages === "number" ? { ok: true, messages: r.messages } : { ok: true }) : { ok: false, why: r.why, text: r.text }, 200, NO_STORE);
  } catch (e) {
    console.error("inbox test", e && e.name);   // never its message or stack: they could hold the body
    return json({ error: "server error" }, 500, NO_STORE);
  } finally {
    // The hold goes before the answer does, so a result never leaves without its failed sign-in counted; by its own
    // value, so a late release never frees a hold another request took. A request whose client went away may be cancelled
    // before this: its hold then runs out by itself.
    if (held) {
      await env.DB.prepare("UPDATE inbox_tests SET busy_until = 0, fails = fails + ?3 WHERE key_hash = ?1 AND busy_until = ?2")
        .bind(lic.hash, held, r && r.why === "auth" ? 1 : 0).run().catch((e) => console.error("inbox test release", e && e.message));
    }
  }
}

// ---- responses -----------------------------------------------------------------------

function json(data, statusCode = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status: statusCode, headers: { "content-type": "application/json", ...CORS, ...headers } });
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// `wide`: true for the wide pages (main.wide), or a class of its own for main ("terms"); `css`: rules of the page's own, after
// the shared ones (none: every page as before).
function page(statusCode, title, msg, extra = "", wide = false, css = "") {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>FAFO · ${esc(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1433;color:#e6ecff;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:16px;box-sizing:border-box}
  main{max-width:440px;width:100%;background:#0f1d45;border:1px solid #2a3f7a;border-radius:16px;padding:28px;box-sizing:border-box}
  h1{margin:0 0 10px;line-height:0}
  .logo-svg{display:block;height:48px;width:calc(48px * 2.5264);filter:drop-shadow(0 0 14px rgba(56,189,248,.35))}
  .logo-svg .lg1{stop-color:#7DD3FC}.logo-svg .lg2{stop-color:#38BDF8}.logo-svg .lg3{stop-color:#0EA5E9}
  .logo-svg .lg-aco{fill:#7DD3FC}.logo-svg .lg-glow{opacity:.35}
  .sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
  a.join{display:block;text-align:center;padding:12px;border-radius:10px;font:600 16px system-ui,sans-serif;background:#5865F2;color:#fff;text-decoration:none}
  a.join:focus-visible{outline:2px solid #e6ecff;outline-offset:2px}
  h2{margin:0 0 12px;font-size:18px}
  p{margin:0 0 12px;color:#b9c6ea}
  .small{font-size:14px;margin-top:20px;overflow-wrap:anywhere}
  .who{font-size:20px;font-weight:600;color:#e6ecff;margin:16px 0 0;overflow-wrap:anywhere}
  .key{font:600 18px ui-monospace,Consolas,monospace;color:#e6ecff;background:#07102b;border-radius:8px;padding:10px 12px;user-select:all;overflow-wrap:anywhere}
  .row{display:flex;gap:10px;margin-top:20px}
  .stack .row{margin-top:12px}
  input[type=number]{width:100%;box-sizing:border-box;margin-top:6px;padding:10px 12px;border-radius:10px;border:1px solid #2a3f7a;background:#07102b;color:#e6ecff;font:600 18px system-ui,sans-serif}
  .row form{flex:1;margin:0}
  button{width:100%;padding:12px;border:0;border-radius:10px;font:600 16px system-ui,sans-serif;cursor:pointer;color:#fff}
  button.ok{background:#1f9d5c} button.no{background:#c4372f}
  p.go{margin:20px 0 0} button.go{background:#4a9dff;color:#06122e}
  button.copy{width:auto;padding:8px 14px;font-size:14px;background:#2a3f7a}
  main.wide{max-width:900px}
  h3{margin:24px 0 8px;font-size:16px;overflow-wrap:anywhere} h3 .count{font-weight:400;color:#b9c6ea;margin-left:6px} h3 input.all{vertical-align:-2px;margin-right:6px}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th{text-align:left;font-weight:600;color:#b9c6ea;padding:6px 8px;border-bottom:1px solid #2a3f7a}
  td{padding:6px 8px;border-bottom:1px solid #1c2c5c;vertical-align:middle;color:#b9c6ea}
  td.em{color:#e6ecff;overflow-wrap:anywhere;min-width:24ch} tr.free td:nth-child(3){color:#5fd39a}
  th.pick,td.pick{width:22px;padding-right:0} input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:#4a9dff;cursor:pointer}
  .bulk{position:sticky;bottom:12px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px;padding:10px 12px;background:#132556;border:1px solid #2a3f7a;border-radius:12px;box-shadow:0 8px 24px #0009}
  .bulk[hidden]{display:none} section.store[hidden],table tr[hidden],.find[hidden]{display:none !important}
  .find{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:16px 0 4px} .find .shown{font-size:13px;color:#b9c6ea}
  .find input{flex:1;min-width:180px;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #2a3f7a;background:#07102b;color:#e6ecff;font:15px system-ui,sans-serif} .bulk .n{font-weight:600;color:#e6ecff} .bulk .msg{flex:1;min-width:120px;font-size:13px;color:#5fd39a}
  .tag{display:inline-block;font-size:12px;font-weight:600;line-height:1.5;padding:0 8px;border-radius:999px;border:1px solid #2a3f7a;color:#9cc7ff;vertical-align:1px}
  .tag.mine{border-color:#7a5bc4;color:#cdb6ff} .tag.off{border-color:#7a3a3a;color:#ffb3ad}
  .ibx{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:8px 0;border-bottom:1px solid #1c2c5c;color:#e6ecff;overflow-wrap:anywhere}
  .ibx .count{font-size:13px;color:#b9c6ea} .ibx-a form{display:inline-block;margin:2px 0 2px 6px}
  details summary{cursor:pointer;color:#9cc7ff;margin-top:14px;font-size:15px}
  .bulk select{padding:6px 8px;border-radius:8px;border:1px solid #2a3f7a;background:#07102b;color:#e6ecff;font:13px system-ui,sans-serif;max-width:min(100%,320px)}
  td form{margin:0} button.rm{width:auto;padding:6px 12px;font-size:13px;background:transparent;border:1px solid #c4372f;color:#ff8a80}
  td.act{text-align:right} td.act form{display:inline-block;margin:2px 0 2px 6px}
  button.ed{width:auto;padding:6px 12px;font-size:13px;background:transparent;border:1px solid #4a9dff;color:#9cc7ff}
  form.edit label{display:block;margin-top:14px;font-size:14px;color:#b9c6ea}
  form.edit input,form.edit select,form.edit textarea{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:10px 12px;border-radius:10px;border:1px solid #2a3f7a;background:#07102b;color:#e6ecff;font:15px system-ui,sans-serif}
  form.edit textarea{font-family:ui-monospace,Consolas,monospace;min-height:110px;resize:vertical}
  form.edit input[readonly]{color:#8090b8}
  form.edit fieldset{border:0;margin:18px 0 0;padding:0;min-width:0} form.edit legend{padding:0;font-size:14px;color:#b9c6ea}
  form.edit label.opt{display:flex;align-items:flex-start;gap:10px;margin-top:10px;font-size:15px;color:#e6ecff;cursor:pointer}
  form.edit label.opt input{display:block;flex:none;width:18px;height:18px;margin:2px 0 0;padding:0;accent-color:#4a9dff}
  form.edit label.opt input:disabled + span{opacity:.5}
  .hint{font-size:13px;margin:6px 0 0} .err{color:#ff8a80;font-weight:600} a{color:#9cc7ff} a.back{display:inline-block;margin-top:16px}
  @media (max-width:560px){
    main{padding:22px 18px}
    table thead{display:none}
    table tr{display:grid;grid-template-columns:auto 1fr auto;column-gap:10px;padding:8px 0;border-bottom:1px solid #1c2c5c}
    table td{border:0;padding:2px 0}
    td.pick{grid-column:1;grid-row:1 / span 2;align-self:center}
    td.em{grid-column:2;overflow-wrap:break-word;word-break:break-word;min-width:0} td.em + td, td.st{grid-column:2}
    td.act{grid-column:3;grid-row:1 / span 2;align-self:center}
    td.act form{display:block;margin:4px 0}
  }
${css}</style></head><body><main${wide ? ` class="${wide === true ? "wide" : esc(wide)}"` : ""}><h1><span class="sr">FAFO ACO</span>${logoSVG("lg-p")}</h1><h2>${esc(title)}</h2>${msg ? `<p>${esc(msg)}</p>` : ""}${extra}</main></body></html>`,
    { status: statusCode, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
